// OpenRouter TTS — via the OpenAI-compatible /audio/speech endpoint.
//
// The chat-completions audio lane (`modalities:["text","audio"]`) only serves
// the paid gpt-4o-mini-tts family; the free fish-audio/heygen models answer
// there with `Missing API key`. The speech endpoint takes a plain
// {model,input,response_format} body and returns raw audio bytes.
import { PROVIDER_MEDIA } from "../../providers/index.js";

const TTS_CFG = PROVIDER_MEDIA["openrouter"]?.ttsConfig || {};

export default {
  async synthesize(text, model, credentials, responseFormat = "mp3") {
    if (!credentials?.apiKey) throw new Error("No OpenRouter API key configured");

    // model format: "<tts-model>/<voice>", e.g. "fish-audio/s2.1-pro-free:free/alloy"
    // A single-segment id is the model itself and carries no voice.
    let ttsModel = TTS_CFG.defaultModel;
    let voice = null;
    if (model && model.includes("/")) {
      const lastSlash = model.lastIndexOf("/");
      const maybeVoice = model.slice(lastSlash + 1);
      const maybeModel = model.slice(0, lastSlash);
      if (maybeModel.includes("/")) {
        ttsModel = maybeModel;
        voice = maybeVoice;
      } else {
        ttsModel = model;
      }
    } else if (model) {
      ttsModel = model;
    }

    const res = await fetch(TTS_CFG.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${credentials.apiKey}`,
        ...(TTS_CFG.headers || {}),
      },
      body: JSON.stringify({
        model: ttsModel,
        input: text,
        response_format: responseFormat,
        ...(voice ? { voice } : {}),
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `OpenRouter TTS failed: ${res.status}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) throw new Error("OpenRouter TTS returned no audio data");
    return { base64: buf.toString("base64"), format: responseFormat };
  },
};
