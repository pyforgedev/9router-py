// A combo member that cannot serve requests right now (rate limited, dead key) used to
// be retried first on every new request: the account lock that followed expired after two
// minutes and the declaration order was the only lever. So each request paid one failed
// call — up to the full first-byte deadline when the member went silent.
//
// Members are now demoted to the back of the combo and kept there until one success.
// Covered here: the ordering rules, what counts as a demote-worthy failure, what does
// not, recovery on success, the sticky-session interaction, and the map bounds.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearMember,
  demoteMember,
  getAllMemberHealth,
  getMemberHealth,
  isMemberDemoted,
  orderMembersByHealth,
  resetMemberHealth,
} from "../../open-sse/services/comboHealth.js";

vi.mock("../../open-sse/services/systemoneRouter.js", () => ({
  getStickyComboModel: vi.fn(() => globalThis.__stickyModel ?? null),
  setStickyComboModel: vi.fn(),
  clearStickyComboSession: vi.fn(),
  orderModelsByChoice: vi.fn((models) => models),
}));

const { handleComboChat } = await import("../../open-sse/services/combo.js");
const { COMBO_FIRST_BYTE_MS, EMPTY_PEEK_DEADLINE_MS } = await import("../../open-sse/config/runtimeConfig.js");

const silentLog = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, line: () => {}, errorLine: () => {} };

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const servedByOk = () => jsonResponse({ choices: [{ message: { content: "ok" } }] });

const A = "provider-a/model-a";
const B = "provider-b/model-b";

async function runCombo({ models = [A, B], handleSingleModel, comboName = "health-test", ...rest }) {
  return handleComboChat({
    body: { messages: [{ role: "user", content: "hi" }] },
    models,
    handleSingleModel,
    log: silentLog,
    comboStrategy: "fallback",
    comboName,
    ...rest,
  });
}

describe("combo member health", () => {
  beforeEach(() => {
    resetMemberHealth();
    globalThis.__stickyModel = null;
  });

  describe("ordering", () => {
    it("keeps the strategy order and sinks demoted members to the back", () => {
      const members = {
        [A]: { demotedAt: "2026-12-01T00:00:00.000Z", hits: 1 },
      };
      expect(orderMembersByHealth([A, B], members)).toEqual([B, A]);
    });

    it("is stable: healthy members keep their relative order", () => {
      const members = {
        [B]: { demotedAt: "2026-12-01T00:00:00.000Z", hits: 1 },
      };
      expect(orderMembersByHealth([A, B, "provider-c/model-c"], members)).toEqual([
        A,
        "provider-c/model-c",
        B,
      ]);
    });

    it("orders demoted members oldest first, and never drops any", () => {
      const members = {
        [A]: { demotedAt: "2026-12-01T00:00:05.000Z", hits: 1 },
        [B]: { demotedAt: "2026-12-01T00:00:01.000Z", hits: 2 },
      };
      // Oldest demotion first: B was demoted before A.
      expect(orderMembersByHealth([A, B, "provider-c/model-c"], members)).toEqual([
        "provider-c/model-c",
        B,
        A,
      ]);
    });

    it("returns the list untouched when nobody is demoted", () => {
      expect(orderMembersByHealth([A, B], {})).toEqual([A, B]);
      expect(orderMembersByHealth([A, B], { [A]: { hits: 3 } })).toEqual([A, B]);
    });
  });

  describe("state", () => {
    it("counts repeated demotions and clears on demand", () => {
      expect(demoteMember("c1", A).hits).toBe(1);
      expect(demoteMember("c1", A).hits).toBe(2);
      expect(isMemberDemoted("c1", A)).toBe(true);
      expect(clearMember("c1", A)).toBe(true);
      expect(isMemberDemoted("c1", A)).toBe(false);
      expect(clearMember("c1", A)).toBe(false);
      expect(getMemberHealth("c1")).toEqual({});
    });

    it("bounds members per combo and combos overall", () => {
      for (let i = 0; i < 60; i++) demoteMember("c1", `provider/model-${i}`);
      expect(Object.keys(getMemberHealth("c1")).length).toBe(50);

      for (let i = 0; i < 205; i++) demoteMember(`combo-${i}`, A);
      expect(Object.keys(getAllMemberHealth()).length).toBe(200);
    });
  });

  describe("through the combo loop", () => {
    it("demotes a rate-limited member and stops calling it first", async () => {
      const handleSingleModel = vi.fn(async (_body, modelStr) =>
        modelStr === A
          ? jsonResponse({ error: { message: "rate limit exceeded" } }, 429)
          : servedByOk(),
      );

      const first = await runCombo({ handleSingleModel });
      expect(first.status).toBe(200);
      expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([A, B]);
      expect(isMemberDemoted("health-test", A)).toBe(true);

      handleSingleModel.mockClear();
      const second = await runCombo({ handleSingleModel });
      expect(second.status).toBe(200);
      expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([B]);
    });

    it("demotes a dead credential too", async () => {
      const handleSingleModel = vi.fn(async (_body, modelStr) =>
        modelStr === A ? jsonResponse({ error: { message: "invalid api key" } }, 401) : servedByOk(),
      );

      await runCombo({ handleSingleModel });
      expect(isMemberDemoted("health-test", A)).toBe(true);
    });

    it("leaves a member alone when the request itself was at fault", async () => {
      const handleSingleModel = vi.fn(async () => jsonResponse({ error: { message: "bad parameter" } }, 400));

      await runCombo({ handleSingleModel });
      expect(isMemberDemoted("health-test", A)).toBe(false);

      handleSingleModel.mockClear();
      await runCombo({ handleSingleModel });
      // Still first: a 400 says nothing about the member.
      expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([A, B]);
    });

    it("leaves a member alone on a provider outage", async () => {
      const handleSingleModel = vi.fn(async () => jsonResponse({ error: { message: "upstream boom" } }, 503));

      await runCombo({ handleSingleModel });
      expect(isMemberDemoted("health-test", A)).toBe(false);
    });

    it("leaves a member alone when it goes silent", async () => {
      vi.useFakeTimers();
      try {
        const handleSingleModel = vi.fn(async () => new Response(new ReadableStream({ start() {} }), {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        }));

        const pending = handleComboChat({
          body: { messages: [{ role: "user", content: "hi" }], stream: true },
          models: [A, B],
          handleSingleModel,
          log: silentLog,
          comboStrategy: "fallback",
          comboName: "health-timeout",
        });

        await vi.advanceTimersByTimeAsync(Math.max(COMBO_FIRST_BYTE_MS, EMPTY_PEEK_DEADLINE_MS) * 3);
        await pending;

        // Whether the loop hands the stalled stream back or synthesizes an error is the
        // peek's business; what matters here is that silence never demotes a member.
        expect(isMemberDemoted("health-timeout", A)).toBe(false);
        expect(isMemberDemoted("health-timeout", B)).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it("gives the position back after one success", async () => {
      const flaky = vi.fn(async (_body, modelStr) =>
        modelStr === A ? jsonResponse({ error: { message: "too many requests" } }, 429) : servedByOk(),
      );
      await runCombo({ handleSingleModel: flaky });
      expect(isMemberDemoted("health-test", A)).toBe(true);

      // Member A is healthy again, B is not: A is reached as a demoted member and wins.
      const recovered = vi.fn(async (_body, modelStr) =>
        modelStr === A ? servedByOk() : jsonResponse({ error: { message: "upstream boom" } }, 503),
      );
      await runCombo({ handleSingleModel: recovered });
      expect(recovered.mock.calls.map(([, m]) => m)).toEqual([B, A]);
      expect(isMemberDemoted("health-test", A)).toBe(false);

      // Back at the front of the chain.
      const after = vi.fn(async () => servedByOk());
      await runCombo({ handleSingleModel: after });
      expect(after.mock.calls.map(([, m]) => m)).toEqual([A]);
    });

    it("does not pin a session to a demoted member", async () => {
      demoteMember("sticky-test", A);
      globalThis.__stickyModel = A;

      const handleSingleModel = vi.fn(async () => servedByOk());
      await runCombo({ handleSingleModel, comboName: "sticky-test", sessionId: "sess-1" });

      expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([B]);
    });

    it("commits to a member whose body is JSON under a streaming content-type", async () => {
      // A wrapper can hand the combo a Response that says text/event-stream while the body
      // is a plain JSON object. The peek sees no `data:` frame, and calling that an empty
      // generation drops a member that answered — invisible until healthy members could be
      // ordered first.
      const payload = { choices: [{ message: { content: "served as json" }, finish_reason: "stop" }] };
      const handleSingleModel = vi.fn(async () =>
        new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "text/event-stream" } }),
      );

      const response = await handleComboChat({
        body: { messages: [{ role: "user", content: "hi" }], stream: true },
        models: [A],
        handleSingleModel,
        log: silentLog,
        comboStrategy: "fallback",
        comboName: "json-passthrough",
      });

      expect(await response.json()).toEqual(payload);
      const [entry] = (await import("../../open-sse/services/comboTrace.js")).getComboTrace("json-passthrough");
      expect(entry.attempts).toEqual([{ model: A, ms: expect.any(Number), outcome: "ok" }]);
    });

    it("still treats a stream that ends with only comments as empty", async () => {
      const encoder = new TextEncoder();
      const handleSingleModel = vi.fn(async (_body, modelStr) =>
        modelStr === A
          ? new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(": keep-alive\n\n")); c.close(); } }), {
              status: 200,
              headers: { "content-type": "text/event-stream" },
            })
          : servedByOk(),
      );

      const response = await handleComboChat({
        body: { messages: [{ role: "user", content: "hi" }], stream: true },
        models: [A, B],
        handleSingleModel,
        log: silentLog,
        comboStrategy: "fallback",
        comboName: "comment-only",
      });

      expect(handleSingleModel.mock.calls.map(([, m]) => m)).toEqual([A, B]);
      expect((await response.json()).choices[0].message.content).toBe("ok");
    });

    it("reports member health for the dashboard", () => {
      demoteMember("c9", A);
      expect(getAllMemberHealth()).toEqual({ c9: { [A]: expect.objectContaining({ hits: 1 }) } });
    });
  });
});
