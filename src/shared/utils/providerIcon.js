// Provider icon paths under /public/providers.
// Alias related brands; session-cache 404s so one miss never spams again.

const ICON_ALIASES = {
  "perplexity-agent": "perplexity",
  "gitlab-duo": "gitlab",
  "vercel-ai-gateway": "vercel",
  "ollama-search": "ollama",
  // MiniMax Code rides the existing MiniMax brand mark
  "minimax-code": "minimax",
  "minimax-code-global": "minimax",
  // Zen is the same opencode.ai brand
  "opencode-zen": "opencode",
  // Web-cookie variants ride their brand's existing mark
  "deepseek-web": "deepseek",
  "muse-web": "muse",
  "gemini-web": "gemini",
  "chatgpt-web": "openai",
  "chatgpt": "openai",
};

// Runtime only — first 404 remembers id for the whole session
const failedIds = new Set();

// A custom node has no brand PNG: its id is `openai-compatible-chat-<uuid>` and friends, so the
// request always 404s and every picker falls back to initials. Point those ids at the generic icons
// the providers page already uses. Longest prefix first — `openai-compatible-` also matches the
// responses variant.
const COMPATIBLE_ICONS = [
  ["openai-compatible-responses-", "oai-r"],
  ["openai-compatible-", "oai-cc"],
  ["anthropic-compatible-", "anthropic-m"],
];

function normalizeId(providerId) {
  if (!providerId || typeof providerId !== "string") return "";
  return providerId.trim().toLowerCase();
}

function compatibleIcon(id) {
  const hit = COMPATIBLE_ICONS.find(([prefix]) => id.startsWith(prefix));
  return hit ? hit[1] : "";
}

/** Resolve icon file id (after alias). Empty if previously failed this session. */
export function resolveProviderIconId(providerId) {
  const id = normalizeId(providerId);
  if (!id) return "";
  const compatible = compatibleIcon(id);
  if (compatible) return compatible;
  if (failedIds.has(id)) return "";
  const aliased = ICON_ALIASES[id] || id;
  if (failedIds.has(aliased)) return "";
  return aliased;
}

/** `/providers/{id}.png` or null when previously failed. */
export function getProviderIconSrc(providerId) {
  const id = resolveProviderIconId(providerId);
  return id ? `/providers/${id}.png` : null;
}

/** Call from img onError so later mounts skip the request. */
export function markProviderIconMissing(providerId) {
  const id = normalizeId(providerId);
  if (id) failedIds.add(id);
  const aliased = ICON_ALIASES[id];
  if (aliased) failedIds.add(aliased);
}
