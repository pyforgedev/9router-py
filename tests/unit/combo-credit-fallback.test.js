import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleComboChat } from "../../open-sse/services/combo.js";
import { resetMemberHealth } from "../../open-sse/services/comboHealth.js";

describe("combo credit fallback", () => {
  // Member health is per-combo and outlives a request: a credit-exhausted member is
  // demoted (that is the point). Each case here starts from a clean slate so the
  // declaration order is what the assertions describe.
  beforeEach(() => resetMemberHealth());

  it.each([
    ["You have insufficient credits to make this request.", true],
    ["Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.", true],
    ["Bad request", false],
  ])("routes a 400 response correctly: %s", async (message, shouldContinue) => {
    const body = { messages: [{ role: "user", content: "Hello" }] };
    const models = ["cmc/deepseek/deepseek-v4-pro", "mistral/mistral-medium-latest"];
    const failure = Response.json({ error: { message } }, { status: 400 });
    const success = Response.json({ choices: [{ message: { content: "Hello" } }] });
    const handleSingleModel = vi.fn()
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(success);

    const response = await handleComboChat({
      body, models, handleSingleModel,
      log: { info: vi.fn(), warn: vi.fn() },
      comboName: "credit-fallback", comboStrategy: "fallback",
    });

    expect(response).toBe(shouldContinue ? success : failure);
    // Third argument is the per-attempt deadline ({ signal }) the combo now hands to
    // every member so a silent provider can be abandoned; the routing contract this
    // test cares about is still (body, model).
    expect(handleSingleModel.mock.calls.map(([b, m]) => [b, m])).toEqual(
      (shouldContinue ? models : models.slice(0, 1)).map((model) => [body, model])
    );
  });
});
