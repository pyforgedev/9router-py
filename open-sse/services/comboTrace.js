// Last-attempt trace per combo, kept in memory on purpose.
//
// Without it, "the combo was slow" says nothing: the request may have been served
// by member #1 after 4s, or by member #3 after three failures. This records the
// attempts of the last few requests per combo so the dashboard can show
// "last: <model> · <n> try · <ms>" and the response can carry the same facts in
// headers.
//
// It dies with the process and is only valid because the SSE path and the dashboard
// API share one process (custom-server.js). If those are ever split, this has to
// move to storage — that is a real limitation, not a placeholder.

const MAX_REQUESTS = 10;
const MAX_COMBOS = 200;

// comboName -> array of { at, servedBy, totalMs, attempts: [{ model, ms, outcome }] }
const traces = new Map();

export function startComboTrace() {
  return { startedAt: Date.now(), attempts: [] };
}

export function recordAttempt(trace, model, outcome, startedAt) {
  if (!trace) return;
  trace.attempts.push({ model, ms: Date.now() - startedAt, outcome });
}

export function finishComboTrace(comboName, trace, servedBy = null) {
  if (!comboName || !trace) return null;
  const entry = {
    at: new Date().toISOString(),
    servedBy: servedBy || null,
    totalMs: Date.now() - trace.startedAt,
    attempts: trace.attempts.slice(-10),
  };
  const list = traces.get(comboName) || [];
  list.unshift(entry);
  if (list.length > MAX_REQUESTS) list.length = MAX_REQUESTS;
  traces.set(comboName, list);
  // Bounded map: a combo deleted from the DB must not keep its history forever.
  if (traces.size > MAX_COMBOS) {
    const oldest = traces.keys().next().value;
    if (oldest !== comboName) traces.delete(oldest);
  }
  return entry;
}

export function getComboTrace(comboName) {
  return traces.get(comboName) || [];
}

export function getAllComboTraces() {
  return Object.fromEntries(traces);
}

// Headers for the response: what the client actually got, and what it cost to get
// there. Prefixed so they cannot collide with provider headers.
export function traceHeaders(entry) {
  if (!entry) return {};
  const headers = {
    "x-9r-combo-attempts": String(entry.attempts.length),
    "x-9r-combo-ms": String(entry.totalMs),
  };
  if (entry.servedBy) headers["x-9r-combo-model"] = entry.servedBy;
  return headers;
}

// Add the trace headers to a response. Mutates in place when the headers are mutable
// (responses built with `new Response(...)`, which is every response the router
// produces) so callers keep the exact object they built; a fetch response has guard
// "response" and throws on set, so that case falls back to a copy. The body passes
// through untouched either way, so JSON and SSE both work.
export function withTraceHeaders(response, entry) {
  if (!response || !entry || !response.headers) return response;
  const headers = traceHeaders(entry);
  try {
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  } catch {
    const copy = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) copy.set(key, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: copy,
    });
  }
}