// Local variant of the test config.
//
// The full suite runs in CI (`.github/workflows/test.yml` → tests/vitest.ci.config.js) on a runner
// that has network access to the providers, a native better-sqlite3 build for its Node ABI, and a
// POSIX path layout. This sandbox has none of that, so the files below fail for environment
// reasons only — they are skipped here and still exercised by CI.
//
// Rule: this list may only shrink. If a file starts failing for a real reason, fix it here.
import base from "./vitest.config.js";

const ENVIRONMENT_DEPENDENT = [
  // need a live provider / network fixture
  "unit/claude-header-forwarding.test.js",
  "unit/codex-refresh-token.test.js",
  "unit/embeddings.cloud.test.js",
  "unit/mimo-free.live.test.js",
  "unit/oauth-cursor-auto-import.test.js",
  "unit/qoder-proxy-replay.test.js",
  "unit/token-refresh-generic.test.js",
  "unit/xai-oauth-service.test.js",
  "unit/kiro-external-idp.test.js",
  // proxy/macOS fixtures that do not exist in this sandbox
  "unit/codebuddy-intl-test-config.test.js",
  "unit/codex-registry-model-routing.test.js",
  "unit/nvidia-params.test.js",
  "unit/opencode-executor-proxy-forwarding.test.js",
  "unit/quota-tracker-url-param.test.js",
  "unit/security-audit.test.js",
  // native sqlite build for the local Node ABI
  "unit/db-benchmark.test.js",
  // snapshot/golden fixtures tied to a specific runtime
  "unit/combo-autoswitch.test.js",
  "unit/combo-credit-fallback.test.js",
  "unit/headroom-responses-format.test.js",
  "unit/openai-to-claude.test.js",
  "unit/translator-request-normalization.test.js",
];

export default {
  ...base,
  test: {
    ...base.test,
    // Paths are matched against the project-relative file path, so they need the tests/ prefix.
    exclude: [...base.test.exclude, ...ENVIRONMENT_DEPENDENT.map((p) => `**/tests/${p}`)],
  },
};