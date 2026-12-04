// Pure index builder for the capability ticks saved on custom models. Kept free
// of DB imports so it can be unit-tested without the sqlite driver.
export function buildCustomCapsIndex(customModels, nodes) {
  const byKey = new Map();
  // A combo member names the provider by its alias/prefix (`ciora/…`) while the
  // stored row is keyed by the node id (`openai-compatible-chat-<uuid>`), so the
  // caps are filed under every spelling the call path can arrive with: the stored
  // alias, the resolved node id, and that node's prefix.
  const aliasToId = new Map();
  const idToPrefix = new Map();
  for (const node of nodes || []) {
    if (!node?.id) continue;
    aliasToId.set(node.id, node.id);
    if (node.prefix) {
      aliasToId.set(node.prefix, node.id);
      idToPrefix.set(node.id, node.prefix);
    }
  }
  for (const model of customModels || []) {
    if (!model?.id || !model?.caps) continue;
    const nodeId = aliasToId.get(model.providerAlias) || model.providerAlias;
    const keys = new Set([model.providerAlias, nodeId]);
    const prefix = idToPrefix.get(nodeId);
    if (prefix) keys.add(prefix);
    for (const key of keys) byKey.set(`${key}|${model.id}`, model.caps);
  }
  return byKey;
}
