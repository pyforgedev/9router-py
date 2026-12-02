// CI variant of vitest.config.js.
//
// Runs the suite minus tests/quarantine.js, whose files need a live provider endpoint, a proxy
// fixture, a native sqlite build or a macOS path. They fail on connection timeouts and missing
// fixtures rather than on product behaviour — measured on the CI runner, where the fetch calls
// themselves time out.
import base from "./vitest.config.js";
import { QUARANTINE_PATTERNS } from "./quarantine.js";

export default {
  ...base,
  test: {
    ...base.test,
    exclude: [...base.test.exclude, ...QUARANTINE_PATTERNS],
  },
};