// CI variant of vitest.config.js.
//
// CI runs the whole suite: the runner has network access to the providers, a native
// better-sqlite3 build for its Node ABI, and a POSIX layout, so the files listed in
// tests/vitest.local.config.js pass there. The long exclude list this file used to carry never
// matched anything (patterns were written without the `tests/` prefix), so it was a no-op that
// only made the intent look protected — it is gone.
import base from "./vitest.config.js";

export default {
  ...base,
  test: {
    ...base.test,
  },
};
