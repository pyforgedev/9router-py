import { describe, expect, it } from "vitest";
import { handleComboChat } from "../../open-sse/services/combo.js";
import { getAllComboTraces, getComboTrace, withTraceHeaders, startComboTrace, recordAttempt, finishComboTrace } from "../../open-sse/services/comboTrace.js";

const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

describe("combo trace", () => {
  it("records which member served the request and how many tries it took", async () => {
    const models = ["p/a", "p/b"];
    const handleSingleModel = (body, model) =>
      Promise.resolve(model === "p/a"
        ? Response.json({ error: { message: "rate limited" } }, { status: 429 })
        : Response.json({ choices: [{ message: { content: "from b" } }] }));

    const response = await handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }] },
      models,
      handleSingleModel,
      log,
      comboName: "trace-order",
      comboStrategy: "fallback",
    });

    expect(await response.json()).toEqual({ choices: [{ message: { content: "from b" } }] });
    expect(response.headers.get("x-9r-combo-model")).toBe("p/b");
    expect(response.headers.get("x-9r-combo-attempts")).toBe("2");
    expect(Number(response.headers.get("x-9r-combo-ms"))).toBeGreaterThanOrEqual(0);

    const [entry] = getComboTrace("trace-order");
    expect(entry.servedBy).toBe("p/b");
    expect(entry.attempts).toEqual([
      // The 429 also demoted p/a inside this combo, which the trace records.
      { model: "p/a", ms: expect.any(Number), outcome: "error", memberDemoted: true },
      { model: "p/b", ms: expect.any(Number), outcome: "ok" },
    ]);
  });

  it("keeps the newest request first and stays bounded", () => {
    for (let i = 0; i < 15; i += 1) {
      const trace = startComboTrace();
      recordAttempt(trace, `p/m${i}`, "ok", Date.now());
      finishComboTrace("trace-bound", trace, `p/m${i}`);
    }
    const history = getComboTrace("trace-bound");
    expect(history.length).toBe(10);
    expect(history[0].servedBy).toBe("p/m14");
    expect(history[9].servedBy).toBe("p/m5");
  });

  it("passes the body through when stamping headers", async () => {
    const trace = startComboTrace();
    recordAttempt(trace, "p/a", "ok", Date.now());
    const entry = finishComboTrace("trace-body", trace, "p/a");
    const stamped = withTraceHeaders(Response.json({ ok: true }), entry);
    expect(stamped.headers.get("x-9r-combo-model")).toBe("p/a");
    expect(await stamped.json()).toEqual({ ok: true });
    expect(getAllComboTraces()).toHaveProperty("trace-body");
  });
});
