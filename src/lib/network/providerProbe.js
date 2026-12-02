/**
 * URL resolution and probes for compatible providers (openai-compatible / anthropic-compatible).
 *
 * A compatible provider stores one `baseUrl` on its node, and that URL is the *chat* base: the
 * executor appends "/chat/completions" (or "/responses"), so it already carries the version prefix.
 * The account test used to derive a second URL from the same string by appending "/models", which
 * assumes the model list sits under the same prefix as chat. It does not for every provider:
 * CantrustAI serves chat at /v1/chat/completions and its list at /api/v1/models.
 *
 * `modelsPath` on the node overrides the list path; `testMode` chooses the probe. Everything here is
 * pure except `runProbe`, which takes the fetch implementation so tests run without network.
 */

const TRAILING_SLASHES = /\/+$/;

const stripTrailing = (url) => String(url || "").trim().replace(TRAILING_SLASHES, "");

export function resolveProbeUrls({ baseUrl, modelsPath, type, apiType } = {}) {
  const base = stripTrailing(baseUrl);
  if (!base) return { modelsUrl: null, chatUrl: null, error: "Missing base URL" };

  let origin = null;
  try {
    origin = new URL(base).origin;
  } catch {
    // Relative or malformed base URL: fall back to the historical behaviour instead of guessing.
    origin = null;
  }

  const path = String(modelsPath || "").trim();
  let modelsUrl;
  if (/^https?:\/\//i.test(path)) {
    modelsUrl = path;
  } else if (path) {
    modelsUrl = origin ? `${origin}${path.startsWith("/") ? "" : "/"}${path}` : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
  } else {
    modelsUrl = `${base}/models`;
  }

  let chatUrl;
  if (type === "anthropic-compatible") {
    const withoutMessages = base.endsWith("/messages") ? base.slice(0, -"/messages".length) : base;
    chatUrl = `${withoutMessages}/messages`;
  } else if (apiType === "responses") {
    chatUrl = `${base}/responses`;
  } else {
    chatUrl = `${base}/chat/completions`;
  }

  return { modelsUrl, chatUrl, error: null };
}

/** A chat probe has to name a model; the models probe does not. */
export function pickTestModel({ testModel, modelId, defaultModel, models } = {}) {
  for (const candidate of [testModel, modelId, defaultModel]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  const first = Array.isArray(models) ? models.find((m) => m && (m.id || m.name)) : null;
  return first ? String(first.id || first.name) : null;
}

const CHAT_ACCEPTED = new Set([400, 422, 429]);

const withTimeout = (fetchImpl, timeoutMs) => async (url, options = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

function modelsHeaders(family, apiKey) {
  if (family === "anthropic-compatible") {
    return { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" };
  }
  return { Authorization: `Bearer ${apiKey}` };
}

function chatRequest(family, apiType, model, apiKey, stream) {
  if (family === "anthropic-compatible") {
    return {
      method: "POST",
      headers: modelsHeaders(family, apiKey),
      body: JSON.stringify({
        model,
        max_tokens: 1,
        stream: Boolean(stream),
        messages: [{ role: "user", content: "ping" }],
      }),
    };
  }
  // Responses API rejects `messages`/`max_tokens`, so the probe body follows its shape.
  if (apiType === "responses") {
    return {
      method: "POST",
      headers: { ...modelsHeaders(family, apiKey), "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: "ping", max_output_tokens: 16, stream: Boolean(stream) }),
    };
  }
  return {
    method: "POST",
    headers: { ...modelsHeaders(family, apiKey), "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 1,
      stream: Boolean(stream),
      messages: [{ role: "user", content: "ping" }],
    }),
  };
}

async function probeModels({ modelsUrl, family, apiKey, fetchImpl, timeoutMs }) {
  const res = await withTimeout(fetchImpl, timeoutMs)(modelsUrl, { headers: modelsHeaders(family, apiKey) });
  if (res.ok) return { valid: true, error: null, probe: "models", status: res.status };
  if (res.status === 401 || res.status === 403) {
    return { valid: false, error: "Invalid API key", probe: "models", status: res.status };
  }
  // 404/405/501 mean the path is not the model list; another probe may still prove the key.
  return {
    valid: false,
    error: `Model list unavailable (HTTP ${res.status})`,
    probe: "models",
    status: res.status,
    retryChat: true,
  };
}

async function probeChat({ chatUrl, family, apiType, apiKey, model, fetchImpl, timeoutMs }) {
  if (!model) {
    return { valid: false, error: "No model id available for a chat test", probe: "chat", status: null };
  }
  const res = await withTimeout(fetchImpl, timeoutMs)(
    chatUrl,
    chatRequest(family, apiType, model, apiKey, false),
  );
  if (res.ok || CHAT_ACCEPTED.has(res.status)) {
    return { valid: true, error: null, probe: "chat", status: res.status };
  }
  if (res.status === 401 || res.status === 403) {
    return { valid: false, error: "Invalid API key", probe: "chat", status: res.status };
  }
  // 402 means the key was accepted and the account is out of credit: a different problem, and the
  // message should say so instead of "chat test failed".
  if (res.status === 402) {
    return { valid: false, error: "Account has no credit (HTTP 402)", probe: "chat", status: res.status };
  }
  return { valid: false, error: `Chat test failed (HTTP ${res.status})`, probe: "chat", status: res.status };
}

/**
 * Run the probe the node asks for. `auto` tries the model list first and only reaches chat when the
 * list path is missing and a model id is known — the chat probe bills one token, so it is not the
 * default path.
 */
export async function runProbe({
  mode = "auto",
  urls,
  apiKey,
  family = "openai-compatible",
  apiType = "chat",
  model = null,
  fetchImpl = fetch,
  timeoutMs = 15000,
} = {}) {
  if (urls?.error || !urls?.chatUrl) return { valid: false, error: urls?.error || "Missing base URL", probe: null };
  try {
    if (mode === "chat") {
      return await probeChat({ ...urls, family, apiType, apiKey, model, fetchImpl, timeoutMs });
    }
    if (mode === "models") {
      return await probeModels({ ...urls, family, apiKey, fetchImpl, timeoutMs });
    }
    const fromModels = await probeModels({ ...urls, family, apiKey, fetchImpl, timeoutMs });
    if (fromModels.valid || !fromModels.retryChat) return fromModels;
    const fromChat = await probeChat({ ...urls, family, apiType, apiKey, model, fetchImpl, timeoutMs });
    return fromChat.valid ? { ...fromChat, fallback: true } : { ...fromChat, modelsStatus: fromModels.status };
  } catch (err) {
    const message = err?.name === "AbortError" ? "Test timed out" : err?.message || "Test failed";
    return { valid: false, error: message, probe: null };
  }
}