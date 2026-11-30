// Locks the PyForge fork patches so an upstream merge cannot silently drop them.
import { describe, expect, it } from "vitest";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import createOpenAIEmbeddingAdapter from "../../open-sse/handlers/embeddingProviders/openai.js";
import openrouterRegistry from "../../open-sse/providers/registry/openrouter.js";
import { TTS_MODELS_CONFIG } from "../../open-sse/config/ttsModels.js";
import { __test__ as versionTest } from "../../src/app/api/version/route.js";
import { qualifyEmbeddingModel } from "../../open-sse/utils/embeddingModel.js";

const { parseVersion, compareVersions } = versionTest;

describe("fork patch: hy4-flash capabilities", () => {
  it("advertises 1M/64k for hy4-flash variants", () => {
    for (const [provider, model] of [
      ["oc", "hy4-flash-free"],
      ["tencent", "hy4-flash"],
    ]) {
      const caps = getCapabilitiesForModel(provider, model);
      expect(caps.contextWindow, `${provider}/${model}`).toBe(1048576);
      expect(caps.maxOutput, `${provider}/${model}`).toBe(65536);
    }
  });

  it("does not leak the pattern onto hy4-preview", () => {
    // codebuddy-cn carries an exact hy4-preview entry; a bare `hy4*` pattern
    // would have overridden it.
    const caps = getCapabilitiesForModel("codebuddy-cn", "hy4-preview");
    expect(caps.contextWindow).toBe(1000000);
    expect(caps.maxOutput).toBe(64000);
  });
});

describe("fork patch: embeddings truncate/modality", () => {
  const adapter = createOpenAIEmbeddingAdapter("openai");

  it("forwards caller-supplied knobs", () => {
    const body = adapter.buildBody("text-embedding-3-small", {
      input: "hello",
      truncate: "END",
      modality: "text",
    });
    expect(body.truncate).toBe("END");
    expect(body.modality).toBe("text");
  });

  it("leaves the payload untouched when they are absent", () => {
    const body = adapter.buildBody("text-embedding-3-small", { input: "hello" });
    expect(body).toEqual({ model: "text-embedding-3-small", input: "hello" });
  });
});

describe("fork patch: OpenRouter TTS lane", () => {
  it("targets the speech endpoint with a free default model", () => {
    expect(openrouterRegistry.ttsConfig.baseUrl).toBe("https://openrouter.ai/api/v1/audio/speech");
    expect(openrouterRegistry.ttsConfig.defaultModel).toBe("fish-audio/s2.1-pro-free:free");
    expect(openrouterRegistry.ttsConfig.format).toBe("openai");
  });

  it("lists the free models in the dashboard TTS selector", () => {
    const ids = TTS_MODELS_CONFIG.openrouter.models.map((m) => m.id);
    expect(ids).toContain("fish-audio/s2.1-pro-free:free");
    expect(ids).toContain("heygen/heygen-voice-1-turbo:free");
  });

  it("advertises the free models on /v1/models/tts", () => {
    // The lane list is built from the registry, not from ttsModels.js — both
    // have to carry the ids or the model is selectable but unroutable (or the
    // reverse).
    const ttsIds = openrouterRegistry.models.filter((m) => m.kind === "tts").map((m) => m.id);
    expect(ttsIds).toContain("fish-audio/s2.1-pro-free:free");
    expect(ttsIds).toContain("heygen/heygen-voice-1-turbo:free");
  });
});

describe("fork patch: NVIDIA embeddings id", () => {
  it("re-qualifies the stripped vendor id", () => {
    expect(qualifyEmbeddingModel("nvidia", "nemotron-3.5-embed-8b")).toBe("nvidia/nemotron-3.5-embed-8b");
  });

  it("leaves other providers and already-qualified ids alone", () => {
    expect(qualifyEmbeddingModel("openai", "text-embedding-3-small")).toBe("text-embedding-3-small");
    expect(qualifyEmbeddingModel("nvidia", "nvidia/nemotron-3.5-embed-8b")).toBe("nvidia/nemotron-3.5-embed-8b");
    expect(qualifyEmbeddingModel("nvidia", undefined)).toBeUndefined();
  });
});

describe("fork patch: update channels", () => {
  it("ranks fork builds above the upstream base they are built on", () => {
    expect(compareVersions("0.5.123-py.2", "0.5.123-py.1")).toBe(1);
    expect(compareVersions("0.5.123-py.1", "0.5.123")).toBe(1);
    expect(compareVersions("0.5.123", "0.5.123-py.1")).toBe(-1);
    expect(compareVersions("0.5.124", "0.5.123-py.9")).toBe(1);
    expect(compareVersions("0.5.123-py.1", "0.5.123-py.1")).toBe(0);
  });

  it("rejects anything that is not a version", () => {
    expect(parseVersion("latest")).toBeNull();
    expect(compareVersions("nope", "0.5.123")).toBe(0);
  });
});
