// A Response can carry a streaming content-type while its body is a plain JSON object
// (a provider that answered JSON, or a wrapper that passed it through). The peek only
// understands SSE frames, finds none, and reported an empty generation — so a member
// that actually answered was skipped, and if a later member failed, its error is what
// reached the client.
//
// Fixed by failing open on a head that never framed an SSE event but looks like a JSON
// payload: the commit decision stays with isZeroContentResponse, which understands JSON.
import { describe, expect, it } from "vitest";

import { peekStreamForContent } from "../../open-sse/services/emptyFailover.js";

const PAYLOAD = { id: "x", choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }] };

function jsonUnderStreamingType(body = PAYLOAD) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function sseWith(content) {
  const encoder = new TextEncoder();
  const frame = `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] })}\n\n`;
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

function sseCommentsOnly() {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

describe("peek over a JSON payload sent as a stream", () => {
  it("commits when the body is JSON, not an empty generation", async () => {
    const peeked = await peekStreamForContent(jsonUnderStreamingType().body);
    expect(peeked.outcome).toBe("content");
  });

  it("still recognises a real SSE content frame", async () => {
    const peeked = await peekStreamForContent(sseWith("hello").body);
    expect(peeked.outcome).toBe("content");
    expect(peeked.finishReason).toBe(null);
  });

  it("still calls a stream of only comments empty", async () => {
    const peeked = await peekStreamForContent(sseCommentsOnly().body);
    expect(peeked.outcome).toBe("empty");
  });

  it("still calls a stream that ends immediately empty", async () => {
    const peeked = await peekStreamForContent(new Response("", { status: 200, headers: { "content-type": "text/event-stream" } }).body);
    expect(peeked.outcome).toBe("empty");
  });
});