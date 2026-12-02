"use client";

import { useCallback, useEffect, useState } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import MostUsedModels, { TopCombos } from "./MostUsedModels";

/**
 * Most Used Models + Top Combo Routes, both fed by the daily snapshot. Nothing here polls: the
 * payload is cached for 24 h server-side, and Refresh forces a recomputation.
 */
export default function SnapshotCards() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState(null);
  const [sort, setSort] = useState("tokens");
  const [refreshing, setRefreshing] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [latencies, setLatencies] = useState({});
  const notify = useNotificationStore();

  const load = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    try {
      const res = await fetch(`/api/home/summary${force ? "?force=1" : ""}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load the snapshot");
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err.message || "Failed to load the snapshot");
    } finally {
      if (force) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const pingRoutes = async () => {
    if (pinging || !snapshot?.combos?.length) return;
    setPinging(true);
    const results = {};
    try {
      for (const combo of snapshot.combos) {
        try {
          const res = await fetch("/api/combos/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: combo.name }),
          });
          const data = await res.json();
          results[combo.name] = { ok: res.ok && typeof data.latencyMs === "number", ms: data.latencyMs, error: data.error };
        } catch (err) {
          results[combo.name] = { ok: false, error: err.message };
        }
        setLatencies({ ...results });
      }
      const ok = Object.values(results).filter((r) => r.ok).length;
      if (ok === snapshot.combos.length) notify.success(`All ${ok} combo routes responded`);
      else notify.error(`${ok}/${snapshot.combos.length} combo routes responded`);
    } finally {
      setPinging(false);
    }
  };

  const models = snapshot?.topModels || [];
  const sortedModels =
    sort === "tokens" ? models : [...models].sort((a, b) => b.requests - a.requests);

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <div className="relative">
          <MostUsedModels models={sortedModels} sort={sort} onSortChange={setSort} />
          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing}
            className="absolute right-5 top-14 inline-flex items-center gap-1 font-mono text-[10px] text-text-muted transition-colors hover:text-text-main disabled:opacity-50"
            title={snapshot?.computedAt ? `Snapshot built ${new Date(snapshot.computedAt).toLocaleString()}` : undefined}
          >
            {refreshing ? "refreshing..." : snapshot?.computedAt ? `as of ${new Date(snapshot.computedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : "loading..."}
          </button>
        </div>
        {error ? <p className="mt-2 px-1 text-xs text-danger">{error}</p> : null}
      </div>
      <div className="lg:col-span-5">
        <TopCombos
          combos={snapshot?.combos || []}
          attributionSince={snapshot?.attributionSince}
          onPing={pingRoutes}
          pinging={pinging}
          latencies={latencies}
        />
      </div>
    </section>
  );
}