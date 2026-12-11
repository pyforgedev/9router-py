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

// The same providers spell the output cap several ways: OpenRouter nests it under
// `top_provider.max_completion_tokens`, most OpenAI-shaped catalogues send
// `max_output_tokens`, and the OpenAI wire name is `max_completion_tokens`. Reading only the
// capability table's value left a hand-added aggregator model advertised at the table's
// generic 64k while its own catalogue (or its vendor row) knew the real limit.
const MAX_OUTPUT_FIELDS = ["maxOutput", "max_output_tokens", "maxOutputTokens", "max_completion_tokens"];

/** Positive, finite output cap declared by *model*, else undefined. */
export function readModelMaxOutput(model) {
  if (!model || typeof model !== "object") return undefined;
  for (const field of MAX_OUTPUT_FIELDS) {
    const value = Number(model[field]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  for (const nested of [model.limit?.output, model.top_provider?.max_completion_tokens,
                        model.topProvider?.max_completion_tokens]) {
    const value = Number(nested);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}
