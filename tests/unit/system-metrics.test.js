import { describe, it, expect } from "vitest";
import {
  parseMeminfo,
  parseCpuStat,
  computeCpuPercent,
  readContainerLimits,
  readDiskUsage,
} from "../../src/shared/services/systemMetrics.js";

const MEMINFO = `MemTotal:       12280820 kB
MemFree:          918552 kB
MemAvailable:    9042112 kB
Buffers:          640448 kB
Cached:          4901820 kB
SwapCached:            0 kB
SReclaimable:     312044 kB
Shmem:            140592 kB
SwapTotal:             0 kB
SwapFree:              0 kB
`;

describe("parseMeminfo", () => {
  it("reads totals and free memory in bytes", () => {
    const m = parseMeminfo(MEMINFO);
    expect(m.totalBytes).toBe(12280820 * 1024);
    expect(m.freeBytes).toBe(918552 * 1024);
    expect(m.availableBytes).toBe(9042112 * 1024);
  });

  it("splits memory into app and cache the way free -m does", () => {
    const m = parseMeminfo(MEMINFO);
    const cacheKb = 640448 + 4901820 + 312044 - 140592; // Buffers + Cached + SReclaimable - Shmem
    expect(m.cacheBytes).toBe(cacheKb * 1024);
    expect(m.appBytes).toBe(m.totalBytes - m.freeBytes - cacheKb * 1024);
    expect(m.usedBytes).toBe(m.appBytes + m.cacheBytes);
  });

  it("never reports a negative app share when cache is large", () => {
    // A cache-heavy box: free 2.6 GB, cache 5 GB of a 12 GB host.
    const heavy = `MemTotal:       12211396 kB
MemFree:         2689024 kB
MemAvailable:    7750040 kB
Buffers:          600000 kB
Cached:          3711380 kB
SReclaimable:    1216396 kB
Shmem:              4776 kB
`;
    const m = parseMeminfo(heavy);
    expect(m.appBytes).toBeGreaterThanOrEqual(0);
    expect(m.cacheBytes + m.appBytes).toBe(m.totalBytes - m.freeBytes);
  });

  it("returns null for input that is not meminfo", () => {
    expect(parseMeminfo("")).toBeNull();
    expect(parseMeminfo("hello")).toBeNull();
  });
});

describe("parseCpuStat / computeCpuPercent", () => {
  const before = parseCpuStat("cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0 0 0 0 0 0\n");
  const after = parseCpuStat("cpu  140 0 120 840 0 0 0 0 0 0\ncpu0 70 0 60 420 0 0 0 0 0 0\n");

  it("parses the aggregate line only", () => {
    expect(before).toEqual({ idle: 800, total: 1000 });
    expect(after).toEqual({ idle: 840, total: 1100 });
  });

  it("counts iowait as idle", () => {
    expect(parseCpuStat("cpu  10 0 10 70 10 0 0 0 0 0\n")).toEqual({ idle: 80, total: 100 });
  });

  it("computes busy percent from the delta, not the absolute counters", () => {
    // delta total 100, delta idle 40 -> 60% busy
    expect(computeCpuPercent(before, after)).toBe(60);
  });

  it("returns null when there is no delta or no samples", () => {
    expect(computeCpuPercent(before, before)).toBeNull();
    expect(computeCpuPercent(null, after)).toBeNull();
  });
});

describe("readContainerLimits", () => {
  it("reads 'max' as unlimited, matching the production box", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cg-"));
    fs.writeFileSync(path.join(dir, "memory.max"), "max\n");
    fs.writeFileSync(path.join(dir, "memory.current"), "215789568\n");
    fs.writeFileSync(path.join(dir, "cpu.max"), "max 100000\n");

    const limit = readContainerLimits(dir);
    expect(limit.unlimited).toBe(true);
    expect(limit.memoryMax).toBeNull();
    expect(limit.cpuMaxCores).toBeNull();
    expect(limit.memoryCurrentBytes).toBe(215789568);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("converts a cpu quota to cores", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cg2-"));
    fs.writeFileSync(path.join(dir, "memory.max"), String(4 * 1024 ** 3));
    fs.writeFileSync(path.join(dir, "cpu.max"), "200000 100000\n");

    const limit = readContainerLimits(dir);
    expect(limit.unlimited).toBe(false);
    expect(limit.memoryMax).toBe(4 * 1024 ** 3);
    expect(limit.cpuMaxCores).toBe(2);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("returns null when the process is not in a container", () => {
    expect(readContainerLimits("/nonexistent-cgroup-root")).toBeNull();
  });
});

describe("readDiskUsage", () => {
  it("reports the root filesystem with sane numbers", () => {
    const [root] = readDiskUsage(["/"]);
    expect(root.mount).toBe("/");
    expect(root.totalBytes).toBeGreaterThan(0);
    expect(root.usedBytes).toBeGreaterThanOrEqual(0);
    expect(root.usedPercent).toBeGreaterThan(0);
    expect(root.usedPercent).toBeLessThanOrEqual(100);
  });

  it("skips paths that do not exist instead of throwing", () => {
    expect(readDiskUsage(["/definitely-not-a-mount"])).toEqual([]);
  });
});