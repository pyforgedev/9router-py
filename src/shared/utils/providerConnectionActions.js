const HEALTH_RESET = {
  autoDisabled: null,
  demotedAt: null,
  rateLimitHits: 0,
  lastRateLimitAt: null,
  testStatus: "active",
  lastError: null,
  errorCode: null,
  lastErrorAt: null,
  backoffLevel: 0,
};

export function getProviderConnectionActionPatch(action) {
  if (action === "enable") return { ...HEALTH_RESET, isActive: true };
  if (action === "disable") return { isActive: false };
  if (action === "clear") return { ...HEALTH_RESET };
  return null;
}
