"use client";

/**
 * ModelAvailabilityBadge — compact inline status indicator
 *
 * Shows green when every account is in rotation, or amber when something is keeping an
 * account out of it, with a popover for the detail and a clear action.
 *
 * Rows come from `/api/models/availability`, which lists one row per connection and only for
 * state the router actually acts on (model lock, auto-disable, demotion, the owner's switch).
 */

import MaterialIcon from "@/shared/components/MaterialIcon";
import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { AI_PROVIDERS } from "@/shared/constants/providers.js";

/** Registry display name when the id has one; a compatible node keeps its own id, verbatim. */
function providerLabel(id) {
  return AI_PROVIDERS[id]?.name?.trim() || id;
}

const STATUS_CONFIG = {
  cooldown: { icon: "schedule", color: "#f59e0b", label: "Cooldown" },
  "auto-disabled": { icon: "block", color: "#ef4444", label: "Auto-disabled" },
  demoted: { icon: "arrow_downward", color: "#f59e0b", label: "Demoted" },
  off: { icon: "toggle_off", color: "#6b7280", label: "Switched off" },
  unknown: { icon: "help", color: "#6b7280", label: "Unknown" },
};

/** Only these two are clearing by hand; auto-disable recovers on its own timer. */
const CLEARABLE = new Set(["cooldown", "demoted"]);

function rowKey(row) {
  return `${row.connectionId}:${row.model || "account"}`;
}

function formatUntil(until) {
  const ms = new Date(until).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const minutes = Math.ceil(ms / 60000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}

export default function ModelAvailabilityBadge() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [clearing, setClearing] = useState(null);
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const notify = useNotificationStore();

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/models/availability");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // silent fail — will retry
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  // Close popover on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setExpanded(false);
    };
    const handleKey = (e) => {
      if (e.key !== "Escape") return;
      setExpanded(false);
      triggerRef.current?.focus();
    };
    if (expanded) {
      document.addEventListener("mousedown", handleClick);
      document.addEventListener("keydown", handleKey);
    }
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [expanded]);

  const handleClear = async (row) => {
    setClearing(rowKey(row));
    try {
      const res = await fetch("/api/models/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clearCooldown",
          connectionId: row.connectionId,
          model: row.scope === "model" ? row.model : null,
        }),
      });
      if (res.ok) {
        notify.success(`Cleared ${row.connectionName}`);
        await fetchStatus();
      } else {
        const body = await res.json().catch(() => ({}));
        notify.error(body.error || "Failed to clear");
      }
    } catch {
      notify.error("Failed to clear");
    } finally {
      setClearing(null);
    }
  };

  if (loading) return null;

  const rows = data?.models || [];
  const issueCount = data?.unavailableCount ?? rows.filter((m) => m.status !== "off").length;
  const isHealthy = issueCount === 0;

  // Group by provider, keeping the API order (connection priority).
  const byProvider = {};
  rows.forEach((m) => {
    const key = m.provider || "unknown";
    if (!byProvider[key]) byProvider[key] = [];
    byProvider[key].push(m);
  });

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-haspopup="dialog"
        aria-controls="model-status-popover"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
          isHealthy
            ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-500 hover:bg-emerald-500/15"
            : "bg-amber-500/10 border-amber-500/20 text-amber-500 hover:bg-amber-500/15"
        }`}
      >
        <MaterialIcon name={isHealthy ? "verified" : "warning"} size={14} />
        {isHealthy
          ? "All accounts operational"
          : `${issueCount} account${issueCount !== 1 ? "s" : ""} with issues`}
      </button>

      {expanded && (
        <div
          id="model-status-popover"
          role="dialog"
          aria-label="Model status"
          className="absolute top-full right-0 mt-2 w-80 bg-surface border border-border rounded-xl shadow-2xl z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-bg">
            <div className="flex items-center gap-2">
              <span
                style={{ color: isHealthy ? "#22c55e" : "#f59e0b" }}
              >
                <MaterialIcon name={isHealthy ? "verified" : "warning"} size={16} />
              </span>
              <span className="text-sm font-semibold text-text-main">Model Status</span>
            </div>
            <button
              type="button"
              onClick={fetchStatus}
              aria-label="Refresh model status"
              className="p-1 rounded-lg hover:bg-surface text-text-muted hover:text-text-main transition-colors"
              title="Refresh"
            >
              <MaterialIcon name="refresh" size={14} />
            </button>
          </div>

          <div className="px-4 py-3 max-h-60 overflow-y-auto">
            {isHealthy ? (
              <p className="text-sm text-text-muted text-center py-2">
                No account needs attention.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {Object.entries(byProvider).map(([provider, provRows]) => (
                  <div key={provider}>
                    <p className="text-xs font-semibold text-text-main mb-1.5">{providerLabel(provider)}</p>
                    <div className="flex flex-col gap-1">
                      {provRows.map((m) => {
                        const status = STATUS_CONFIG[m.status] || STATUS_CONFIG.unknown;
                        const isClearing = clearing === rowKey(m);
                        const until = m.until ? formatUntil(m.until) : "";
                        const detail = m.scope === "model"
                          ? [m.model, until].filter(Boolean).join(" · ")
                          : [status.label, m.reason, until].filter(Boolean).join(" · ");
                        return (
                          <div
                            key={rowKey(m)}
                            data-row-key={rowKey(m)}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface/30"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="shrink-0" style={{ color: status.color }}>
                                <MaterialIcon name={status.icon} size={14} />
                              </span>
                              <div className="min-w-0">
                                <p
                                  className="text-xs text-text-main truncate"
                                  title={m.lastError || m.connectionName}
                                >
                                  {m.connectionName}
                                </p>
                                <p className="text-[10px] text-text-subtle truncate">
                                  {m.scope === "model" ? (
                                    <span className="font-mono">{detail}</span>
                                  ) : (
                                    detail
                                  )}
                                </p>
                              </div>
                            </div>
                            {CLEARABLE.has(m.status) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleClear(m)}
                                disabled={isClearing}
                                className="text-[10px] px-1.5! py-0.5! shrink-0"
                              >
                                {isClearing ? "..." : "Clear"}
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}