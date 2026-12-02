"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const RANGES = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "all", label: "All Time" },
];

const fmtCompact = (n) => {
  const v = n || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(v));
};

function RangeSwitch({ value, onChange }) {
  return (
    <div
      role="tablist"
      aria-label="Token usage range"
      className="inline-flex items-center gap-0.5 rounded-xl border border-border bg-surface-2/60 p-0.5"
    >
      {RANGES.map((r) => {
        const active = r.value === value;
        return (
          <button
            key={r.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(r.value)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
              active ? "bg-surface text-text-main shadow-sm" : "text-text-muted hover:text-text-main"
            }`}
          >
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Token usage card: input vs output stacked bars plus the in/out/cached strip. Every range switch
 * fetches once; nothing polls here, because the underlying aggregates are not live numbers.
 */
export default function TokenUsageCard({ initialRange = "all" }) {
  const [range, setRange] = useState(initialRange);
  const [series, setSeries] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (period) => {
    setLoading(true);
    setError(null);
    try {
      const [chartRes, statsRes] = await Promise.all([
        fetch(`/api/usage/chart?period=${period}`, { cache: "no-store" }),
        fetch(`/api/usage/stats?period=${period}`, { cache: "no-store" }),
      ]);
      const chart = await chartRes.json();
      const st = await statsRes.json();
      if (!chartRes.ok) throw new Error(chart.error || "Failed to load chart");
      if (!statsRes.ok) throw new Error(st.error || "Failed to load stats");
      setSeries(Array.isArray(chart) ? chart : []);
      setStats(st);
    } catch (err) {
      setError(err.message || "Failed to load usage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(range);
  }, [range, load]);

  const totalRequests = stats?.totalRequests || 0;
  const prompt = stats?.totalPromptTokens || 0;
  const completion = stats?.totalCompletionTokens || 0;
  const cached = stats?.totalCachedTokens || 0;
  const avgPerRequest = totalRequests > 0 ? Math.round((prompt + completion) / totalRequests) : 0;

  return (
    <section className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-text-main">Token Usage</h2>
          <p className="mt-0.5 text-[11px] text-text-muted">
            {range === "24h" ? "Last 24 hours" : range === "7d" ? "Last 7 days" : "All-time"} prompt &amp; completion, per {range === "24h" ? "hour" : "day"}
          </p>
        </div>
        <RangeSwitch value={range} onChange={setRange} />
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Input", value: prompt, dot: "bg-primary", mono: "text-text-main" },
          { label: "Output", value: completion, dot: "bg-info", mono: "text-text-main" },
          { label: "Cache Saved", value: cached, dot: "bg-success", mono: "text-success" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-surface-2/40 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
              <span className={`size-2 rounded-full ${s.dot}`} />
              <span>{s.label}</span>
            </div>
            <div className={`mt-0.5 font-mono text-base font-bold sm:text-lg ${s.mono}`}>{fmtCompact(s.value)}</div>
          </div>
        ))}
      </div>

      <div className="relative h-56 w-full">
        {error ? (
          <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>
        ) : loading ? (
          <div className="flex h-full items-center justify-center text-xs text-text-muted">Loading...</div>
        ) : series.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-text-muted">No usage recorded for this range.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-text-muted)" strokeOpacity={0.16} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--color-text-muted)", fontSize: 10, fontFamily: "var(--font-mono)" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis
                label={{ value: "tokens", angle: -90, position: "insideLeft", offset: 12, style: { fill: "var(--color-text-subtle)", fontSize: 9, fontFamily: "var(--font-mono)" } }}
                tick={{ fill: "var(--color-text-muted)", fontSize: 10, fontFamily: "var(--font-mono)" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={fmtCompact}
                width={64}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 12,
                  fontSize: 11,
                  fontFamily: "var(--font-mono)",
                }}
                labelStyle={{ color: "var(--color-text-muted)" }}
                formatter={(v, name) => [fmtCompact(v), name === "promptTokens" ? "Input" : "Output"]}
              />
              <Bar dataKey="promptTokens" stackId="t" fill="var(--color-primary)" radius={[0, 0, 0, 0]} maxBarSize={28} />
              <Bar dataKey="completionTokens" stackId="t" fill="var(--color-info)" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 font-mono text-[11px] text-text-muted">
        <span>{totalRequests.toLocaleString()} requests</span>
        <span>Avg {avgPerRequest.toLocaleString()} tok/req</span>
      </div>
    </section>
  );
}