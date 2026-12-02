import { describe, it, expect } from "vitest";
import { resolveProbeUrls, pickTestModel, runProbe } from "@/lib/network/providerProbe.js";

const ok = (status = 200) => ({ ok: status >= 200 && status < 300, status });

describe("resolveProbeUrls", () => {
  it("derives /models from the chat base when no modelsPath is set", () => {
    const { modelsUrl, chatUrl } = resolveProbeUrls({ baseUrl: "https://api.example.com/v1/" });
    expect(modelsUrl).toBe("https://api.example.com/v1/models");
    expect(chatUrl).toBe("https://api.example.com/v1/chat/completions");
  });

  it("resolves a relative modelsPath against the origin, not the chat prefix", () => {
    // The measured CantrustAI shape: chat under /v1, list under /api/v1.
    const { modelsUrl, chatUrl } = resolveProbeUrls({
      baseUrl: "https://api.cantrustai.xyz/v1/",
      modelsPath: "/api/v1/models",
    });
    expect(modelsUrl).toBe("https://api.cantrustai.xyz/api/v1/models");
    expect(chatUrl).toBe("https://api.cantrustai.xyz/v1/chat/completions");
  });

  it("takes an absolute modelsPath verbatim", () => {
    const { modelsUrl } = resolveProbeUrls({
      baseUrl: "https://api.example.com/v1",
      modelsPath: "https://catalog.example.net/v2/models",
    });
    expect(modelsUrl).toBe("https://catalog.example.net/v2/models");
  });

  it("adds the missing slash on a path without one", () => {
    const { modelsUrl } = resolveProbeUrls({ baseUrl: "https://h.io/v1", modelsPath: "api/models" });
    expect(modelsUrl).toBe("https://h.io/api/models");
  });

  it("builds the anthropic chat URL without doubling /v1", () => {
    const { chatUrl, modelsUrl } = resolveProbeUrls({
      baseUrl: "https://api.anthropic.com/v1",
      type: "anthropic-compatible",
    });
    expect(chatUrl).toBe("https://api.anthropic.com/v1/messages");
    expect(modelsUrl).toBe("https://api.anthropic.com/v1/models");
  });

  it("strips a pasted /messages suffix for anthropic", () => {
    const { chatUrl } = resolveProbeUrls({
      baseUrl: "https://api.anthropic.com/v1/messages",
      type: "anthropic-compatible",
    });
    expect(chatUrl).toBe("https://api.anthropic.com/v1/messages");
  });

  it("uses /responses when the node is a responses-API node", () => {
    const { chatUrl } = resolveProbeUrls({ baseUrl: "https://h.io/v1", apiType: "responses" });
    expect(chatUrl).toBe("https://h.io/v1/responses");
  });

  it("reports a missing base URL instead of building one", () => {
    const urls = resolveProbeUrls({ baseUrl: "" });
    expect(urls.error).toBe("Missing base URL");
    expect(urls.chatUrl).toBeNull();
  });
});

describe("pickTestModel", () => {
  it("prefers testModel, then modelId, then defaultModel, then the first listed model", () => {
    expect(pickTestModel({ testModel: "a", modelId: "b", defaultModel: "c", models: [{ id: "d" }] })).toBe("a");
    expect(pickTestModel({ modelId: "b", defaultModel: "c", models: [{ id: "d" }] })).toBe("b");
    expect(pickTestModel({ defaultModel: "c", models: [{ id: "d" }] })).toBe("c");
    expect(pickTestModel({ models: [{ id: "d" }, { id: "e" }] })).toBe("d");
    expect(pickTestModel({})).toBeNull();
  });
});

describe("runProbe", () => {
  const urls = resolveProbeUrls({ baseUrl: "https://h.io/v1" });

  it("passes on a 2xx model list", async () => {
    const calls = [];
    const res = await runProbe({
      urls,
      apiKey: "k",
      fetchImpl: async (url) => {
        calls.push(url);
        return ok(200);
      },
    });
    expect(res).toMatchObject({ valid: true, probe: "models" });
    expect(calls).toEqual(["https://h.io/v1/models"]);
  });

  it("fails on 401 without falling back to chat", async () => {
    const calls = [];
    const res = await runProbe({
      urls,
      apiKey: "k",
      model: "m",
      fetchImpl: async (url) => {
        calls.push(url);
        return ok(401);
      },
    });
    expect(res).toMatchObject({ valid: false, error: "Invalid API key", probe: "models" });
    expect(calls).toHaveLength(1);
  });

  it("falls back to chat when the list path is missing and a model is known", async () => {
    const calls = [];
    const res = await runProbe({
      urls,
      apiKey: "k",
      model: "some-model",
      fetchImpl: async (url, options) => {
        calls.push({ url, method: options?.method || "GET" });
        return url.endsWith("/models") ? ok(404) : ok(200);
      },
    });
    expect(res).toMatchObject({ valid: true, probe: "chat", fallback: true });
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
  });

  it("does not fall back when there is no model id", async () => {
    const res = await runProbe({
      urls,
      apiKey: "k",
      model: null,
      fetchImpl: async () => ok(404),
    });
    expect(res.valid).toBe(false);
    expect(res.error).toContain("No model id");
  });

  it("treats 400 from the chat probe as a reached model (key accepted)", async () => {
    const res = await runProbe({
      urls,
      apiKey: "k",
      mode: "chat",
      model: "m",
      fetchImpl: async () => ok(400),
    });
    expect(res).toMatchObject({ valid: true, probe: "chat", status: 400 });
  });

  it("names an out-of-credit account instead of a generic failure", async () => {
    const res = await runProbe({
      urls,
      apiKey: "k",
      mode: "chat",
      model: "m",
      fetchImpl: async () => ok(402),
    });
    expect(res).toMatchObject({ valid: false, status: 402 });
    expect(res.error).toContain("no credit");
  });

  it("skips the list entirely in chat mode", async () => {
    const calls = [];
    await runProbe({
      urls,
      apiKey: "k",
      mode: "chat",
      model: "m",
      fetchImpl: async (url) => {
        calls.push(url);
        return ok(200);
      },
    });
    expect(calls).toEqual(["https://h.io/v1/chat/completions"]);
  });

  it("sends the anthropic probe to /v1/messages with an x-api-key header", async () => {
    const anthropic = resolveProbeUrls({ baseUrl: "https://api.anthropic.com/v1", type: "anthropic-compatible" });
    let seen = null;
    await runProbe({
      urls: anthropic,
      apiKey: "k",
      family: "anthropic-compatible",
      type: "anthropic-compatible",
      mode: "chat",
      model: "claude-3-haiku-20240307",
      fetchImpl: async (url, options) => {
        seen = { url, headers: options.headers, body: JSON.parse(options.body) };
        return ok(200);
      },
    });
    expect(seen.url).toBe("https://api.anthropic.com/v1/messages");
    expect(seen.headers["x-api-key"]).toBe("k");
    expect(seen.body).toMatchObject({ model: "claude-3-haiku-20240307", max_tokens: 1 });
  });

  it("reports a timeout instead of throwing", async () => {
    const res = await runProbe({
      urls,
      apiKey: "k",
      timeoutMs: 10,
      fetchImpl: (url, options) =>
        new Promise((_, reject) => {
          options.signal.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    });
    expect(res).toMatchObject({ valid: false, error: "Test timed out" });
  });
});