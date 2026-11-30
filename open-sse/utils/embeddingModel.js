/**
 * NVIDIA's asymmetric embedding models must be addressed with the vendor prefix.
 * The model parser splits at the first slash, so `nvidia/nemotron-3-embed-1b`
 * arrives at the embeddings core as `nemotron-3-embed-1b`; sending that upstream
 * answers 404 "page not found". Re-qualify the id for the request body only —
 * the URL comes from the adapter and does not depend on it.
 */
export function qualifyEmbeddingModel(provider, model) {
  return provider === "nvidia" && typeof model === "string" && !model.includes("/")
    ? `nvidia/${model}`
    : model;
}
