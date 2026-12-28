import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import { getModelsByProviderId } from "../../open-sse/config/providerModels.js";
import { mapZedModel } from "../../open-sse/shared/zedAuth.js";
import { getConnectionRouterFlags } from "../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils.js";

describe("quota tracker connection router flags", () => {
  it("shows disabled and demoted states independently", () => {
    const flags = getConnectionRouterFlags({
      isActive: false,
      demotedAt: "2026-12-28T00:00:00Z",
      rateLimitHits: 2,
    });
    expect(flags).toMatchObject({
      isDisabled: true,
      isDemoted: true,
      autoDisabledActive: false,
      hasFlags: true,
    });
  });

  it("shows auto-disabled reason instead of demoted while auto-disable is active", () => {
    const flags = getConnectionRouterFlags({
      isActive: true,
      demotedAt: "2026-12-28T00:00:00Z",
      autoDisabled: {
        reason: "rate-limit x2",
        until: "2099-01-01T00:00:00Z",
      },
      rateLimitHits: 2,
    });
    expect(flags.autoDisabledActive).toBe(true);
    expect(flags.isDemoted).toBe(false);
    expect(flags.autoDisabledReason).toBe("rate-limit x2");
    expect(flags.hasFlags).toBe(true);
  });

  it("exposes no flags for a clean active connection", () => {
    expect(getConnectionRouterFlags({ isActive: true, rateLimitHits: 0 })).toMatchObject({
      isDisabled: false,
      isDemoted: false,
      autoDisabledActive: false,
      hasFlags: false,
    });
  });
});

describe("Zed Luna metadata", () => {
  it("publishes 272k input and 128k output for 5.6 Luna and 6 Luna", () => {
    for (const id of ["gpt-5.6-luna", "gpt-6-luna"]) {
      const seed = getModelsByProviderId("zed").find((model) => model.id === id);
      expect(seed).toMatchObject({ contextLength: 272000, maxOutputTokens: 128000 });
      for (const provider of ["zed", "zd"]) {
        expect(getCapabilitiesForModel(provider, id)).toMatchObject({
          contextWindow: 272000,
          maxOutput: 128000,
        });
      }
    }
  });

  it("overrides live Zed catalog limits for the Luna models", () => {
    expect(mapZedModel({
      id: "gpt-6-luna",
      max_token_count: 400000,
      max_output_tokens: 64000,
    })).toMatchObject({ contextLength: 272000, maxOutputTokens: 128000 });
    expect(mapZedModel({
      id: "gpt-5.6-luna",
      max_token_count: 400000,
      max_output_tokens: 64000,
    })).toMatchObject({ contextLength: 272000, maxOutputTokens: 128000 });
  });

  it("keeps other Zed model metadata untouched", () => {
    expect(mapZedModel({
      id: "gpt-6-astra",
      max_token_count: 1000000,
      max_output_tokens: 128000,
    })).toMatchObject({ contextLength: 1000000, maxOutputTokens: 128000 });
  });
});

describe("quota tracker responsive controls", () => {
  it("uses mobile grid controls, stacked card headers, and a clear action", () => {
    const src = fs.readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/index.js", import.meta.url),
      "utf8",
    );
    expect(src).toContain("flex flex-wrap items-center gap-0.5 sm:flex-nowrap sm:justify-end sm:gap-1.5");
    expect(src).toContain('className="h-8 w-[78px] shrink-0 rounded-lg border border-black/10');
    expect(src).toContain('className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-red-500/30');
    expect(src).toContain("flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between");
    expect(src).toContain('aria-label="Clear status flags"');
    expect(src).toContain('action: "clear"');
  });
});
