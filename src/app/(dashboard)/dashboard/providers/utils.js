export const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "none", label: "No connection" },
];

// noAuth providers (e.g. free proxies) are always usable even though they
// never have a stored connection record, so they never fall into "none".
export function getConnectionStatus(stats, isNoAuth = false) {
  if (isNoAuth) return "active";
  if (!stats || stats.total === 0) return "none";
  return stats.allDisabled ? "inactive" : "active";
}

export function matchesStatusFilter(statusFilter, stats, isNoAuth = false) {
  if (statusFilter === "all") return true;
  return getConnectionStatus(stats, isNoAuth) === statusFilter;
}

// Footer line of a provider card: the human-readable counterpart of
// getConnectionStatus. noAuth lanes (OpenCode Free, mimo-free, …) have no
// connection record by design, so they read "Ready" instead of "Not connected".
export function getProviderStatusLine(stats, isNoAuth = false) {
  const { connected = 0, error = 0, errorCode = null, total = 0, allDisabled = false } = stats || {};
  if (isNoAuth) return { text: "Ready", tone: "ok" };
  if (!total) return { text: "Not connected", tone: "muted" };
  if (allDisabled) return { text: `${connected} connected · Paused`, tone: "warn" };

  const parts = [`${connected} connected`];
  if (error > 0) parts.push(`${error} error${errorCode ? ` (${errorCode})` : ""}`);
  return { text: parts.join(" · "), tone: error > 0 ? "error" : "ok" };
}

export function sortProviderCards(cards) {
  const isReady = ({ info, stats }) => !stats.allDisabled && Boolean(info.noAuth || stats.hasActiveConnection);
  return [...cards].sort((a, b) =>
    Number(isReady(b)) - Number(isReady(a)) ||
    (a.info.priority ?? 999) - (b.info.priority ?? 999) ||
    (a.info.name || "").localeCompare(b.info.name || ""),
  );
}
