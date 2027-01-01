import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDisabledByProvider: vi.fn(async () => ["m1", "m2"]),
  getDisabledModels: vi.fn(async () => ({ tokenharbor: ["m1", "m2"] })),
  disableModels: vi.fn(async () => {}),
  enableModels: vi.fn(async () => {}),
  getProviderConnectionById: vi.fn(async () => null),
  getProxyPoolById: vi.fn(async () => null),
  updateProviderConnection: vi.fn(async (id, data) => ({ id, ...data })),
  deleteProviderConnection: vi.fn(async () => true),
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json(body, init = {}) {
      return new Response(JSON.stringify(body), {
        status: init.status || 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  },
}));
vi.mock("@/lib/disabledModelsDb", () => mocks);
vi.mock("@/models", () => mocks);
vi.mock("@/lib/providerConnectionResponse", () => ({
  toProviderConnectionResponse: (connection) => connection,
  usesAwsCredentialForm: () => false,
}));
vi.mock("@/dashboardGuard", () => ({
  requireDashboardApiAccess: async () => null,
}));

const { GET: getDisabled } = await import("@/app/api/models/disabled/route.js");
const { PUT: updateConnection } = await import("@/app/api/providers/[id]/route.js");
const { getProviderConnectionActionPatch } = await import("@/shared/utils/providerConnectionActions");
const { applyDisabledModelChange } = await import("@/shared/utils/modelManagement");

function request(method, url, body) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("provider detail bulk actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enable activates the account and clears router health flags", () => {
    expect(getProviderConnectionActionPatch("enable")).toMatchObject({
      isActive: true,
      autoDisabled: null,
      demotedAt: null,
      rateLimitHits: 0,
      testStatus: "active",
    });
  });

  it("clear removes router health flags while preserving isActive", () => {
    expect(getProviderConnectionActionPatch("clear")).not.toHaveProperty("isActive");
    expect(getProviderConnectionActionPatch("clear")).toMatchObject({
      autoDisabled: null,
      demotedAt: null,
      rateLimitHits: 0,
    });
  });

  it("disable only pauses the account and preserves router health flags", () => {
    expect(getProviderConnectionActionPatch("disable")).toEqual({ isActive: false });
  });

  it("PUT action=clear keeps a paused account paused", async () => {
    mocks.getProviderConnectionById.mockResolvedValue({
      id: "c1", provider: "tokenharbor", isActive: false,
      autoDisabled: { reason: "rate-limit x2" }, demotedAt: "2026-12-28T00:00:00Z", rateLimitHits: 2,
    });
    const res = await updateConnection(
      request("PUT", "https://9router.local/api/providers/c1", { action: "clear" }),
      { params: Promise.resolve({ id: "c1" }) },
    );
    expect(res.status).toBe(200);
    const patch = mocks.updateProviderConnection.mock.calls[0][1];
    expect(patch.isActive).toBeUndefined();
    expect(patch.autoDisabled).toBeNull();
    expect(patch.demotedAt).toBeNull();
  });

  it("PUT action=enable sets isActive even when the owner paused the account", async () => {
    mocks.getProviderConnectionById.mockResolvedValue({
      id: "c1", provider: "tokenharbor", isActive: false,
      autoDisabled: { reason: "rate-limit x2" }, demotedAt: "2026-12-28T00:00:00Z", rateLimitHits: 2,
    });
    await updateConnection(
      request("PUT", "https://9router.local/api/providers/c1", { action: "enable" }),
      { params: Promise.resolve({ id: "c1" }) },
    );
    expect(mocks.updateProviderConnection.mock.calls[0][1]).toMatchObject({
      isActive: true,
      autoDisabled: null,
      demotedAt: null,
    });
  });

  it("PUT action=disable pauses the account without touching router health flags", async () => {
    mocks.getProviderConnectionById.mockResolvedValue({
      id: "c1", provider: "tokenharbor", isActive: true,
      autoDisabled: { reason: "rate-limit x2" }, demotedAt: "2026-12-28T00:00:00Z", rateLimitHits: 2,
    });
    await updateConnection(
      request("PUT", "https://9router.local/api/providers/c1", { action: "disable" }),
      { params: Promise.resolve({ id: "c1" }) },
    );
    const patch = mocks.updateProviderConnection.mock.calls[0][1];
    expect(patch).toMatchObject({ isActive: false });
    expect(patch).not.toHaveProperty("autoDisabled");
    expect(patch).not.toHaveProperty("demotedAt");
  });
});

describe("provider detail model actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("adds and removes ids without duplicates", () => {
    expect(applyDisabledModelChange(["a"], ["b", "a"], true)).toEqual(["a", "b"]);
    expect(applyDisabledModelChange(["a", "b"], ["b"], false)).toEqual(["a"]);
  });

  it("filtered disabled GET reads only the requested provider's row", async () => {
    const res = await getDisabled(
      new Request("https://9router.local/api/models/disabled?providerAlias=tokenharbor"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ids: ["m1", "m2"] });
    expect(mocks.getDisabledByProvider).toHaveBeenCalledWith("tokenharbor");
    expect(mocks.getDisabledModels).not.toHaveBeenCalled();
  });

  it("keeps the disabled section collapsed and on its own grid row", () => {
    const src = fs.readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/providers/[id]/page.js", import.meta.url),
      "utf8",
    );
    expect(src).toContain('useState(false);\n  const [confirmState'); // disabledModelsExpanded default
    expect(src).toContain('className="grid grid-cols-1 items-start gap-2 md:grid-cols-2"');
    expect(src).toContain('className="col-span-full mt-3 w-full overflow-hidden rounded-xl border');
    expect(src).toContain('!activeCustomIds.has(m.id)');
    expect(src).toContain('handleBulkConnectionAction("enable")');
    expect(src).toContain('handleBulkConnectionAction("disable")');
    expect(src).toContain('handleBulkConnectionAction("clear")');
  });
});
