import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// `Icon` renders null for a name that has no entry in PATHS — no error, no placeholder. A typo or a
// lucide rename (`alert-triangle` → `triangle-alert`) therefore ships as a silently missing glyph,
// which is how the API Endpoint card lost its header icon. This test walks every literal name used
// with <Icon> and asserts the component can draw it.
const ROOT = new URL("../../src", import.meta.url).pathname;
const iconSource = readFileSync(join(ROOT, "shared/components/Icon.js"), "utf-8");

const pathsBlock = iconSource.slice(iconSource.indexOf("const PATHS = {"), iconSource.indexOf("export const MATERIAL_TO_LUCIDE"));
const available = new Set(
  [...pathsBlock.matchAll(/^\s*(?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*\[/gm)].map((m) => m[1] || m[2]),
);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (["node_modules", ".next", ".git"].includes(entry)) continue;
      walk(full, files);
    } else if (entry.endsWith(".js")) {
      files.push(full);
    }
  }
  return files;
}

const used = new Map(); // name -> first file that uses it
for (const file of walk(ROOT)) {
  const source = readFileSync(file, "utf-8");
  for (const match of source.matchAll(/<Icon[^>]*?\sname="([a-z0-9-]+)"/g)) {
    if (!used.has(match[1])) used.set(match[1], file.replace(`${ROOT}/`, ""));
  }
  // name={cond ? "a" : "b"}
  for (const match of source.matchAll(/<Icon[^>]*?\sname=\{[^}]*?\?\s*"([a-z0-9-]+)"\s*:\s*"([a-z0-9-]+)"/g)) {
    for (const name of [match[1], match[2]]) if (!used.has(name)) used.set(name, file.replace(`${ROOT}/`, ""));
  }
}

describe("Icon names resolve to a drawn path", () => {
  it("every literal <Icon name> has an entry in PATHS", () => {
    const missing = [...used.entries()].filter(([name]) => !available.has(name));
    expect(missing, `missing PATHS entries: ${missing.map(([n, f]) => `${n} (${f})`).join(", ")}`).toEqual([]);
  });

  it("the icons the Endpoint page depends on are available", () => {
    for (const name of ["link-2", "cloud", "shield", "key-round", "search", "copy", "trash-2", "square", "triangle-alert", "plus", "x"]) {
      expect(available.has(name), `${name} is missing from PATHS`).toBe(true);
    }
  });

  // A splice that swaps a Material span for <MaterialIcon> must carry the import with it. Missing one
  // builds fine and only fails at runtime, where the whole page renders "This page couldn't load".
  it("every file using <MaterialIcon> imports it", () => {
    const missing = walk(ROOT)
      .filter((file) => {
        const source = readFileSync(file, "utf-8");
        return source.includes("<MaterialIcon") && !/import\s+MaterialIcon\s+from/.test(source);
      })
      .map((file) => file.replace(`${ROOT}/`, ""));
    expect(missing, `files using <MaterialIcon> without importing it: ${missing.join(", ")}`).toEqual([]);
  });
});