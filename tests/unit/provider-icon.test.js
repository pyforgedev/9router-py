import { describe, it, expect } from "vitest";
import { getProviderIconSrc } from "../../src/shared/utils/providerIcon.js";

describe("provider icon resolution", () => {
  it("points custom node ids at the generic icons instead of a 404 file", () => {
    expect(getProviderIconSrc("openai-compatible-chat-d60f88e0-9655-4dcf-88bc-01135fa65042")).toBe("/providers/oai-cc.png");
    expect(getProviderIconSrc("openai-compatible-responses-1234")).toBe("/providers/oai-r.png");
    expect(getProviderIconSrc("anthropic-compatible-chat-1234")).toBe("/providers/anthropic-m.png");
  });

  it("keeps brand ids and aliases untouched", () => {
    expect(getProviderIconSrc("tokenharbor")).toBe("/providers/tokenharbor.png");
    expect(getProviderIconSrc("ChatGPT-Web")).toBe("/providers/openai.png");
    expect(getProviderIconSrc("")).toBe(null);
  });
});
