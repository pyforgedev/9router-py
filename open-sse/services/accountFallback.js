import { ERROR_RULES, BACKOFF_CONFIG, TRANSIENT_COOLDOWN_MS } from "../config/errorConfig.js";

/**
 * Calculate exponential backoff cooldown for rate limits (429)
 * Level 1: 1s, Level 2: 2s, Level 3: 4s... → max 4 min
 * @param {number} backoffLevel - Current backoff level
 * @returns {number} Cooldown in milliseconds
 */
export function getQuotaCooldown(backoffLevel = 0) {
  const level = Math.max(0, backoffLevel - 1);
  const cooldown = BACKOFF_CONFIG.base * Math.pow(2, level);
  return Math.min(cooldown, BACKOFF_CONFIG.max);
}

/**
 * Token Harbor's free-route throttle ("max 5/min") carries its retry window in
 * the error body. It is a short per-model cooldown, not account exhaustion:
 * parse the hint so a 429 does not increment rateLimitHits or auto-disable.
 */
export function getFreeTierLimitRetryMs(errorText) {
  const text = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText))
    : "";
  if (!/free_tier_limit_reached|free-model requests too fast|max\s+5\s*\/\s*min/i.test(text)) {
    return 0;
  }
  const match =
    text.match(/retry(?:\s+again)?\s+in\s+(\d+)\s*s/i) ||
    text.match(/"retry_after"\s*:\s*(\d+)/i);
  const seconds = match ? Number(match[1]) : 0;
  return seconds > 0
    ? Math.min(seconds * 1000, 5 * 60_000)
    : 60_000;
}

/**
 * Check if error should trigger account fallback (switch to next account)
 * Config-driven: matches ERROR_RULES top-to-bottom (text rules first, then status)
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message text
 * @param {number} backoffLevel - Current backoff level for exponential backoff
 * @returns {{ shouldFallback: boolean, cooldownMs: number, newBackoffLevel?: number, requestScoped?: boolean }}
 *
 * `shouldFallback` answers "is the CREDENTIAL at fault?" (account rotation).
 * `requestScoped` answers "is the REQUEST itself what this member rejected?"
 * (combo rotation). They are different questions: a context overflow or a
 * validation 400 means the credential is healthy but this member cannot serve
 * this request, so combo rotation must still try the next member.
 */
// `severity` is an escalation marker, not a label: it only appears when the error
// asks for more than the usual cooldown (demote / disable). Absence means cooldown,
// which keeps every pre-existing caller and exact-shape test unchanged.
function withSeverity(result, rule) {
  if (rule.severity && rule.severity !== "cooldown") {
    result.severity = rule.severity;
    if (rule.disableReason) result.disableReason = rule.disableReason;
  }
  return result;
}

export function checkFallbackError(status, errorText, backoffLevel = 0, provider = null) {
  const lowerError = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText)).toLowerCase()
    : "";

  for (const rule of ERROR_RULES) {
    if (rule.provider && rule.provider !== provider) continue;
    // Text-based rule: match substring in error message
    if (rule.text && lowerError && lowerError.includes(rule.text)) {
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return withSeverity({ shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel }, rule);
      }
      return withSeverity({
        shouldFallback: true,
        cooldownMs: rule.cooldownMs,
        modelScoped: Boolean(rule.modelScoped),
      }, rule);
    }

    // Status-based rule: match HTTP status code
    if (rule.status && rule.status === status) {
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return withSeverity({ shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel }, rule);
      }
      return withSeverity({ shouldFallback: true, cooldownMs: rule.cooldownMs }, rule);
    }
  }

  // Request-scoped client errors that matched no rule above: a 400 caused by the
  // request itself (context overflow, malformed body, unsupported parameter) says
  // nothing about the credential, so cooling the account down only removes a
  // healthy connection from rotation. With a single connection it is worse: every
  // later request in the window fails with a copy of this very error
  // ("all 1 accounts locked for <model> | lastError=[400]: ..."), which hides the
  // real cause from the caller and makes unrelated sessions look like they hit the
  // same limit. Hand the upstream error back for this request instead.
  // Account-scoped statuses keep their rules above (401/402/403/404/429), and the
  // text rules still win for rate-limit / quota / capacity wording.
  if (status >= 400 && status < 500 && status !== 401 && status !== 402 && status !== 403 && status !== 429) {
    return { shouldFallback: false, cooldownMs: 0, requestScoped: true };
  }

  // Default: transient cooldown for any unmatched error
  // Anything unmatched is treated as transient: cool the account down, never disable
  // it. A 5xx outage must not remove a healthy credential from rotation.
  return { shouldFallback: true, cooldownMs: TRANSIENT_COOLDOWN_MS };
}

/**
 * Check if account is currently unavailable (cooldown not expired)
 */
export function isAccountUnavailable(unavailableUntil) {
  if (!unavailableUntil) return false;
  return new Date(unavailableUntil).getTime() > Date.now();
}

/**
 * Calculate unavailable until timestamp
 */
export function getUnavailableUntil(cooldownMs) {
  return new Date(Date.now() + cooldownMs).toISOString();
}

/**
 * Get the earliest rateLimitedUntil from a list of accounts
 * @param {Array} accounts - Array of account objects with rateLimitedUntil
 * @returns {string|null} Earliest rateLimitedUntil ISO string, or null
 */
export function getEarliestRateLimitedUntil(accounts) {
  let earliest = null;
  const now = Date.now();
  for (const acc of accounts) {
    if (!acc.rateLimitedUntil) continue;
    const until = new Date(acc.rateLimitedUntil).getTime();
    if (until <= now) continue;
    if (!earliest || until < earliest) earliest = until;
  }
  if (!earliest) return null;
  return new Date(earliest).toISOString();
}

/**
 * Format rateLimitedUntil to human-readable "reset after Xm Ys"
 * @param {string} rateLimitedUntil - ISO timestamp
 * @returns {string} e.g. "reset after 2m 30s"
 */
export function formatRetryAfter(rateLimitedUntil) {
  if (!rateLimitedUntil) return "";
  const diffMs = new Date(rateLimitedUntil).getTime() - Date.now();
  if (diffMs <= 0) return "reset after 0s";
  const totalSec = Math.ceil(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return `reset after ${parts.join(" ")}`;
}

/** Prefix for model lock flat fields on connection record */
export const MODEL_LOCK_PREFIX = "modelLock_";

/** Special key used when no model is known (account-level lock) */
export const MODEL_LOCK_ALL = `${MODEL_LOCK_PREFIX}__all`;

/** Build the flat field key for a model lock */
export function getModelLockKey(model) {
  return model ? `${MODEL_LOCK_PREFIX}${model}` : MODEL_LOCK_ALL;
}

/**
 * Check if a model lock on a connection is still active.
 * Reads flat field `modelLock_${model}` (or `modelLock___all` when model=null).
 */
export function isModelLockActive(connection, model) {
  const key = getModelLockKey(model);
  const expiry = connection[key] || connection[MODEL_LOCK_ALL];
  if (!expiry) return false;
  return new Date(expiry).getTime() > Date.now();
}

/**
 * Get earliest active model lock expiry across all modelLock_* fields.
 * Used for UI cooldown display.
 */
export function getEarliestModelLockUntil(connection) {
  if (!connection) return null;
  let earliest = null;
  const now = Date.now();
  for (const [key, val] of Object.entries(connection)) {
    if (!key.startsWith(MODEL_LOCK_PREFIX) || !val) continue;
    const t = new Date(val).getTime();
    if (t <= now) continue;
    if (!earliest || t < earliest) earliest = t;
  }
  return earliest ? new Date(earliest).toISOString() : null;
}

/**
 * Build update object to set a model lock on a connection.
 */
export function buildModelLockUpdate(model, cooldownMs) {
  const key = getModelLockKey(model);
  return { [key]: new Date(Date.now() + cooldownMs).toISOString() };
}

/**
 * Build update object to clear all model locks on a connection.
 */
export function buildClearModelLocksUpdate(connection) {
  const cleared = {};
  for (const key of Object.keys(connection)) {
    if (key.startsWith(MODEL_LOCK_PREFIX)) cleared[key] = null;
  }
  return cleared;
}

/**
 * Filter available accounts (not in cooldown)
 */
export function filterAvailableAccounts(accounts, excludeId = null) {
  const now = Date.now();
  return accounts.filter(acc => {
    if (excludeId && acc.id === excludeId) return false;
    if (acc.rateLimitedUntil) {
      const until = new Date(acc.rateLimitedUntil).getTime();
      if (until > now) return false;
    }
    return true;
  });
}

/**
 * Reset account state when request succeeds
 * Clears cooldown and resets backoff level to 0
 * @param {object} account - Account object
 * @returns {object} Updated account with reset state
 */
export function resetAccountState(account) {
  if (!account) return account;
  return {
    ...account,
    rateLimitedUntil: null,
    backoffLevel: 0,
    lastError: null,
    status: "active"
  };
}

/**
 * Apply error state to account
 * @param {object} account - Account object
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message
 * @returns {object} Updated account with error state
 */
export function applyErrorState(account, status, errorText) {
  if (!account) return account;

  const backoffLevel = account.backoffLevel || 0;
  const { cooldownMs, newBackoffLevel } = checkFallbackError(status, errorText, backoffLevel);

  return {
    ...account,
    rateLimitedUntil: cooldownMs > 0 ? getUnavailableUntil(cooldownMs) : null,
    backoffLevel: newBackoffLevel ?? backoffLevel,
    lastError: { status, message: errorText, timestamp: new Date().toISOString() },
    status: "error"
  };
}

/**
 * Demotion: the account keeps working (after the cooldown) but goes to the back of
 * the queue until it succeeds once. `rateLimitHits` counts 429s since the last
 * success, and it is what turns the second 429 into a disable.
 */
export function buildDemotionUpdate(now = Date.now(), previousHits = 0) {
  const at = new Date(now).toISOString();
  return { demotedAt: at, lastRateLimitAt: at, rateLimitHits: previousHits + 1 };
}

/**
 * Auto-disable: the account stops being a candidate without touching `isActive`,
 * which belongs to the owner. `until` is plain arithmetic — no job to bring it back.
 */
export function buildAutoDisableUpdate({ code = null, reason = "", days = 30, now = Date.now() } = {}) {
  return {
    autoDisabled: {
      at: new Date(now).toISOString(),
      code,
      reason,
      until: days > 0 ? new Date(now + days * 24 * 60 * 60 * 1000).toISOString() : null,
    },
  };
}

/** Is the connection currently auto-disabled (and not past its recovery time)? */
export function isAutoDisabled(connection, now = Date.now()) {
  const state = connection?.autoDisabled;
  if (!state) return false;
  if (!state.until) return true;
  return new Date(state.until).getTime() > now;
}

/**
 * Stable sort: accounts that were demoted keep their relative order but sink below
 * every account that was not. Half the point of demotion is that it survives the
 * 2-minute cooldown expiring, so this runs before the strategy picks a candidate.
 */
export function orderByDemotion(connections) {
  return [...connections].sort((a, b) => {
    const aAt = a.demotedAt ? new Date(a.demotedAt).getTime() : null;
    const bAt = b.demotedAt ? new Date(b.demotedAt).getTime() : null;
    if (aAt === null && bAt === null) return 0;
    if (aAt === null) return -1;
    if (bAt === null) return 1;
    return aAt - bAt;
  });
}
