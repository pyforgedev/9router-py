/**
 * Host telemetry for the dashboard home card.
 *
 * Server only: reads /proc and the cgroup filesystem. Node stdlib is enough — the numbers were
 * probed on the production container and every field below came back populated:
 * os.totalmem() 11.6 GB, os.cpus().length 2, fs.statfsSync('/') 95.8 GB, cgroup keys present.
 *
 * The parsers are exported separately so they can be tested against fixtures instead of the
 * machine the test runs on.
 */

import fs from "node:fs";
import os from "node:os";

// 500 ms: a 200 ms window is jittery on a busy 2-vCPU box and disagreed with loadavg.
export const STAT_SAMPLE_MS = 500;
export const DEFAULT_DISK_PATHS = ["/"];

const CGROUP_ROOT = "/sys/fs/cgroup";

function readText(path) {
  try {
    return fs.readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/**
 * /proc/meminfo → bytes.
 *
 * Split follows what `free -m` shows: apps own what is neither free nor reclaimable page cache,
 * and the cache segment is the reclaimable part (Buffers + Cached + SReclaimable - Shmem). The
 * headline "used" is the two added together, which is the composition the reference bar draws.
 */
export function parseMeminfo(text) {
  if (!text) return null;
  const kb = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Za-z()_]+):\s+(\d+)\s*kB/.exec(line.trim());
    if (m) kb[m[1]] = Number(m[2]);
  }
  if (!kb.MemTotal) return null;

  const toBytes = (v) => (v || 0) * 1024;
  const totalBytes = toBytes(kb.MemTotal);
  const freeBytes = toBytes(kb.MemFree);
  const availableBytes = toBytes(kb.MemAvailable ?? kb.MemFree);
  const cacheKb = Math.max(0, (kb.Buffers || 0) + (kb.Cached || 0) + (kb.SReclaimable || 0) - (kb.Shmem || 0));
  const cacheBytes = Math.min(totalBytes, toBytes(cacheKb));
  const appBytes = Math.max(0, totalBytes - freeBytes - cacheBytes);

  return {
    totalBytes,
    freeBytes,
    appBytes,
    cacheBytes,
    usedBytes: appBytes + cacheBytes,
    availableBytes,
    swapTotalBytes: toBytes(kb.SwapTotal),
    swapFreeBytes: toBytes(kb.SwapFree),
  };
}

/** First aggregate line of /proc/stat → cumulative jiffies. */
export function parseCpuStat(text) {
  if (!text) return null;
  const line = text.split("\n").find((l) => l.startsWith("cpu "));
  if (!line) return null;
  const parts = line.trim().split(/\s+/).slice(1).map(Number);
  if (parts.length < 4 || parts.some(Number.isNaN)) return null;
  const idle = parts[3] + (parts[4] || 0); // idle + iowait
  const total = parts.reduce((a, b) => a + b, 0);
  return { idle, total };
}

/** Percent busy between two cumulative samples. */
export function computeCpuPercent(prev, next) {
  if (!prev || !next) return null;
  const totalDelta = next.total - prev.total;
  const idleDelta = next.idle - prev.idle;
  if (totalDelta <= 0) return null;
  const busy = ((totalDelta - idleDelta) / totalDelta) * 100;
  return Math.min(100, Math.max(0, Number(busy.toFixed(1))));
}

export function readDiskUsage(paths = DEFAULT_DISK_PATHS) {
  const out = [];
  for (const mount of paths) {
    try {
      const s = fs.statfsSync(mount);
      const totalBytes = s.blocks * s.bsize;
      const freeBytes = s.bavail * s.bsize; // what a non-root process can still use
      const usedBytes = (s.blocks - s.bfree) * s.bsize;
      const duplicate = out.some((d) => d.totalBytes === totalBytes && d.usedBytes === usedBytes);
      if (duplicate) continue; // / and DATA_DIR often live on the same overlay
      out.push({
        mount,
        totalBytes,
        usedBytes,
        freeBytes,
        usedPercent: totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0,
      });
    } catch {
      // A path that does not exist on this platform is skipped, not fatal.
    }
  }
  return out;
}

/**
 * cgroup v2 limits. Returns null when the process is not in a container (no cgroup files), so the
 * card can hide the line entirely. A value of "max" means "no cap".
 */
export function readContainerLimits(root = CGROUP_ROOT) {
  const memMax = readText(`${root}/memory.max`);
  const memCurrent = readText(`${root}/memory.current`);
  const cpuMax = readText(`${root}/cpu.max`);
  if (memMax === null && cpuMax === null) return null;

  const memoryMax = memMax?.trim() ?? null;
  const cpuMaxRaw = cpuMax?.trim() ?? null;
  let cpuQuotaCores = null;
  if (cpuMaxRaw && !cpuMaxRaw.startsWith("max")) {
    const [quota, period] = cpuMaxRaw.split(/\s+/).map(Number);
    if (quota > 0 && period > 0) cpuQuotaCores = Number((quota / period).toFixed(2));
  }

  return {
    memoryMax: memoryMax === "max" ? null : Number(memoryMax),
    memoryCurrentBytes: memCurrent ? Number(memCurrent.trim()) : null,
    cpuMaxCores: cpuQuotaCores,
    unlimited: memoryMax === "max" && (cpuMaxRaw === null || cpuMaxRaw.startsWith("max")),
  };
}

function sampleCpuStat() {
  return parseCpuStat(readText("/proc/stat"));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Full payload for GET /api/system/metrics. A single call takes two /proc/stat samples so the
 * percentage is valid on the first request without any module-level state.
 */
export async function collectSystemMetrics({
  diskPaths = DEFAULT_DISK_PATHS,
  sampleMs = STAT_SAMPLE_MS,
  prevCpu = null,
} = {}) {
  const cpuBefore = prevCpu || sampleCpuStat();
  let cpuAfter = null;
  if (!prevCpu) {
    await sleep(sampleMs);
    cpuAfter = sampleCpuStat();
  }

  const cpus = os.cpus();
  const loadavg = typeof os.loadavg === "function" ? os.loadavg() : [0, 0, 0];

  return {
    cpu: {
      percent: prevCpu ? computeCpuPercent(prevCpu, cpuBefore) : computeCpuPercent(cpuBefore, cpuAfter),
      cores: cpus.length,
      model: cpus[0]?.model?.trim() || "unknown",
      loadavg: loadavg.map((n) => Number(n.toFixed(2))),
    },
    memory: parseMeminfo(readText("/proc/meminfo")),
    disk: readDiskUsage(diskPaths),
    container: readContainerLimits(),
    uptimeSeconds: Math.round(process.uptime()),
    hostUptimeSeconds: Math.round(os.uptime()),
    platform: os.platform(),
    sampledAt: new Date().toISOString(),
  };
}