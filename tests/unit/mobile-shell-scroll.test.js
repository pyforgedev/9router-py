import fs from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");

describe("mobile app shell scroll containment", () => {
  it("locks outer document scrolling and contains inner overscroll", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/html,\s*\nbody\s*\{[^}]*height:\s*100%;[^}]*overflow:\s*hidden;[^}]*overscroll-behavior:\s*none;/);
    expect(css).toMatch(/\.lg-scroll-region\s*\{[^}]*overscroll-behavior:\s*contain;/);
  });

  it("resets outer and visual viewport scroll on navigation and focus loss", () => {
    const layout = read("src/shared/components/layouts/DashboardLayout.js");
    expect(layout).toContain("window.scrollTo(0, 0)");
    expect(layout).toContain('addEventListener("focusout"');
    expect(layout).toContain('visualViewport?.addEventListener("resize"');
  });
});
