import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProviderConnections: vi.fn(),
  updateProviderConnection: vi.fn(),
  getSettings: vi.fn(),
  validateApiKey: vi.fn(),
  getProxyPools: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: mocks.getProviderConnections,
  updateProviderConnection: mocks.updateProviderConnection,
  getSettings: mocks.getSettings,
  validateApiKey: mocks.validateApiKey,
  getProxyPools: mocks.getProxyPools,
}));

vi.mock("@/lib/network/connectionProxy", () => ({
  resolveConnectionProxyConfig: vi.fn(async () => ({})),
  pickProxyPoolId: vi.fn(() => null),
}));

vi.mock("@/shared/constants/providers.js", () => ({
  resolveProviderId: (provider) => provider,
  FREE_PROVIDERS: {},
}));

vi.mock("@/sse/services/antigravityQuota.js", () => ({
  getAntigravityQuotaCache: () => null,
  getAntigravityModelQuota: () => null,
}));

vi.mock("@/sse/utils/logger.js", () => ({
  info: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  request: vi.fn(),
  maskKey: vi.fn((v) => v),
}));

import { checkFallbackError, getFreeTierLimitRetryMs, isAutoDisabled, orderByDemotion, buildAutoDisableUpdate, buildDemotionUpdate } from "open-sse/services/accountFallback.js";
import { markAccountUnavailable, clearAccountError, getProviderCredentials, resolveAutoRecoveryDays } from "@/sse/services/auth.js";

const DAY = 24 * 60 * 60 * 1000;

function conn(overrides = {}) {
  return {
    id: "acc-1",
    provider: "anthropic",
    authType: "apikey",
    apiKey: "sk-test",
    isActive: true,
    priority: 1,
    ...overrides,
  };
}

describe("account health classification", () => {
  it.each([
    [429, "rate limited", "demote", undefined],
    [429, "too many requests", "demote", undefined],
    [402, "payment required", "disable", "billing"],
    [401, "invalid api key", "disable", "key revoked"],
    [400, "insufficient_quota", "disable", "quota"],
    [403, "account suspended", "disable", "blocked"],
    [403, "region not allowed", undefined, undefined],
    [503, "service unavailable", undefined, undefined],
  ])("%s %s -> %s", (status, text, severity, reason) => {
    const result = checkFallbackError(status, text, 0, "anthropic");
    expect(result.severity).toBe(severity);
    expect(result.disableReason).toBe(reason);
  });

  it("never disables on a 5xx", () => {
    for (const status of [500, 502, 503, 504]) {
      expect(checkFallbackError(status, "upstream exploded", 0, "anthropic").severity).not.toBe("disable");
    }
  });

  it("keeps Token Harbor free-tier throttles as cooldowns, not demotion", () => {
    const throttle = checkFallbackError(
      429,
      JSON.stringify({
        error: {
          message: "You're sending free-model requests too fast (max 5/min). Retry in 20s.",
          type: "free_tier_limit_reached",
          code: "free_tier_limit_reached",
        },
      }),
      1,
      "tokenharbor",
    );
    expect(throttle).toMatchObject({ shouldFallback: true, cooldownMs: 60000 });
    expect(throttle.severity).toBeUndefined();

    const unavailable = checkFallbackError(
      429,
      "Free allowance isn't available for this account at the moment.",
      1,
      "tokenharbor",
    );
    expect(unavailable).toMatchObject({ shouldFallback: true });
    expect(unavailable.severity).toBeUndefined();

    expect(getFreeTierLimitRetryMs(
      "You're sending free-model requests too fast (max 5/min). Retry in 27s.",
    )).toBe(27000);
  });
});

describe("demotion order", () => {
  it("moves a demoted account to the back and keeps the rest in order", () => {
    const a = conn({ id: "A" });
    const b = conn({ id: "B" });
    const c = conn({ id: "C" });

    const afterA = orderByDemotion([a, { ...b }, { ...c }].map((x, i) => (i === 0 ? { ...x, demotedAt: new Date().toISOString() } : x)));
    expect(afterA.map((x) => x.id)).toEqual(["B", "C", "A"]);

    // A second account is demoted later: the oldest demotion stays first among demoted.
    const afterB = orderByDemotion([
      { ...a, demotedAt: "2026-01-01T00:00:00.000Z" },
      { ...b, demotedAt: "2026-01-02T00:00:00.000Z" },
      { ...c },
    ]);
    expect(afterB.map((x) => x.id)).toEqual(["C", "A", "B"]);
  });
});

describe("auto-disable", () => {
  it("expires by arithmetic, with no job", () => {
    const state = buildAutoDisableUpdate({ code: 429, reason: "rate-limit x2", days: 30, now: Date.parse("2026-01-01T00:00:00.000Z") });
    expect(isAutoDisabled({ ...conn(), ...state }, Date.parse("2026-01-15T00:00:00.000Z"))).toBe(true);
    expect(isAutoDisabled({ ...conn(), ...state }, Date.parse("2026-02-15T00:00:00.000Z"))).toBe(false);
  });

  it("stays off forever when recovery is manual", () => {
    const state = buildAutoDisableUpdate({ code: 402, reason: "billing", days: 0 });
    expect(state.autoDisabled.until).toBeNull();
    expect(isAutoDisabled({ ...conn(), ...state })).toBe(true);
  });

  it("reads the per-provider window, defaulting to 30 days", () => {
    expect(resolveAutoRecoveryDays({}, "anthropic")).toBe(30);
    expect(resolveAutoRecoveryDays({ providerStrategies: { anthropic: { autoRecoveryDays: 7 } } }, "anthropic")).toBe(7);
    expect(resolveAutoRecoveryDays({ providerStrategies: { anthropic: { autoRecoveryDays: null } } }, "anthropic")).toBe(0);
    // Out of range is not silently honoured as something else.
    expect(resolveAutoRecoveryDays({ providerStrategies: { anthropic: { autoRecoveryDays: 90 } } }, "anthropic")).toBe(30);
  });
});

describe("markAccountUnavailable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSettings.mockResolvedValue({});
    mocks.updateProviderConnection.mockImplementation(async (id, data) => ({ ...conn({ id }), ...data }));
  });

  it("demotes on the first 429 and keeps the cooldown lock", async () => {
    mocks.getProviderConnections.mockResolvedValue([conn()]);

    await markAccountUnavailable("acc-1", 429, "rate limited", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.demotedAt).toBeTruthy();
    expect(update.rateLimitHits).toBe(1);
    expect(update.autoDisabled).toBeUndefined();
    expect(update["modelLock_claude-sonnet"]).toBeTruthy();
  });

  it("disables on the second 429, once the lock has expired", async () => {
    mocks.getProviderConnections.mockResolvedValue([
      conn({ rateLimitHits: 1, demotedAt: "2026-01-01T00:00:00.000Z", "modelLock_claude-sonnet": "2026-01-01T00:00:00.000Z" }),
    ]);

    await markAccountUnavailable("acc-1", 429, "rate limited", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.autoDisabled).toMatchObject({ reason: "rate-limit x2" });
    expect(new Date(update.autoDisabled.until).getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("ignores a second 429 that arrives while the first lock is still active", async () => {
    // Two requests that both picked this account before the first 429 wrote the lock:
    // one episode, not proof the quota is gone.
    mocks.getProviderConnections.mockResolvedValue([
      conn({ rateLimitHits: 1, "modelLock_claude-sonnet": new Date(Date.now() + 60_000).toISOString() }),
    ]);

    await markAccountUnavailable("acc-1", 429, "rate limited", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.autoDisabled).toBeUndefined();
  });

  it("honours the kill switch for 429 disables", async () => {
    mocks.getSettings.mockResolvedValue({ autoDisableOnRateLimit: false });
    mocks.getProviderConnections.mockResolvedValue([conn({ rateLimitHits: 1 })]);

    await markAccountUnavailable("acc-1", 429, "rate limited", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.autoDisabled).toBeUndefined();
  });

  it("does not demote or disable on Token Harbor max 5/min free-route throttle", async () => {
    mocks.getProviderConnections.mockResolvedValue([
      conn({
        id: "acc-th",
        provider: "tokenharbor",
        rateLimitHits: 1,
        demotedAt: "2026-01-01T00:00:00.000Z",
        "modelLock_deepseek-v4.1-flash:free": "2026-01-01T00:00:00.000Z",
      }),
    ]);

    await markAccountUnavailable(
      "acc-th",
      429,
      JSON.stringify({
        error: {
          message: "You're sending free-model requests too fast (max 5/min). Retry in 20s.",
          type: "free_tier_limit_reached",
          code: "free_tier_limit_reached",
        },
      }),
      "tokenharbor",
      "deepseek-v4.1-flash:free",
    );

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.autoDisabled).toBeUndefined();
    expect(update.demotedAt).toBeUndefined();
    expect(update.rateLimitHits).toBeUndefined();
    expect(update["modelLock_deepseek-v4.1-flash:free"]).toBeTruthy();
    expect(update.testStatus).toBeUndefined();
  });

  it("disables immediately for a dead key, kill switch or not", async () => {
    mocks.getSettings.mockResolvedValue({ autoDisableOnRateLimit: false });
    mocks.getProviderConnections.mockResolvedValue([conn()]);

    await markAccountUnavailable("acc-1", 401, "invalid api key", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.autoDisabled).toMatchObject({ reason: "key revoked", code: 401 });
  });

  it("does not repaint the account for a model-scoped failure", async () => {
    // The gemini 404 that produced 9 of the stale flags on the preview DB: one embedding
    // model is missing, the account still serves every chat model.
    mocks.getProviderConnections.mockResolvedValue([conn({ provider: "gemini" })]);

    await markAccountUnavailable(
      "acc-1", 404,
      "[404]: models/text-embedding-004 is not found for API version v1beta",
      "gemini", "text-embedding-004",
    );

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update["modelLock_text-embedding-004"]).toBeTruthy();
    expect(update.lastError).toContain("text-embedding-004");
    expect(update).not.toHaveProperty("testStatus");
  });

  it("repaints the account when the outcome is account-wide", async () => {
    mocks.getProviderConnections.mockResolvedValue([
      conn({ rateLimitHits: 1, demotedAt: "2026-01-01T00:00:00.000Z", "modelLock_claude-sonnet": "2026-01-01T00:00:00.000Z" }),
    ]);

    await markAccountUnavailable("acc-1", 429, "rate limited", "anthropic", "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.testStatus).toBe("unavailable");
  });

  it("clears demotion on success", async () => {
    const demoted = conn({ demotedAt: "2026-01-01T00:00:00.000Z", rateLimitHits: 2, testStatus: "unavailable" });
    await clearAccountError("acc-1", { _connection: demoted }, "claude-sonnet");

    const [, update] = mocks.updateProviderConnection.mock.calls[0];
    expect(update.demotedAt).toBeNull();
    expect(update.rateLimitHits).toBe(0);
  });
});

describe("selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSettings.mockResolvedValue({});
    mocks.updateProviderConnection.mockImplementation(async (id, data) => ({ ...conn({ id }), ...data }));
  });

  it("skips auto-disabled accounts and sinks demoted ones", async () => {
    mocks.getProviderConnections.mockResolvedValue([
      conn({ id: "dead", autoDisabled: buildAutoDisableUpdate({ code: 401, reason: "key revoked", days: 30 }).autoDisabled }),
      conn({ id: "demoted", demotedAt: "2026-01-01T00:00:00.000Z" }),
      conn({ id: "healthy", priority: 3 }),
    ]);

    const picked = await getProviderCredentials("anthropic", null, "claude-sonnet");
    expect(picked.connectionId).toBe("healthy");
  });

  it("returns the only healthy account even when everything else is demoted", async () => {
    mocks.getProviderConnections.mockResolvedValue([
      conn({ id: "first", demotedAt: "2026-01-01T00:00:00.000Z" }),
      conn({ id: "second", demotedAt: "2026-01-02T00:00:00.000Z" }),
    ]);

    const picked = await getProviderCredentials("anthropic", null, "claude-sonnet");
    expect(picked.connectionId).toBe("first");
  });
});