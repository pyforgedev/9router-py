import { describe, it, expect } from "vitest";
import { FILTERS } from "../../src/app/api/providers/suggested-models/filters.js";
import REGISTRY from "../../open-sse/providers/registry/index.js";

// The suggested-models route answers 400 "Unknown filter type" for a type that has no FILTERS entry,
// and the client swallows a non-ok response into an empty list — so a registry typo reads as "this
// provider just has no suggestions". Seven providers shipped that way under `type: "openai"`.
const FETCHED = REGISTRY.filter((provider) => provider?.modelsFetcher);

describe("suggested-models filters", () => {
  it("every registry modelsFetcher type has a filter", () => {
    expect(FETCHED.length).toBeGreaterThan(0);
    const missing = FETCHED
      .filter((provider) => !FILTERS[provider.modelsFetcher.type])
      .map((provider) => `${provider.id}: ${provider.modelsFetcher.type}`);
    expect(missing, `no FILTERS entry for: ${missing.join(", ")}`).toEqual([]);
  });

  it("the openai filter keeps every id and falls back to the id as the name", () => {
    const out = FILTERS.openai([{ id: "a/x", name: "A X" }, { id: "b" }, { name: "no id" }, null, { id: "  " }]);
    expect(out).toEqual([{ id: "a/x", name: "A X" }, { id: "b", name: "b" }]);
  });

  it("the openai filter tolerates a non-array payload", () => {
    expect(FILTERS.openai({ models: [] })).toEqual([]);
  });
});
