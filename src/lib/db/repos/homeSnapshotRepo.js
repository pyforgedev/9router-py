/**
 * Daily home snapshot.
 *
 * Most Used Models and combo hits are not live numbers: recomputing them on every poll would run
 * aggregations over ~150k usage rows per request. They are computed at most once every 24 hours
 * and cached in kv, then read back as-is.
 *
 * Recomputation is lazy (on read) rather than scheduled: no timer to keep alive, and a restart
 * cannot lose the schedule.
 */

import { getAdapter } from "../driver.js";
import { makeKv } from "../helpers/kvStore.js";
import { getUsageStats } from "./usageRepo.js";
import { getCombos } from "./combosRepo.js";

const cache = makeKv("homeSnapshot");

export const SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000;
export const SNAPSHOT_WINDOW_DAYS = 30;
const TOP_MODELS = 5;
const TOP_COMBOS = 4;

/** Combo hits from the alias recorded at routing time (usageHistory.meta.combo). */
function comboHits(db, sinceIso) {
  try {
    const rows = db.all(
      `SELECT json_extract(meta, '$.combo') AS combo, COUNT(*) AS hits, MAX(timestamp) AS lastHitAt, MIN(timestamp) AS firstHitAt
         FROM usageHistory
        WHERE timestamp >= ? AND json_extract(meta, '$.combo') IS NOT NULL
        GROUP BY combo`,
      [sinceIso],
    );
    return rows.filter((r) => r.combo);
  } catch {
    return [];
  }
}

async function computeSnapshot() {
  const db = await getAdapter();
  const sinceIso = new Date(Date.now() - SNAPSHOT_WINDOW_DAYS * 86400000).toISOString();
  const stats = await getUsageStats("30d");
  const combos = await getCombos();
  const hits = comboHits(db, sinceIso);
  const hitMap = new Map(hits.map((h) => [h.combo, h]));

  const modelRows = Object.values(stats?.byModel || {});
  const totalModelTokens = modelRows.reduce(
    (acc, m) => acc + (m.promptTokens || 0) + (m.completionTokens || 0),
    0,
  );

  const topModels = modelRows
    .map((m) => {
      const tokens = (m.promptTokens || 0) + (m.completionTokens || 0);
      return {
        model: m.rawModel,
        provider: m.provider || "",
        promptTokens: m.promptTokens || 0,
        completionTokens: m.completionTokens || 0,
        requests: m.requests || 0,
        tokens,
        share: totalModelTokens > 0 ? tokens / totalModelTokens : 0,
      };
    })
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, TOP_MODELS);

  const comboRows = (combos || [])
    .map((c) => {
      const hit = hitMap.get(c.name);
      return {
        name: c.name,
        models: Array.isArray(c.models) ? c.models.length : 0,
        hits: hit ? Number(hit.hits) : 0,
        lastHitAt: hit ? hit.lastHitAt : null,
      };
    })
    .sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name))
    .slice(0, TOP_COMBOS);

  return {
    computedAt: new Date().toISOString(),
    windowDays: SNAPSHOT_WINDOW_DAYS,
    topModels,
    combos: comboRows,
    totals: {
      requests: stats?.totalRequests || 0,
      promptTokens: stats?.totalPromptTokens || 0,
      completionTokens: stats?.totalCompletionTokens || 0,
      cachedTokens: stats?.totalCachedTokens || 0,
    },
    // Oldest combo attribution in the window: the card says "since <date>" because hits only
    // accumulate from the release that started recording meta.combo.
    attributionSince: hits.length
      ? hits.reduce((min, h) => (h.firstHitAt && h.firstHitAt < min ? h.firstHitAt : min), hits[0].firstHitAt)
      : null,
  };
}

/**
 * Returns the cached snapshot, recomputing it when it is older than the TTL or when `force` is set.
 */
export async function getHomeSnapshot({ force = false } = {}) {
  // v2: the model rows no longer carry latency fields.
  const cached = await cache.get("v2");
  const age = cached?.computedAt ? Date.now() - new Date(cached.computedAt).getTime() : Infinity;
  if (!force && cached && age < SNAPSHOT_TTL_MS) return cached;

  const snapshot = await computeSnapshot();
  await cache.set("v2", snapshot);
  return snapshot;
}