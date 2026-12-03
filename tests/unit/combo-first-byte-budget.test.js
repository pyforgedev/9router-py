/**
 * The combo per-attempt deadline is per provider now.
 *
 * Why: 30s was one flat number for every provider, and providers that buffer their first token
 * (tokenharbor measured 2.7-11.7s solo, more under load) tripped it while being perfectly
 * healthy. The failure was then recorded as a 502 on whichever account happened to be picked.
 */
import { describe, it, expect } from "vitest";
import { firstByteBudgetFor } from "open-sse/services/combo.js";
import { COMBO_FIRST_BYTE_MS } from "open-sse/config/runtimeConfig.js";
import { PROVIDERS } from "open-sse/providers/index.js";

describe("combo first-byte budget", () => {
  it("defaults to 90s", () => {
    expect(COMBO_FIRST_BYTE_MS).toBe(90 * 1000);
  });

  it("falls back to the global default for a provider without an override", () => {
    const entry = Object.values(PROVIDERS).find((p) => !p?.transport?.firstByteMs && !p?.firstByteMs);
    expect(entry, "expected at least one provider with no firstByteMs override").toBeTruthy();
    expect(firstByteBudgetFor(`${entry.id}/whatever-model`)).toBe(COMBO_FIRST_BYTE_MS);
  });

  it("honours a provider override", () => {
    const entry = Object.values(PROVIDERS).find((p) => p?.transport?.firstByteMs || p?.firstByteMs);
    if (!entry) return; // no provider declares one yet; the default path is covered above
    expect(firstByteBudgetFor(`${entry.id}/whatever-model`)).toBe(entry.transport?.firstByteMs ?? entry.firstByteMs);
  });

  it("survives a model string it cannot resolve", () => {
    expect(firstByteBudgetFor("no-slash")).toBe(COMBO_FIRST_BYTE_MS);
    expect(firstByteBudgetFor("")).toBe(COMBO_FIRST_BYTE_MS);
    expect(firstByteBudgetFor(null)).toBe(COMBO_FIRST_BYTE_MS);
  });
});
