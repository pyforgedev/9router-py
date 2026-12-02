"use client";

import { useEffect, useState } from "react";

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `Up ${d}d ${String(h).padStart(2, "0")}h ${m}m`;
  if (h > 0) return `Up ${h}h ${String(m).padStart(2, "0")}m`;
  return m > 0 ? `Up ${m}m` : "Up <1m";
}

/**
 * Router uptime in the header. One request on mount — the telemetry card already polls the same
 * endpoint, but the header lives in a server component and cannot share that state.
 */
export default function UptimeLabel() {
  const [uptime, setUptime] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/system/metrics", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (alive && typeof d.uptimeSeconds === "number") setUptime(d.uptimeSeconds);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (uptime === null) return null;
  return <span className="font-mono text-xs text-text-muted">{formatUptime(uptime)}</span>;
}