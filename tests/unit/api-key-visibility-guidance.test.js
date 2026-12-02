import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const guidance = "Store this key securely. This is the only time it is shown; afterwards you can copy it from the API Keys list.";
const staleGuidance = "Store this key securely. You can view or copy it later from the API Keys list.";
const source = readFileSync(
  new URL("../../src/app/(dashboard)/dashboard/endpoint/EndpointPageClient.js", import.meta.url),
  "utf-8"
);

describe("API key visibility guidance source verification", () => {
  it("tells the user the key is shown once and is copy-only afterwards", () => {
    const modal = source.match(/title="API Key Created"[\s\S]*?<\/Modal>/)?.[0];
    expect(modal).toBeDefined();
    expect(modal).toContain(guidance);
  });

  it("keeps the list copy-only: no reveal control, no unmasked key in the row", () => {
    expect(source).toContain("onClick={() => copy(key.key, key.id)}");
    expect(source).not.toContain("toggleKeyVisibility");
    expect(source).not.toContain("visibleKeys");
    // The row always renders the masked value; the plaintext only exists inside the copy handler.
    expect(source).toMatch(/\{maskKey\(key\.key\)\}/);
  });

  it.each(["fa", "id", "km", "pt-BR", "th", "zh-CN"])(
    "updates the existing %s translation without retaining the viewable-later claim",
    (locale) => {
      const translations = JSON.parse(readFileSync(
        new URL(`../../public/i18n/literals/${locale}.json`, import.meta.url),
        "utf-8"
      ));
      expect(translations).not.toHaveProperty(staleGuidance);
      expect(translations[guidance]).toEqual(expect.any(String));
      expect(translations[guidance].trim()).not.toBe("");
      expect(translations[guidance]).not.toBe(guidance);
    }
  );
});