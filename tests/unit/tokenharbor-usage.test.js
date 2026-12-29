import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: vi.fn(),
}));

import { proxyAwareFetch } from "../../open-sse/utils/proxyFetch.js";
import { getUsageForProvider } from "../../open-sse/services/usage.js";
import {
  getTokenHarborUsage,
  resetTokenHarborUsageCacheForTests,
} from "../../open-sse/services/usage/tokenharbor.js";
import {
  USAGE_SUPPORTED_PROVIDERS,
  USAGE_APIKEY_PROVIDERS,
} from "../../src/shared/constants/providers.js";
import {
  parseQuotaData,
  getRemainingPercentage,
  prioritizeActiveConnections,
} from "../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils.js";

const USAGE_URL = "https://tokenharbor.ai/api/cli/free-tier";
const TTL_MS = 6 * 60_000;

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

// Shape documented at https://tokenharbor.ai/docs/api/allowance
const ALLOWANCE = {
  plan_name: null,
  on_plan: false,
  plan_used_pct: 0,
  plan_exhausted: false,
  used_pct: 37,
  exhausted: false,
  activated: true,
  models: ["deepseek-v4-flash", "mimo-v2.6-flash"],
  models_enabled: true,
  period_started_at: "2026-12-08T21:04:16.658858+00:00",
  reset_at: "2026-12-15T21:04:16.658858+00:00",
  period_ends_at: "2026-12-15T21:04:16.658858+00:00",
};

const NOTE =
  "Free allowance isn't available for this account at the moment. Paid models still work — add balance or get a Pass to continue.";

describe("tokenharbor registry usage flags", () => {
  it("is listed for the quota tracker and for plain apikey usage reads", () => {
    expect(USAGE_SUPPORTED_PROVIDERS).toContain("tokenharbor");
    expect(USAGE_APIKEY_PROVIDERS).toContain("tokenharbor");
  });
});

describe("getTokenHarborUsage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTokenHarborUsageCacheForTests();
  });

  it("GETs the allowance endpoint with a Bearer API key", async () => {
    proxyAwareFetch.mockResolvedValueOnce(jsonResponse(ALLOWANCE));

    const usage = await getUsageForProvider({
      provider: "tokenharbor",
      apiKey: "th_test_key",
    });

    expect(proxyAwareFetch.mock.calls[0][0]).toBe(USAGE_URL);
    expect(proxyAwareFetch.mock.calls[0][1].method).toBe("GET");
    expect(proxyAwareFetch.mock.calls[0][1].headers.Authorization).toBe("Bearer th_test_key");
    expect(usage.message).toBeUndefined();
  });

  it("maps an eligible free allowance to a 7d percent bar", async () => {
    proxyAwareFetch.mockResolvedValueOnce(jsonResponse(ALLOWANCE));

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_a" });

    expect(usage.plan).toBe("Token Harbor");
    expect(usage.quotas["Free allowance (7d)"]).toMatchObject({
      used: 37,
      total: 100,
      remainingPercentage: 63,
      resetAt: "2026-12-15T21:04:16.658Z",
    });
    // Only the Pass key exists when on_plan — no zero row for a Pass.
    expect(Object.keys(usage.quotas)).toEqual(["Free allowance (7d)"]);
    expect(usage.quotas["Free allowance (7d)"].remaining).toBeUndefined();
  });

  it("shows a spent free allowance as 0% even when the percentage lags the flag", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({ ...ALLOWANCE, used_pct: 91, exhausted: true }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_b" });

    expect(usage.quotas["Free allowance (7d)"]).toMatchObject({
      used: 100,
      total: 100,
      remainingPercentage: 0,
    });
  });

  it("adds the Pass bar when on_plan", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({
        ...ALLOWANCE,
        plan_name: "Office Pass",
        on_plan: true,
        plan_used_pct: 37,
        plan_exhausted: false,
        used_pct: 0,
      }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_c" });

    expect(usage.plan).toBe("Office Pass");
    expect(usage.quotas["Office Pass (7d)"]).toMatchObject({
      used: 37,
      total: 100,
      remainingPercentage: 63,
      resetAt: "2026-12-15T21:04:16.658Z",
    });
    expect(usage.quotas["Free allowance (7d)"]).toMatchObject({
      used: 0,
      remainingPercentage: 100,
    });
  });

  it("drops the free bar and shows the note when free_unavailable", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({
        ...ALLOWANCE,
        used_pct: 100,
        exhausted: true,
        free_unavailable: true,
        free_unavailable_note: NOTE,
      }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_d" });

    expect(usage.quotas["Free allowance (7d)"]).toBeUndefined();
    expect(usage.message).toBe(NOTE);
    // A Pass bar still renders beside the note.
    expect(usage.quotas).toEqual({});
  });

  it("keeps the Pass bar beside the free_unavailable note", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({
        ...ALLOWANCE,
        on_plan: true,
        plan_name: "Frontier Pass",
        plan_used_pct: 10,
        free_unavailable: true,
        free_unavailable_note: NOTE,
      }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_e" });

    expect(usage.quotas).toEqual({
      "Frontier Pass (7d)": expect.objectContaining({
        used: 10,
        remainingPercentage: 90,
      }),
    });
    expect(usage.message).toBe(NOTE);
  });

  it("explains when the 7-day window has not started yet", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({
        ...ALLOWANCE,
        used_pct: 0,
        activated: false,
        reset_at: null,
        period_started_at: null,
        period_ends_at: null,
      }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_f" });

    expect(usage.quotas["Free allowance (7d)"]).toMatchObject({
      used: 0,
      remainingPercentage: 100,
      resetAt: null,
    });
    expect(usage.message).toMatch(/window starts with the first request/i);
  });

  it("says so when free models are switched off for the account", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({ ...ALLOWANCE, models_enabled: false }),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_g" });

    expect(usage.message).toMatch(/free models are turned off/i);
    expect(usage.quotas["Free allowance (7d)"]).toBeDefined();
  });

  it("returns an auth message on 401", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({ error: "unauthorized" }, 401),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_h" });

    expect(usage.quotas).toBeUndefined();
    expect(usage.message).toMatch(/authentication failed/i);
  });

  it("passes through the 403 email verification message", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse(
        {
          error: "email_verification_required",
          message: "Verify your email address to use API keys.",
        },
        403,
      ),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_i" });

    expect(usage.message).toBe("Verify your email address to use API keys.");
  });

  it("passes through the 429 rate_limited message", async () => {
    const msg =
      "Too many allowance checks from this address. Once a minute is plenty; try again in 40 s.";
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({ error: "rate_limited", message: msg }, 429),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_j" });

    expect(usage.message).toBe(msg);
  });

  it("reports a 500 lookup_failed", async () => {
    proxyAwareFetch.mockResolvedValueOnce(
      jsonResponse({ error: "lookup_failed" }, 500),
    );

    const usage = await getUsageForProvider({ provider: "tokenharbor", apiKey: "th_k" });

    expect(usage.message).toMatch(/Token Harbor allowance API error \(500\)/);
  });

  it("returns a soft message without an API key", async () => {
    const usage = await getUsageForProvider({ provider: "tokenharbor" });
    expect(proxyAwareFetch).not.toHaveBeenCalled();
    expect(usage.message).toMatch(/API key not available/i);
  });
});

describe("tokenharbor allowance cache and pacing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetTokenHarborUsageCacheForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("serves the cached allowance inside the TTL without a second request", async () => {
    proxyAwareFetch.mockResolvedValue(jsonResponse(ALLOWANCE));

    const first = await getTokenHarborUsage("th_cache_key");
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    const second = await getTokenHarborUsage("th_cache_key");
    expect(second).toEqual(first);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);
  });

  it("refreshes inline after the TTL when the budget has a slot", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(jsonResponse(ALLOWANCE))
      .mockResolvedValueOnce(jsonResponse({ ...ALLOWANCE, used_pct: 80 }));

    const first = await getTokenHarborUsage("th_swr_key");
    expect(first.quotas["Free allowance (7d)"].used).toBe(37);

    vi.advanceTimersByTime(TTL_MS + 1000);

    const fresh = await getTokenHarborUsage("th_swr_key");
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
    expect(fresh.quotas["Free allowance (7d)"].used).toBe(80);
  });

  it("serves the stale value while the budget is spent and queues the refresh", async () => {
    proxyAwareFetch.mockImplementation(async () => jsonResponse(ALLOWANCE));

    await getTokenHarborUsage("th_stale_key");
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TTL_MS + 1000);
    const fillers = Array.from({ length: 6 }, (_, i) =>
      getTokenHarborUsage(`th_fill_${i}`),
    );
    await vi.advanceTimersByTimeAsync(10);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(7);

    // Budget spent: the stale answer is returned and the refresh queues.
    const stale = await getTokenHarborUsage("th_stale_key");
    expect(stale.quotas["Free allowance (7d)"].used).toBe(37);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(7);

    await vi.advanceTimersByTimeAsync(60_100);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(8);

    await Promise.all(fillers);
    const fresh = await getTokenHarborUsage("th_stale_key");
    expect(fresh.quotas["Free allowance (7d)"]).toBeDefined();
  });

  it("spaces distinct accounts through the 6-per-minute address budget", async () => {
    proxyAwareFetch.mockImplementation(async () => jsonResponse(ALLOWANCE));

    const firstSix = Array.from({ length: 6 }, (_, i) =>
      getTokenHarborUsage(`th_pace_${i}`),
    );
    await vi.advanceTimersByTimeAsync(10);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(6);
    const results = await Promise.all(firstSix);
    expect(results.every((r) => r.quotas)).toBe(true);

    const queued = await getTokenHarborUsage("th_pace_6");
    expect(queued.message).toMatch(/queued/i);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(6);

    await vi.advanceTimersByTimeAsync(60_100);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(7);

    const filled = await getTokenHarborUsage("th_pace_6");
    expect(filled.quotas["Free allowance (7d)"]).toBeDefined();
  });

  it("pauses the queue for the retry window named by a 429", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: "rate_limited",
            message:
              "Too many allowance checks from this address. Once a minute is plenty; try again in 40 s.",
          },
          429,
        ),
      )
      .mockResolvedValueOnce(jsonResponse(ALLOWANCE));

    const limited = await getTokenHarborUsage("th_limited");
    expect(limited.message).toMatch(/try again in 40 s/);

    const queued = await getTokenHarborUsage("th_after_limit");
    expect(queued.message).toMatch(/queued/i);
    await vi.advanceTimersByTimeAsync(10);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(40_000);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);

    const result = await getTokenHarborUsage("th_after_limit");
    expect(result.quotas["Free allowance (7d)"]).toBeDefined();
  });

  it("honours Retry-After header when the 429 body has no retry hint", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(
        jsonResponse(
          { error: "rate_limited", message: "Too many allowance checks from this address." },
          429,
          { "Retry-After": "90" },
        ),
      )
      .mockResolvedValueOnce(jsonResponse(ALLOWANCE));

    const limited = await getTokenHarborUsage("th_header_limited");
    expect(limited.message).toMatch(/Too many allowance checks/);

    const queued = await getTokenHarborUsage("th_header_after_limit");
    expect(queued.message).toMatch(/queued/i);
    await vi.advanceTimersByTimeAsync(60_100);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
  });

  it("keeps a disabled account's allowance cached for one day", async () => {
    proxyAwareFetch.mockResolvedValue(jsonResponse(ALLOWANCE));

    const first = await getTokenHarborUsage("th_disabled", null, { isActive: false });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TTL_MS + 1000);
    const second = await getTokenHarborUsage("th_disabled", null, { isActive: false });
    expect(second).toEqual(first);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(24 * 60 * 60_000);
    await getTokenHarborUsage("th_disabled", null, { isActive: false });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
  });

  it("caches a disabled account's error for one day unless forced", async () => {
    proxyAwareFetch.mockResolvedValue(jsonResponse({ error: "unauthorized" }, 401));

    const first = await getTokenHarborUsage("th_disabled_error", null, { isActive: false });
    expect(first.message).toMatch(/authentication failed/i);

    vi.advanceTimersByTime(TTL_MS + 1000);
    await getTokenHarborUsage("th_disabled_error", null, { isActive: false });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    await getTokenHarborUsage("th_disabled_error", null, { isActive: false, force: true });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
  });

  it("refreshes a disabled account's cache on manual force", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(jsonResponse(ALLOWANCE))
      .mockResolvedValueOnce(jsonResponse({ ...ALLOWANCE, used_pct: 80 }));

    const first = await getTokenHarborUsage("th_disabled_manual", null, { isActive: false });
    expect(first.quotas["Free allowance (7d)"].used).toBe(37);

    vi.advanceTimersByTime(TTL_MS + 1000);
    const cached = await getTokenHarborUsage("th_disabled_manual", null, { isActive: false });
    expect(cached.quotas["Free allowance (7d)"].used).toBe(37);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);

    const forced = await getTokenHarborUsage("th_disabled_manual", null, {
      isActive: false,
      force: true,
    });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
    expect(forced.quotas["Free allowance (7d)"].used).toBe(80);
  });

  it("passes the connection's isActive flag through getUsageForProvider", async () => {
    proxyAwareFetch.mockResolvedValue(jsonResponse(ALLOWANCE));

    await getUsageForProvider({
      provider: "tokenharbor",
      apiKey: "th_disabled_conn",
      isActive: false,
    });
    vi.advanceTimersByTime(TTL_MS + 1000);
    await getUsageForProvider({
      provider: "tokenharbor",
      apiKey: "th_disabled_conn",
      isActive: false,
    });
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);
  });

  it("queues active accounts ahead of disabled accounts", async () => {
    const calls = [];
    proxyAwareFetch.mockImplementation(async (url, init) => {
      calls.push(init.headers.Authorization);
      return jsonResponse(ALLOWANCE);
    });

    await Promise.all(
      Array.from({ length: 6 }, (_, i) => getTokenHarborUsage(`th_budget_${i}`)),
    );
    expect(calls).toHaveLength(6);

    const disabled = await getTokenHarborUsage("th_priority_disabled", null, {
      isActive: false,
    });
    expect(disabled.message).toMatch(/queued/i);
    const active = await getTokenHarborUsage("th_priority_active", null, {
      isActive: true,
    });
    expect(active.message).toMatch(/queued/i);

    await vi.advanceTimersByTimeAsync(60_100);
    expect(calls.slice(6)).toEqual([
      "Bearer th_priority_active",
      "Bearer th_priority_disabled",
    ]);
  });
});

describe("prioritizeActiveConnections", () => {
  it("orders active connections before disabled ones without changing within-group order", () => {
    const input = [
      { id: "off-1", isActive: false },
      { id: "on-1", isActive: true },
      { id: "off-2", isActive: false },
      { id: "on-2", isActive: true },
    ];
    expect(prioritizeActiveConnections(input).map((c) => c.id)).toEqual([
      "on-1",
      "on-2",
      "off-1",
      "off-2",
    ]);
  });
});

describe("parseQuotaData(tokenharbor)", () => {
  it("forwards remainingPercentage for the quota tracker bars", () => {
    const rows = parseQuotaData("tokenharbor", {
      quotas: {
        "Free allowance (7d)": {
          used: 37,
          total: 100,
          remainingPercentage: 63,
          resetAt: "2026-12-15T21:04:16.658Z",
        },
        "Office Pass (7d)": {
          used: 100,
          total: 100,
          remainingPercentage: 0,
          resetAt: "2026-12-15T21:04:16.658Z",
        },
      },
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: "Free allowance (7d)",
      used: 37,
      total: 100,
      remainingPercentage: 63,
      resetAt: "2026-12-15T21:04:16.658Z",
    });
    expect(getRemainingPercentage(rows[0])).toBe(63);
    expect(getRemainingPercentage(rows[1])).toBe(0);
  });
});
