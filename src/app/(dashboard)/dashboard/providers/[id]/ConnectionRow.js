"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import PropTypes from "prop-types";
import { Toggle, Tooltip, Icon } from "@/shared/components";
import CooldownTimer from "./CooldownTimer";

function formatAge(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "now";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function ConnectionRow({ connection, proxyPools, isOAuth, isFirst, isLast, isLastUsed = false, onMoveUp, onMoveDown, onToggleActive, onEnable, onUpdateProxy, onEdit, onDelete, oneByOneStatus = null, autoPing = null, isSelected = false, onSelect = null, onTest = null, isTestingConnection = false }) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const proxyDropdownRef = useRef(null);
  const proxyBtnRef = useRef(null);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);

  // lastError is a string on the chat path, but older writers stored { status, message }.
  const lastErrorText = typeof connection.lastError === "string"
    ? connection.lastError
    : connection.lastError?.message || "";

  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy = connection.providerSpecificData?.connectionProxyEnabled === true && !!connection.providerSpecificData?.connectionProxyUrl;
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId
      ? `Pool: ${boundProxyPoolId} (inactive/missing)`
      : hasLegacyProxy
        ? `Legacy: ${connection.providerSpecificData?.connectionProxyUrl}`
        : "";
  const autoPingTooltip = (() => {
    if (!autoPing) return "";
    const activeModes = [];
    if (autoPing.reactiveOn) activeModes.push("On reset");
    if (autoPing.scheduleOn) activeModes.push(`Scheduled (${autoPing.scheduleSummary || "active"})`);
    if (activeModes.length > 0) {
      return `Auto-ping active: ${activeModes.join(" + ")}. Click to configure.`;
    }
    return autoPing.provider === "codex"
      ? "Auto-starts the next 5h Codex window after reset or on schedule. Click to configure."
      : "Auto-starts a new window on quota reset or fixed schedule. Click to configure.";
  })();

  let maskedProxyUrl = "";
  if (boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl) {
    const rawProxyUrl = boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl;
    try {
      const parsed = new URL(rawProxyUrl);
      maskedProxyUrl = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
    } catch {
      maskedProxyUrl = rawProxyUrl;
    }
  }

  const noProxyText = boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";

  // Render via portal + fixed positioning so ancestor overflow (scrollable
  // connections list) can't clip the dropdown
  const toggleProxyDropdown = () => {
    if (showProxyDropdown) {
      setShowProxyDropdown(false);
      return;
    }
    const rect = proxyBtnRef.current?.getBoundingClientRect();
    if (!rect) {
      setShowProxyDropdown(true);
      return;
    }
    const estimatedHeight = ((proxyPools?.length || 0) + 1) * 34 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setProxyDropdownStyle({
      position: "fixed",
      right: window.innerWidth - rect.right,
      ...(flipUp
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 4, maxHeight: Math.max(spaceBelow - 8, 120) }),
    });
    setShowProxyDropdown(true);
  };

  // Close dropdown when clicking outside, scrolling, or resizing
  useEffect(() => {
    if (!showProxyDropdown) return;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      ) return;
      setShowProxyDropdown(false);
    };
    const close = () => setShowProxyDropdown(false);
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [showProxyDropdown]);

  const handleSelectProxy = async (poolId) => {
    setUpdatingProxy(true);
    try {
      await onUpdateProxy(poolId === "__none__" ? null : poolId);
    } finally {
      setUpdatingProxy(false);
      setShowProxyDropdown(false);
    }
  };

  const rowAuthType = connection.authType || (isOAuth ? "oauth" : "apikey");
  const isOAuthConnection = rowAuthType === "oauth";
  const isCookieConnection = rowAuthType === "cookie";
  const isLeaseConnection = rowAuthType === "mcode-lease";
  const authIcon = isLeaseConnection ? "desktop_windows" : isCookieConnection ? "cookie" : isOAuthConnection ? "lock" : "key";
  const authLabel = isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth" : isCookieConnection ? "Cookie" : "API Key";
  const displayName = connection.name?.trim()
    || connection.email?.trim()
    || connection.displayName?.trim()
    || (isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth Account" : isCookieConnection ? "Cookie Account" : "API Key");
  const secondaryDisplayName = connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()
    ? connection.email.trim()
    : connection.name?.trim() && connection.displayName?.trim() && connection.name.trim() !== connection.displayName.trim()
      ? connection.displayName.trim()
      : null;

  // Use useState + useEffect for impure Date.now() to avoid calling during render
  const [isCooldown, setIsCooldown] = useState(false);

  // Get earliest model lock timestamp (useEffect handles the Date.now() comparison)
  const modelLockUntil = Object.entries(connection)
    .filter(([k]) => k.startsWith("modelLock_"))
    .map(([, v]) => v)
    .filter(v => !!v)
    .sort()[0] || null;

  useEffect(() => {
    const checkCooldown = () => {
      const until = Object.entries(connection)
        .filter(([k]) => k.startsWith("modelLock_"))
        .map(([, v]) => v)
        .filter(v => v && new Date(v).getTime() > Date.now())
        .sort()[0] || null;
      setIsCooldown(!!until);
    };

    checkCooldown();
    const interval = modelLockUntil ? setInterval(checkCooldown, 1000) : null;
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [modelLockUntil]);

  // Determine effective status (override unavailable if cooldown expired)
  const effectiveStatus = (connection.testStatus === "unavailable" && !isCooldown)
    ? "active"  // Cooldown expired u2192 treat as active
    : connection.testStatus;

  const getStatusVariant = () => getConnectionStatusVariant(connection.isActive, effectiveStatus);

  // Router-side health, separate from `isActive` (the owner's own switch).
  const autoDisabled = connection.autoDisabled || null;
  const autoDisabledActive = Boolean(autoDisabled) && (!autoDisabled.until || new Date(autoDisabled.until).getTime() > Date.now());
  const demoted = Boolean(connection.demotedAt) && !autoDisabledActive;

  const getOneByOneVariant = () => {
    if (!oneByOneStatus) return "default";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return "error";
    if (oneByOneStatus.state === "testing") return "primary";
    return "default";
  };

  const getOneByOneLabel = () => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") return "queued";
    if (oneByOneStatus.state === "testing") return "testing";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return oneByOneStatus.error ? `failed: ${oneByOneStatus.error}` : "failed";
    return null;
  };

  // Reference row anatomy: order arrows, selection, identity tile, name + facts, quiet actions, switch.
  const statusTone = connection.isActive === false
    ? "text-text-subtle"
    : effectiveStatus === "unavailable"
      ? "text-danger"
      : effectiveStatus === "active"
        ? "text-success"
        : "text-text-subtle";
  const statusLabel = connection.isActive === false ? "paused" : (effectiveStatus || "unknown");
  const mutedPill = "inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-text-muted";
  const ghostAction = "rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main";

  return (
    <div
      className={`group flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-border bg-surface-2/40 px-3.5 py-2.5 transition-colors hover:border-text-muted/25 hover:bg-surface-2/70 ${connection.isActive === false ? "opacity-60" : ""}`}
    >
      {/* Rotation order */}
      <div className="-ml-0.5 flex shrink-0 flex-col">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label="Move up"
          className={`rounded p-0.5 ${isFirst ? "cursor-not-allowed text-text-subtle/40" : "text-text-subtle hover:bg-surface-3 hover:text-text-main"}`}
        >
          <Icon name="chevron-up" size={13} />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label="Move down"
          className={`rounded p-0.5 ${isLast ? "cursor-not-allowed text-text-subtle/40" : "text-text-subtle hover:bg-surface-3 hover:text-text-main"}`}
        >
          <Icon name="chevron-down" size={13} />
        </button>
      </div>

      {onSelect && (
        <input
          type="checkbox"
          checked={!!isSelected}
          onChange={onSelect}
          aria-label={`Select ${displayName}`}
          className="size-4 shrink-0 rounded-[4px] border-border accent-primary"
        />
      )}

      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-text-muted">
        <Icon name={isLeaseConnection ? "bot" : isCookieConnection ? "package" : isOAuthConnection ? "shield-alert" : "key-round"} size={15} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <p className="truncate text-sm font-semibold text-text-main">{displayName}</p>
          <span className="shrink-0 font-mono text-[11px] text-text-subtle">#{connection.priority}</span>
          {connection.globalPriority ? (
            <span className="shrink-0 font-mono text-[11px] text-text-subtle">auto {connection.globalPriority}</span>
          ) : null}
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium ${statusTone}`}>
            <span className={`size-1.5 rounded-full bg-current`} />
            {statusLabel}
          </span>
          <span className={mutedPill}>{authLabel}</span>
          {autoDisabledActive && (
            <span className="inline-flex items-center gap-1 rounded-md border border-danger/25 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger" title={`${autoDisabled.reason}${autoDisabled.code ? ` (${autoDisabled.code})` : ""} since ${new Date(autoDisabled.at).toLocaleString()} · ${autoDisabled.until ? `recovers ${new Date(autoDisabled.until).toLocaleString()}` : "manual recovery"}`}>
              <Icon name="ban" size={11} />
              {autoDisabled.reason}
            </span>
          )}
          {demoted && (
            <span className="inline-flex items-center gap-1 rounded-md border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning" title={`Moved to the back of rotation at ${new Date(connection.demotedAt).toLocaleString()} (rate-limit hit ${connection.rateLimitHits || 1})`}>
              demoted
            </span>
          )}
          {isLastUsed && connection.lastUsedAt && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"
              title={`Last used by the router at ${new Date(connection.lastUsedAt).toLocaleString()}`}
            >
              Last used · {formatAge(connection.lastUsedAt)}
            </span>
          )}
          {hasAnyProxy && (
            <span className={mutedPill} title={[proxyDisplayText, maskedProxyUrl, noProxyText && `no_proxy: ${noProxyText}`].filter(Boolean).join(" · ")}>
              <Icon name="network" size={11} />
              proxy
            </span>
          )}
          {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
          {getOneByOneLabel() && (
            <span className={`${mutedPill} ${oneByOneStatus?.state === "success" ? "border-success/25 bg-success/10 text-success" : oneByOneStatus?.state === "failed" ? "border-danger/25 bg-danger/10 text-danger" : "text-primary"}`}>
              {getOneByOneLabel()}
            </span>
          )}
          {secondaryDisplayName && (
            <span className="truncate text-[11px] text-text-subtle" title={secondaryDisplayName}>{secondaryDisplayName}</span>
          )}
          {lastErrorText && connection.isActive !== false && (
            <span
              className="inline-flex min-w-0 max-w-[42ch] items-center gap-1 text-[11px] text-danger"
              title={lastErrorText}
            >
              <Icon name="triangle-alert" size={11} />
              <span className="truncate">{lastErrorText}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100">
        {(proxyPools || []).length > 0 && (
          <div>
            <button
              ref={proxyBtnRef}
              onClick={toggleProxyDropdown}
              title="Bind a proxy pool to this connection"
              className={`${ghostAction} ${hasAnyProxy ? "text-primary" : ""}`}
              disabled={updatingProxy}
            >
              <Icon name={updatingProxy ? "loader-2" : "network"} size={15} />
            </button>
            {showProxyDropdown && createPortal(
              <div
                ref={proxyDropdownRef}
                style={proxyDropdownStyle}
                className="z-50 max-w-[78vw] min-w-[160px] overflow-y-auto rounded-lg border border-border bg-bg py-1 shadow-lg"
              >
                <button
                  onClick={() => handleSelectProxy("__none__")}
                  className={`w-full text-left px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5 ${!boundProxyPoolId ? "text-primary font-medium" : "text-text-main"}`}
                >
                  None
                </button>
                {(proxyPools || []).map((pool) => (
                  <button
                    key={pool.id}
                    onClick={() => handleSelectProxy(pool.id)}
                    className={`w-full text-left px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5 ${boundProxyPoolId === pool.id ? "text-primary font-medium" : "text-text-main"}`}
                  >
                    {pool.name}
                  </button>
                ))}
              </div>,
              document.body
            )}
          </div>
        )}
        {autoPing && (
          <Tooltip text={autoPingTooltip}>
            <button
              onClick={autoPing.onConfigure}
              title={autoPingTooltip}
              className={`${ghostAction} ${autoPing.isActive ? "text-primary" : ""}`}
            >
              <Icon name="zap" size={15} />
            </button>
          </Tooltip>
        )}
        {autoDisabledActive && (
          <button onClick={onEnable} title="Clear the auto-disable and the demotion" className={`${ghostAction} text-success hover:bg-success/10`}>
            <Icon name="play" size={15} />
          </button>
        )}
        {onTest && (
          <button
            onClick={onTest}
            disabled={isTestingConnection}
            title={isTestingConnection ? "Testing this account..." : "Test this account"}
            aria-label={`Test ${displayName}`}
            className={`${ghostAction} disabled:opacity-60`}
          >
            <Icon name={isTestingConnection ? "loader-2" : "flask-conical"} size={15} className={isTestingConnection ? "animate-spin" : ""} />
          </button>
        )}
        <button onClick={onEdit} title="Edit connection" aria-label="Edit connection" className={ghostAction}>
          <Icon name="pencil" size={15} />
        </button>
        <button onClick={onDelete} title="Delete connection" aria-label="Delete connection" className={`${ghostAction} hover:bg-danger/10 hover:text-danger`}>
          <Icon name="trash-2" size={15} />
        </button>
      </div>

      <div className="ml-1 shrink-0 border-l border-border pl-2.5">
        <Toggle
          size="compact"
          checked={connection.isActive ?? true}
          onChange={onToggleActive}
          title={(connection.isActive ?? true) ? "Disable connection" : "Enable connection"}
        />
      </div>
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
  }).isRequired,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    proxyUrl: PropTypes.string,
    noProxy: PropTypes.string,
    isActive: PropTypes.bool,
  })),
  isOAuth: PropTypes.bool.isRequired,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  isLastUsed: PropTypes.bool,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onEnable: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  oneByOneStatus: PropTypes.shape({
    state: PropTypes.string,
    error: PropTypes.string,
  }),
  isSelected: PropTypes.bool,
  onSelect: PropTypes.func,
  onTest: PropTypes.func,
  isTestingConnection: PropTypes.bool,
  autoPing: PropTypes.shape({
    isActive: PropTypes.bool,
    provider: PropTypes.string,
    reactiveOn: PropTypes.bool,
    scheduleOn: PropTypes.bool,
    scheduleSummary: PropTypes.string,
    onConfigure: PropTypes.func,
  }),
};
