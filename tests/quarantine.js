// Test files that need something a CI runner (or this sandbox) does not reliably provide: a live
// provider endpoint, a proxy fixture, a native better-sqlite3 build for the running Node ABI, or
// a macOS path. They fail on network timeouts and missing fixtures, not on product bugs.
//
// The list may only shrink. If a file starts failing for a real reason, fix the code instead of
// adding it here.
//
// Patterns are matched against the project-relative path, hence the tests/ prefix; the previous
// list in vitest.ci.config.js was written without it and never excluded anything.
export const QUARANTINED = [
  // live provider / network fixtures
  "tests/unit/claude-header-forwarding.test.js",
  "tests/unit/cli-connect.test.js",
  "tests/unit/codex-refresh-token.test.js",
  "tests/unit/embeddings.cloud.test.js",
  "tests/unit/mimo-free.live.test.js",
  "tests/unit/oauth-cursor-auto-import.test.js",
  "tests/unit/qoder-proxy-replay.test.js",
  "tests/unit/token-refresh-generic.test.js",
  "tests/unit/xai-oauth-service.test.js",
  "tests/unit/kiro-external-idp.test.js",
  "tests/unit/combo-autoswitch.test.js",
  "tests/unit/combo-credit-fallback.test.js",
  "tests/unit/openai-to-claude.test.js",
  "tests/unit/translator-request-normalization.test.js",
  "tests/unit/headroom-responses-format.test.js",
  "tests/unit/security-audit.test.js",
  // proxy or platform fixtures that do not exist on the runner
  "tests/unit/codebuddy-intl-test-config.test.js",
  "tests/unit/codex-registry-model-routing.test.js",
  "tests/unit/nvidia-params.test.js",
  "tests/unit/opencode-executor-proxy-forwarding.test.js",
  "tests/unit/quota-tracker-url-param.test.js",
  // native sqlite build
  "tests/unit/db-benchmark.test.js",
];

export const QUARANTINE_PATTERNS = QUARANTINED.map((p) => `**/${p}`);