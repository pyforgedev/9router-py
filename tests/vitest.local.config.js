// Local test config. Same quarantine list as CI (tests/quarantine.js), so `npm test` here and the
// job in .github/workflows/test.yml cover the same files.
import ci from "./vitest.ci.config.js";

export default ci;