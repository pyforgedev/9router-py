import { describe, it, expect, afterEach } from "vitest";
import { getCapabilitiesForModel, setUserCapsSource } from "../../open-sse/providers/capabilities.js";
import { augmentModelsWithCapacityAdapter } from "../../open-sse/services/capacityAdapter.js";
import { buildCustomCapsIndex } from "../../src/lib/customCapsIndex.js";

// The combo capacity adapter decides from getCapabilitiesForModel, so a ticked
// Audio has to reach that function — a badge in the dashboard is not enough.
describe("user-declared capability ticks", () => {
  afterEach(() => setUserCapsSource(null));

  it("turns audioInput on for the model the user ticked", () => {
    expect(getCapabilitiesForModel("ciora", "voice-model-xyz").audioInput).toBe(false);
    setUserCapsSource({ getCaps: (provider, model) => (provider === "ciora" && model === "voice-model-xyz" ? { audioInput: true } : null) });
    expect(getCapabilitiesForModel("ciora", "voice-model-xyz").audioInput).toBe(true);
    // Another model on the same provider is untouched.
    expect(getCapabilitiesForModel("ciora", "other-model").audioInput).toBe(false);
  });

  it("never strips a capability the tables already declare", () => {
    setUserCapsSource({ getCaps: () => ({ vision: false, audioInput: false }) });
    // Canonical Claude models are vision-capable in the hand-written tables.
    expect(getCapabilitiesForModel("claude", "claude-opus-5.5").vision).toBe(true);
  });

  it("ignores a provider/model with no stored caps", () => {
    setUserCapsSource({ getCaps: () => null });
    expect(getCapabilitiesForModel("ciora", "voice-model-xyz").audioInput).toBe(false);
  });

  it("makes the combo audio adapter pick the ticked model", () => {
    // Before the tick, the adapter cannot use it: audioInput is false.
    const settings = {
      capacityAdapter: {
        audioInput: { enabled: true, roundRobin: false, models: ["ciora/voice-model-xyz"] },
      },
    };
    expect(augmentModelsWithCapacityAdapter(["ciora/text-only-model"], ["audioInput"], settings)).toEqual([
      "ciora/text-only-model",
    ]);

    setUserCapsSource({ getCaps: (provider, model) => (provider === "ciora" && model === "voice-model-xyz" ? { audioInput: true } : null) });
    const augmented = augmentModelsWithCapacityAdapter(["ciora/text-only-model"], ["audioInput"], settings);
    expect(augmented[0]).toBe("ciora/voice-model-xyz");
    expect(augmented).toContain("ciora/text-only-model");
  });
});

describe("buildCustomCapsIndex", () => {
  const nodes = [
    { id: "openai-compatible-chat-abc", prefix: "ciora" },
    { id: "openai-compatible-chat-def", prefix: "" },
  ];
  const models = [
    { providerAlias: "openai-compatible-chat-abc", id: "m1", caps: { audioInput: true } },
    { providerAlias: "groq", id: "m2", caps: { vision: true } },
    { providerAlias: "openai-compatible-chat-def", id: "m3" },
  ];

  it("files caps under the node id and its prefix", () => {
    const index = buildCustomCapsIndex(models, nodes);
    expect(index.get("openai-compatible-chat-abc|m1")).toEqual({ audioInput: true });
    expect(index.get("ciora|m1")).toEqual({ audioInput: true });
  });

  it("keeps built-in provider aliases as they are", () => {
    const index = buildCustomCapsIndex(models, nodes);
    expect(index.get("groq|m2")).toEqual({ vision: true });
  });

  it("skips models without caps", () => {
    const index = buildCustomCapsIndex(models, nodes);
    expect(index.has("openai-compatible-chat-def|m3")).toBe(false);
    expect(index.size).toBe(3);
  });
});
