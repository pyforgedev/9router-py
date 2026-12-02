/**
 * Daily home snapshot.
 *
 * Most Used Models, combo hits and per-model latency are not live numbers: recomputing them on
 * every poll would run three aggregations over ~150k usage rows per request. They are computed at
 * most once every 24 hours and cached in kv, then read back as-is.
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
const MAX_LATENCY_SAMPLES = 4000;

const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/**
 * Median request latency per model, from usageHistory.meta.latencyMs.
 *
 * Deliberately not requestDetails: that table only fills when the observability setting is on
 * (it was off on both this box and the preview, which left the table frozen at August). The meta
 * field is written by the same row that records the usage, so latency accrues for every request
 * without depending on a toggle.
 */
/**
 * Model ids come in two spellings for the same model: the alias a combo asks for
 * ("oc/hy4-flash-free") and the id the provider answers with ("tencent/hy4-flash:free").
 * Latency is matched on a normalised base id so either spelling finds the same samples.
 */
const normalizeModelId = (id) =>
  String(id || "")
    .split("/")
    .pop()
    .toLowerCase()
    .replace(/[:_.\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

function latencyByModel(db, sinceIso) {
  let rows = [];
  try {
    rows = db.all(
      `SELECT model, json_extract(meta, '$.requestedModel') AS requested, json_extract(meta, '$.latencyMs') AS ms
         FROM usageHistory
        WHERE timestamp >= ? AND json_extract(meta, '$.latencyMs') > 0`,
      [sinceIso],
    );
  } catch {
    return {};
  }
  const buckets = {};
  for (const row of rows) {
    // The usage row stores the model the provider answered with; the alias it was asked for can
    // carry a provider prefix. Both are indexed by their base id so either can match the
    // aggregated top-model rows.
    for (const key of new Set([normalizeModelId(row.model), normalizeModelId(row.requested)].filter(Boolean))) {
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(Number(row.ms));
    }
  }
  const out = {};
  for (const [model, values] of Object.entries(buckets)) {
    out[model] = { median: median(values), samples: values.length };
  }
  return out;
}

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
  const latency = latencyByModel(db, sinceIso);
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
      const lat = latency[normalizeModelId(m.rawModel)] || null;
      return {
        model: m.rawModel,
        provider: m.provider || "",
        promptTokens: m.promptTokens || 0,
        completionTokens: m.completionTokens || 0,
        requests: m.requests || 0,
        tokens,
        share: totalModelTokens > 0 ? tokens / totalModelTokens : 0,
        latencyMedianMs: lat ? lat.median : null,
        latencySamples: lat ? lat.samples : 0,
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
  const cached = await cache.get("v1");
  const age = cached?.computedAt ? Date.now() - new Date(cached.computedAt).getTime() : Infinity;
  if (!force && cached && age < SNAPSHOT_TTL_MS) return cached;

  const snapshot = await computeSnapshot();
  await cache.set("v1", snapshot);
  return snapshot;
}