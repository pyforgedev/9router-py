/**
 * Per-request usage context.
 *
 * Two numbers the home dashboard wants cannot be recovered after the fact: which combo alias a
 * request came through, and how long the attempt took. Both are known only while the request is
 * in flight, and threading two extra parameters through every handler signature would touch a
 * dozen call sites. An AsyncLocalStorage keeps them attached to the async call chain instead:
 * the combo loop sets the alias and member index, the single-model handler sets a start time, and
 * the usage tracker reads them when it writes the row.
 */

import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage();

/** Merge `patch` into the current context for the duration of `fn`. */
export function runWithUsageContext(patch, fn) {
  const merged = { ...(storage.getStore() || {}), ...patch };
  return storage.run(merged, fn);
}

export function getUsageContext() {
  return storage.getStore() || {};
}

/** Metadata for the usage row: only the keys that are actually known. */
export function usageMetaFromContext() {
  const ctx = getUsageContext();
  const meta = {};
  if (ctx.combo) meta.combo = ctx.combo;
  if (ctx.requestedModel) meta.requestedModel = ctx.requestedModel;
  if (typeof ctx.memberIndex === "number") meta.memberIndex = ctx.memberIndex;
  if (ctx.startedAt) {
    const elapsed = Date.now() - ctx.startedAt;
    if (elapsed > 0) meta.latencyMs = elapsed;
  }
  return meta;
}