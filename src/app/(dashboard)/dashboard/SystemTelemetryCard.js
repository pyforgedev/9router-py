"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import Icon from "@/shared/components/Icon";

const POLL_MS = 3000;
const SPARK_SAMPLES = 60;

const gb = (bytes) => (bytes || 0) / 1024 ** 3;
const fmtGb = (bytes) => `${gb(bytes).toFixed(2)} GB`;
const pct = (v) => `${(v || 0).toFixed(1)}%`;

/** Mirror of the reference thresholds: accent normally, amber past 60, red past 80. */
function barColor(percent) {
  if (percent > 80) return "bg-danger";
  if (percent > 60) return "bg-warning";
  return "bg-primary";
}

function Sparkline({ values }) {
  const w = 240;
  const h = 36;
  if (values.length < 2) return <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full" aria-hidden="true" />;
  const max = Math.max(60, ...values);
  const step = w / (values.length - 1);
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 4 - (v / max) * (h - 8)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-9 w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="cpu-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${points.join(" ")} ${w},${h}`} fill="url(#cpu-grad)" />
      <polyline points={points.join(" ")} fill="none" stroke="var(--color-primary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Row({ icon, tint, label, hint, value, percent, barClass, footer, children }) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface-2/40 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name={icon} size={14} className={tint} />
          <span className="text-xs font-semibold text-text-main">{label}</span>
          {hint ? <span className="font-mono text-[10px] text-text-muted">{hint}</span> : null}
        </div>
        <div className="flex shrink-0 items-baseline gap-2">
          {value ? <span className="font-mono text-[11px] text-text-muted">{value}</span> : null}
          <span className="font-mono text-sm font-bold text-text-main">{pct(percent)}</span>
        </div>
      </div>
      <div className={`h-1.5 w-full overflow-hidden rounded-full bg-text-muted/25 ${barClass === "split" ? "flex" : ""}`}>
        {barClass === "split" ? children : <div className={`h-full rounded-full transition-[width] duration-500 ${barColor(percent)}`} style={{ width: `${Math.min(100, percent)}%`, minWidth: percent > 0 ? 2 : 0 }} />}
      </div>
      {children && barClass !== "split" ? children : null}
      {footer ? (
        <div className="flex items-center justify-between gap-2 pt-0.5 font-mono text-[10px] text-text-muted">{footer}</div>
      ) : null}
    </div>
  );
}

Row.propTypes = {
  icon: PropTypes.string.isRequired,
  tint: PropTypes.string,
  label: PropTypes.string.isRequired,
  hint: PropTypes.string,
  value: PropTypes.string,
  percent: PropTypes.number,
  barClass: PropTypes.string,
  footer: PropTypes.node,
  children: PropTypes.node,
};

/**
 * Host telemetry card: CPU (with load and sparkline), RAM split into app vs cache, storage, and a
 * container-limit line when cgroup caps exist. Polls every 3 s and stops while the tab is hidden;
 * the sparkline is a client-side ring buffer, so a reload starts it over.
 */
export default function SystemTelemetryCard() {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/system/metrics", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to read metrics");
      if (!alive.current) return;
      setMetrics(data);
      setError(null);
      setHistory((prev) => {
        const next = [...prev, data.cpu?.percent ?? 0];
        return next.length > SPARK_SAMPLES ? next.slice(next.length - SPARK_SAMPLES) : next;
      });
    } catch (err) {
      if (alive.current) setError(err.message || "Failed to read metrics");
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      load();
    }, POLL_MS);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, [load]);

  const refreshNow = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const cpu = metrics?.cpu;
  const mem = metrics?.memory;
  const root = metrics?.disk?.find((d) => d.mount === "/") || metrics?.disk?.[0];
  const dataDisk = metrics?.disk?.find((d) => d.mount !== root?.mount);
  const container = metrics?.container;
  const memPercent = mem ? (mem.usedBytes / mem.totalBytes) * 100 : 0;
  const appPercent = mem ? (mem.appBytes / mem.totalBytes) * 100 : 0;
  const cachePercent = mem ? (mem.cacheBytes / mem.totalBytes) * 100 : 0;

  return (
    <section className="h-full rounded-2xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-text-main">System Telemetry</h2>
          <p className="mt-0.5 text-[11px] text-text-muted">
            Live host CPU, memory, and storage footprint
            {metrics?.sampledAt ? (
              <span className="ml-1.5 font-mono text-[10px]">
                sampled {new Date(metrics.sampledAt).toLocaleTimeString("en-GB", { hour12: false })}
              </span>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={refreshNow}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-[11px] font-medium text-text-main transition-colors hover:bg-surface-2"
        >
          <Icon name="refresh-cw" size={12} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {error ? (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="space-y-3" aria-live="polite">
        <Row
          icon="activity"
          tint="text-primary"
          label="CPU Usage"
          hint={cpu ? `${cpu.cores} vCPU` : undefined}
          value={cpu ? `load ${cpu.loadavg?.[0]?.toFixed(2) ?? "0.00"}/${cpu.cores}` : undefined}
          percent={cpu?.percent ?? 0}
        >
          <Sparkline values={history} />
        </Row>

        <Row
          icon="memory-stick"
          tint="text-info"
          label="Memory (RAM)"
          value={mem ? `${fmtGb(mem.usedBytes)} / ${fmtGb(mem.totalBytes)}` : undefined}
          percent={memPercent}
          barClass="split"
          footer={
            mem ? (
              <>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-info" />
                  Router &amp; workers: {fmtGb(mem.appBytes)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-info/60" />
                  Cache: {fmtGb(mem.cacheBytes)}
                </span>
              </>
            ) : null
          }
        >
          <div className="h-full bg-info" style={{ width: `${appPercent}%` }} />
          <div className="h-full bg-info/60" style={{ width: `${cachePercent}%` }} />
        </Row>

        {root ? (
          <Row
            icon="hard-drive"
            tint="text-success"
            label="Storage"
            value={`${fmtGb(root.usedBytes)} / ${fmtGb(root.totalBytes)}`}
            percent={root.usedPercent}
            footer={
              <>
                <span>{dataDisk ? `Data volume: ${fmtGb(dataDisk.usedBytes)} used` : `Free: ${fmtGb(root.freeBytes)}`}</span>
                <span>mount {root.mount}</span>
              </>
            }
          />
        ) : null}

        {container ? (
          <p className="px-1 font-mono text-[10px] text-text-muted">
            container limit:{" "}
            {container.unlimited
              ? "unlimited"
              : [
                  container.cpuMaxCores ? `${container.cpuMaxCores} vCPU` : null,
                  container.memoryMax ? fmtGb(container.memoryMax) : null,
                ]
                  .filter(Boolean)
                  .join(" / ") || "unset"}
            {container.memoryCurrentBytes ? ` — using ${fmtGb(container.memoryCurrentBytes)}` : ""}
          </p>
        ) : null}
      </div>
    </section>
  );
}