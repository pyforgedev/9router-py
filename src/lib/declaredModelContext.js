import { AI_PROVIDERS } from "@/shared/constants/providers";
import { readModelContextWindow, readModelMaxOutput } from "@/shared/utils/modelContextWindow.js";

// The context windows a provider declares in its own catalogue endpoint.
//
// Aggregators (tokenharbor, …) advertise the window in the `/v1/models` endpoint they already
// declare as `modelsFetcher.url`, and the capabilities table has no row for a model the operator
// added by hand — so it answered with its 200k floor and a 1M model was published (and compacted)
// at a fifth of its window. Three surfaces read this: /v1/models, /api/models (the combo cards and
// every picker) and the provider detail page.
//
// The endpoints answer 401 without a credential, so a live connection is required. Cached because
// the catalogue is large and stable; only real answers are cached, so one failure does not pin an
// empty result for the whole TTL.
const DECLARED_CONTEXT_TTL_MS = 15 * 60 * 1000;
const declaredContextCache = new Map();

// OpenAI-shaped payloads: { data: [...] }, { models: [...] }, or a bare array.
function listModels(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.models)) return payload.models;
  return [];
}

/**
 * Map of model id → { contextWindow, maxOutput } as *providerId* declares it, or null when the
 * provider declares no catalogue. *connection* supplies the credential.
 */
export async function getDeclaredContextWindows(providerId, connection) {
  const url = AI_PROVIDERS[providerId]?.modelsFetcher?.url;
  const apiKey = connection?.apiKey;
  if (!url || !apiKey) return null;

  const cached = declaredContextCache.get(providerId);
  if (cached && Date.now() < cached.expiresAt) return cached.map;

  const map = new Map();
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (response.ok) {
      for (const model of listModels(await response.json())) {
        const id = model?.id || model?.name || model?.model;
        if (typeof id !== "string" || !id.trim()) continue;
        const contextWindow = readModelContextWindow(model);
        const maxOutput = readModelMaxOutput(model);
        if (contextWindow || maxOutput) map.set(id, { contextWindow, maxOutput });
      }
    }
  } catch {
    // Provider unreachable: keep whatever the static tables know.
  }
  if (map.size > 0) declaredContextCache.set(providerId, { map, expiresAt: Date.now() + DECLARED_CONTEXT_TTL_MS });
  return map;
}
