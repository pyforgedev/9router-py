// OpenAI-compatible error types mapping (client-facing)
export const ERROR_TYPES = {
  400: { type: "invalid_request_error", code: "bad_request" },
  401: { type: "authentication_error", code: "invalid_api_key" },
  402: { type: "billing_error", code: "payment_required" },
  403: { type: "permission_error", code: "insufficient_quota" },
  404: { type: "invalid_request_error", code: "model_not_found" },
  406: { type: "invalid_request_error", code: "model_not_supported" },
  429: { type: "rate_limit_error", code: "rate_limit_exceeded" },
  500: { type: "server_error", code: "internal_server_error" },
  502: { type: "server_error", code: "bad_gateway" },
  503: { type: "server_error", code: "service_unavailable" },
  504: { type: "server_error", code: "gateway_timeout" }
};

// Default error messages per status code (client-facing)
export const DEFAULT_ERROR_MESSAGES = {
  400: "Bad request",
  401: "Invalid API key provided",
  402: "Payment required",
  403: "You exceeded your current quota",
  404: "Model not found",
  406: "Model not supported",
  429: "Rate limit exceeded",
  500: "Internal server error",
  502: "Bad gateway - upstream provider error",
  503: "Service temporarily unavailable",
  504: "Gateway timeout"
};

// Exponential backoff config for rate limits
export const BACKOFF_CONFIG = {
  base: 2000,
  max: 5 * 60 * 1000,
  maxLevel: 15
};

// Default cooldown for transient/unknown errors
export const TRANSIENT_COOLDOWN_MS = 30 * 1000;

// Hard cap for provider-reported rate limit cooldown (e.g. codex resets_at can be 5-6h)
export const MAX_RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;

// Cooldown durations (ms)
const COOLDOWN = {
  long: 2 * 60 * 1000,
  short: 5 * 1000,
};

/**
 * Unified error classification rules.
 * Checked top-to-bottom: text rules first (by order), then status rules.
 * Each rule: { text?, status?, cooldownMs?, backoff? }
 *   - text: substring match (case-insensitive) on error message
 *   - status: HTTP status code match
 *   - cooldownMs: fixed cooldown duration
 *   - backoff: true = use exponential backoff (rate limit)
 */
export const ERROR_RULES = [
  // --- Text-based rules (checked first, order = priority) ---
  { provider: "codex", text: "model is not supported when using codex with a chatgpt account", cooldownMs: MAX_RATE_LIMIT_COOLDOWN_MS },
  // Intl gateway blocks affect the account/IP, so let the connection back off.
  { provider: "codebuddy-intl", text: "request illegal", backoff: true },
  { provider: "codebuddy-intl", text: "conversation id missing", backoff: true },
  // NVIDIA NIM returns 400 with "degraded" when specific model cluster is unhealthy.
  // Lock only the degraded model (modelScoped: true) without locking the API key.
  { provider: "nvidia", text: "degraded", cooldownMs: 15 * 60 * 1000, modelScoped: true },
  { text: "no credentials",           cooldownMs: COOLDOWN.long },
  { text: "request not allowed",      cooldownMs: COOLDOWN.short },
  { text: "improperly formed request", cooldownMs: COOLDOWN.long },
  // --- Dead credential: the key will not start working again on its own ---
  // Text rules sit above the status rules so a 403 carrying "quota" or "suspended"
  // is read for what it says instead of falling into the generic 403 cooldown.
  { text: "insufficient_quota",       cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "quota" },
  { text: "quota exceeded",           cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "quota" },
  { text: "insufficient credit",      cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "billing" },
  { text: "credit balance is too low", cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "billing" },
  { text: "payment required",         cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "billing" },
  { text: "invalid api key",          cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "key revoked" },
  { text: "incorrect api key",        cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "key revoked" },
  { text: "api key revoked",          cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "key revoked" },
  { text: "key revoked",              cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "key revoked" },
  { text: "account has been disabled", cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "blocked" },
  { text: "account is disabled",      cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "blocked" },
  { text: "account suspended",        cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "blocked" },
  { text: "account banned",           cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "blocked" },
  { text: "account deactivated",      cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "blocked" },

  // --- Rate limits: the account is alive, its quota for now is not ---
  // demote: move the account to the back for good; a second 429 after it has been
  // rotated back up is proof the quota is gone, and that is where disable happens.
  // Token Harbor free-route limits are short per-minute/per-allowance throttles.
  // Keep them at a plain model cooldown: demoting twice would auto-disable a
  // healthy account for a transient 20-second free-tier burst.
  { text: "free_tier_limit_reached",  cooldownMs: 60 * 1000 },
  { text: "free-model requests too fast", cooldownMs: 60 * 1000 },
  { text: "free allowance isn't available", cooldownMs: MAX_RATE_LIMIT_COOLDOWN_MS },
  { text: "free allowance isn’t available", cooldownMs: MAX_RATE_LIMIT_COOLDOWN_MS },
  { text: "rate limit",               backoff: true, severity: "demote" },
  { text: "too many requests",        backoff: true, severity: "demote" },
  { text: "capacity",                 backoff: true, severity: "demote" },
  { text: "overloaded",               backoff: true, severity: "demote" },
  // Groq reports a per-minute token quota (TPM) as HTTP 413 with its own
  // `rate_limit_exceeded` code in the body; without these rules the 413 fell through to
  // the request-scoped branch (no model lock, no backoff) and the fallback retried the
  // same member first for the whole quota window. Provider classification wins.
  { text: "rate_limit_exceeded",      backoff: true, severity: "demote" },
  { text: "tokens per minute",        backoff: true, severity: "demote" },
  { text: "requests per minute",      backoff: true, severity: "demote" },
  // "quota exceeded" never matched "You exceeded your current quota", so a quota error
  // inside the all-accounts-locked 503 envelope only got the generic transient cooldown.
  { text: "exceeded your current quota", backoff: true, severity: "demote" },

  // --- Status-based rules (fallback when text doesn't match) ---
  { status: 401, cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "key revoked" },
  { status: 402, cooldownMs: COOLDOWN.long, severity: "disable", disableReason: "billing" },
  { status: 403, cooldownMs: COOLDOWN.long },
  { status: 404, cooldownMs: COOLDOWN.long },
  { status: 429, backoff: true, severity: "demote" },
];

// Backward compat: COOLDOWN_MS object (used by index.js re-export)
export const COOLDOWN_MS = {
  unauthorized: COOLDOWN.long,
  paymentRequired: COOLDOWN.long,
  notFound: COOLDOWN.long,
  transient: TRANSIENT_COOLDOWN_MS,
  requestNotAllowed: COOLDOWN.short,
};
