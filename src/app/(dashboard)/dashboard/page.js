import { getUsageStats } from "@/lib/usageDb";
import {
  getProviderConnections,
  getProviderNodes,
  getApiKeys,
  getCombos,
  getCustomModels,
} from "@/lib/localDb";
import SystemTelemetryCard from "./SystemTelemetryCard";
import KpiCards from "./KpiCards";
import TokenUsageCard from "./TokenUsageCard";
import UptimeLabel from "./UptimeLabel";
import SnapshotCards from "./SnapshotCards";

export const dynamic = "force-dynamic";

const isActive = (row) => row.isActive !== false;

/**
 * Home. The Endpoint & Key page that used to render here lives at /dashboard/endpoint, which is
 * where the sidebar already points, so no existing link changed meaning.
 *
 * KPI numbers are read server-side from the same repositories the usage page uses; the token card
 * fetches its own ranges because it switches between 24h / 7d / all without a page reload.
 */
export default async function HomePage() {
  const [stats30d, statsAll, connections, nodes, apiKeys, combos, customModels] = await Promise.all([
    getUsageStats("30d").catch(() => null),
    getUsageStats("all").catch(() => null),
    getProviderConnections().catch(() => []),
    getProviderNodes().catch(() => []),
    getApiKeys().catch(() => []),
    getCombos().catch(() => []),
    getCustomModels().catch(() => []),
  ]);

  const activeConnections = (connections || []).filter(isActive);
  const providerIds = new Set([...activeConnections.map((c) => c.provider), ...(nodes || []).map((n) => n.id)]);
  const oauthProviders = new Set(activeConnections.filter((c) => c.authType === "oauth").map((c) => c.provider));
  const keyProviders = new Set(activeConnections.filter((c) => c.authType !== "oauth").map((c) => c.provider));
  const providers = {
    active: new Set(activeConnections.map((c) => c.provider)).size,
    total: providerIds.size,
    // Provider counts, not account counts: 25 connections on one provider is still one provider.
    oauth: oauthProviders.size,
    custom: (nodes || []).length,
    keyed: keyProviders.size,
  };

  const recentModels = new Set(Object.keys(stats30d?.byModel || {}));
  const models = {
    active: new Set([...recentModels, ...(customModels || []).map((m) => m.id)]).size,
    combos: (combos || []).length,
  };

  const activeKeys = (apiKeys || []).filter(isActive);
  const keys = {
    active: activeKeys.length,
    apiKeys: activeKeys.length,
    accounts: activeConnections.length,
    paused: (connections || []).length - activeConnections.length,
  };

  const tokens = {
    prompt: statsAll?.totalPromptTokens || 0,
    completion: statsAll?.totalCompletionTokens || 0,
    cached: statsAll?.totalCachedTokens || 0,
    total: (statsAll?.totalPromptTokens || 0) + (statsAll?.totalCompletionTokens || 0),
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-text-main sm:text-2xl">Dashboard</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 font-mono text-xs text-success">
              <span className="size-1.5 rounded-full bg-success" />
              Router Online
            </span>
            <UptimeLabel />
          </div>
          <p className="mt-1 text-xs text-text-muted sm:text-sm">
            Real-time overview of connected providers, host telemetry, and token consumption.
          </p>
        </div>
      </header>

      <KpiCards providers={providers} models={models} keys={keys} tokens={tokens} />

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SystemTelemetryCard />
        </div>
        <div className="lg:col-span-7">
          <TokenUsageCard />
        </div>
      </section>

      <SnapshotCards />
    </div>
  );
}