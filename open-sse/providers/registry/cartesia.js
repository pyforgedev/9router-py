const MODELS = [
  { id: "sonic-3.6", name: "Sonic 3.6 (44 languages)", type: "tts" },
  { id: "sonic-3.5", name: "Sonic 3.5", type: "tts" },
  { id: "sonic-3", name: "Sonic 3", type: "tts" },
  { id: "sonic-latest", name: "Sonic latest", type: "tts" },
];

export default {
  id: "cartesia",
  alias: "cartesia",
  display: {
    name: "Cartesia",
    icon: "spatial_audio",
    color: "#FF4F8B",
    textIcon: "CA",
    website: "https://cartesia.ai",
    notice: {
      text: "Free plan: 20K credits/month (~27 min of Sonic 3.6 audio, 1 credit per character). Commercial use needs a paid plan from $5/month. Voices: pick one at play.cartesia.ai/voices and paste its ID — Indonesian voices exist (Galang, Intan, Anisa, Safira, Ratna).",
      apiKeyUrl: "https://play.cartesia.ai/keys"
    }
  },
  category: "apikey",
  authType: "apikey",
  serviceKinds: [
    "tts"
  ],
  // Top-level models are what the dashboard's model selector and the TTS model
  // resolver read; `ttsConfig.models` alone leaves both blind.
  models: MODELS,
  ttsConfig: {
    baseUrl: "https://api.cartesia.ai/tts/bytes",
    authType: "apikey",
    authHeader: "bearer",
    format: "cartesia",
    // Skylar (en-US). Indonesian: Galang 04b567df-2923-4b0c-896b-4b7df0a07e1a,
    // Intan f3b7c445-d015-40f7-a665-9595e0bc0c90, Anisa 8f703c45-8cb6-4e0c-8015-5e8a9e260a8a,
    // Safira 9076f14a-5602-48a7-bfd1-67ef9b40dd6d, Ratna e78f5fbd-2445-42a2-bddc-2dee624330eb.
    defaultVoice: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4",
    models: MODELS
  }
};