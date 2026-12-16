// Zed provider — RSA keypair callback auth (NOT standard OAuth).
export default {
  id: "zed",
  priority: 999,
  alias: "zd",
  uiAlias: "zd",
  display: {
    name: "Zed",
    icon: "code",
    color: "#A855F7",
    website: "https://zed.dev",
    notice: {
      signupUrl: "https://zed.dev/native_app_signin",
    },
  },
  category: "oauth",
  authType: "oauth",
  hasOAuth: true,

  transport: {
    // Zed hosted LLM aggregator: cloud.zed.dev/completions is a
    // multi-format proxy fronting Anthropic/OpenAI/Google/xAI depending on the model.
    // Wire protocol = NDJSON/SSE-ish stream authenticated with a short-lived LLM bearer
    // token exchanged from the RSA-decrypted access_token (see open-sse/shared/zedAuth).
    baseUrl: "https://cloud.zed.dev/completions",
    format: "openai",
    forceStream: true,
    headers: {
      "content-type": "application/json",
    },
    // Auth scheme is non-standard: "Authorization: <user_id> <access_token>" plus a duplicate
    // x-zed-cloud-token header (verified in zed_account.rs build_authorization_header +
    // cloud fetch). Executor builds both; scheme here is a marker for config-driven tooling.
    auth: {
      combined: true,
      header: "Authorization",
      scheme: "<user_id> <access_token>", // placeholder — real value built in executor
    },
    usage: {
      url: "https://cloud.zed.dev/client/users/me", // verified in zed_account.rs
    },
    // Live catalog discovery is available on explicit import.
    modelsUrl: "https://cloud.zed.dev/models",
  },

  // Starter models; other model IDs can be added or imported.
  models: [
    { id: "gpt-6-luna", name: "GPT-6 Luna", contextLength: 400000, maxOutputTokens: 128000 },
    { id: "gpt-5.6-luna", name: "GPT-5.6 Luna", contextLength: 400000, maxOutputTokens: 128000 },
  ],
  passthroughModels: true,

  oauth: {
    // Zed auth flow is RSA-based, NOT OAuth2/PKCE:
    //   1. App generates RSA-2048 keypair locally (PKCS#1 DER, URL-safe base64).
    //   2. Bind random TCP port on 127.0.0.1.
    //   3. Open https://zed.dev/native_app_signin?native_app_port={port}&native_app_public_key={pub}.
    //   4. After login, browser redirects http://127.0.0.1:{port}/?user_id=...&access_token=...
    //      where access_token = base64(RSA-encrypted plaintext token).
    //   5. Decrypt with private key (OAEP-SHA256, fallback PKCS1v15). Store user_id + plaintext token.
    // No clientId/clientSecret/tokenUrl/refreshUrl — long-lived access_token, no refresh.
    authorizeUrl: "https://zed.dev/native_app_signin",
    platform: "zed",
    rsaKeyExchange: true, // new flag: signals frontend/router this flow needs local RSA + TCP listener.
  },

  features: {
    usage: true,
  },
};
