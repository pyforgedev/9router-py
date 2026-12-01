// A combo member that accepts the request and then never answers must not hold the
// whole combo hostage. Before this, the loop awaited handleSingleModel() with no
// timer at all: a provider that kept the socket open and sent nothing left the
// request hanging until the client gave up itself, and failover never ran.
//
// Two separate mechanisms are covered here:
//   1. COMBO_FIRST_BYTE_MS — the attempt itself is abandoned (abort + race).
//   2. The peek deadline — headers arrived but zero bytes ever followed; the peek
//      fails open on that by design, so the loop makes the distinction.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleComboChat } from "../../open-sse/services/combo.js";
import { COMBO_FIRST_BYTE_MS } from "../../open-sse/config/runtimeConfig.js";
import { EMPTY_PEEK_DEADLINE_MS } from "../../open-sse/config/runtimeConfig.js";

const silentLog = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, line: () => {}, errorLine: () => {} };

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function servedBy(text) {
  return jsonResponse({ choices: [{ message: { content: text } }] });
}

// SSE headers arrive, then the body never produces a byte.
function stalledSSE() {
  return new Response(new ReadableStream({ start() {} }), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

// SSE headers arrive, one frame that is not content (a comment), then nothing.
function idleSSE() {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

describe("combo attempt deadline", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("moves to the next member when one never answers, and aborts that attempt", async () => {
    let firstSignal = null;
    const handleSingleModel = vi.fn((_body, modelStr, opts) => {
      if (modelStr === "provider-a/model-a") {
        firstSignal = opts?.signal;
        return new Promise(() => {}); // never settles, like a provider that went quiet
      }
      return Promise.resolve(servedBy("served by member b"));
    });

    const pending = handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }], stream: true },
      models: ["provider-a/model-a", "provider-b/model-b"],
      handleSingleModel,
      log: silentLog,
      comboStrategy: "fallback",
    });

    await vi.advanceTimersByTimeAsync(COMBO_FIRST_BYTE_MS + 1);
    const result = await pending;

    expect(firstSignal?.aborted).toBe(true);
    expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([
      "provider-a/model-a",
      "provider-b/model-b",
    ]);
    expect(result.status).toBe(200);
    expect((await result.json()).choices[0].message.content).toBe("served by member b");
  });

  it("does not spend the deadline twice: a member that answers is not cut off", async () => {
    const handleSingleModel = vi.fn(async () => servedBy("fast enough"));

    const pending = handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }], stream: true },
      models: ["provider-a/model-a"],
      handleSingleModel,
      log: silentLog,
      comboStrategy: "fallback",
    });

    await vi.advanceTimersByTimeAsync(0);
    const result = await pending;
    // Timer cleared on settle: advancing past the deadline must not turn this into
    // a timeout for a response already handed back.
    await vi.advanceTimersByTimeAsync(COMBO_FIRST_BYTE_MS * 2);

    expect(result.status).toBe(200);
    expect((await result.json()).choices[0].message.content).toBe("fast enough");
  });

  it("fails over when a stream opens but sends no bytes before the peek deadline", async () => {
    const handleSingleModel = vi.fn((_body, modelStr) =>
      modelStr === "provider-a/model-a" ? stalledSSE() : jsonResponse({ choices: [{ message: { content: "served by member b" } }] }),
    );

    const pending = handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }], stream: true },
      models: ["provider-a/model-a", "provider-b/model-b"],
      handleSingleModel,
      log: silentLog,
      comboStrategy: "fallback",
    });

    await vi.advanceTimersByTimeAsync(EMPTY_PEEK_DEADLINE_MS + 1000);
    const result = await pending;

    expect(result.status).toBe(200);
    expect((await result.json()).choices[0].message.content).toBe("served by member b");
  });

  it("commits to a member that is sending bytes but no content yet", async () => {
    const handleSingleModel = vi.fn(async () => idleSSE());

    const pending = handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }], stream: true },
      models: ["provider-a/model-a", "provider-b/model-b"],
      handleSingleModel,
      log: silentLog,
      comboStrategy: "fallback",
    });

    await vi.advanceTimersByTimeAsync(EMPTY_PEEK_DEADLINE_MS + 1000);
    const result = await pending;

    // Alive but slow: one attempt only, and the client gets that member's stream.
    expect(handleSingleModel).toHaveBeenCalledTimes(1);
    expect(result.headers.get("content-type")).toContain("text/event-stream");
    await result.body.cancel().catch(() => {});
  });
});