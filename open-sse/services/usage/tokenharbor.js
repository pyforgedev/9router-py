/**
 * Token Harbor allowance — GET https://tokenharbor.ai/api/cli/free-tier
 * Docs: https://tokenharbor.ai/docs/api/allowance
 *
 * Auth: Bearer <apiKey> (any key of the account; the account is the key's).
 * Read-only and free. Returns percentages, not amounts:
 *   on_plan, plan_name, plan_used_pct, plan_exhausted   — paid Pass window
 *   used_pct, exhausted                                  — free-model allowance
 *   free_unavailable (+ note)                            — free allowance is off for
 *                                                          this account; a reset
 *                                                          does not bring it back
 *   models, models_enabled                               — :free ids / master switch
 *   activated, period_started_at, reset_at               — the shared 7-day window
 *
 * Two constraints shape the fetch:
 *   - the limiter counts "allowance checks from this address" (429, body says how
 *     long to wait), measured here at 8 distinct keys per minute;
 *   - the quota page asks once per connection, and this fork has ~25 Token Harbor
 *     connections behind one egress address.
 * So outbound calls go through a module-level FIFO gated by a sliding-window
 * budget, and each key's last answer is served from memory for TTL_MS. An expired
 * entry is returned as-is while its refresh waits in the queue (stale-while-
 * revalidate), so the page never sits on a spinner for the queue's turn.
 */

import { proxyAwareFetch } from "../../utils/proxyFetch.js";
import { parseResetTime, toFiniteNumber } from "./shared.js";

const ALLOWANCE_URL = "https://tokenharbor.ai/api/cli/free-tier";

const TTL_MS = 6 * 60_000;
// Disabled connections are not used for traffic; keep their allowance result
// for a day so the 6/min address budget goes to active accounts first.
const DISABLED_TTL_MS = 24 * 60 * 60_000;
const ERROR_TTL_MS = 60_000;
const WINDOW_MS = 60_000;
// Measured 2026-12-15 from this host: a burst of 6 distinct keys passes and the
// 7th answers 429, while one key repeated every 2s stays 200 (its 15s server
// cache). 6 per minute is the pacing that held; TTL_MS keeps demand under it
// (25 connections / 6 min ≈ 4.2 checks a minute).
const MAX_CALLS_PER_WINDOW = 6;

const cache = new Map(); // apiKey → { at, result }
const inflight = new Map(); // apiKey → Promise<result>
const queue = [];
const callTimes = [];
let draining = false;
let blockedUntil = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function clampPct(value) {
  return Math.min(100, Math.max(0, Math.round(toFiniteNumber(value, 0))));
}

function allowanceRow(usedPct, exhausted, resetAt) {
  // exhausted decides refusal (docs); a percentage reading 100 and the flag
  // turning true do not always land on the same response.
  const used = exhausted ? 100 : clampPct(usedPct);
  return {
    used,
    total: 100,
    remainingPercentage: 100 - used,
    resetAt: parseResetTime(resetAt),
  };
}

function buildResult(data) {
  const planName =
    typeof data.plan_name === "string" && data.plan_name.trim()
      ? data.plan_name.trim()
      : null;
  const resetAt = parseResetTime(data.reset_at);
  const quotas = {};
  const notes = [];

  if (data.free_unavailable === true) {
    // No bar: reset_at does not bring this allowance back, so a 0% bar with a
    // countdown would promise something that never happens.
    const note =
      typeof data.free_unavailable_note === "string" && data.free_unavailable_note.trim()
        ? data.free_unavailable_note.trim()
        : "Free allowance isn't available for this account at the moment.";
    notes.push(note);
  } else {
    quotas["Free allowance (7d)"] = allowanceRow(
      data.used_pct,
      data.exhausted === true,
      resetAt,
    );
  }

  if (data.on_plan === true) {
    quotas[`${planName || "Pass"} (7d)`] = allowanceRow(
      data.plan_used_pct,
      data.plan_exhausted === true,
      resetAt,
    );
  }

  if (data.activated === false) {
    notes.push("The 7-day allowance window starts with the first request.");
  }
  if (data.models_enabled === false) {
    notes.push("Free models are turned off for this account — turn them on in Token Harbor → Data & privacy.");
  }

  const result = { plan: planName || "Token Harbor", quotas };
  if (notes.length > 0) result.message = notes.join(" ");
  return result;
}

function parseRetryAfterMs(body) {
  const message = typeof body?.message === "string" ? body.message : "";
  const match = message.match(/try again in (\d+)\s*s/i);
  return match ? Number(match[1]) * 1000 : 0;
}

function parseRetryAfterHeader(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0;
}

async function fetchAllowance(apiKey, proxyOptions) {
  let response;
  try {
    response = await proxyAwareFetch(
      ALLOWANCE_URL,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
      },
      proxyOptions,
    );
  } catch (error) {
    return { result: { message: `Token Harbor usage error: ${error.message}` }, isError: true };
  }

  const body = await response.json().catch(() => null);
  const detail = typeof body?.message === "string" ? body.message.trim() : "";

  if (response.status === 401) {
    return {
      result: {
        plan: "Token Harbor",
        message: "Token Harbor authentication failed. Check the API key.",
      },
      isError: true,
    };
  }
  if (response.status === 403) {
    return {
      result: {
        plan: "Token Harbor",
        message: detail || "Token Harbor refused the allowance check for this account (403).",
      },
      isError: true,
    };
  }
  if (response.status === 429) {
    return {
      result: {
        plan: "Token Harbor",
        message:
          detail ||
          "Token Harbor is rate limiting allowance checks from this address. Try again in a minute.",
      },
      isError: true,
      retryAfterMs: Math.max(parseRetryAfterHeader(response), parseRetryAfterMs(body)) || WINDOW_MS,
    };
  }
  if (!response.ok) {
    return {
      result: {
        plan: "Token Harbor",
        message: detail || `Token Harbor allowance API error (${response.status}).`,
      },
      isError: true,
    };
  }
  if (!body || typeof body !== "object") {
    return {
      result: {
        plan: "Token Harbor",
        message: "Token Harbor allowance response was not JSON.",
      },
      isError: true,
    };
  }
  return { result: buildResult(body) };
}

function pruneCallTimes(now) {
  while (callTimes.length > 0 && now - callTimes[0] >= WINDOW_MS) callTimes.shift();
}

async function waitForSlot() {
  for (;;) {
    const now = Date.now();
    if (now < blockedUntil) {
      await sleep(blockedUntil - now);
      continue;
    }
    pruneCallTimes(now);
    if (callTimes.length < MAX_CALLS_PER_WINDOW) {
      return;
    }
    await sleep(WINDOW_MS - (now - callTimes[0]) + 50);
  }
}

function enqueue(job) {
  if (job.priority) {
    // Active accounts (and explicit manual refreshes) jump ahead of queued
    // disabled-account background refreshes.
    const idx = queue.findIndex((queued) => !queued.priority);
    if (idx === -1) queue.push(job);
    else queue.splice(idx, 0, job);
  } else {
    queue.push(job);
  }
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      await waitForSlot();
      if (queue.length === 0) break;
      const job = queue.shift();
      callTimes.push(Date.now());
      let result;
      let isError = false;
      try {
        const fetched = await fetchAllowance(job.apiKey, job.proxyOptions);
        result = fetched.result;
        isError = fetched.isError === true;
        if (fetched.retryAfterMs) {
          blockedUntil = Math.max(blockedUntil, Date.now() + fetched.retryAfterMs);
        }
      } catch (error) {
        result = { message: `Token Harbor usage error: ${error.message}` };
        isError = true;
      }
      cache.set(job.apiKey, { at: Date.now(), result, isError });
      inflight.delete(job.apiKey);
      job.resolve(result);
    }
  } finally {
    draining = false;
  }
}

function schedule(apiKey, proxyOptions, options = {}) {
  const existing = inflight.get(apiKey);
  if (existing) return existing;
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  inflight.set(apiKey, promise);
  enqueue({ apiKey, proxyOptions, priority: options.priority === true, resolve });
  void drain();
  return promise;
}

export function resetTokenHarborUsageCacheForTests() {
  cache.clear();
  inflight.clear();
  queue.length = 0;
  callTimes.length = 0;
  draining = false;
  blockedUntil = 0;
}

const QUEUED_MESSAGE =
  "Allowance check queued — this account fills in on the next refresh.";

function slotReady() {
  const now = Date.now();
  if (now < blockedUntil) return false;
  pruneCallTimes(now);
  return callTimes.length < MAX_CALLS_PER_WINDOW;
}

/**
 * @param {string|null|undefined} apiKey
 * @param {object|null} proxyOptions
 * @param {{ force?: boolean, isActive?: boolean }} options
 */
export async function getTokenHarborUsage(apiKey = null, proxyOptions = null, options = {}) {
  if (!apiKey || typeof apiKey !== "string" || !apiKey.trim()) {
    return { message: "Token Harbor API key not available. Add a key to view usage." };
  }
  const key = apiKey.trim();
  const force = options.force === true;
  const isActive = options.isActive !== false;
  const priority = isActive || force;
  const entry = cache.get(key);
  const age = entry ? Date.now() - entry.at : Infinity;
  const ttl = isActive ? (entry?.isError ? ERROR_TTL_MS : TTL_MS) : DISABLED_TTL_MS;

  if (!force && entry && age < ttl) return entry.result;

  const canGoNow =
    slotReady() && callTimes.length + queue.length < MAX_CALLS_PER_WINDOW;
  if (entry && !canGoNow) {
    // Stale (or a forced refresh that has to wait its turn): serve what we
    // have and let the queue refresh it.
    void schedule(key, proxyOptions, { priority });
    return entry.result;
  }
  if (!entry && !canGoNow) {
    void schedule(key, proxyOptions, { priority });
    return { plan: "Token Harbor", message: QUEUED_MESSAGE };
  }
  return await schedule(key, proxyOptions, { priority });
}
