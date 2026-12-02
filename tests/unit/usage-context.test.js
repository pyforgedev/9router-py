import { describe, it, expect } from "vitest";
import { runWithUsageContext, getUsageContext, usageMetaFromContext } from "../../open-sse/lib/usageContext.js";

describe("usage context", () => {
  it("is empty outside any context", () => {
    expect(getUsageContext()).toEqual({});
    expect(usageMetaFromContext()).toEqual({});
  });

  it("exposes combo attribution and the requested member", () => {
    const meta = runWithUsageContext(
      { combo: "coder-max", memberIndex: 2, requestedModel: "tokenharbor/deepseek-v4.1-flash:free" },
      () => usageMetaFromContext(),
    );
    expect(meta.combo).toBe("coder-max");
    expect(meta.memberIndex).toBe(2);
    expect(meta.requestedModel).toBe("tokenharbor/deepseek-v4.1-flash:free");
  });

  it("nests: an inner patch refines the outer context without dropping it", () => {
    const seen = runWithUsageContext({ combo: "flash" }, () =>
      runWithUsageContext({ memberIndex: 1 }, () => getUsageContext()),
    );
    expect(seen.combo).toBe("flash");
    expect(seen.memberIndex).toBe(1);
  });

  it("computes latency from startedAt at read time", () => {
    const meta = runWithUsageContext({ startedAt: Date.now() - 25 }, () => usageMetaFromContext());
    expect(meta.latencyMs).toBeGreaterThanOrEqual(24);
    expect(meta.latencyMs).toBeLessThan(1000);
  });

  it("omits latency when no start time is known", () => {
    const meta = runWithUsageContext({ combo: "x" }, () => usageMetaFromContext());
    expect(meta.latencyMs).toBeUndefined();
  });

  it("does not leak the context back to the caller", () => {
    runWithUsageContext({ combo: "leak" }, () => getUsageContext());
    expect(getUsageContext()).toEqual({});
  });
});