"use client";

import Icon from "@/shared/components/Icon";

const fmtCompact = (n) => {
  const v = n || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
};

const fmtDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
};

/**
 * Top models from the daily snapshot: ranked by tokens, share bar, cached latency badge. Sort is
 * local (tokens or requests) because both numbers are already in the payload.
 */
export default function MostUsedModels({ models = [], sort, onSortChange, computedAt, onRefresh, refreshing, windowDays = 30 }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-text-main">Most Used Models</h2>
          <p className="mt-0.5 text-[11px] text-text-muted">
            Top routed models by cumulative volume
          </p>
        </div>
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-2/60 p-0.5">
          {[
            { value: "tokens", label: "Tokens" },
            { value: "requests", label: "Requests" },
          ].map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onSortChange(s.value)}
              aria-pressed={sort === s.value}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                sort === s.value ? "bg-surface text-text-main shadow-sm" : "text-text-muted hover:text-text-main"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {models.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-text-muted">
            No usage recorded in this window.
          </p>
        ) : (
          models.map((m, idx) => {
            const value = sort === "tokens" ? m.tokens : m.requests;
            const max = Math.max(...models.map((x) => (sort === "tokens" ? x.tokens : x.requests)), 1);
            const width = Math.max(1.5, (value / max) * 100);
            return (
              <div key={`${m.model}-${m.provider}`} className="space-y-2 rounded-xl border border-border bg-surface-2/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`w-5 font-mono text-[11px] font-semibold ${idx === 0 ? "text-primary" : "text-text-muted"}`}>
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-text-main" title={m.model}>
                        {m.model}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-text-muted">
                        <span className="truncate">{m.provider}</span>
                        <span className="text-text-subtle">•</span>
                        <span className="font-mono">
                          {sort === "tokens" ? `${m.requests.toLocaleString()} req` : `${fmtCompact(m.tokens)} tok`}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {m.latencyMedianMs ? (
                      <span
                        className="hidden items-center gap-1 rounded border border-success/25 bg-success/10 px-1.5 py-0.5 font-mono text-[10px] text-success sm:inline-flex"
                        title={`Median of ${m.latencySamples} retained samples in the snapshot window`}
                      >
                        {m.latencyMedianMs}ms
                      </span>
                    ) : null}
                    <div className="text-right">
                      <div className="font-mono text-xs font-semibold text-text-main">
                        {sort === "tokens" ? `${fmtCompact(m.tokens)} tok` : `${m.requests.toLocaleString()} req`}
                      </div>
                      <div className="font-mono text-[10px] text-text-muted">{(m.share * 100).toFixed(1)}%</div>
                    </div>
                  </div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-text-muted/25">
                  <div
                    className={`h-full rounded-full ${idx === 0 ? "bg-primary" : "bg-text-muted/60"}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border pt-2 font-mono text-[10px] text-text-muted">
        <span>window: last {windowDays} days</span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="underline decoration-dotted underline-offset-2 transition-colors hover:text-text-main disabled:opacity-50"
          title="Rebuild the snapshot now"
        >
          {refreshing
            ? "refreshing..."
            : computedAt
              ? `as of ${new Date(computedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
              : "loading..."}
        </button>
      </div>
    </div>
  );
}

export function TopCombos({ combos = [], attributionSince, onPing, pinging, latencies = {} }) {
  const since = fmtDate(attributionSince);
  return (
    <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-text-main">Top Combo Routes</h2>
            <p className="mt-0.5 text-[11px] text-text-muted">
              {since ? `Hits counted since ${since}` : "Hits start counting after the next release"}
            </p>
          </div>
          <button
            type="button"
            onClick={onPing}
            disabled={pinging}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-[11px] font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
          >
            <Icon name="activity" size={13} className={pinging ? "animate-pulse text-success" : "text-success"} />
            {pinging ? "Pinging" : "Ping Routes"}
          </button>
        </div>

        <div className="space-y-2.5">
          {combos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-text-muted">
              No combos configured.
            </p>
          ) : (
            combos.map((c) => (
              <div key={c.name} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/40 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                    <Icon name="layers" size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-text-main">{c.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-text-muted">
                      <span>{c.models} models</span>
                      {c.lastHitAt ? (
                        <>
                          <span className="text-text-subtle">•</span>
                          <span className="font-mono">last {fmtDate(c.lastHitAt)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {latencies[c.name] ? (
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                        latencies[c.name].ok
                          ? "border-success/25 bg-success/10 text-success"
                          : "border-danger/25 bg-danger/10 text-danger"
                      }`}
                      title={latencies[c.name].ok ? "Measured by the combo test endpoint" : latencies[c.name].error || "test failed"}
                    >
                      {latencies[c.name].ok ? `${latencies[c.name].ms}ms` : "failed"}
                    </span>
                  ) : null}
                  <div className="text-right">
                    <div className="font-mono text-xs font-medium text-text-main">
                      {c.hits > 0 ? `${fmtCompact(c.hits)} hits` : "—"}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}