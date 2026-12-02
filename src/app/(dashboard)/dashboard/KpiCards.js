import Icon from "@/shared/components/Icon";

const fmtCompact = (n) => {
  const v = n || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
};

function Kpi({ label, icon, tint, value, unit, sub }) {
  return (
    <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-muted">{label}</span>
        <div className={`flex size-8 items-center justify-center rounded-xl border ${tint}`}>
          <Icon name={icon} size={15} />
        </div>
      </div>
      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-bold tracking-tight text-text-main">{value}</span>
          {unit ? <span className="font-mono text-xs text-text-muted">{unit}</span> : null}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">{sub}</div>
      </div>
    </article>
  );
}

/**
 * The four summary cards from the reference. Server-rendered: the numbers come from the same
 * repositories the usage page reads, so there is no extra request per poll.
 */
export default function KpiCards({ providers, models, keys, tokens }) {
  return (
    <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi
        label="Active Providers"
        icon="server"
        tint="border-primary/25 bg-primary/10 text-primary"
        value={providers.active}
        unit={`/ ${providers.total} total`}
        sub={
          <>
            <span>{providers.oauth} OAuth</span>
            <span className="text-text-subtle">•</span>
            <span>{providers.keyed} API key</span>
            <span className="text-text-subtle">•</span>
            <span>{providers.custom} custom</span>
          </>
        }
      />
      <Kpi
        label="Active Models"
        icon="cpu"
        tint="border-info/25 bg-info/10 text-info"
        value={models.active}
        unit="models"
        sub={
          <>
            <span>{models.combos} Combos</span>
            <span className="text-text-subtle">•</span>
            <span>last 30d</span>
          </>
        }
      />
      <Kpi
        label="API Keys &amp; Accounts"
        icon="key-round"
        tint="border-success/25 bg-success/10 text-success"
        value={keys.active}
        unit="keys active"
        sub={
          <>
            <span>{keys.apiKeys} keys</span>
            <span className="text-text-subtle">•</span>
            <span>{keys.accounts} accounts</span>
            {keys.paused > 0 ? (
              <>
                <span className="text-text-subtle">•</span>
                <span className="text-warning">{keys.paused} paused</span>
              </>
            ) : null}
          </>
        }
      />
      <Kpi
        label="All-Time Tokens"
        icon="chart-column"
        tint="border-warning/25 bg-warning/10 text-warning"
        value={fmtCompact(tokens.total)}
        unit="tokens"
        sub={
          <>
            <span className="font-mono">
              {fmtCompact(tokens.prompt)} in / {fmtCompact(tokens.completion)} out
            </span>
            {tokens.cached > 0 ? (
              <span className="font-mono text-success" title="Cached tokens are part of the input count">
                {fmtCompact(tokens.cached)} cached
              </span>
            ) : null}
          </>
        }
      />
    </section>
  );
}