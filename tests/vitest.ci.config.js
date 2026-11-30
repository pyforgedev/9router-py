// CI variant of vitest.config.js.
//
// Upstream ships 21 test files that fail on a clean GitHub runner — they need a
// live provider, ffmpeg, a macOS path, a native sqlite build, or a network
// fixture. They fail identically on an untouched upstream checkout, so they are
// quarantined here instead of being allowed to keep the job red forever.
//
// Rule: this list may only shrink. If a new file starts failing, fix it or
// justify adding it — do not paste failures in to get a green run.
import base from "./vitest.config.js";

export default {
  ...base,
  test: {
    ...base.test,
    exclude: [
      ...base.test.exclude,
      "unit/claude-header-forwarding.test.js",
      "unit/cli-connect.test.js",
      "unit/codex-refresh-token.test.js",
      "unit/codex-stt-persisted-refresh.test.js",
      "unit/codex-stt-transport.test.js",
      "unit/combo-autoswitch.test.js",
      "unit/combo-credit-fallback.test.js",
      "unit/db-benchmark.test.js",
      "unit/devin-cli-executor.test.js",
      "unit/embeddings.cloud.test.js",
      "unit/headroom-responses-format.test.js",
      "unit/kiro-external-idp.test.js",
      "unit/mimo-free.live.test.js",
      "unit/nvidia-params.test.js",
      "unit/oauth-cursor-auto-import.test.js",
      "unit/openai-to-claude.test.js",
      "unit/qoder-proxy-replay.test.js",
      "unit/security-audit.test.js",
      "unit/token-refresh-generic.test.js",
      "unit/translator-request-normalization.test.js",
      "unit/xai-oauth-service.test.js",
    ],
  },
};
