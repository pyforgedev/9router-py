import { describe, expect, it } from "vitest";
import { pickProfileArn, resolveDefaultProfileArn } from "open-sse/config/kiroConstants.js";

/**
 * Kiro's ListAvailableModels rejects the call with `400 Invalid profileArn`
 * when an OAuth connection has no stored ARN, which is every builder-id login
 * (ListAvailableProfiles answers 403 for those accounts). The catalog fetcher
 * therefore has to supply the shared public ARN.
 */
describe("kiro catalog profileArn selection", () => {
  it("keeps a stored ARN", () => {
    expect(pickProfileArn({ storedArn: "arn:stored", liveArn: "arn:live", authMethod: "idc" })).toBe("arn:stored");
  });

  it("prefers the account's own ARN over a shared one", () => {
    expect(pickProfileArn({ liveArn: "arn:live", authMethod: "builder-id" })).toBe("arn:live");
  });

  it("falls back to the shared builder-id profile", () => {
    expect(pickProfileArn({ authMethod: "builder-id" })).toBe(resolveDefaultProfileArn("builder-id"));
  });

  it("falls back to the shared social profile for google/github sign-ins", () => {
    expect(pickProfileArn({ authMethod: "google" })).toBe(resolveDefaultProfileArn("google"));
    expect(pickProfileArn({ authMethod: "github" })).toBe(resolveDefaultProfileArn("github"));
  });

  it("never borrows a foreign profile for idc, import or api_key tokens", () => {
    expect(pickProfileArn({ authMethod: "idc" })).toBe("");
    expect(pickProfileArn({ authMethod: "import" })).toBe("");
    expect(pickProfileArn({ authMethod: "api_key" })).toBe("");
  });
});
