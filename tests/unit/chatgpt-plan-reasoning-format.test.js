import { describe, expect, it } from "vitest";
import { applyThinking, captureThinking } from "../../open-sse/translator/concerns/thinkingUnified.js";
import { openaiToOpenAIResponsesRequest } from "../../open-sse/translator/request/openai-responses.js";
import { prepareChatGptRequest } from "../../open-sse/executors/chatgpt.js";

describe("ChatGPT plan Responses thinking format", () => {
  it.each(["gpt-6.3-astra", "gpt-5.6-luna"])(
    "nests reasoning effort for %s instead of sending reasoning_effort",
    (model) => {
      const source = {
        messages: [{ role: "user", content: "hi" }],
        reasoning_effort: "low",
        stream: true,
      };
      const translated = openaiToOpenAIResponsesRequest(model, structuredClone(source), true, {});
      applyThinking("openai-responses", model, translated, "chatgpt", captureThinking(source));
      const outbound = prepareChatGptRequest(model, translated);

      expect(outbound.reasoning_effort).toBeUndefined();
      expect(outbound.reasoning).toMatchObject({ effort: "low", summary: "auto" });
    },
  );

  it("keeps Codex top-level reasoning_effort", () => {
    const body = { reasoning_effort: "low" };
    applyThinking("openai-responses", "gpt-6.3-astra", body, "codex", captureThinking(body));

    expect(body.reasoning_effort).toBe("low");
    expect(body.reasoning).toBeUndefined();
  });
});
