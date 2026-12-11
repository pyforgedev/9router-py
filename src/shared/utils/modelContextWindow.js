// Context window as the provider itself declares it.
//
// Provider model lists disagree on the field name: our own catalog speaks
// camelCase `contextLength`, OpenAI-compatible aggregators send snake_case
// `context_length` (tokenharbor: 1048576 for muse-ember-1.1:free), a few use
// `context_window`, and OpenRouter-shaped payloads nest it under `limit.context`.
// Reading only `contextLength` dropped the provider's number on the floor and left
// the 200k capabilities default in its place, so a 1M model compacted at 200k.
const CONTEXT_FIELDS = ["contextLength", "context_length", "contextWindow", "context_window"];

/** Positive, finite context window declared by *model*, else undefined. */
export function readModelContextWindow(model) {
  if (!model || typeof model !== "object") return undefined;
  for (const field of CONTEXT_FIELDS) {
    const value = Number(model[field]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  const nested = Number(model.limit?.context);
  if (Number.isFinite(nested) && nested > 0) return nested;
  return undefined;
}
