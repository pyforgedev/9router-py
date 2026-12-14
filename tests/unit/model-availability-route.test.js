import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getConnections: vi.fn(),
  getConnectionById: vi.fn(),
  updateConnection: vi.fn(),
}));

vi.mock("next/server", () => ({ NextResponse: { json: (body, init) => Response.json(body, init) } }));
vi.mock("@/lib/localDb", () => ({
  getProviderConnections: mocks.getConnections,
  getProviderConnectionById: mocks.getConnectionById,
  updateProviderConnection: mocks.updateConnection,
}));

const { GET, POST } = await import("../../src/app/api/models/availability/route.js");

const future = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
const past = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

const stale = {
  id: "c-stale",
  provider: "gemini",
  name: "pf17",
  isActive: true,
  testStatus: "unavailable",
  lastError: "[404]: models/text-embedding-004 is not found",
};

const healthy = { id: "c-ok", provider: "gemini", name: "mf1", isActive: true, testStatus: "active" };

const locked = {
  id: "c-locked",
  provider: "openrouter",
  name: "mfr",
  isActive: true,
  "modelLock_google/gemini-2.0-flash-exp:free": future(12),
};

const disabled = {
  id: "c-disabled",
  provider: "ollama",
  name: "fs20",
  isActive: true,
  autoDisabled: { at: past(5), code: 402, reason: "billing", until: future(60) },
};

const expiredDisable = {
  id: "c-expired",
  provider: "ollama",
  name: "or9",
  isActive: true,
  autoDisabled: { at: past(600), code: 429, reason: "rate-limit x2", until: past(10) },
};

const demoted = {
  id: "c-demoted",
  provider: "groq",
  name: "pf20",
  isActive: true,
  demotedAt: past(30),
  rateLimitHits: 2,
};

const off = { id: "c-off", provider: "codebuddy-intl", name: "mgyt", isActive: false };

async function read(body) {
  const res = await GET();
  return { status: res.status, body: await res.json(), ...body };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getConnections.mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("GET /api/models/availability", () => {
  it("does not list a stale `unavailable` flag the router still uses", async () => {
    mocks.getConnections.mockResolvedValue([stale, healthy]);
    const { body } = await read();
    expect(body.models).toEqual([]);
    expect(body.unavailableCount).toBe(0);
  });

  it("lists an account-level lock with a scope instead of the `__all` sentinel", async () => {
    mocks.getConnections.mockResolvedValue([{ ...healthy, modelLock___all: future(10) }]);
    const { body } = await read();
    expect(body.models).toHaveLength(1);
    expect(body.models[0]).toMatchObject({ scope: "account", status: "cooldown", model: null });
    expect(JSON.stringify(body)).not.toContain("__all");
  });

  it("lists one row per active model lock, scoped to the model", async () => {
    mocks.getConnections.mockResolvedValue([locked]);
    const { body } = await read();
    expect(body.models).toHaveLength(1);
    expect(body.models[0]).toMatchObject({
      scope: "model",
      status: "cooldown",
      model: "google/gemini-2.0-flash-exp:free",
      connectionName: "mfr",
    });
    expect(body.models[0].until).toBeTruthy();
  });

  it("lists an active auto-disable with its reason and ignores an expired one", async () => {
    mocks.getConnections.mockResolvedValue([disabled, expiredDisable]);
    const { body } = await read();
    expect(body.models.map((row) => row.status)).toEqual(["auto-disabled"]);
    expect(body.models[0]).toMatchObject({ scope: "account", reason: "billing", connectionName: "fs20" });
  });

  it("lists a demoted account and excludes a switched-off one from the count", async () => {
    mocks.getConnections.mockResolvedValue([demoted, off]);
    const { body } = await read();
    expect(body.models.map((row) => row.status)).toEqual(["demoted", "off"]);
    expect(body.unavailableCount).toBe(1);
    expect(body.accounts).toBe(2);
  });

  it("gives two connections of one provider distinct rows and keys", async () => {
    mocks.getConnections.mockResolvedValue([
      { ...stale, id: "a", testStatus: "active", "modelLock_x": future(5) },
      { ...stale, id: "b", testStatus: "active", "modelLock_y": future(5) },
    ]);
    const { body } = await read();
    expect(body.models).toHaveLength(2);
    expect(new Set(body.models.map((row) => `${row.connectionId}:${row.model}`)).size).toBe(2);
  });
});

describe("POST /api/models/availability", () => {
  function post(body) {
    return POST(new Request("http://local/api/models/availability", {
      method: "POST",
      body: JSON.stringify(body),
    }));
  }

  it("clears a model lock for one connection without touching account health", async () => {
    mocks.getConnectionById.mockResolvedValue(locked);
    const res = await post({
      action: "clearCooldown",
      connectionId: "c-locked",
      model: "google/gemini-2.0-flash-exp:free",
    });
    expect(res.status).toBe(200);
    expect(mocks.updateConnection).toHaveBeenCalledWith("c-locked", {
      "modelLock_google/gemini-2.0-flash-exp:free": null,
    });
  });

  it("clears the demotion when the row is account-scoped", async () => {
    mocks.getConnectionById.mockResolvedValue(demoted);
    const res = await post({ action: "clearCooldown", connectionId: "c-demoted", model: null });
    expect(res.status).toBe(200);
    expect(mocks.updateConnection.mock.calls[0][1]).toMatchObject({ testStatus: "active", demotedAt: null });
  });

  it("refuses to clear a live auto-disable", async () => {
    mocks.getConnectionById.mockResolvedValue(disabled);
    const res = await post({ action: "clearCooldown", connectionId: "c-disabled" });
    expect(res.status).toBe(409);
    expect(mocks.updateConnection).not.toHaveBeenCalled();
  });

  it("rejects the `__all` sentinel instead of reporting success after changing nothing", async () => {
    mocks.getConnections.mockResolvedValue([stale]);
    const res = await post({ action: "clearCooldown", provider: "gemini", model: "__all" });
    expect(res.status).toBe(400);
    expect(mocks.updateConnection).not.toHaveBeenCalled();
  });

  it("keeps the legacy provider+model path for a real model", async () => {
    mocks.getConnections.mockResolvedValue([locked, healthy]);
    const res = await post({ action: "clearCooldown", provider: "openrouter", model: "google/gemini-2.0-flash-exp:free" });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.cleared).toBe(1);
    expect(mocks.updateConnection).toHaveBeenCalledWith("c-locked", {
      "modelLock_google/gemini-2.0-flash-exp:free": null,
    });
  });
});