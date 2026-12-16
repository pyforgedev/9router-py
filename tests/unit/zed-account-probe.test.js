import { describe, it, expect, vi } from "vitest";

const { fetchUser, connection, update } = vi.hoisted(() => ({
  fetchUser: vi.fn(), connection: { id: "z", provider: "zed", authType: "oauth", accessToken: "token", providerSpecificData: { userId: "1" } }, update: vi.fn(),
}));
vi.mock("open-sse/shared/zedAuth.js", () => ({ fetchZedAuthenticatedUser: fetchUser }));
vi.mock("@/lib/localDb", () => ({ getProviderConnectionById: vi.fn(async () => connection), updateProviderConnection: update, getSettings: vi.fn(async () => ({})) }));

describe("Zed account probe", () => {
  it("uses the authenticated user endpoint and reports revoked credentials", async () => {
    const { testSingleConnection } = await import("../../src/app/api/providers/[id]/test/testUtils.js");
    fetchUser.mockResolvedValueOnce({});
    expect((await testSingleConnection("z")).valid).toBe(true);
    fetchUser.mockRejectedValueOnce(Object.assign(new Error("Unauthorized"), { status: 401 }));
    expect(await testSingleConnection("z")).toMatchObject({ valid: false, error: "Token invalid or revoked" });
  });
});
