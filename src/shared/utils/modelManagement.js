export function applyDisabledModelChange(current, ids, disabled) {
  const next = new Set(Array.isArray(current) ? current : []);
  for (const id of ids || []) {
    if (disabled) next.add(id);
    else next.delete(id);
  }
  return [...next];
}
