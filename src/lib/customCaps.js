// Capability ticks saved on custom models, in a shape the request path can read
// synchronously.
//
// getCapabilitiesForModel is synchronous and runs per request, so its reader
// cannot await the DB: the index is built once at startup and rebuilt after
// every custom-model write. Without this, a ticked Vision/Audio only ever
// reached the dashboard badge — the combo capacity adapter still saw the
// catalog value and never picked the model.
import { getCustomModels, getProviderNodes } from "@/lib/localDb";
import { setUserCapsSource } from "open-sse/providers/capabilities.js";
import { buildCustomCapsIndex } from "@/lib/customCapsIndex.js";

let index = new Map(); // `${provider}|${model}` -> caps

export async function refreshCustomCaps() {
  const [customModels, nodes] = await Promise.all([getCustomModels(), getProviderNodes()]);
  index = buildCustomCapsIndex(customModels, nodes);
  return index.size;
}

export function getCustomCaps(provider, model) {
  if (!provider || !model) return null;
  return index.get(`${provider}|${model}`) || null;
}

export async function installCustomCapsSource() {
  await refreshCustomCaps();
  setUserCapsSource({ getCaps: getCustomCaps });
}
