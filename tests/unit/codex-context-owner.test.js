import { describe, it, expect } from "vitest";
import { getCapabilitiesForModel, setCatalogSource } from "open-sse/providers/capabilities.js";

describe("Codex context budgets", () => {
  it("keeps provider budgets ahead of catalog values", () => {
    setCatalogSource({ getModalities: () => null, getLimits: () => ({ contextWindow: 1050000 }) });
    try {
      for (const id of ["gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-sol", "gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"]) {
        expect(getCapabilitiesForModel("codex", id).contextWindow, id).toBe(500000);
      }
      for (const id of ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6-astra"]) {
        expect(getCapabilitiesForModel("codex", id).contextWindow, id).toBe(272000);
      }
      for (const id of ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6-astra", "gpt-6-sol", "gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"]) {
        expect(getCapabilitiesForModel("codex", `${id}[1m]`).contextWindow, id).toBe(872000);
      }
      expect(getCapabilitiesForModel("openai", "gpt-6.2-sol").contextWindow).toBe(1050000);
    } finally {
      setCatalogSource(null);
    }
  });
});
