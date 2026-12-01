"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import {
  Card,
  CardSkeleton,
  Button,
  Toggle,
} from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import {
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  WEB_COOKIE_PROVIDERS,
  OPENAI_COMPATIBLE_PREFIX,
  ANTHROPIC_COMPATIBLE_PREFIX,
} from "@/shared/constants/providers";
import Link from "next/link";
import { getErrorCode, getRelativeTime } from "@/shared/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useProviderPrefsStore } from "@/store/providerPrefsStore";
import ModelAvailabilityBadge from "./components/ModelAvailabilityBadge";
import ProviderPrefsControls from "@/shared/components/ProviderPrefsControls";
import AddCompatibleModal from "./components/AddCompatibleModal";
import { STATUS_FILTER_OPTIONS, matchesStatusFilter } from "./utils";

function getConnectionErrorTag(connection) {
  if (!connection) return null;

  const explicitType = connection.lastErrorType;
  if (explicitType === "runtime_error") return "RUNTIME";
  if (
    explicitType === "upstream_auth_error" ||
    explicitType === "auth_missing" ||
    explicitType === "token_refresh_failed" ||
    explicitType === "token_expired"
  )
    return "AUTH";
  if (explicitType === "upstream_rate_limited") return "429";
  if (explicitType === "upstream_unavailable") return "5XX";
  if (explicitType === "network_error") return "NET";

  const numericCode = Number(connection.errorCode);
  if (Number.isFinite(numericCode) && numericCode >= 400)
    return String(numericCode);

  const fromMessage = getErrorCode(connection.lastError);
  if (fromMessage === "401" || fromMessage === "403") return "AUTH";
  if (fromMessage && fromMessage !== "ERR") return fromMessage;

  const msg = (connection.lastError || "").toLowerCase();
  if (
    msg.includes("runtime") ||
    msg.includes("not runnable") ||
    msg.includes("not installed")
  )
    return "RUNTIME";
  if (
    msg.includes("invalid api key") ||
    msg.includes("token invalid") ||
    msg.includes("revoked") ||
    msg.includes("unauthorized")
  )
    return "AUTH";

  return "ERR";
}

const APIKEY_INITIAL_VISIBLE = 20;

export default function ProvidersPage() {
  const [connections, setConnections] = useState([]);
  const [providerNodes, setProviderNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAllApikey, setShowAllApikey] = useState(false);
  const [showAddCompatibleModal, setShowAddCompatibleModal] = useState(false);
  const [showAddAnthropicCompatibleModal, setShowAddAnthropicCompatibleModal] =
    useState(false);
  const [testingMode, setTestingMode] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  // Pinned / hidden provider cards live in a zustand store backed by
  // GET/PUT /api/providers/prefs, so they survive a refresh.
  const pinnedIds = useProviderPrefsStore((s) => s.pinned);
  const hiddenIds = useProviderPrefsStore((s) => s.hidden);
  const showHidden = useProviderPrefsStore((s) => s.showHidden);
  const setShowHidden = useProviderPrefsStore((s) => s.setShowHidden);
  const toggleHiddenProvider = useProviderPrefsStore((s) => s.toggleHide);
  const loadPrefs = useProviderPrefsStore((s) => s.load);
  const notify = useNotificationStore();
  // Search pindah ke toolbar halaman (bukan navbar) mengikuti struktur referensi.
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  // Hidden cards disappear unless "show hidden" is on. Pinned cards are lifted
  // out of their section entirely and rendered once in the "Pinned Providers"
  // block at the top, so a provider never shows up twice.
  const applyPrefs = (items, getId) => {
    const pinned = new Set(pinnedIds);
    const hidden = new Set(hiddenIds);
    // Hidden selalu dikeluarkan dari section normal; daftarnya punya section
    // sendiri di bawah halaman dengan tombol Restore.
    return items.filter(
      (item) => !pinned.has(getId(item)) && !hidden.has(getId(item)),
    );
  };

  const applyEntryPrefs = (entries) => applyPrefs(entries, ([key]) => key);
  const applyProviderPrefs = (items) => applyPrefs(items, (item) => item.id);
  const hiddenCount = hiddenIds.length;

  const matchSearch = (name) => {
    if (!searchQuery.trim()) return true;
    if (!name) return false;
    return name.toLowerCase().includes(searchQuery.trim().toLowerCase());
  };

  const sortByPriority = (entries, authType) =>
    [...entries].sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const sa = getProviderStats(ka, authType);
      const sb = getProviderStats(kb, authType);
      const ca = sa.connected > 0 ? 1 : 0;
      const cb = sb.connected > 0 ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return (a.name || "").localeCompare(b.name || "");
    });

  const sortItemsByPriority = (items, authType) =>
    [...items].sort((a, b) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const sa = getProviderStats(a.id, authType);
      const sb = getProviderStats(b.id, authType);
      const ca = sa.connected > 0 ? 1 : 0;
      const cb = sb.connected > 0 ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return (a.name || "").localeCompare(b.name || "");
    });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [connectionsRes, nodesRes] = await Promise.all([
          fetch("/api/providers"),
          fetch("/api/provider-nodes"),
        ]);
        const connectionsData = await connectionsRes.json();
        const nodesData = await nodesRes.json();
        if (connectionsRes.ok)
          setConnections(connectionsData.connections || []);
        if (nodesRes.ok) setProviderNodes(nodesData.nodes || []);
      } catch (error) {
        console.log("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Provider dianggap aktif kalau masih punya minimal satu koneksi yang tidak dimatikan.
  const activeProviderCount = new Set(
    connections.filter((c) => c.isActive !== false).map((c) => c.provider),
  ).size;

  const getProviderStats = (providerId, authType) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const providerConnections = connections.filter(
      (c) => c.provider === providerId && authTypes.includes(c.authType),
    );

    const getEffectiveStatus = (conn) => {
      const isCooldown = Object.entries(conn).some(
        ([k, v]) =>
          k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now(),
      );
      return conn.testStatus === "unavailable" && !isCooldown
        ? "active"
        : conn.testStatus;
    };

    const connected = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return status === "active" || status === "success";
    }).length;

    const errorConns = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return (
        status === "error" || status === "expired" || status === "unavailable"
      );
    });

    const error = errorConns.length;
    const total = providerConnections.length;
    const allDisabled =
      total > 0 && providerConnections.every((c) => c.isActive === false);

    const latestError = errorConns.sort(
      (a, b) => new Date(b.lastErrorAt || 0) - new Date(a.lastErrorAt || 0),
    )[0];
    const errorCode = latestError ? getConnectionErrorTag(latestError) : null;
    const errorTime = latestError?.lastErrorAt
      ? getRelativeTime(latestError.lastErrorAt)
      : null;

    return { connected, error, total, errorCode, errorTime, allDisabled };
  };

  const matchStatus = (stats, isNoAuth) =>
    matchesStatusFilter(statusFilter, stats, isNoAuth);

  // Toggle all connections for a provider on/off. authType may be a single
  // string or an array (kiro counts oauth + api_key/apikey together).
  const handleToggleProvider = async (providerId, authType, newActive) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const matches = (c) =>
      c.provider === providerId && authTypes.includes(c.authType);
    const providerConns = connections.filter(matches);
    setConnections((prev) =>
      prev.map((c) => (matches(c) ? { ...c, isActive: newActive } : c)),
    );
    await Promise.allSettled(
      providerConns.map((c) =>
        fetch(`/api/providers/${c.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: newActive }),
        }),
      ),
    );
  };

  const handleBatchTest = async (mode, providerId = null) => {
    if (testingMode) return;
    setTestingMode(mode === "provider" ? providerId : mode);
    setTestResults(null);
    try {
      const res = await fetch("/api/providers/test-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, providerId }),
      });
      const data = await res.json();
      setTestResults(data);
      if (data.summary) {
        const { passed, failed, total } = data.summary;
        if (failed === 0) notify.success(`All ${total} tests passed`);
        else notify.warning(`${passed}/${total} passed, ${failed} failed`);
      }
    } catch (error) {
      setTestResults({ error: "Test request failed" });
      notify.error("Provider test failed");
    } finally {
      setTestingMode(null);
    }
  };

  const compatibleProviders = applyProviderPrefs(providerNodes
    .filter((node) => node.type === "openai-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "OpenAI Compatible",
      color: "#10A37F",
      textIcon: "OC",
      apiType: node.apiType,
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey")),
    ));

  const anthropicCompatibleProviders = applyProviderPrefs(providerNodes
    .filter((node) => node.type === "anthropic-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "Anthropic Compatible",
      color: "#D97757",
      textIcon: "AC",
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey")),
    ));

  // Dual-auth providers (oauth + apikey) store API keys as authType "apikey"
  // (and sometimes "api_key"). Card stats must count both so totals match detail.
  // kiro has no authModes in registry but accepts both (headless uses "api_key").
  const dualAuthTypes = (info, key) => {
    if (key === "kiro") return ["oauth", "apikey", "api_key"];
    const modes = info?.authModes;
    // Free-tier and API-key providers default to supporting apikey even when the
    // registry entry omits authModes (e.g. cloudflare-ai, byteplus, ollama,
    // vertex) — otherwise their apikey connections are invisible on the grid card.
    if (!Array.isArray(modes)) {
      return key in FREE_TIER_PROVIDERS || key in APIKEY_PROVIDERS
        ? ["oauth", "apikey", "api_key"]
        : "oauth";
    }
    if (!modes.includes("apikey")) return "oauth";
    return ["oauth", "apikey", "api_key"];
  };

  const oauthEntries = applyEntryPrefs(sortByPriority(
    Object.entries(OAUTH_PROVIDERS).filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    ),
    "oauth",
  ));
  const freeEntries = applyEntryPrefs(Object.entries(FREE_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    )
    .sort(([, a], [, b]) => (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0)));
  // Free Tier cards may be oauth-only (e.g. kimchi) or dual-auth, so count via
  // dualAuthTypes per provider instead of a fixed "apikey" — otherwise oauth
  // connections are invisible here (mismatch with the detail page).
  const freeTierEntries = applyEntryPrefs(Object.entries(FREE_TIER_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    )
    .sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const noAuthDiff = (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0);
      if (noAuthDiff !== 0) return noAuthDiff;
      const ca = getProviderStats(ka, dualAuthTypes(a, ka)).connected > 0 ? 0 : 1;
      const cb = getProviderStats(kb, dualAuthTypes(b, kb)).connected > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    }));
  // API Key: connected providers first, then alphabetical by name
  const apikeyEntries = applyEntryPrefs(Object.entries(APIKEY_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, "apikey"), info.noAuth),
    )
    .sort(([ka, a], [kb, b]) => {
      const ca = getProviderStats(ka, "apikey").total > 0 ? 0 : 1;
      const cb = getProviderStats(kb, "apikey").total > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    }));
  const isApikeySearching = !!searchQuery.trim() || statusFilter !== "all";
  const visibleApikeyEntries =
    isApikeySearching || showAllApikey
      ? apikeyEntries
      : apikeyEntries.slice(0, APIKEY_INITIAL_VISIBLE);
  const hiddenApikeyCount = apikeyEntries.length - APIKEY_INITIAL_VISIBLE;

  // Web Cookie: providers authenticated by a pasted browser/session cookie
  // (connections are stored with authType "cookie" — see POST /api/providers).
  const webCookieEntries = applyEntryPrefs(Object.entries(WEB_COOKIE_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, "cookie"), info.noAuth),
    )
    .sort(([ka, a], [kb, b]) => {
      const ca = getProviderStats(ka, "cookie").total > 0 ? 0 : 1;
      const cb = getProviderStats(kb, "cookie").total > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    }));

  // One card builder per provider source, so the pinned block renders exactly
  // the same card as the section it was lifted from.
  const renderProviderCard = (kind, item, mode = "normal") => {
    if (kind === "custom") {
      return (
        <ApiKeyProviderCard
          key={item.id}
          providerId={item.id}
          provider={item}
          stats={getProviderStats(item.id, "apikey")}
          authType="compatible"
          onToggle={(active) => handleToggleProvider(item.id, "apikey", active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
        />
      );
    }
    const [key, info] = item;
    if (kind === "oauth") {
      const authTypes = dualAuthTypes(info, key);
      return (
        <ProviderCard
          key={key}
          providerId={key}
          provider={info}
          stats={getProviderStats(key, authTypes)}
          authType="oauth"
          onToggle={(active) => handleToggleProvider(key, authTypes, active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
        />
      );
    }
    if (kind === "free") {
      const authTypes = dualAuthTypes(info, key);
      return (
        <ProviderCard
          key={key}
          providerId={key}
          provider={info}
          stats={getProviderStats(key, authTypes)}
          authType="free"
          onToggle={(active) => handleToggleProvider(key, authTypes, active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
        />
      );
    }
    if (kind === "freeTier") {
      const authTypes = dualAuthTypes(info, key);
      return (
        <ApiKeyProviderCard
          key={key}
          providerId={key}
          provider={info}
          stats={getProviderStats(key, authTypes)}
          authType={Array.isArray(authTypes) ? (authTypes[0] ?? "apikey") : authTypes}
          onToggle={(active) => handleToggleProvider(key, authTypes, active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
        />
      );
    }
    if (kind === "apikey") {
      return (
        <ApiKeyProviderCard
          key={key}
          providerId={key}
          provider={info}
          stats={getProviderStats(key, "apikey")}
          authType="apikey"
          onToggle={(active) => handleToggleProvider(key, "apikey", active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
        />
      );
    }
    return (
      <ApiKeyProviderCard
        key={key}
        providerId={key}
        provider={info}
        stats={getProviderStats(key, "cookie")}
        authType="cookie"
        onToggle={(active) => handleToggleProvider(key, "cookie", active)}
          mode={mode}
          onRestore={() => toggleHiddenProvider(item.id || item[0])}
      />
    );
  };

  // id -> sumbernya, dari daftar mentah (belum kena filter pin/hide) supaya kartu
  // yang di-pin tetap bisa dirender walau section asalnya menyaringnya keluar.
  // Provider custom diambil dari providerNodes mentah: compatibleProviders sudah
  // difilter applyPrefs, jadi kartu yang di-pin tidak ada di sana dan akan hilang
  // dari daftar kalau registry dibangun dari hasil filter.
  const customNodesRaw = providerNodes
    .filter(
      (node) =>
        node.type === "openai-compatible" || node.type === "anthropic-compatible",
    )
    .map((node) =>
      node.type === "openai-compatible"
        ? {
            id: node.id,
            name: node.name || "OpenAI Compatible",
            color: "#10A37F",
            textIcon: "OC",
            apiType: node.apiType,
          }
        : {
            id: node.id,
            name: node.name || "Anthropic Compatible",
            color: "#D97757",
            textIcon: "AC",
          },
    );

  const sourceById = new Map([
    ...customNodesRaw.map((info) => [info.id, { kind: "custom", item: info }]),
    ...Object.entries(OAUTH_PROVIDERS).map((e) => [e[0], { kind: "oauth", item: e }]),
    ...Object.entries(FREE_PROVIDERS).map((e) => [e[0], { kind: "free", item: e }]),
    ...Object.entries(FREE_TIER_PROVIDERS).map((e) => [e[0], { kind: "freeTier", item: e }]),
    ...Object.entries(APIKEY_PROVIDERS).map((e) => [e[0], { kind: "apikey", item: e }]),
    ...Object.entries(WEB_COOKIE_PROVIDERS).map((e) => [e[0], { kind: "webCookie", item: e }]),
  ]);
  // Urutan mengikuti urutan user mem-pin, bukan urutan section.
  const pinnedCards = pinnedIds
    .map((id) => {
      const source = sourceById.get(id);
      return source ? renderProviderCard(source.kind, source.item) : null;
    })
    .filter(Boolean);

  if (loading) {
    return (
      <div className="flex flex-col gap-8">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  // Provider yang disembunyikan punya section sendiri di bawah; kartunya tetap
  // dirender dengan tipe aslinya supaya ikon/nama/statistik tidak berubah.
  const hiddenCards = hiddenIds
    .map((id) => {
      const source = sourceById.get(id);
      return source ? renderProviderCard(source.kind, source.item, "hidden") : null;
    })
    .filter(Boolean);

  const hasAnyResult =
    oauthEntries.length > 0 ||
    freeEntries.length > 0 ||
    freeTierEntries.length > 0 ||
    apikeyEntries.length > 0 ||
    webCookieEntries.length > 0 ||
    compatibleProviders.length > 0 ||
    anthropicCompatibleProviders.length > 0;

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] max-w-xs flex-1">
          <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search providers..."
            aria-label="Search providers"
            className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-xs text-text-main outline-none transition-colors placeholder:text-text-subtle focus:border-brand-500/60"
          />
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-green-500/25 bg-green-500/10 px-2.5 py-0.5 text-xs font-medium text-green-700 dark:text-green-400">
          <span className="size-1.5 rounded-full bg-green-500" />
          {activeProviderCount} Active
        </span>
        <div className="ml-auto flex items-center gap-2">
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowHidden(!showHidden)}
            aria-pressed={showHidden}
            title={showHidden ? "Hide the hidden providers again" : "Show hidden providers"}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs transition-colors ${
              showHidden
                ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                : "border-black/10 bg-black/[0.02] text-text-muted hover:bg-black/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/10"
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">
              {showHidden ? "visibility" : "visibility_off"}
            </span>
            {showHidden ? `Hide hidden (${hiddenCount})` : `Show hidden (${hiddenCount})`}
          </button>
        )}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-lg border border-black/10 bg-black/[0.02] px-2 text-xs text-text-primary outline-none transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/10"
          aria-label="Filter providers by connection status"
        >
          {STATUS_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        </div>
      </div>

      {!hasAnyResult && (
        <div className="text-center py-8 border border-dashed border-border rounded-xl">
          <span className="material-symbols-outlined text-[32px] text-text-muted mb-2">
            search_off
          </span>
          <p className="text-text-muted text-sm">
            No providers match your search or filters
          </p>
        </div>
      )}

      {/* Custom Providers — dynamic */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2 leading-tight">
            Custom Providers{" "}
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:w-auto">
            <button
              type="button"
              onClick={() => setShowAddCompatibleModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-2.5 text-sm font-medium leading-snug text-text-main transition-colors hover:border-brand-500/40 hover:bg-brand-500/[0.06] sm:w-auto"
            >
              <span className="material-symbols-outlined shrink-0 text-[18px] text-text-muted">
                add
              </span>
              <span className="text-center">OpenAI Compatible</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddAnthropicCompatibleModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-2.5 text-sm font-medium leading-snug text-text-main transition-colors hover:border-brand-500/40 hover:bg-brand-500/[0.06] sm:w-auto"
            >
              <span className="material-symbols-outlined shrink-0 text-[18px] text-text-muted">
                add
              </span>
              <span className="text-center">Anthropic Compatible</span>
            </button>
          </div>
        </div>
        {compatibleProviders.length === 0 &&
        anthropicCompatibleProviders.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-2 border border-dashed border-border rounded-xl text-text-muted text-sm">
            <span className="material-symbols-outlined text-[18px]">
              {customNodesRaw.length > 0 ? "push_pin" : "extension"}
            </span>
            <span>
              {customNodesRaw.length > 0
                ? "All custom providers are pinned in the Pinned Providers block above"
                : "No custom providers — use buttons above to add OpenAI/Anthropic compatible endpoints"}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
            {[...compatibleProviders, ...anthropicCompatibleProviders].map((info) =>
              renderProviderCard("custom", info),
            )}
          </div>
        )}
      </div>

      {/* Pinned Providers — dipindahkan dari section asalnya, jadi tidak dobel */}
      {pinnedCards.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2 leading-tight">
              Pinned Providers
            </h2>
            <span className="flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
              <span className="material-symbols-outlined text-[13px]">push_pin</span>
              {pinnedCards.length}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
            {pinnedCards}
          </div>
        </div>
      )}

      {/* OAuth Providers */}
      {oauthEntries.length > 0 && (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2 leading-tight">
            OAuth Providers
          </h2>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <ModelAvailabilityBadge />
            <button
              onClick={() => handleBatchTest("oauth")}
              disabled={!!testingMode}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:w-auto sm:py-1.5 ${
                testingMode === "oauth"
                  ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                  : "bg-bg border-border text-text-muted hover:text-text-main hover:border-primary/40"
              }`}
              title="Test all OAuth connections"
              aria-label="Test all OAuth connections"
            >
              <span
                className={`material-symbols-outlined text-[14px]${testingMode === "oauth" ? " animate-spin" : ""}`}
              >
                play_arrow
              </span>
              {testingMode === "oauth" ? "Testing..." : "Test All"}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
          {oauthEntries.map((entry) => renderProviderCard("oauth", entry))}
        </div>
      </div>
      )}

      {/* Free Tier Providers */}
      {(freeEntries.length > 0 || freeTierEntries.length > 0) && (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2 leading-tight">
            Free Tier Providers
          </h2>
          <button
            onClick={() => handleBatchTest("free")}
            disabled={!!testingMode}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:w-auto sm:py-1.5 ${
              testingMode === "free"
                ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                : "bg-bg border-border text-text-muted hover:text-text-main hover:border-primary/40"
            }`}
            title="Test all Free connections"
            aria-label="Test all Free provider connections"
          >
            <span
              className={`material-symbols-outlined text-[14px]${testingMode === "free" ? " animate-spin" : ""}`}
            >
              play_arrow
            </span>
            {testingMode === "free" ? "Testing..." : "Test All"}
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
          {/* Dual-auth (e.g. kiro) dihitung lewat dualAuthTypes di dalam pembangun. */}
          {freeEntries.map((entry) => renderProviderCard("free", entry))}
          {freeTierEntries.map((entry) => renderProviderCard("freeTier", entry))}
        </div>
      </div>
      )}

      {/* API Key Providers — fixed list */}
      {apikeyEntries.length > 0 && (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2 leading-tight">
            API Key Providers{" "}
          </h2>
          <button
            onClick={() => handleBatchTest("apikey")}
            disabled={!!testingMode}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:w-auto sm:py-1.5 ${
              testingMode === "apikey"
                ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                : "bg-bg border-border text-text-muted hover:text-text-main hover:border-primary/40"
            }`}
            title="Test all API Key connections"
            aria-label="Test all API Key connections"
          >
            <span
              className={`material-symbols-outlined text-[14px]${testingMode === "apikey" ? " animate-spin" : ""}`}
            >
              play_arrow
            </span>
            {testingMode === "apikey" ? "Testing..." : "Test All"}
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
          {visibleApikeyEntries.map((entry) => renderProviderCard("apikey", entry))}
          {webCookieEntries.map((entry) => renderProviderCard("webCookie", entry))}
        </div>
        {!isApikeySearching && !showAllApikey && hiddenApikeyCount > 0 && (
          <button
            onClick={() => setShowAllApikey(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/40 px-3 py-2.5 text-sm font-medium text-primary transition-colors hover:border-primary hover:bg-primary/5"
          >
            <span className="material-symbols-outlined text-[16px]">expand_more</span>
            Show all {apikeyEntries.length} providers
          </button>
        )}
      </div>
      )}

      {/* Hidden Providers — section terpisah di bawah, kartu bisa di-Restore */}
      {hiddenCount > 0 && (
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold leading-tight sm:text-lg">
                Hidden Providers
              </h2>
              <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-text-muted">
                {hiddenCount}
              </span>
              <button
                type="button"
                onClick={() => setShowHidden(!showHidden)}
                aria-pressed={showHidden}
                className="rounded-lg border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:border-brand-500/40 hover:text-text-main"
              >
                {showHidden ? "Collapse" : "Expand"}
              </button>
            </div>
            <span className="text-xs text-text-muted">
              Excluded from active routing views
            </span>
          </div>
          {showHidden && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 grid3:grid-cols-3">
              {hiddenCards}
            </div>
          )}
        </div>
      )}

      <AddCompatibleModal
        variant="openai"
        isOpen={showAddCompatibleModal}
        onClose={() => setShowAddCompatibleModal(false)}
        onCreated={(node) => {
          setProviderNodes((prev) => [...prev, node]);
          setShowAddCompatibleModal(false);
        }}
      />
      <AddCompatibleModal
        variant="anthropic"
        isOpen={showAddAnthropicCompatibleModal}
        onClose={() => setShowAddAnthropicCompatibleModal(false)}
        onCreated={(node) => {
          setProviderNodes((prev) => [...prev, node]);
          setShowAddAnthropicCompatibleModal(false);
        }}
      />

      {/* Test Results Modal */}
      {testResults && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[6vh] sm:pt-[10vh]"
          onClick={() => setTestResults(null)}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            className="relative bg-surface border border-border rounded-xl w-full max-w-[600px] max-h-[86vh] sm:max-h-[80vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3 border-b border-border bg-surface/95 backdrop-blur-sm rounded-t-xl">
              <h3 className="font-semibold">Test Results</h3>
              <button
                onClick={() => setTestResults(null)}
                className="p-1 rounded-lg hover:bg-bg text-text-muted hover:text-text-main transition-colors"
                aria-label="Close test results"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <div className="p-5">
              <ProviderTestResultsView results={testResults} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Label chip + baris protokol kartu provider. Provider compatible punya tag
// kemampuan sendiri (Chat/Responses/Messages); sisanya memakai jenis auth.
function providerMeta(providerId, provider, authType) {
  const authLabel =
    { oauth: "OAuth", apikey: "API key", cookie: "Cookie", free: "Free" }[
      Array.isArray(authType) ? authType[0] : authType
    ] || "API key";

  let tag = authLabel;
  let protocol = authLabel;

  if (providerId.startsWith(OPENAI_COMPATIBLE_PREFIX)) {
    tag = provider.apiType === "responses" ? "Responses" : "Chat";
    protocol = "OpenAI API";
  } else if (providerId.startsWith(ANTHROPIC_COMPATIBLE_PREFIX)) {
    tag = "Messages";
    protocol = "Anthropic API";
  }

  // Jangan tampilkan chip yang isinya sama dengan baris protokol.
  return { tag: tag === protocol ? "" : tag, protocol };
}

const DOT_TONES = {
  muted: "#A1A1AA",
  ok: "#16A34A",
  warn: "#D97706",
  error: "#DC2626",
};

// Satu baris status di kaki kartu.
function statusLine({ connected, error, errorCode, total, allDisabled }) {
  if (!total) return { text: "Not connected", tone: "muted" };
  if (allDisabled) return { text: `${connected} connected · Paused`, tone: "warn" };

  const parts = [`${connected} connected`];
  if (error > 0) parts.push(`${error} error${errorCode ? ` (${errorCode})` : ""}`);
  return { text: parts.join(" · "), tone: error > 0 ? "error" : "ok" };
}

function ProviderTile({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
  onRestore,
  mode = "normal",
  iconPath,
}) {
  const isHiddenMode = mode === "hidden";
  const { connected, error, errorCode, errorTime, allDisabled, total } = stats;
  const { tag, protocol } = providerMeta(providerId, provider, authType);
  const status = statusLine(stats);
  const dot = DOT_TONES[status.tone];
  const hasConnections = total > 0;
  const isPaused = hasConnections && allDisabled;

  return (
    <Link
      href={`/dashboard/providers/${providerId}`}
      title={errorTime ? `Last error: ${errorTime}` : provider.name?.trim()}
      className="group relative block min-w-0"
    >
      <div
        className={[
          "flex h-full min-h-[118px] flex-col justify-between gap-3 rounded-2xl p-4",
          hasConnections ? "tile" : "tile tile-disconnected",
          isPaused ? "tile-paused" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative shrink-0">
              <div
                className="flex size-10 items-center justify-center overflow-hidden rounded-xl border border-border"
                style={{
                  backgroundColor: `${
                    provider.color?.length > 7 ? provider.color : provider.color + "15"
                  }`,
                }}
              >
                <ProviderIcon
                  src={iconPath}
                  alt={provider.name}
                  size={24}
                  className="max-h-6 max-w-6 object-contain"
                  fallbackText={
                    provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                  }
                  fallbackColor={provider.color}
                />
              </div>
            </div>
            <div className="min-w-0">
              <h3
                className="truncate text-sm font-semibold leading-snug"
                title={provider.name?.trim()}
              >
                {provider.name?.trim()}
              </h3>
              <div className="mt-1 flex min-w-0 items-center gap-1.5">
                {tag && (
                  <span className="shrink-0 rounded border border-border-subtle bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-muted">
                    {tag}
                  </span>
                )}
                <span className="truncate text-[11px] text-text-muted">
                  {protocol}
                </span>
              </div>
            </div>
          </div>

          {isHiddenMode ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRestore?.(providerId);
              }}
              className="shrink-0 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-text-main transition-colors hover:border-brand-500/40 hover:bg-brand-500/10"
            >
              Restore
            </button>
          ) : hasConnections ? (
            <span
              className="flex shrink-0 items-center pt-0.5"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggle(allDisabled);
              }}
            >
              <Toggle
                size="sm"
                checked={!allDisabled}
                onChange={() => {}}
                title={allDisabled ? "Enable provider" : "Disable provider"}
              />
            </span>
          ) : (
            <span className="shrink-0 rounded-lg border border-brand-500/30 bg-brand-500/10 px-2.5 py-1 text-xs font-semibold text-brand-600 dark:text-brand-400">
              Connect
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <span
            className="flex min-w-0 items-center gap-1.5 truncate text-xs"
            style={{ color: status.tone === "muted" ? undefined : dot }}
          >
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: dot }}
            />
            <span className={status.tone === "muted" ? "text-text-muted" : "font-medium"}>
              {status.text}
            </span>
          </span>
          {!isHiddenMode && (
            <span className="tile-actions flex shrink-0 items-center gap-1">
              <ProviderPrefsControls providerId={providerId} />
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

ProviderTile.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    color: PropTypes.string,
    textIcon: PropTypes.string,
    apiType: PropTypes.string,
  }).isRequired,
  stats: PropTypes.shape({
    connected: PropTypes.number,
    error: PropTypes.number,
    errorCode: PropTypes.string,
    errorTime: PropTypes.string,
    total: PropTypes.number,
    allDisabled: PropTypes.bool,
  }).isRequired,
  authType: PropTypes.oneOfType([PropTypes.string, PropTypes.array]),
  onToggle: PropTypes.func,
  onRestore: PropTypes.func,
  mode: PropTypes.oneOf(["normal", "hidden"]),
  iconPath: PropTypes.string,
};

function ProviderCard({ providerId, provider, stats, authType, onToggle, onRestore, mode }) {
  return (
    <ProviderTile
      providerId={providerId}
      provider={provider}
      stats={stats}
      authType={authType}
      onToggle={onToggle}
      onRestore={onRestore}
      mode={mode}
      iconPath={`/providers/${provider.id}.png`}
    />
  );
}

ProviderCard.propTypes = ProviderTile.propTypes;

function ApiKeyProviderCard({ providerId, provider, stats, authType, onToggle, onRestore, mode }) {
  const isCompatible = providerId.startsWith(OPENAI_COMPATIBLE_PREFIX);
  const isAnthropicCompatible = providerId.startsWith(ANTHROPIC_COMPATIBLE_PREFIX);

  let iconPath = getProviderIconSrc(provider.id);
  if (isCompatible && provider.apiType) {
    iconPath = provider.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png";
  } else if (isAnthropicCompatible) {
    iconPath = "/providers/anthropic-m.png";
  }

  return (
    <ProviderTile
      providerId={providerId}
      provider={provider}
      stats={stats}
      authType={authType}
      onToggle={onToggle}
      onRestore={onRestore}
      mode={mode}
      iconPath={iconPath}
    />
  );
}

ApiKeyProviderCard.propTypes = ProviderTile.propTypes;


function ProviderTestResultsView({ results }) {
  if (results.error && !results.results) {
    return (
      <div className="text-center py-6">
        <span className="material-symbols-outlined text-red-500 text-[32px] mb-2 block">
          error
        </span>
        <p className="text-sm text-red-400">{results.error}</p>
      </div>
    );
  }

  const { summary, mode } = results;
  const items = results.results || [];
  const modeLabel =
    {
      oauth: "OAuth",
      free: "Free",
      apikey: "API Key",
      provider: "Provider",
      all: "All",
    }[mode] || mode;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-xs mb-1 sm:gap-3">
          <span className="text-text-muted">{modeLabel} Test</span>
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-medium">
            {summary.passed} passed
          </span>
          {summary.failed > 0 && (
            <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-400 font-medium">
              {summary.failed} failed
            </span>
          )}
          <span className="text-text-muted sm:ml-auto">
            {summary.total} tested
          </span>
        </div>
      )}
      {items.map((r, i) => (
        <div
          key={r.connectionId || i}
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-black/[0.03] px-3 py-2 text-xs dark:bg-white/[0.03] sm:flex-nowrap"
        >
          <span
            className={`material-symbols-outlined text-[16px] ${r.valid ? "text-emerald-500" : "text-red-500"}`}
          >
            {r.valid ? "check_circle" : "error"}
          </span>
          <div className="min-w-0 flex-[1_1_160px]">
            <span className="block truncate font-medium sm:inline">
              {r.connectionName}
            </span>
            <span className="block truncate text-text-muted sm:ml-1.5 sm:inline">
              ({r.provider})
            </span>
          </div>
          {r.latencyMs !== undefined && (
            <span className="shrink-0 text-text-muted font-mono tabular-nums">
              {r.latencyMs}ms
            </span>
          )}
          <span
            className={`shrink-0 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
              r.valid
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-red-500/15 text-red-400"
            }`}
          >
            {r.valid ? "OK" : r.diagnosis?.type || "ERROR"}
          </span>
        </div>
      ))}
      {items.length === 0 && (
        <div className="text-center py-4 text-text-muted text-sm">
          No active connections found for this group.
        </div>
      )}
    </div>
  );
}

ProviderTestResultsView.propTypes = {
  results: PropTypes.shape({
    mode: PropTypes.string,
    results: PropTypes.array,
    summary: PropTypes.shape({
      total: PropTypes.number,
      passed: PropTypes.number,
      failed: PropTypes.number,
    }),
    error: PropTypes.string,
  }).isRequired,
};
