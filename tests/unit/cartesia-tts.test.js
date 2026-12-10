import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleTtsCore } from "../../open-sse/handlers/ttsCore.js";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import { PROVIDER_MODELS, getModelKind } from "@/shared/constants/models";

const originalFetch = global.fetch;
const MP3 = Buffer.alloc(256, 0x49); // >100 bytes: the base64 helper rejects shorter payloads
const SKYLAR = "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4";

function mockAudio() {
  global.fetch.mockResolvedValueOnce(
    new Response(MP3, { status: 200, headers: { "Content-Type": "audio/mpeg" } })
  );
}

describe("Cartesia TTS", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends Bearer auth with the pinned API version and the current default model", async () => {
    mockAudio();
    const result = await handleTtsCore({
      provider: "cartesia",
      model: "sonic-3.6",
      input: "Halo dunia.",
      credentials: { apiKey: "sk_car_test" },
      responseFormat: "json",
    });

    expect(result.success).toBe(true);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe("https://api.cartesia.ai/tts/bytes");
    expect(init.headers.Authorization).toBe("Bearer sk_car_test");
    expect(init.headers["Cartesia-Version"]).toBe("2026-08-14");
    expect(init.headers["X-API-Key"]).toBeUndefined();
    // A bare model id must not leak into `voice` (the old bug).
    expect(JSON.parse(init.body)).toEqual({
      model_id: "sonic-3.6",
      transcript: "Halo dunia.",
      voice: SKYLAR,
      output_format: { container: "mp3", bit_rate: 128000, sample_rate: 44100 },
    });
  });

  it("reads the voice from model/<voiceId> and forwards language alone", async () => {
    mockAudio();
    const voice = "04b567df-2923-4b0c-896b-4b7df0a07e1a"; // Galang (id)
    await handleTtsCore({
      provider: "cartesia",
      model: `sonic-3.6/${voice}`,
      input: "Halo.",
      credentials: { apiKey: "sk_car_test" },
      responseFormat: "json",
      language: "id",
    });

    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.model_id).toBe("sonic-3.6");
    expect(body.voice).toBe(voice);
    expect(body.language).toBe("id");
    expect(body.locale).toBeUndefined();
  });

  it("exposes the live model list and is visible in the dashboard", () => {
    const provider = AI_PROVIDERS.cartesia;
    expect(provider.hidden).toBeUndefined();
    expect(provider.ttsConfig.authHeader).toBe("bearer");
    expect(provider.ttsConfig.models.map((m) => m.id)).toEqual([
      "sonic-3.6",
      "sonic-3.5",
      "sonic-3",
      "sonic-latest",
    ]);
    // Top-level models drive the dashboard selector and /v1/models?kind=tts.
    const models = PROVIDER_MODELS[AI_PROVIDERS.cartesia.alias || "cartesia"] || [];
    expect(models.map((m) => getModelKind(m))).toEqual(["tts", "tts", "tts", "tts"]);
    // sonic-2 answers 400 "Model sunsetted" upstream.
    expect(provider.ttsConfig.models.some((m) => m.id === "sonic-2")).toBe(false);
  });
});