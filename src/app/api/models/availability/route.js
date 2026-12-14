import { NextResponse } from "next/server";
import {
  getProviderConnections,
  getProviderConnectionById,
  updateProviderConnection,
} from "@/lib/localDb";
import {
  isAutoDisabled,
  MODEL_LOCK_PREFIX,
  MODEL_LOCK_ALL,
} from "open-sse/services/accountFallback.js";

/** `__all` is the account-level lock sentinel; it must never reach the UI as a model name. */
const ACCOUNT_MODEL = "__all";

/**
 * One row per fact the router actually acts on, in priority order: a live model lock outranks
 * every account flag, because the lock is what the next request reads.
 *
 * `testStatus: "unavailable"` is deliberately absent. `src/sse/services/auth.js` never filters
 * on it, and `providers/page.js` `getEffectiveStatus()` already normalises it against cooldown
 * expiry, so listing it reported accounts the router keeps using: on the 2026-12 preview DB
 * 43 of 67 rows were model-scoped errors (a 404 for one model, a 403 tier for one model) that
 * had repainted the whole account. That history belongs on the connection row, not here.
 */
function activeLocks(connection) {
  const now = Date.now();
  return Object.entries(connection)
    .filter(([key, value]) => key.startsWith(MODEL_LOCK_PREFIX) && value && new Date(value).getTime() > now)
    .map(([key, value]) => {
      const model = key.slice(MODEL_LOCK_PREFIX.length);
      return { model: model === ACCOUNT_MODEL ? null : model, until: value };
    });
}

function buildRows(connection) {
  const base = {
    provider: connection.provider,
    connectionId: connection.id,
    connectionName: connection.name || connection.email || connection.id,
    lastError: connection.lastError || null,
  };
  const account = { model: null, scope: "account" };

  const locks = activeLocks(connection);
  if (locks.length) {
    return locks.map((lock) => ({
      ...base,
      model: lock.model,
      scope: lock.model ? "model" : "account",
      status: "cooldown",
      until: lock.until,
    }));
  }

  const autoDisabled = connection.autoDisabled;
  if (isAutoDisabled(connection)) {
    return [{
      ...base,
      ...account,
      status: "auto-disabled",
      until: autoDisabled?.until || null,
      reason: autoDisabled?.reason || null,
    }];
  }

  if (connection.demotedAt) {
    return [{ ...base, ...account, status: "demoted", until: null, reason: "rate-limit" }];
  }

  // The owner's own switch, not a fault: listed so a provider whose every account is off does
  // not read as healthy, excluded from the count below.
  if (connection.isActive === false) {
    return [{ ...base, ...account, status: "off", until: null, reason: null, lastError: null }];
  }

  return [];
}

export async function GET() {
  try {
    const connections = await getProviderConnections();
    const models = connections.flatMap(buildRows);

    return NextResponse.json({
      models,
      unavailableCount: models.filter((row) => row.status !== "off").length,
      accounts: new Set(models.map((row) => row.connectionId)).size,
      providers: new Set(models.map((row) => row.provider)).size,
    });
  } catch (error) {
    console.error("[API] Failed to get model availability:", error);
    return NextResponse.json(
      { error: "Failed to fetch model availability" },
      { status: 500 },
    );
  }
}

export async function POST(request) {
  try {
    const { action, connectionId, provider, model } = await request.json();

    if (action !== "clearCooldown") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    if (connectionId) {
      const connection = await getProviderConnectionById(connectionId);
      if (!connection) {
        return NextResponse.json({ error: "Connection not found" }, { status: 404 });
      }

      const autoDisabled = connection.autoDisabled;
      if (isAutoDisabled(connection)) {
        return NextResponse.json(
          { error: `Account is auto-disabled until ${autoDisabled?.until || "manual re-enable"}` },
          { status: 409 },
        );
      }

      // A model-scoped row clears that one lock and nothing else: writing `testStatus` here
      // would trip `resetHealthStateOnActivation()` and drop every lock on the account.
      const update = model && model !== ACCOUNT_MODEL
        ? { [MODEL_LOCK_PREFIX + model]: null }
        : {
            testStatus: "active",
            demotedAt: null,
            rateLimitHits: 0,
            lastRateLimitAt: null,
            lastError: null,
            lastErrorAt: null,
          };
      if (autoDisabled) update.autoDisabled = null;

      await updateProviderConnection(connectionId, update);
      return NextResponse.json({ ok: true, cleared: Object.keys(update) });
    }

    if (!provider || !model) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    // `__all` is not a model: this used to filter on a `modelLock___all` field that no
    // connection carries, so the call answered `{ok: true}` after changing nothing.
    if (model === ACCOUNT_MODEL || model === MODEL_LOCK_ALL) {
      return NextResponse.json(
        { error: "Account-level locks need a connectionId" },
        { status: 400 },
      );
    }

    const lockKey = `${MODEL_LOCK_PREFIX}${model}`;
    const connections = await getProviderConnections({ provider });
    const holders = connections.filter((connection) => connection[lockKey]);

    await Promise.all(
      holders.map((connection) =>
        updateProviderConnection(connection.id, { [lockKey]: null }),
      ),
    );

    return NextResponse.json({ ok: true, cleared: holders.length });
  } catch (error) {
    console.error("[API] Failed to clear model cooldown:", error);
    return NextResponse.json(
      { error: "Failed to clear cooldown" },
      { status: 500 },
    );
  }
}