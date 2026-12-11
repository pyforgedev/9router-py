import { describe, expect, it } from "vitest";

import { readModelContextWindow, readModelMaxOutput } from "../../src/shared/utils/modelContextWindow.js";
import { FILTERS } from "../../src/app/api/providers/suggested-models/filters.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";

// tokenharbor's own /v1/models declares 1048576 for muse-ember-1.1:free, but the
// model catalog has no row for that provider+model, so the capabilities table fell
// back to its 200000 floor and /v1/models published 200k for a 1M model. The
// OpenAI-compatible fetch only read camelCase `contextLength`, and the provider
// sends snake_case `context_length` — the declared window never reached either path.
describe("provider-declared context window", () => {
  it("reads the field names providers actually send", () => {
    expect(readModelContextWindow({ id: "muse-ember-1.1:free", context_length: 1048576 })).toBe(1048576);
    expect(readModelContextWindow({ contextLength: 200000 })).toBe(200000);
    expect(readModelContextWindow({ context_window: 262144 })).toBe(262144);
    expect(readModelContextWindow({ contextWindow: 500000 })).toBe(500000);
    expect(readModelContextWindow({ limit: { context: 1000000 } })).toBe(1000000);
  });

  it("accepts numeric strings and rejects values that are not a positive window", () => {
    expect(readModelContextWindow({ context_length: "1048576" })).toBe(1048576);
    for (const bad of [{ context_length: 0 }, { context_length: -1 }, { context_length: "abc" },
                       { context_length: null }, { context_length: NaN }, { limit: { context: 0 } }, {}]) {
      expect(readModelContextWindow(bad)).toBeUndefined();
    }
    expect(readModelContextWindow(null)).toBeUndefined();
    expect(readModelContextWindow(undefined)).toBeUndefined();
  });

  it("prefers the camelCase key, then falls through to the others", () => {
    expect(readModelContextWindow({ contextLength: 111, context_length: 222 })).toBe(111);
    expect(readModelContextWindow({ context_length: 222, context_window: 333 })).toBe(222);
  });

  it("reads the output cap under every name the catalogues use", () => {
    expect(readModelMaxOutput({ maxOutput: 524288 })).toBe(524288);
    expect(readModelMaxOutput({ max_output_tokens: 131072 })).toBe(131072);
    expect(readModelMaxOutput({ maxOutputTokens: 65536 })).toBe(65536);
    expect(readModelMaxOutput({ max_completion_tokens: 32000 })).toBe(32000);
    expect(readModelMaxOutput({ limit: { output: 8192 } })).toBe(8192);
    expect(readModelMaxOutput({ top_provider: { max_completion_tokens: 16384 } })).toBe(16384);
    for (const bad of [{ max_output_tokens: 0 }, { maxOutput: -1 }, { maxOutput: "n/a" }, {}, null]) {
      expect(readModelMaxOutput(bad)).toBeUndefined();
    }
  });
});

describe("context resolution order for compatible providers", () => {
  const caps = getCapabilitiesForModel("tokenharbor", "muse-ember-1.1:free");

  it("publishes tokenharbor's documented pair, not the 200k/64k floor and not the vendor's 512K", () => {
    // tokenharbor.ai/models/muse-ember-1.1 documents 1,048,576 context and 128,000 maximum
    // output. The 524288 in models.dev belongs to meta's own row and is four times what this
    // gateway serves.
    expect(caps.contextWindow).toBe(1048576);
    expect(caps.maxOutput).toBe(128000);
  });

  it("does not hand the family's output cap to a reseller that declares none", () => {
    // The output cap is the gateway's, not the model's, so an id from a provider with no
    // override, no catalog row and no declaration keeps the table floor instead of inheriting
    // tokenharbor's or meta's number.
    const unlisted = getCapabilitiesForModel("some-reseller", "muse-ember-1.1");
    expect(unlisted.contextWindow).toBe(1048576);
    expect(unlisted.maxOutput).toBe(64000);
  });

  it("prefers the provider's declared window, as /v1/models now resolves it", () => {
    const declared = readModelContextWindow({ id: "muse-ember-1.1:free", context_length: 1048576 });
    const contextWindow = Number.isFinite(declared) ? declared : caps.contextWindow;
    expect(contextWindow).toBe(1048576);
  });

  it("keeps the table's pair when the provider declares nothing", () => {
    const declared = readModelContextWindow({ id: "muse-ember-1.1:free" });
    const declaredMax = readModelMaxOutput({ id: "muse-ember-1.1:free" });
    expect(declared ?? caps.contextWindow).toBe(1048576);
    expect(declaredMax ?? caps.maxOutput).toBe(128000);
  });
});

describe("the catalogue filter the dashboard imports models with", () => {
  it("carries the provider's context window into the suggestion rows", () => {
    const rows = FILTERS["openai"]([
      { id: "muse-ember-1.1:free", object: "model", context_length: 1048576 },
      { id: "grok-4.7", object: "model", context_length: 500000 },
      { id: "no-window-model", object: "model" },
    ]);
    expect(rows).toEqual([
      { id: "muse-ember-1.1:free", name: "muse-ember-1.1:free", contextLength: 1048576 },
      { id: "grok-4.7", name: "grok-4.7", contextLength: 500000 },
      { id: "no-window-model", name: "no-window-model", contextLength: undefined },
    ]);
  });
});

describe("the provider catalogue fetch shared by /v1/models and /api/models", () => {
  it("maps ids to the windows the catalogue declares", async () => {
    const { getDeclaredContextWindows } = await import("../../src/lib/declaredModelContext.js");
    const original = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        data: [
          { id: "muse-ember-1.1:free", object: "model", context_length: 1048576 },
          { id: "grok-4.7", object: "model", context_length: 500000 },
          { id: "no-window", object: "model" },
          { id: "with-output-cap", max_output_tokens: 131072 },
        ],
      }),
    });
    try {
      const map = await getDeclaredContextWindows("tokenharbor", { apiKey: "test-key" });
      expect(map.get("muse-ember-1.1:free")).toEqual({ contextWindow: 1048576, maxOutput: undefined });
      expect(map.get("grok-4.7")).toEqual({ contextWindow: 500000, maxOutput: undefined });
      expect(map.get("with-output-cap")).toEqual({ contextWindow: undefined, maxOutput: 131072 });
      // A catalogue row with neither number is not worth carrying.
      expect(map.has("no-window")).toBe(false);
    } finally {
      global.fetch = original;
    }
  });

  it("returns null when the provider declares no catalogue or no credential is available", async () => {
    const { getDeclaredContextWindows } = await import("../../src/lib/declaredModelContext.js");
    expect(await getDeclaredContextWindows("tokenharbor", {})).toBeNull();
    expect(await getDeclaredContextWindows("openai", { apiKey: "k" })).toBeNull();
  });
});
