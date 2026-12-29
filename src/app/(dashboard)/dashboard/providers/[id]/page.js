"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getProviderIconSrc, markProviderIconMissing } from "@/shared/utils/providerIcon";
import { Card, Button, Badge, Input, Modal, CardSkeleton, OAuthModal, KiroOAuthWrapper, CursorAuthModal, ZedAuthModal, XiaomiMimoAuthModal, IFlowCookieModal, GitLabAuthModal, Toggle, Select, EditConnectionModal, NoAuthProxyCard, ConfirmModal, Icon } from "@/shared/components";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS, FREE_PROVIDERS, FREE_TIER_PROVIDERS, WEB_COOKIE_PROVIDERS, getProviderAlias, isOpenAICompatibleProvider, isAnthropicCompatibleProvider, AI_PROVIDERS } from "@/shared/constants/providers";
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useNotificationStore } from "@/store/notificationStore";
import { useModelCaps } from "@/shared/hooks/useModelCaps";
import { translate } from "@/i18n/runtime";
import { mergeCatalogModels, supportsLiveCatalog } from "@/shared/utils/selectableModels";
import { fetchSuggestedModels } from "@/shared/utils/providerModelsFetcher";
import { applyQoderModelNames, getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
import { applyDisabledModelChange } from "@/shared/utils/modelManagement";
import { getProviderConnectionActionPatch } from "@/shared/utils/providerConnectionActions";
import ModelRow from "./ModelRow";
import PassthroughModelsSection from "./PassthroughModelsSection";
import CompatibleModelsSection from "./CompatibleModelsSection";
import ConnectionRow from "./ConnectionRow";
import { orderByDemotion } from "open-sse/services/accountFallback.js";
import AddApiKeyModal from "./AddApiKeyModal";
import CompatibleNodeModal from "../components/CompatibleNodeModal";
import AddCustomModelModal from "./AddCustomModelModal";
import BulkImportCodexModal from "./BulkImportCodexModal";
import BulkImportGrokCliModal from "./BulkImportGrokCliModal";
import CustomConfigCard from "./CustomConfigCard";
import AutoPingScheduleModal from "./AutoPingScheduleModal";
import WebLoginButton, { WEB_LOGIN_PROVIDERS } from "../components/WebLoginButton.js";
import MinimaxLeaseButton from "../components/MinimaxLeaseButton.js";
import { getScheduleSlotLabels } from "@/shared/services/quotaPingSchedule";
import MaterialIcon from "@/shared/components/MaterialIcon";

// Toasts for these handlers. The store is usable outside React, so no hook plumbing needed.
const toastError = (message) => useNotificationStore.getState().error(String(message));

/**
 * The test endpoint already clears lastError/lastErrorAt on the server when a connection passes.
 * The row kept showing the old message because nothing refetched the connection: patch the row in
 * place so a successful test removes the error banner without a round trip per account.
 */
const connectionAfterTest = (connection, result, errorMessage) =>
  result?.valid
    ? { ...connection, testStatus: "active", lastError: null, lastErrorAt: null }
    : { ...connection, testStatus: "error", lastError: errorMessage || result?.error || connection.lastError, lastErrorAt: new Date().toISOString() };
const toastSuccess = (message) => useNotificationStore.getState().success(String(message));
const toastInfo = (message) => useNotificationStore.getState().info(String(message));


const ONE_BY_ONE_DELAY_MS = 1000;

const MCODE_LEASE_PROVIDERS = new Set(["minimax-code", "minimax-code-global"]);

const AUTO_PING_SETTINGS_KEYS = {
  claude: "claudeAutoPing",
  codex: "codexAutoPing",
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RECONNECT_UNSUPPORTED_PROVIDERS = new Set(["kiro", "cursor", "zed", "gitlab", "codex", "xai", "trae", "windsurf", "xiaomi-mimo"]);

export default function ProviderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const providerId = params.id;
  const { getCaps } = useModelCaps();
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [providerNode, setProviderNode] = useState(null);
  const [proxyPools, setProxyPools] = useState([]);
  const [showOAuthModal, setShowOAuthModal] = useState(false);
  const [reconnectConnectionId, setReconnectConnectionId] = useState(null);
  const [showXiaomiMimoModal, setShowXiaomiMimoModal] = useState(false);
  const [showIFlowCookieModal, setShowIFlowCookieModal] = useState(false);
  const [showAddApiKeyModal, setShowAddApiKeyModal] = useState(false);
  const [addConnectionError, setAddConnectionError] = useState("");
  const [showBulkImportCodex, setShowBulkImportCodex] = useState(false);
  const [showBulkImportGrokCli, setShowBulkImportGrokCli] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showEditNodeModal, setShowEditNodeModal] = useState(false);
  const [showBulkProxyModal, setShowBulkProxyModal] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState(null);
  const [modelAliases, setModelAliases] = useState({});
  const [customModels, setCustomModels] = useState([]);
  const [headerImgError, setHeaderImgError] = useState(false);
  const [modelTestResults, setModelTestResults] = useState({});
  const [modelsTestError, setModelsTestError] = useState("");
  const [testingModelIds, setTestingModelIds] = useState(() => new Set());
  const [showAddCustomModel, setShowAddCustomModel] = useState(false);
  const [selectedConnectionIds, setSelectedConnectionIds] = useState([]);
  const [bulkProxyPoolId, setBulkProxyPoolId] = useState("__none__");
  const [bulkUpdatingProxy, setBulkUpdatingProxy] = useState(false);
  const [providerStrategy, setProviderStrategy] = useState(null);
  const [providerAutoRecovery, setProviderAutoRecovery] = useState("30");
  const [providerStickyLimit, setProviderStickyLimit] = useState("");
  const [thinkingMode, setThinkingMode] = useState("auto");
  const [autoPing, setAutoPing] = useState({ enabled: false, connections: {}, schedules: {} });
  const [scheduleConnection, setScheduleConnection] = useState(null);
  const [suggestedModels, setSuggestedModels] = useState([]);
  const [liveModels, setLiveModels] = useState([]);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [lastModelSync, setLastModelSync] = useState(null);
  const catalogRequest = useRef(0);
  // Live-catalog fetch warning/error (surfaced for zed only; cursor behavior unchanged).
  const [liveModelsError, setLiveModelsError] = useState(null);
  const [importingZedModels, setImportingZedModels] = useState(false);
  const [kiloFreeModels, setKiloFreeModels] = useState([]);
  const [disabledModelIds, setDisabledModelIds] = useState([]);
  const [updatingModelIds, setUpdatingModelIds] = useState(() => new Set());
  const [updatingAllModels, setUpdatingAllModels] = useState(false);
  const [bulkConnectionAction, setBulkConnectionAction] = useState(null);
  const [disabledModelsExpanded, setDisabledModelsExpanded] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [showAgRiskModal, setShowAgRiskModal] = useState(false);
  const [oneByOneRunning, setOneByOneRunning] = useState(false);
  const [oneByOneStopping, setOneByOneStopping] = useState(false);
  const [oneByOneCurrentConnectionId, setOneByOneCurrentConnectionId] = useState(null);
  const [oneByOneResults, setOneByOneResults] = useState({});
  const [oneByOneSummary, setOneByOneSummary] = useState(null);
  const stopOneByOneRef = useRef(false);
  const [importingQoderModels, setImportingQoderModels] = useState(false);
  const [importingClineModels, setImportingClineModels] = useState(false);
  const { copied, copy } = useCopyToClipboard();

  const AG_RISK_STORAGE_KEY = "ag_risk_confirmed";

  const openOAuthConnection = () => {
    setShowOAuthModal(true);
  };

  const triggerOAuthConnection = () => {
    if (providerId === "antigravity" && typeof window !== "undefined") {
      const confirmed = window.localStorage.getItem(AG_RISK_STORAGE_KEY) === "true";
      if (!confirmed) {
        setShowAgRiskModal(true);
        return;
      }
    }
    // Xiaomi Desktop: auto-import local credentials first, OAuth as fallback
    if (providerId === "xiaomi-mimo") {
      setShowXiaomiMimoModal(true);
      return;
    }
    if (isOAuth) {
      openOAuthConnection();
      return;
    }
    setAddConnectionError("");
    setShowAddApiKeyModal(true);
  };

  const triggerApiKeyConnection = () => {
    setAddConnectionError("");
    setShowAddApiKeyModal(true);
  };

  const triggerAddConnection = () => {
    if (isOAuth) {
      triggerOAuthConnection();
      return;
    }
    triggerApiKeyConnection();
  };

  const handleAgRiskConfirm = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(AG_RISK_STORAGE_KEY, "true");
    }
    setShowAgRiskModal(false);
    if (isOAuth) {
      openOAuthConnection();
      return;
    }
    triggerApiKeyConnection();
  };

  // Provider custom lama (dibuat sebelum field modelId ada) tidak menyimpan model
  // id di node-nya. Pakai default model dari koneksi yang sudah ada supaya field
  // "default model" pada form Add API Key tetap terisi otomatis.
  const modelIdFromConnections =
    connections.find((c) => c && c.defaultModel)?.defaultModel || "";

  const providerInfo = providerNode
    ? {
        id: providerNode.id,
        name: providerNode.name || (providerNode.type === "anthropic-compatible" ? "Anthropic Compatible" : "OpenAI Compatible"),
        color: providerNode.type === "anthropic-compatible" ? "#D97757" : "#10A37F",
        textIcon: providerNode.type === "anthropic-compatible" ? "AC" : "OC",
        apiType: providerNode.apiType,
        baseUrl: providerNode.baseUrl,
        type: providerNode.type,
      }
    : (OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId] || FREE_PROVIDERS[providerId] || FREE_TIER_PROVIDERS[providerId] || WEB_COOKIE_PROVIDERS[providerId]);
  const authModes = providerInfo?.authModes || [];
  const isOAuth = !!OAUTH_PROVIDERS[providerId] || !!FREE_PROVIDERS[providerId] || authModes.includes("oauth");
  const supportsApiKeyAuth = !!APIKEY_PROVIDERS[providerId] || authModes.includes("apikey");
  // Reconnect reuses the generic OAuthModal → /exchange or /poll. Providers with their own
  // login modal or a server-side proxy that saves the connection itself are not wired yet.
  const supportsReconnect = isOAuth && !RECONNECT_UNSUPPORTED_PROVIDERS.has(providerId);
  const isFreeNoAuth = !!FREE_PROVIDERS[providerId]?.noAuth;
  const staticModels = getModelsByProviderId(providerId);
  const catalogConnection = connections.find((conn) => conn.provider === providerId && conn.provider !== "zed" && supportsLiveCatalog(conn));
  const catalogId = catalogConnection?.id;
  const catalogUpdatedAt = catalogConnection?.updatedAt;
  const models = applyQoderModelNames(
    catalogId && liveModels.length ? liveModels : staticModels, customModels, getProviderAlias(providerId)
  );
  const providerAlias = getProviderAlias(providerId);
  
  const isOpenAICompatible = isOpenAICompatibleProvider(providerId);
  const isAnthropicCompatible = isAnthropicCompatibleProvider(providerId);
  const isCompatible = isOpenAICompatible || isAnthropicCompatible;
  const hasDualAuthModes = !isCompatible && isOAuth && supportsApiKeyAuth;
  const oauthConnectionLabel =
    providerId === "xai" ? "Grok Build OAuth"
    : providerId === "grok-cli" ? "Grok CLI Device Login"
    : providerId === "kimi" ? "Kimi Coding OAuth"
    : providerId === "opendesign-go" ? "OpenDesign Sign-in"
    : "OAuth";
  const apiKeyConnectionLabel =
    providerId === "xai" ? "xAI API Key"
    : providerId === "kimi" ? "Kimi API Key"
    : (providerId === "qoder" || providerId === "qoder-cn") ? "PAT"
    : "API Key";
  // Resolve suffix "(level)" for a model when a thinking level is picked and the model supports it.
  const resolveThinkingSuffix = (modelId) => {
    if (!thinkingMode || thinkingMode === "auto") return null;
    const levels = getThinkingLevels(providerId, modelId);
    return levels && levels.includes(thinkingMode) ? thinkingMode : null;
  };
  const providerStorageAlias = isCompatible ? providerId : providerAlias;
  // Union of levels across this provider's reasoning models — drives the level picker options.
  // Include custom models too (e.g. manually added gpt-5.6-sol → max).
  const providerThinkingLevels = (() => {
    const set = new Set();
    const seen = new Set();
    const addLevels = (modelId) => {
      if (!modelId || seen.has(modelId)) return;
      seen.add(modelId);
      const lv = getThinkingLevels(providerId, modelId);
      if (lv) lv.forEach((l) => { if (l !== "none") set.add(l); });
    };
    for (const m of models) addLevels(m.id);
    for (const m of kiloFreeModels) addLevels(m.id);
    for (const entry of customModels) {
      if (entry.providerAlias !== providerStorageAlias) continue;
      if ((entry.kind || entry.type || "llm") !== "llm") continue;
      addLevels(entry.id);
    }
    return set.size ? ["auto", ...[...set]] : null;
  })();
  const providerDisplayAlias = isCompatible
    ? (providerNode?.prefix || providerId)
    : providerAlias;

  const fetchDisabledModels = useCallback(async () => {
    try {
      const res = await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setDisabledModelIds(data.ids || []);
    } catch (error) {
      console.log("Error fetching disabled models:", error);
    }
  }, [providerStorageAlias]);

  const setModelActionPending = (modelId, pending) => {
    setUpdatingModelIds((prev) => {
      const next = new Set(prev);
      if (pending) next.add(modelId);
      else next.delete(modelId);
      return next;
    });
  };

  const updateModelDisabledState = async (modelId, disabled) => {
    if (updatingModelIds.has(modelId)) return;
    const previous = disabledModelIds;
    setModelActionPending(modelId, true);
    setDisabledModelIds((current) => applyDisabledModelChange(current, [modelId], disabled));
    try {
      const response = disabled
        ? await fetch("/api/models/disabled", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerAlias: providerStorageAlias, ids: [modelId] }),
          })
        : await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}&id=${encodeURIComponent(modelId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
    } catch (error) {
      console.log(`Error ${disabled ? "disabling" : "enabling"} model:`, error);
      setDisabledModelIds(previous);
      toastError(`Could not ${disabled ? "disable" : "restore"} ${modelId}`);
    } finally {
      setModelActionPending(modelId, false);
    }
  };

  const handleDisableModel = (modelId) => updateModelDisabledState(modelId, true);
  const handleEnableModel = (modelId) => updateModelDisabledState(modelId, false);

  const handleDisableAll = async (ids) => {
    if (!ids.length) return;
    setConfirmState({
      title: "Disable All Models",
      message: `Disable all ${ids.length} model(s)?`,
      onConfirm: async () => {
        setConfirmState(null);
        setUpdatingAllModels(true);
        const previous = disabledModelIds;
        setDisabledModelIds((current) => applyDisabledModelChange(current, ids, true));
        try {
          const res = await fetch("/api/models/disabled", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerAlias: providerStorageAlias, ids }),
          });
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
        } catch (error) {
          console.log("Error disabling all models:", error);
          setDisabledModelIds(previous);
          toastError("Could not disable all models");
        } finally {
          setUpdatingAllModels(false);
        }
      }
    });
  };

  const handleEnableAll = async () => {
    setUpdatingAllModels(true);
    const previous = disabledModelIds;
    setDisabledModelIds([]);
    try {
      const res = await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
    } catch (error) {
      console.log("Error enabling all models:", error);
      setDisabledModelIds(previous);
      toastError("Could not restore all models");
    } finally {
      setUpdatingAllModels(false);
    }
  };

  // Define callbacks BEFORE the useEffect that uses them
  const fetchAliases = useCallback(async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) {
        setModelAliases(data.aliases || {});
      }
    } catch (error) {
      console.log("Error fetching aliases:", error);
    }
  }, []);

  const fetchCustomModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models/custom", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setCustomModels(data.models || []);
      }
    } catch (error) {
      console.log("Error fetching custom models:", error);
    }
  }, []);

  // Fetch free models from Kilo API for kilocode provider
  useEffect(() => {
    if (providerId !== "kilocode") return;
    fetch("/api/providers/kilo/free-models")
      .then((res) => res.json())
      .then((data) => { if (data.models?.length) setKiloFreeModels(data.models); })
      .catch(() => {});
  }, [providerId]);

  const fetchConnections = useCallback(async () => {
    try {
      const [connectionsRes, nodesRes, proxyPoolsRes, settingsRes] = await Promise.all([
        fetch("/api/providers", { cache: "no-store" }),
        fetch("/api/provider-nodes", { cache: "no-store" }),
        fetch("/api/proxy-pools?isActive=true", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      const connectionsData = await connectionsRes.json();
      const nodesData = await nodesRes.json();
      const proxyPoolsData = await proxyPoolsRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      if (connectionsRes.ok) {
        const filtered = (connectionsData.connections || []).filter(c => c.provider === providerId);
        setConnections(filtered);
      }
      if (proxyPoolsRes.ok) {
        setProxyPools(proxyPoolsData.proxyPools || []);
      }
      // Load per-provider strategy override
      const override = (settingsData.providerStrategies || {})[providerId] || {};
      setProviderStrategy(override.fallbackStrategy || null);
      setProviderStickyLimit(override.stickyRoundRobinLimit != null ? String(override.stickyRoundRobinLimit) : "1");
      // null = manual recovery; unset = the 30-day default.
      setProviderAutoRecovery(override.autoRecoveryDays === null ? "manual" : String(override.autoRecoveryDays ?? 30));
      // Load per-provider thinking config
      const thinkingCfg = (settingsData.providerThinking || {})[providerId] || {};
      setThinkingMode(thinkingCfg.mode || "auto");
      const autoPingSettingsKey = AUTO_PING_SETTINGS_KEYS[providerId];
      const apCfg = autoPingSettingsKey ? settingsData[autoPingSettingsKey] || {} : {};
      setAutoPing({ enabled: apCfg.enabled === true, connections: apCfg.connections || {}, schedules: apCfg.schedules || {} });
      if (nodesRes.ok) {
        let node = (nodesData.nodes || []).find((entry) => entry.id === providerId) || null;

        // Newly created compatible nodes can be briefly unavailable on one worker.
        // Retry a few times before showing "Provider not found".
        if (!node && isCompatible) {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 150));
            const retryRes = await fetch("/api/provider-nodes", { cache: "no-store" });
            if (!retryRes.ok) continue;
            const retryData = await retryRes.json();
            node = (retryData.nodes || []).find((entry) => entry.id === providerId) || null;
            if (node) break;
          }
        }

        setProviderNode(node);
      }
    } catch (error) {
      console.log("Error fetching connections:", error);
    } finally {
      setLoading(false);
    }
  }, [providerId, isCompatible]);

  // The modal PUTs the node itself (it owns the field list), so this only refreshes what the page
  // renders from the response.
  const handleUpdateNode = async (updatedNode) => {
    try {
      if (updatedNode) {
        setProviderNode(updatedNode);
        await fetchConnections();
        setShowEditNodeModal(false);
      }
    } catch (error) {
      console.log("Error updating provider node:", error);
    }
  };

  const saveProviderStrategy = async (strategy, stickyLimit, recovery = providerAutoRecovery) => {
    try {
      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      const current = settingsData.providerStrategies || {};

      // Build override: null strategy means remove override, use global
      const override = {};
      if (strategy) override.fallbackStrategy = strategy;
      if (strategy === "round-robin" && stickyLimit !== "") {
        override.stickyRoundRobinLimit = Number(stickyLimit) || 3;
      }
      // Auto-recovery lives in the same override object, so it has to survive every
      // strategy save; null means manual recovery. Written explicitly even at the
      // 30-day default so the stored value always matches what the panel shows.
      override.autoRecoveryDays = recovery === "manual" ? null : Number(recovery);

      const updated = { ...current };
      updated[providerId] = override;

      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerStrategies: updated }),
      });
    } catch (error) {
      console.log("Error saving provider strategy:", error);
    }
  };

  const handleEnableConnection = async (connectionId) => {
    const res = await fetch(`/api/providers/${connectionId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enable" }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.connection) {
      setConnections((prev) => prev.map((c) => (c.id === connectionId ? { ...c, ...data.connection } : c)));
    }
  };

  const handleRoundRobinToggle = (enabled) => {
    const strategy = enabled ? "round-robin" : null;
    const sticky = enabled ? (providerStickyLimit || "1") : providerStickyLimit;
    if (enabled && !providerStickyLimit) setProviderStickyLimit("1");
    setProviderStrategy(strategy);
    saveProviderStrategy(strategy, sticky);
  };

  const handleAutoRecoveryChange = (value) => {
    setProviderAutoRecovery(value);
    saveProviderStrategy(providerStrategy, providerStickyLimit, value);
  };

  const handleStickyLimitChange = (value) => {
    setProviderStickyLimit(value);
    saveProviderStrategy("round-robin", value);
  };

  const saveThinkingConfig = async (mode) => {
    try {
      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      const current = settingsData.providerThinking || {};
      const updated = { ...current };
      if (!mode || mode === "auto") {
        delete updated[providerId];
      } else {
        updated[providerId] = { mode };
      }
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerThinking: updated }),
      });
    } catch (error) {
      console.log("Error saving thinking config:", error);
    }
  };

  const handleThinkingModeChange = (mode) => {
    setThinkingMode(mode);
    saveThinkingConfig(mode);
  };

  const saveAutoPing = async (next) => {
    const autoPingSettingsKey = AUTO_PING_SETTINGS_KEYS[providerId];
    if (!autoPingSettingsKey) return;

    setAutoPing(next);
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [autoPingSettingsKey]: next }),
      });
    } catch (error) {
      console.log("Error saving auto-ping config:", error);
    }
  };

  const handleSaveAutoPing = (connectionId, { reactive, schedule }) => {
    saveAutoPing({
      ...autoPing,
      connections: { ...autoPing.connections, [connectionId]: reactive },
      schedules: { ...autoPing.schedules, [connectionId]: schedule },
    });
  };

  useEffect(() => {
    fetchConnections();
    fetchAliases();
    fetchCustomModels();
    fetchDisabledModels();
  }, [fetchConnections, fetchAliases, fetchCustomModels, fetchDisabledModels]);

  const loadCatalog = useCallback(async (force = false) => {
    const requestId = ++catalogRequest.current;
    setRefreshingModels(!!catalogId);
    setLiveModelsError(null);
    if (!force) {
      setLiveModels([]);
      setLastModelSync(null);
    }
    if (!catalogId) return;
    try {
      const response = await fetch(`/api/providers/${encodeURIComponent(catalogId)}/models`, {
        method: force ? "POST" : "GET", cache: "no-store",
      });
      const data = await response.json();
      if (requestId !== catalogRequest.current) return;
      if (!response.ok || data.provider !== providerId) throw new Error(data.error || "Could not load models");
      if (data.warning) setLiveModelsError(data.warning);
      if (data.syncedAt) setLastModelSync(data.syncedAt);
      if (!data.models?.length) return;
      const prefixed = ["nous", "qoder", "qoder-cn"].includes(providerId);
      const models = data.models.map((model) => prefixed && model.id.startsWith(`${providerId}/`)
        ? { ...model, id: model.id.slice(providerId.length + 1) }
        : model);
      setLiveModels(mergeCatalogModels(providerId, models));
    } catch (error) {
      if (requestId === catalogRequest.current) setLiveModelsError(error.message);
    } finally {
      if (requestId === catalogRequest.current) setRefreshingModels(false);
    }
  }, [catalogId, providerId]);

  useEffect(() => {
    loadCatalog();
    return () => { catalogRequest.current++; };
  }, [loadCatalog, catalogUpdatedAt]);

  // Fetch suggested models from provider's public API (if configured)
  useEffect(() => {
    const fetcher = (OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId] || FREE_PROVIDERS[providerId] || FREE_TIER_PROVIDERS[providerId])?.modelsFetcher;
    setSuggestedModels([]);
    if (loading || !fetcher || catalogId) return;
    let cancelled = false;
    fetchSuggestedModels(fetcher).then((models) => {
      if (!cancelled) setSuggestedModels(models);
    });
    return () => { cancelled = true; };
  }, [providerId, loading, catalogId]);

  const handleSetAlias = async (modelId, alias, providerAliasOverride = providerAlias) => {
    const fullModel = `${providerAliasOverride}/${modelId}`;
    try {
      const res = await fetch("/api/models/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: fullModel, alias }),
      });
      if (res.ok) {
        await fetchAliases();
      } else {
        const data = await res.json();
        toastError(data.error || "Failed to set alias");
      }
    } catch (error) {
      console.log("Error setting alias:", error);
    }
  };

  const handleDeleteAlias = async (alias) => {
    try {
      const res = await fetch(`/api/models/alias?alias=${encodeURIComponent(alias)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchAliases();
      }
    } catch (error) {
      console.log("Error deleting alias:", error);
    }
  };

  // `transport` pins a realtime STT dispatch marker (shared whitelist
  // STT_TRANSPORT_META); the API only honours it on type "stt" records.
  const handleAddCustomModel = async (modelId, type = "llm", providerAliasOverride = providerStorageAlias, caps, transport) => {
    try {
      const res = await fetch("/api/models/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerAlias: providerAliasOverride, id: modelId, type, ...(caps ? { caps } : {}), ...(transport ? { transport } : {}) }),
      });
      if (res.ok) {
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      } else {
        const data = await res.json();
        toastError(data.error || "Failed to add custom model");
      }
    } catch (error) {
      console.log("Error adding custom model:", error);
    }
  };

  const handleDeleteCustomModel = async (modelId, type = "llm", providerAliasOverride = providerStorageAlias) => {
    try {
      const params = new URLSearchParams({ providerAlias: providerAliasOverride, id: modelId, type });
      const res = await fetch(`/api/models/custom?${params}`, { method: "DELETE" });
      if (res.ok) {
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (error) {
      console.log("Error deleting custom model:", error);
    }
  };

  const handleGetZedModels = async () => {
    const active = connections.find((item) => item.isActive !== false && item.id);
    if (!active) { setLiveModelsError("Add an active Zed connection first."); return; }
    setImportingZedModels(true);
    setLiveModelsError(null);
    try {
      const response = await fetch(`/api/providers/${active.id}/models`, { method: "POST", cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.models?.length || data.warning) throw new Error(data.warning || data.error || "Zed returned no models.");
      await fetchCustomModels();
      window.dispatchEvent(new CustomEvent("customModelChanged"));
      toastSuccess(`Imported ${data.models.length} models`);
    } catch (error) { setLiveModelsError(error.message || "Failed to fetch Zed models."); }
    finally { setImportingZedModels(false); }
  };

  // Fetch Qoder model list and automatically add to available models
  const handleImportQoderModels = async () => {
    if (importingQoderModels) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) {
      toastError(translate("Please add an active Qoder connection first"));
      return;
    }

    setImportingQoderModels(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        toastError(data.error || translate("Failed to fetch models"));
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        toastError(translate("No models returned"));
        return;
      }

      if (providerId === "qoder" || providerId === "qoder-cn") {
        for (const model of models) {
          const id = model.id?.replace(/^(qoder-cn|qoder)\//, "");
          if (!id) continue;
          const saved = await fetch("/api/models/custom", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerAlias: providerStorageAlias, id, type: "llm", name: model.name || id }),
          });
          if (!saved.ok) {
            const error = await saved.json();
            throw new Error(error.error || "Failed to save model");
          }
        }
        await fetchCustomModels();
        window.dispatchEvent(new CustomEvent("customModelChanged"));
        toastSuccess(translate("Successfully updated") + ` ${models.length} ` + translate("models"));
        return;
      }

      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name;
        if (!modelId) continue;
        
        // Qoder model ID format may be "qoder/auto", "qoder-cn/auto" or "auto",
        // need to remove the provider prefix before storing.
        const cleanModelId = modelId.replace(/^(qoder-cn|qoder)\//, "");
        const alreadyExists = customModels.some(
          (entry) => entry.providerAlias === providerStorageAlias && entry.id === cleanModelId && (entry.kind || entry.type || "llm") === "llm"
        ) || Object.values(modelAliases).includes(`${providerStorageAlias}/${cleanModelId}`);
        if (alreadyExists) {
          continue;
        }

        await handleAddCustomModel(cleanModelId, "llm", providerStorageAlias);
        importedCount += 1;
      }
      
      if (importedCount === 0) {
        toastSuccess(translate("All models already exist, no new models added"));
      } else {
        toastSuccess(translate("Successfully added") + ` ${importedCount} ` + translate("models"));
      }
    } catch (error) {
      console.log("Error importing Qoder models:", error);
      toastError(translate("Error fetching models") + ": " + error.message);
    } finally {
      setImportingQoderModels(false);
    }
  };
  // Fetch the live Cline /models catalog and add every model not yet present.
  // Cline and ClinePass share the same catalog endpoint (api.cline.bot/api/v1/models).
  const handleImportClineModels = async () => {
    if (importingClineModels) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) {
      toastError(translate("Please add an active Cline connection first"));
      return;
    }
    setImportingClineModels(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        toastError(data.error || translate("Failed to fetch models"));
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        toastError(translate("No models returned"));
        return;
      }
      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name;
        if (!modelId) continue;
        const alreadyExists = customModels.some(
          (entry) => entry.providerAlias === providerStorageAlias && entry.id === modelId && (entry.kind || entry.type || "llm") === "llm"
        ) || Object.values(modelAliases).includes(`${providerStorageAlias}/${modelId}`);
        if (alreadyExists) {
          continue;
        }
        await handleAddCustomModel(modelId, "llm", providerStorageAlias);
        importedCount += 1;
      }
      if (importedCount === 0) {
        toastSuccess(translate("All models already exist, no new models added"));
      } else {
        toastSuccess(translate("Successfully added") + ` ${importedCount} ` + translate("models"));
      }
    } catch (error) {
      console.log("Error importing Cline models:", error);
      toastError(translate("Error fetching models") + ": " + error.message);
    } finally {
      setImportingClineModels(false);
    }
  };

  const handleRunOneByOneTest = async () => {
    if (oneByOneRunning || connections.length === 0) return;

    const queuedState = Object.fromEntries(
      connections.map((connection) => [connection.id, { state: "queued", error: null }]),
    );

    stopOneByOneRef.current = false;
    setOneByOneRunning(true);
    setOneByOneStopping(false);
    setOneByOneCurrentConnectionId(null);
    setOneByOneResults(queuedState);
    setOneByOneSummary({ total: connections.length, completed: 0, passed: 0, failed: 0, stopped: false });

    let passed = 0;
    let failed = 0;

    try {
      for (let index = 0; index < connections.length; index += 1) {
        if (stopOneByOneRef.current) {
          setOneByOneSummary({
            total: connections.length,
            completed: index,
            passed,
            failed,
            stopped: true,
          });
          break;
        }

        const connection = connections[index];
        setOneByOneCurrentConnectionId(connection.id);
        setOneByOneResults((prev) => ({
          ...prev,
          [connection.id]: { state: "testing", error: null },
        }));

        try {
          const res = await fetch(`/api/providers/${connection.id}/test`, { method: "POST" });
          const data = await res.json();
          const valid = !!data.valid;

          if (valid) {
            passed += 1;
          } else {
            failed += 1;
          }

          setOneByOneResults((prev) => ({
            ...prev,
            [connection.id]: {
              state: valid ? "success" : "failed",
              error: valid ? null : (data.error || null),
            },
          }));
          // Same row refresh as the single test, otherwise "Test All" leaves stale error banners.
          setConnections((prev) => prev.map((c) => (c.id === connection.id ? connectionAfterTest(c, data) : c)));
        } catch (error) {
          failed += 1;
          setOneByOneResults((prev) => ({
            ...prev,
            [connection.id]: {
              state: "failed",
              error: error.message || "Test failed",
            },
          }));
          setConnections((prev) => prev.map((c) => (c.id === connection.id ? connectionAfterTest(c, { valid: false }, error.message) : c)));
        }

        setOneByOneSummary({
          total: connections.length,
          completed: index + 1,
          passed,
          failed,
          stopped: false,
        });

        if (index < connections.length - 1) {
          await sleep(ONE_BY_ONE_DELAY_MS);
        }
      }
      const total = connections.length;
      if (failed > 0) toastError(`${passed}/${total} passed, ${failed} failed`);
      else toastSuccess(`All ${total} connections passed`);
    } finally {
      setOneByOneCurrentConnectionId(null);
      setOneByOneRunning(false);
      setOneByOneStopping(false);
      stopOneByOneRef.current = false;
    }
  };

  // Single-row test: same endpoint the one-by-one run uses, so the result badge and the
  // per-row state stay on one vocabulary.
  const [testingConnectionIds, setTestingConnectionIds] = useState(() => new Set());

  const handleTestConnection = async (connection) => {
    if (testingConnectionIds.has(connection.id)) return;
    setTestingConnectionIds((prev) => new Set(prev).add(connection.id));
    setOneByOneResults((prev) => ({ ...prev, [connection.id]: { state: "testing", error: null } }));
    try {
      const res = await fetch(`/api/providers/${connection.id}/test`, { method: "POST" });
      const data = await res.json();
      setOneByOneResults((prev) => ({
        ...prev,
        [connection.id]: data.valid
          ? { state: "success", error: null }
          : { state: "failed", error: data.error || null },
      }));
      setConnections((prev) => prev.map((c) => (c.id === connection.id ? connectionAfterTest(c, data) : c)));
      const label = connection.name || connection.email || connection.id;
      if (data.valid) toastSuccess(`${label} passed`);
      else toastError(`${label} failed${data.error ? `: ${data.error}` : ""}`);
    } catch (error) {
      setOneByOneResults((prev) => ({
        ...prev,
        [connection.id]: { state: "failed", error: error.message || "Test failed" },
      }));
      setConnections((prev) => prev.map((c) => (c.id === connection.id ? connectionAfterTest(c, { valid: false }, error.message) : c)));
      toastError(`${connection.name || connection.id} failed: ${error.message || "test error"}`);
    } finally {
      setTestingConnectionIds((prev) => {
        const next = new Set(prev);
        next.delete(connection.id);
        return next;
      });
    }
  };

  const handleStopOneByOneTest = () => {
    if (!oneByOneRunning) return;
    stopOneByOneRef.current = true;
    setOneByOneStopping(true);
  };

  const handleDelete = async (id) => {
    setConfirmState({
      title: "Delete Connection",
      message: "Delete this connection?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
          if (res.ok) {
            setConnections(prev => prev.filter(c => c.id !== id));
          }
        } catch (error) {
          console.log("Error deleting connection:", error);
        }
      }
    });
  };

  const handleBulkDelete = () => {
    const count = selectedConnectionIds.length;
    if (count === 0) return;
    setConfirmState({
      title: `Delete ${count} Connection${count > 1 ? "s" : ""}`,
      message: `Delete ${count} connection${count > 1 ? "s" : ""}? This cannot be undone.`,
      onConfirm: async () => {
        setConfirmState(null);
        let failed = 0;
        const idsToDelete = [...selectedConnectionIds];
        for (const id of idsToDelete) {
          try {
            const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
            if (!res.ok) failed += 1;
          } catch (error) {
            console.log("Error deleting connection:", error);
            failed += 1;
          }
        }
        setConnections(prev => prev.filter(c => !idsToDelete.includes(c.id)));
        setSelectedConnectionIds([]);
        if (failed > 0) toastError(`Deleted ${idsToDelete.length - failed} connection(s), ${failed} failed.`);
      }
    });
  };

  const handleBulkConnectionAction = async (action) => {
    const ids = [...selectedConnectionIds];
    const patch = getProviderConnectionActionPatch(action);
    if (!ids.length || !patch || bulkConnectionAction) return;
    const previous = connections;
    setBulkConnectionAction(action);
    setConnections((prev) => prev.map((c) => (ids.includes(c.id) ? { ...c, ...patch } : c)));
    const results = await Promise.all(ids.map(async (id) => {
      try {
        const res = await fetch(`/api/providers/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        return res.ok ? { id, ok: true } : { id, ok: false };
      } catch {
        return { id, ok: false };
      }
    }));
    const failed = new Set(results.filter((r) => !r.ok).map((r) => r.id));
    const actionLabel = action === "enable" ? "Enabled" : action === "disable" ? "Disabled" : "Cleared";
    if (failed.size) {
      setConnections((prev) => prev.map((c) => (
        failed.has(c.id) ? (previous.find((old) => old.id === c.id) || c) : c
      )));
      toastError(`${actionLabel} ${ids.length - failed.size} connection(s), ${failed.size} failed.`);
    } else {
      toastSuccess(`${actionLabel} ${ids.length} connection(s).`);
    }
    setBulkConnectionAction(null);
  };

  const handleOAuthSuccess = () => {
    fetchConnections();
    setShowOAuthModal(false);
    setReconnectConnectionId(null);
  };

  const closeOAuthModal = () => {
    setShowOAuthModal(false);
    setReconnectConnectionId(null);
  };

  const handleReconnect = (connection) => {
    setShowEditModal(false);
    setReconnectConnectionId(connection.id);
    setShowOAuthModal(true);
  };

  const handleIFlowCookieSuccess = () => {
    fetchConnections();
    setShowIFlowCookieModal(false);
  };

  const handleSaveApiKey = async (formData) => {
    setAddConnectionError("");
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, ...formData }),
      });

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.ok) {
        await fetchConnections();
        setShowAddApiKeyModal(false);
        return;
      }

      setAddConnectionError(data?.error || "Failed to save connection");
    } catch (error) {
      console.log("Error saving connection:", error);
      setAddConnectionError("Failed to save connection");
    }
  };

  const handleUpdateConnection = async (formData) => {
    try {
      const res = await fetch(`/api/providers/${selectedConnection.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        await fetchConnections();
        setShowEditModal(false);
      }
    } catch (error) {
      console.log("Error updating connection:", error);
    }
  };

  const handleUpdateConnectionStatus = async (id, isActive) => {
    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        setConnections(prev => prev.map(c => c.id === id ? { ...c, isActive } : c));
      }
    } catch (error) {
      console.log("Error updating connection status:", error);
    }
  };

  const handleSwapPriority = async (index1, index2) => {
    // Optimistic update state
    const newConnections = [...connections];
    [newConnections[index1], newConnections[index2]] = [newConnections[index2], newConnections[index1]];
    setConnections(newConnections);

    try {
      await Promise.all([
        fetch(`/api/providers/${newConnections[index1].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index1 }),
        }),
        fetch(`/api/providers/${newConnections[index2].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index2 }),
        }),
      ]);
    } catch (error) {
      console.log("Error swapping priority:", error);
      await fetchConnections();
    }
  };

  const selectedConnections = connections.filter((conn) => selectedConnectionIds.includes(conn.id));
  const allSelected = connections.length > 0 && selectedConnectionIds.length === connections.length;

  const toggleSelectConnection = (connectionId) => {
    setSelectedConnectionIds((prev) => (
      prev.includes(connectionId)
        ? prev.filter((id) => id !== connectionId)
        : [...prev, connectionId]
    ));
  };

  const toggleSelectAllConnections = () => {
    if (allSelected) {
      setSelectedConnectionIds([]);
      return;
    }
    setSelectedConnectionIds(connections.map((conn) => conn.id));
  };

  const clearSelection = () => {
    setSelectedConnectionIds([]);
    setBulkProxyPoolId("__none__");
  };

  useEffect(() => {
    setSelectedConnectionIds((prev) => prev.filter((id) => connections.some((conn) => conn.id === id)));
  }, [connections]);

  const selectedProxySummary = (() => {
    if (selectedConnections.length === 0) return "";
    const poolIds = new Set(selectedConnections.map((conn) => conn.providerSpecificData?.proxyPoolId || "__none__"));
    if (poolIds.size === 1) {
      const onlyId = [...poolIds][0];
      if (onlyId === "__none__") return "All selected currently unbound";
      const pool = proxyPools.find((p) => p.id === onlyId);
      return `All selected currently bound to ${pool?.name || onlyId}`;
    }
    return "Selected connections have mixed proxy bindings";
  })();

  const openBulkProxyModal = () => {
    if (selectedConnections.length === 0) return;
    const uniquePoolIds = [...new Set(selectedConnections.map((conn) => conn.providerSpecificData?.proxyPoolId || "__none__"))];
    setBulkProxyPoolId(uniquePoolIds.length === 1 ? uniquePoolIds[0] : "__none__");
    setShowBulkProxyModal(true);
  };

  const closeBulkProxyModal = () => {
    if (bulkUpdatingProxy) return;
    setShowBulkProxyModal(false);
  };

  const applyProxyAssignments = async (assignments) => {
    setBulkUpdatingProxy(true);
    try {
      let failed = 0;
      for (const { connectionId, proxyPoolId } of assignments) {
        try {
          const res = await fetch(`/api/providers/${connectionId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ proxyPoolId }),
          });
          if (!res.ok) failed += 1;
        } catch (e) {
          console.log("Error applying proxy for", connectionId, e);
          failed += 1;
        }
      }
      if (failed > 0) toastError(`Updated with ${failed} failed request(s).`);
      await fetchConnections();
      setShowBulkProxyModal(false);
    } finally {
      setBulkUpdatingProxy(false);
    }
  };

  const handleApplySinglePool = (proxyPoolId) => {
    const targets = connections.map((c) => ({ connectionId: c.id, proxyPoolId }));
    return applyProxyAssignments(targets);
  };

  const handleApplyOneToOne = () => {
    const activePools = proxyPools.filter((p) => p.isActive === true);
    if (activePools.length === 0) {
      toastError("No active proxy pools available.");
      return;
    }
    const targets = connections.map((c, i) => ({
      connectionId: c.id,
      proxyPoolId: activePools[i % activePools.length].id,
    }));
    return applyProxyAssignments(targets);
  };


  const isSelected = (connectionId) => selectedConnectionIds.includes(connectionId);

  // Demoted accounts sink to the bottom, the same order the router uses before it picks a
  // candidate. Display only: the stored priority and the drag handlers are untouched.
  const displayConnections = useMemo(() => orderByDemotion(connections), [connections]);
  const originalIndex = useMemo(() => new Map(connections.map((c, i) => [c.id, i])), [connections]);
  // `Last used` is a fact the backend writes (lastUsedAt), not a prediction: the badge marks
  // the account the router picked most recently.
  const lastUsedConnectionId = useMemo(() => {
    let best = null;
    for (const c of connections) {
      if (!c.lastUsedAt) continue;
      if (!best || new Date(c.lastUsedAt).getTime() > new Date(best.lastUsedAt).getTime()) best = c;
    }
    return best?.id || null;
  }, [connections]);

  const connectionsList = (
    <div className="flex max-h-[520px] min-w-0 flex-col gap-2 overflow-y-auto pb-2 pr-1">
      {displayConnections
        .map((conn, index) => (
          <div key={conn.id} className="flex min-w-0 items-stretch">
            <div className="flex min-w-0 flex-1">
              <ConnectionRow
                connection={conn}
                proxyPools={proxyPools}
                isOAuth={isOAuth}
                isFirst={index === 0 || Boolean(conn.demotedAt) || Boolean(displayConnections[index - 1]?.demotedAt)}
                isLast={index === displayConnections.length - 1 || Boolean(conn.demotedAt) || Boolean(displayConnections[index + 1]?.demotedAt)}
                isLastUsed={conn.id === lastUsedConnectionId}
                onMoveUp={() => handleSwapPriority(originalIndex.get(conn.id), originalIndex.get(displayConnections[index - 1]?.id))}
                onMoveDown={() => handleSwapPriority(originalIndex.get(conn.id), originalIndex.get(displayConnections[index + 1]?.id))}
                onToggleActive={(isActive) => handleUpdateConnectionStatus(conn.id, isActive)}
                onEnable={() => handleEnableConnection(conn.id)}
                autoPing={AUTO_PING_SETTINGS_KEYS[providerId] && conn.authType === "oauth" ? {
                  isActive: autoPing.connections[conn.id] === true || autoPing.schedules?.[conn.id]?.enabled === true,
                  reactiveOn: autoPing.connections[conn.id] === true,
                  provider: providerId,
                  scheduleOn: autoPing.schedules?.[conn.id]?.enabled === true,
                  scheduleSummary: getScheduleSlotLabels(autoPing.schedules?.[conn.id]).join(" / "),
                  onConfigure: () => setScheduleConnection(conn),
                } : null}
                onUpdateProxy={async (proxyPoolId) => {
                  try {
                    const res = await fetch(`/api/providers/${conn.id}`, {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ proxyPoolId: proxyPoolId || null }),
                    });
                    if (res.ok) {
                      setConnections(prev => prev.map(c =>
                        c.id === conn.id
                          ? { ...c, providerSpecificData: { ...c.providerSpecificData, proxyPoolId: proxyPoolId || null } }
                          : c
                      ));
                    }
                  } catch (error) {
                    console.log("Error updating proxy:", error);
                  }
                }}
                onEdit={() => {
                  setSelectedConnection(conn);
                  setShowEditModal(true);
                }}
                onDelete={() => handleDelete(conn.id)}
                oneByOneStatus={oneByOneResults[conn.id] || null}
                onTest={() => handleTestConnection(conn)}
                isTestingConnection={testingConnectionIds.has(conn.id)}
                isSelected={isSelected(conn.id)}
                onSelect={() => toggleSelectConnection(conn.id)}
              />
            </div>
          </div>
        ))}
    </div>
  );

  const activePools = proxyPools.filter((p) => p.isActive === true);

  const bulkActionModal = (
    <Modal
      isOpen={showBulkProxyModal}
      onClose={closeBulkProxyModal}
      title={`Apply Proxy (${connections.length} connections)`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col">
          <button
            onClick={handleApplyOneToOne}
            disabled={bulkUpdatingProxy || activePools.length === 0}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MaterialIcon name="sync_alt" size={18} className="text-text-muted" />
            <span className="text-sm text-text-main">One-to-one (rotate)</span>
          </button>
          <button
            onClick={() => handleApplySinglePool(null)}
            disabled={bulkUpdatingProxy}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MaterialIcon name="link_off" size={18} className="text-text-muted" />
            <span className="text-sm text-text-main">None (unbind all)</span>
          </button>
          {proxyPools.map((pool) => (
            <button
              key={pool.id}
              onClick={() => handleApplySinglePool(pool.id)}
              disabled={bulkUpdatingProxy || pool.isActive !== true}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <MaterialIcon name="lan" size={18} className="text-text-muted" />
              <span className="truncate text-sm text-text-main">{pool.name}</span>
              {pool.isActive !== true && (
                <span className="text-[10px] text-text-muted">(inactive)</span>
              )}
            </button>
          ))}
        </div>

        {bulkUpdatingProxy && <p className="text-xs text-text-muted">Applying...</p>}

        <Button onClick={closeBulkProxyModal} variant="ghost" fullWidth disabled={bulkUpdatingProxy}>
          Cancel
        </Button>
      </div>
    </Modal>
  );

  const handleTestModel = async (modelId) => {
    if (testingModelIds.has(modelId)) return;
    setTestingModelIds((prev) => new Set(prev).add(modelId));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerStorageAlias}/${modelId}` }),
      });
      const data = await res.json();
      setModelTestResults((prev) => ({ ...prev, [modelId]: data.ok ? "ok" : "error" }));
      setModelsTestError(data.ok ? "" : (data.error || "Model not reachable"));
    } catch {
      setModelTestResults((prev) => ({ ...prev, [modelId]: "error" }));
      setModelsTestError("Network error");
    } finally {
      setTestingModelIds((prev) => { const n = new Set(prev); n.delete(modelId); return n; });
    }
  };

  const [importingCompatible, setImportingCompatible] = useState(false);
  const [importProgress, setImportProgress] = useState(null);
  const importAbortRef = useRef(null);

  // Import every model the node's /models endpoint advertises. Lives on the models header now
  // that the inline add/import form is gone.
  /**
   * Import every model the node's /models endpoint reports.
   *
   * Three things this has to get right on a provider with hundreds of models:
   * - It has to be stoppable. The whole run hangs off one AbortController, and the loop checks it
   *   between batches, so Stop ends the import instead of waiting for the last model.
   * - It must not refetch the custom-model list per model (that was the slow part: one round trip
   *   per insert). Posts run in small batches and the list is refetched once at the end.
   * - A provider must not own the same model twice. Rows are keyed by providerAlias, and the same
   *   node has been stored under both its id and its prefix over time, so the existence check
   *   counts every alias this provider answers to. Two different providers (openai/gpt-6-luna and
   *   codex/gpt-6-luna) stay separate: only this provider's aliases are consulted.
   */
  const handleImportCompatibleModels = async () => {
    // A ref, not the state flag: two clicks in the same frame both read the state before React
    // re-renders, which is how a double import used to queue the same models twice.
    if (importAbortRef.current) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) return;

    const controller = new AbortController();
    importAbortRef.current = controller;
    setImportingCompatible(true);
    setModelsTestError("");
    setImportProgress(null);
    let added = 0;
    let skipped = 0;
    let total = 0;
    let done = 0;

    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`, { signal: controller.signal });
      const data = await res.json();
      if (!res.ok) {
        setModelsTestError(data.error || "Failed to import models");
        return;
      }
      const incoming = data.models || [];
      if (incoming.length === 0) {
        setModelsTestError("No models returned from /models.");
        return;
      }
      // Publish the denominator as soon as the list is known: on a slow provider the button then
      // says what it is working through instead of a bare "Importing".
      total = incoming.length;
      setImportProgress({ done: 0, total, added, skipped });

      const ownedAliases = new Set(
        [providerStorageAlias, providerDisplayAlias, providerNode?.prefix, providerId].filter(Boolean),
      );
      const existingRes = await fetch("/api/models/custom", { signal: controller.signal });
      const existingData = existingRes.ok ? await existingRes.json() : { models: [] };
      const existing = new Set(
        (existingData.models || [])
          .filter((model) => ownedAliases.has(model.providerAlias))
          .filter((model) => (model.type || model.kind || "llm") === "llm")
          .map((model) => model.id),
      );

      const queued = [];
      const seen = new Set();
      for (const model of incoming) {
        const modelId = String(model.id || model.name || model.model || "").trim();
        if (!modelId || existing.has(modelId) || seen.has(modelId)) {
          skipped += 1;
          continue;
        }
        seen.add(modelId);
        queued.push(modelId);
      }
      setImportProgress({ done: skipped, total, added, skipped });

      const BATCH_SIZE = 6;
      for (let index = 0; index < queued.length; index += BATCH_SIZE) {
        if (controller.signal.aborted) break;
        const batch = queued.slice(index, index + BATCH_SIZE);
        const results = await Promise.all(
          batch.map((modelId) =>
            fetch("/api/models/custom", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ providerAlias: providerStorageAlias, id: modelId, type: "llm" }),
              signal: controller.signal,
            })
              .then((response) => response.ok)
              .catch(() => false),
          ),
        );
        added += results.filter(Boolean).length;
        done = Math.min(index + BATCH_SIZE, queued.length);
        setImportProgress({ done: skipped + done, total, added, skipped });
      }

      const stopped = controller.signal.aborted;
      if (stopped) {
        toastInfo(
          total > 0
            ? `Import stopped at ${skipped + done}/${total} — ${added} added`
            : "Import stopped before any model was read",
        );
        setModelsTestError("");
      } else if (added === 0) {
        setModelsTestError(
          skipped > 0 ? `No new models were added (${skipped} already known).` : "No new models were added.",
        );
      } else {
        toastSuccess(`Imported ${added} models${skipped ? `, ${skipped} already known` : ""}`);
        setModelsTestError("");
      }
    } catch (error) {
      if (error?.name === "AbortError") {
        toastInfo(total > 0 ? `Import stopped at ${skipped + done}/${total}` : "Import stopped before any model was read");
      } else {
        setModelsTestError(error.message || "Failed to import models");
      }
    } finally {
      if (!controller.signal.aborted) {
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
      importAbortRef.current = null;
      setImportingCompatible(false);
      setImportProgress(null);
    }
  };

  const handleStopImport = () => {
    importAbortRef.current?.abort();
  };

  const renderModelsSection = () => {
    if (isCompatible) {
      return (
        <CompatibleModelsSection
          providerStorageAlias={providerStorageAlias}
          providerDisplayAlias={providerDisplayAlias}
          modelAliases={modelAliases}
          customModels={customModels}
          copied={copied}
          onCopy={copy}
          onSetAlias={handleSetAlias}
          onDeleteAlias={handleDeleteAlias}
          onDeleteCustomModel={(modelId) => handleDeleteCustomModel(modelId, "llm", providerStorageAlias)}
          connections={connections}
        />
      );
    }
    const customModelRows = getProviderCustomModelRows({
      customModels,
      modelAliases,
      providerAlias: providerStorageAlias,
      builtInModels: models,
      type: "llm",
    });
    const seenModelIds = new Set();
    const allModels = [
      ...models,
      ...kiloFreeModels.filter((fm) => !models.some((m) => m.id === fm.id)),
      ...customModelRows.map((row) => ({ id: row.id, name: row.name })),
    ].filter((m) => {
      const k = getModelKind(m);
      if ((k && k !== "llm") || seenModelIds.has(m.id)) return false;
      seenModelIds.add(m.id);
      return true;
    });
    const disabledSet = new Set(disabledModelIds);
    const activeCustomModelRows = customModelRows.filter((row) => !disabledSet.has(row.id));
    const activeCustomIds = new Set(activeCustomModelRows.map((row) => row.id));
    const displayModels = allModels.filter((m) => !disabledSet.has(m.id) && !activeCustomIds.has(m.id));
    const disabledDisplayModels = allModels.filter((m) => disabledSet.has(m.id));

    return (
      <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
        {/* Custom models first */}
        {activeCustomModelRows.map((model) => (
          <ModelRow
            key={`${model.source}-${model.fullModel}`}
            model={{ id: model.id, name: model.name }}
            fullModel={`${providerDisplayAlias}/${model.id}`}
            alias={model.alias}
            copied={copied}
            onCopy={copy}
            onSetAlias={() => {}}
            onDeleteAlias={() => {
              if (model.source === "custom") {
                handleDeleteCustomModel(model.id, "llm", providerStorageAlias);
              } else {
                handleDeleteAlias(model.alias);
              }
            }}
            testStatus={modelTestResults[model.id]}
            onTest={connections.length > 0 || isFreeNoAuth ? () => handleTestModel(model.id) : undefined}
            isTesting={testingModelIds.has(model.id)}
            isCustom
            isFree={false}
            caps={model.caps || getCaps(`${providerStorageAlias}/${model.id}`)}
            limits={getCaps(`${providerStorageAlias}/${model.id}`)}
            thinkingSuffix={resolveThinkingSuffix(model.id)}
          />
        ))}

        {displayModels.map((model) => {
          const fullModel = `${providerStorageAlias}/${model.id}`;
          const oldFormatModel = `${providerId}/${model.id}`;
          const existingAlias = Object.entries(modelAliases).find(
            ([, m]) => m === fullModel || m === oldFormatModel
          )?.[0];
          return (
            <ModelRow
              key={model.id}
              model={model}
              fullModel={`${providerDisplayAlias}/${model.id}`}
              alias={existingAlias}
              copied={copied}
              onCopy={copy}
              onSetAlias={(alias) => handleSetAlias(model.id, alias, providerStorageAlias)}
              onDeleteAlias={() => handleDeleteAlias(existingAlias)}
              testStatus={modelTestResults[model.id]}
              onTest={connections.length > 0 || isFreeNoAuth ? () => handleTestModel(model.id) : undefined}
              isTesting={testingModelIds.has(model.id)}
              isFree={model.isFree}
              onDisable={() => handleDisableModel(model.id)}
              caps={model.caps || getCaps(`${providerStorageAlias}/${model.id}`)}
              limits={getCaps(`${providerStorageAlias}/${model.id}`)}
              thinkingSuffix={resolveThinkingSuffix(model.id)}
            />
          );
        })}

        {/* Import Qoder models button — only show for qoder/qoder-cn provider */}
        {(providerId === "qoder" || providerId === "qoder-cn") && connections.some((conn) => conn.isActive !== false) && (
          <button
            onClick={handleImportQoderModels}
            disabled={importingQoderModels}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-blue-500/40 px-3 py-2 text-xs text-blue-600 dark:text-blue-400 transition-colors hover:border-blue-500 hover:bg-blue-500/5 sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MaterialIcon name={importingQoderModels ? "progress_activity" : "download"} size={14} className={importingQoderModels ? "animate-spin" : ""} />
            {importingQoderModels ? translate("Fetching...") : translate("Fetch Qoder Models")}
          </button>
        )}

        {/* Import Cline /models catalog button — only show for cline and clinepass providers */}
        {(providerId === "cline" || providerId === "clinepass") && connections.some((conn) => conn.isActive !== false) && (
          <button
            onClick={handleImportClineModels}
            disabled={importingClineModels}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-blue-500/40 px-3 py-2 text-xs text-blue-600 dark:text-blue-400 transition-colors hover:border-blue-500 hover:bg-blue-500/5 sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MaterialIcon name={importingClineModels ? "progress_activity" : "download"} size={14} className={importingClineModels ? "animate-spin" : ""} />
            {importingClineModels ? translate("Fetching...") : translate("Import from /models")}
          </button>
        )}

        {/* Suggested models from provider API — show only models not yet added */}
        {suggestedModels.length > 0 && (() => {
          const addedFullModels = new Set([
            ...Object.values(modelAliases),
            ...customModelRows.map((model) => model.fullModel),
          ]);
          const hardcodedIds = new Set(models.map((m) => m.id));
          const notAdded = suggestedModels.filter(
            (m) => !addedFullModels.has(`${providerStorageAlias}/${m.id}`) && !hardcodedIds.has(m.id)
          );
          if (notAdded.length === 0) return null;
          return (
            <div className="w-full mt-2">
              <p className="text-xs text-text-muted mb-2">Suggested free models (≥200k context):</p>
              <div className="flex flex-wrap gap-2">
                {notAdded.map((m) => (
                  <button
                    key={m.id}
                    onClick={async () => {
                      await handleAddCustomModel(m.id, "llm", providerStorageAlias);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 text-xs text-text-muted hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors"
                    title={`${m.name} · ${(m.contextLength / 1000).toFixed(0)}k ctx`}
                  >
                    <MaterialIcon name="add" size={13} />
                    {m.id.split("/").pop()}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Disabled models — restorable, collapsed by default so the list never stretches model rows */}
        {disabledDisplayModels.length > 0 && (
          <div className="col-span-full mt-3 w-full overflow-hidden rounded-xl border border-border bg-surface-2/30">
            <button
              type="button"
              onClick={() => setDisabledModelsExpanded((prev) => !prev)}
              aria-expanded={disabledModelsExpanded}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-text-muted transition-colors hover:bg-surface-2/60"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon name="chevron-down" size={13} className={disabledModelsExpanded ? "" : "-rotate-90"} />
                Disabled models ({disabledDisplayModels.length})
              </span>
              <span className="normal-case tracking-normal text-text-subtle">
                {disabledModelsExpanded ? "Hide" : "Show"}
              </span>
            </button>
            {disabledModelsExpanded && (
              <div className="flex flex-wrap gap-1.5 border-t border-border px-3 py-2">
                {disabledDisplayModels.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={updatingModelIds.has(m.id) || updatingAllModels}
                    onClick={() => handleEnableModel(m.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2/50 px-1.5 py-1 font-mono text-[11px] text-text-muted transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary disabled:opacity-50"
                    title="Restore model"
                  >
                    <Icon name="plus" size={11} />
                    {m.id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-8">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
}

  if (!providerInfo) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted">Provider not found</p>
        <Link href="/dashboard/providers" className="text-primary mt-4 inline-block">
          Back to Providers
        </Link>
      </div>
    );
  }

  // Determine icon path: OpenAI Compatible providers use specialized icons
  const getHeaderIconPath = () => {
    if (isOpenAICompatible && providerInfo.apiType) {
      return providerInfo.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png";
    }
    if (isAnthropicCompatible) {
      return "/providers/anthropic-m.png";
    }
    return getProviderIconSrc(providerInfo.id);
  };

  const compatibleApiMode = isAnthropicCompatible ? "Messages API" : (providerNode?.apiType === "responses" ? "Responses API" : "Chat Completions");
  const compatibleEndpoint = `${(providerNode?.baseUrl || "").replace(/\/$/, "")}/${isAnthropicCompatible ? "messages" : (providerNode?.apiType === "responses" ? "responses" : "chat/completions")}`;
  const providerKeyUrl = providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website;
  // customModels holds every provider's custom models; only the rows that belong to this
  // node are counted, and only llm rows are listed — the badge has to match the list.
  const compatibleModelRows = isCompatible
    ? getProviderCustomModelRows({
        customModels,
        modelAliases,
        providerAlias: providerStorageAlias,
        builtInModels: models,
        type: "llm",
      })
    : [];
  // Active = every llm row this section renders with disabled rows removed.
  // Custom rows are included and deduplicated against catalog/free rows so the
  // header count matches the rendered model cards and the disabled list below.
  const disabledSet = new Set(disabledModelIds);
  const providerCustomModelRows = isCompatible
    ? []
    : getProviderCustomModelRows({
        customModels,
        modelAliases,
        providerAlias: providerStorageAlias,
        builtInModels: models,
        type: "llm",
      });
  const offeredLlmModels = [
    ...models,
    ...kiloFreeModels.filter((fm) => !models.some((m) => m.id === fm.id)),
    ...providerCustomModelRows.map((row) => ({ id: row.id, name: row.name })),
  ].filter((m) => { const k = getModelKind(m); return !k || k === "llm"; });
  const activeModelCount = isCompatible
    ? compatibleModelRows.length
    : new Set(offeredLlmModels.filter((m) => !disabledSet.has(m.id)).map((m) => m.id)).size;
  const activeConnectionCount = connections.filter((conn) => conn.isActive !== false).length;
  const disabledConnectionCount = connections.length - activeConnectionCount;

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      {/* Provider overview: identity, endpoint and provider actions in one card */}
      <div className="min-w-0">
        <Link
          href="/dashboard/providers"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text-main"
        >
          <Icon name="arrow-left" size={14} />
          Back to Providers
        </Link>

        <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center gap-3.5">
              <div
                className="flex size-12 shrink-0 items-center justify-center rounded-[10px]"
                style={{ backgroundColor: `${providerInfo.color}15` }}
              >
                {headerImgError || !getHeaderIconPath() ? (
                  <span className="text-sm font-bold" style={{ color: providerInfo.color }}>
                    {providerInfo.textIcon || providerInfo.id.slice(0, 2).toUpperCase()}
                  </span>
                ) : (
                  <Image
                    src={getHeaderIconPath()}
                    alt={providerInfo.name}
                    width={48}
                    height={48}
                    className="max-h-11 max-w-11 rounded-lg object-contain"
                    sizes="48px"
                    onError={() => {
                      markProviderIconMissing(providerInfo.id);
                      setHeaderImgError(true);
                    }}
                    loading="lazy"
                    decoding="async"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-bold tracking-tight">{providerInfo.name}</h1>
                  <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-muted">
                    {isCompatible ? (isAnthropicCompatible ? "Anthropic Compatible" : "OpenAI Compatible") : "Built-in Provider"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`size-1.5 rounded-full ${activeConnectionCount > 0 ? "bg-success" : "bg-text-subtle"}`} />
                    {connections.length} connection{connections.length === 1 ? "" : "s"}
                  </span>
                  <span className="text-text-subtle">&bull;</span>
                  <span>{activeConnectionCount} active</span>
                  <span className="text-text-subtle">&bull;</span>
                  <span>{disabledConnectionCount} disabled</span>
                  <span className="text-text-subtle">&bull;</span>
                  <span>{activeModelCount} active model{activeModelCount === 1 ? "" : "s"}</span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isCompatible ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowEditNodeModal(true)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2"
                  >
                    <Icon name="pencil" size={14} />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmState({
                        title: "Delete Compatible Node",
                        message: `Delete this ${isAnthropicCompatible ? "Anthropic" : "OpenAI"} Compatible node?`,
                        onConfirm: async () => {
                          setConfirmState(null);
                          try {
                            const res = await fetch(`/api/provider-nodes/${providerId}`, { method: "DELETE" });
                            if (res.ok) {
                              router.push("/dashboard/providers");
                            }
                          } catch (error) {
                            console.log("Error deleting provider node:", error);
                          }
                        }
                      });
                    }}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-danger/25 px-2.5 text-xs font-medium text-danger transition-colors hover:bg-danger/10"
                  >
                    <Icon name="trash-2" size={14} />
                    Delete
                  </button>
                </>
              ) : providerKeyUrl ? (
                <a
                  href={providerKeyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-3 py-1.5 text-xs font-semibold text-text-main transition-colors hover:bg-surface-2"
                >
                  {providerInfo.notice?.apiKeyUrl ? "Get API Key" : "Sign up / Learn more"}
                  <Icon name="external-link" size={14} />
                </a>
              ) : null}
            </div>
          </div>

          <div className="mx-5 h-px bg-border" />

          {isCompatible && providerNode ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-muted">{compatibleApiMode}</span>
                <code className="truncate font-mono text-[13px] text-text-muted">{compatibleEndpoint}</code>
              </div>
              <button
                type="button"
                onClick={() => copy(compatibleEndpoint, "provider-endpoint")}
                className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text-main"
              >
                <Icon name={copied === "provider-endpoint" ? "check" : "copy"} size={14} />
                Copy URL
              </button>
            </div>
          ) : providerInfo.notice?.text && !providerInfo.deprecated ? (
            <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-xs text-text-muted">
              <Icon name="info" size={14} className="text-info" />
              <span className="min-w-0 flex-1">{providerInfo.notice.text}</span>
            </div>
          ) : null}
        </section>

        {providerInfo.deprecated && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5">
            <Icon name="triangle-alert" size={15} className="text-warning" />
            <p className="text-xs leading-relaxed text-warning">{providerInfo.deprecationNotice}</p>
          </div>
        )}
      </div>

      {/* Connections */}
      {isFreeNoAuth ? (
        <NoAuthProxyCard providerId={providerId} />
      ) : (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15px] font-semibold tracking-tight">Connections</h2>
              <span className="inline-flex h-5 items-center rounded-md bg-surface-2 px-2 font-mono text-xs text-text-muted">
                {connections.length}
              </span>
            </div>
            {/* Routing settings and pool actions all sit on the header line, reference scale. */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-muted">Round Robin</span>
                <Toggle
                  size="compact"
                  checked={providerStrategy === "round-robin"}
                  onChange={handleRoundRobinToggle}
                />
              </div>
              {providerStrategy === "round-robin" && (
                <label className="flex items-center gap-1.5 text-xs text-text-muted">
                  <span className="text-text-subtle">Sticky</span>
                  <input
                    type="number"
                    min={1}
                    value={providerStickyLimit}
                    onChange={(e) => handleStickyLimitChange(e.target.value)}
                    placeholder="1"
                    className="h-7 w-12 rounded-lg border border-border bg-bg px-2 text-center text-xs focus:border-primary focus:outline-none"
                  />
                </label>
              )}
              <div
                className="flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/40 px-2 text-xs text-text-muted"
                title="Days until an auto-disabled account is tried again (1-30)"
              >
                <span className="text-text-subtle">Recover</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={providerAutoRecovery === "manual" ? "" : providerAutoRecovery}
                  disabled={providerAutoRecovery === "manual"}
                  onChange={(e) => handleAutoRecoveryChange(e.target.value || "30")}
                  placeholder="30"
                  aria-label="Auto-recovery days"
                  className="w-9 bg-transparent text-center text-xs text-text-main focus:outline-none disabled:opacity-40"
                />
                <span className="text-text-subtle">days</span>
                <span className="h-3.5 w-px bg-border" />
                <label className="flex cursor-pointer select-none items-center gap-1 text-text-subtle" title="Recover only by hand">
                  <input
                    type="checkbox"
                    checked={providerAutoRecovery === "manual"}
                    onChange={(e) => handleAutoRecoveryChange(e.target.checked ? "manual" : "30")}
                    className="size-3.5 rounded-[4px] border-border accent-primary"
                  />
                  manual
                </label>
              </div>
              {connections.length > 0 && proxyPools.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBulkProxyModal(true)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
                >
                  <Icon name="network" size={14} />
                  Proxy
                </button>
              )}
              {connections.length > 0 && (
                <button
                  type="button"
                  onClick={handleRunOneByOneTest}
                  disabled={oneByOneRunning}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
                >
                  <Icon
                    name="refresh-cw"
                    size={14}
                    className={oneByOneRunning ? "animate-spin text-primary" : "text-success"}
                  />
                  {oneByOneRunning ? "Testing..." : "Test One-by-One"}
                </button>
              )}
              {oneByOneRunning && (
                <button
                  type="button"
                  onClick={handleStopOneByOneTest}
                  disabled={oneByOneStopping}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-text-muted transition-colors hover:bg-surface-2 disabled:opacity-50"
                >
                  <Icon name="stop" size={14} />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={triggerAddConnection}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                <Icon name="plus" size={14} />
                {isCompatible ? "Add API Key" : (providerId === "iflow" ? "OAuth" : "Add Connection")}
              </button>
            </div>
          </div>

          {connections.length === 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface-2/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-text-muted">
                  <MaterialIcon name={isOAuth ? "lock" : "key"} size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-text-muted">
                    {isCompatible ? "No API keys connected yet." : "No connections yet."}
                  </p>
                  <p className="text-xs text-text-muted">
                    {hasDualAuthModes
                      ? `Choose ${oauthConnectionLabel} or ${apiKeyConnectionLabel}.`
                      : (isCompatible ? "Add an API key to start routing through this provider." : "Add a connection to start routing through this provider.")}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                {hasDualAuthModes ? (
                  <>
                    <Button size="sm" icon="lock" variant="secondary" onClick={triggerOAuthConnection}>
                      {oauthConnectionLabel}
                    </Button>
                    <Button size="sm" icon="key" onClick={triggerApiKeyConnection}>
                      {apiKeyConnectionLabel}
                    </Button>
                  </>
                ) : (
                  <>
                    {!isCompatible && WEB_LOGIN_PROVIDERS.has(providerId) && (
                      <WebLoginButton providerId={providerId} onConnected={fetchConnections} />
                    )}
                    {!isCompatible && MCODE_LEASE_PROVIDERS.has(providerId) && (
                      <MinimaxLeaseButton providerId={providerId} onConnected={fetchConnections} />
                    )}
                    {!isCompatible && providerId === "iflow" && (
                      <Button size="sm" icon="cookie" variant="secondary" onClick={() => setShowIFlowCookieModal(true)}>
                        Cookie
                      </Button>
                    )}
                    {providerId === "codex" && (
                      <Button size="sm" icon="playlist_add" variant="secondary" onClick={() => setShowBulkImportCodex(true)}>
                        {translate("Bulk Add")}
                      </Button>
                    )}
                    {providerId === "grok-cli" && (
                      <Button size="sm" icon="playlist_add" variant="secondary" onClick={() => setShowBulkImportGrokCli(true)}>
                        {translate("Bulk Add")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      icon="add"
                      onClick={triggerAddConnection}
                    >
                      {isCompatible ? "Add API Key" : (providerId === "iflow" ? "OAuth" : "Add Connection")}
                    </Button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {oneByOneSummary && (
                <div className="mb-2 mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-[11px] text-text-muted">
                  <span className="inline-flex items-baseline gap-1.5">
                    Total
                    <span className="font-mono text-xs text-text-main">{oneByOneSummary.total}</span>
                  </span>
                  <span className="inline-flex items-baseline gap-1.5">
                    Completed
                    <span className="font-mono text-xs text-text-main">{oneByOneSummary.completed}</span>
                  </span>
                  <span className="inline-flex items-baseline gap-1.5">
                    Passed
                    <span className="font-mono text-xs text-success">{oneByOneSummary.passed}</span>
                  </span>
                  <span className="inline-flex items-baseline gap-1.5">
                    Failed
                    <span className={`font-mono text-xs ${oneByOneSummary.failed > 0 ? "text-danger" : "text-text-main"}`}>{oneByOneSummary.failed}</span>
                  </span>
                  {oneByOneSummary.stopped && <span className="text-warning">stopped</span>}
                  {oneByOneRunning && oneByOneCurrentConnectionId && (
                    <span className="inline-flex min-w-0 max-w-[26ch] items-baseline gap-1.5">
                      Running
                      <span className="truncate font-mono text-xs text-text-main" title={connections.find((conn) => conn.id === oneByOneCurrentConnectionId)?.name || oneByOneCurrentConnectionId}>
                        {connections.find((conn) => conn.id === oneByOneCurrentConnectionId)?.name || oneByOneCurrentConnectionId}
                      </span>
                    </span>
                  )}
                </div>
              )}
              {connections.length > 0 && (
                <div className="mb-2 mt-5 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer select-none items-center gap-2 pl-10 text-xs text-text-muted hover:text-text-main">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAllConnections}
                      className="size-4 rounded-[4px] border-border accent-primary"
                    />
                    Select All
                  </label>
                  {selectedConnectionIds.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-2.5 py-1">
                      <span className="text-[11px] font-semibold text-primary">
                        {selectedConnectionIds.length} selected
                      </span>
                      <button
                        type="button"
                        onClick={() => handleBulkConnectionAction("enable")}
                        disabled={!!bulkConnectionAction}
                        title="Enable selected accounts and clear router auto-disable/demotion flags"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-success transition-colors hover:bg-success/10 disabled:opacity-50"
                      >
                        <Icon name="check-circle" size={11} />
                        Enable
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkConnectionAction("disable")}
                        disabled={!!bulkConnectionAction}
                        title="Disable selected accounts without clearing their router health flags"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-amber-500 transition-colors hover:bg-amber-500/10 disabled:opacity-50"
                      >
                        <Icon name="power" size={11} />
                        Disable
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkConnectionAction("clear")}
                        disabled={!!bulkConnectionAction}
                        title="Clear router auto-disable/demotion/error flags without changing enabled/paused state"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                      >
                        <Icon name="play" size={11} />
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={handleBulkDelete}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-danger transition-colors hover:bg-danger/10"
                      >
                        <MaterialIcon name="delete" size={12} />
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              )}
              {connectionsList}
              {!isCompatible && (
                <div className="mt-4 grid grid-cols-1 gap-2 sm:flex">
                  {WEB_LOGIN_PROVIDERS.has(providerId) && (
                    <WebLoginButton providerId={providerId} onConnected={fetchConnections} />
                  )}
                  {MCODE_LEASE_PROVIDERS.has(providerId) && (
                    <MinimaxLeaseButton providerId={providerId} onConnected={fetchConnections} />
                  )}
                  {providerId === "iflow" && (
                    <Button
                      size="sm"
                      icon="cookie"
                      variant="secondary"
                      onClick={() => setShowIFlowCookieModal(true)}
                      title="Add connection using browser cookie"
                      className="w-full sm:w-auto"
                    >
                      Cookie
                    </Button>
                  )}
                  {providerId === "codex" && (
                    <Button
                      size="sm"
                      icon="playlist_add"
                      variant="secondary"
                      onClick={() => setShowBulkImportCodex(true)}
                      title={translate("Bulk import codex accounts from JSON")}
                      className="w-full sm:w-auto"
                    >
                      {translate("Bulk Add")}
                    </Button>
                  )}
                  {providerId === "grok-cli" && (
                    <Button
                      size="sm"
                      icon="playlist_add"
                      variant="secondary"
                      onClick={() => setShowBulkImportGrokCli(true)}
                      title={translate("Bulk import Grok CLI accounts from JSON")}
                      className="w-full sm:w-auto"
                    >
                      {translate("Bulk Add")}
                    </Button>
                  )}
                  {hasDualAuthModes ? (
                    <>
                      <Button
                        size="sm"
                        icon="lock"
                        variant="secondary"
                        onClick={triggerOAuthConnection}
                        className="w-full sm:w-auto"
                      >
                        {oauthConnectionLabel}
                      </Button>
                      <Button
                        size="sm"
                        icon="key"
                        onClick={triggerApiKeyConnection}
                        className="w-full sm:w-auto"
                      >
                        {apiKeyConnectionLabel}
                      </Button>
                    </>
                  ) : null}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Per-provider user overrides (custom headers / connect timeout) */}
      <CustomConfigCard providerId={providerId} />

      {/* Models */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h2 className="text-[15px] font-semibold tracking-tight">Available Models</h2>
            <span className="inline-flex h-5 items-center rounded-md bg-surface-2 px-2 font-mono text-xs text-text-muted">
              {activeModelCount}
            </span>
            {providerThinkingLevels && (
              <div className="relative inline-flex items-center">
                <select
                  value={thinkingMode}
                  onChange={(e) => handleThinkingModeChange(e.target.value)}
                  title="Appends (level) suffix to copied model names"
                  className="h-7 appearance-none rounded-lg border border-border bg-surface-2/60 pl-2.5 pr-7 text-xs text-text-muted transition-colors hover:border-text-muted/40 focus:border-primary focus:outline-none"
                >
                  {providerThinkingLevels.map((opt) => (
                    <option key={opt} value={opt}>{`Thinking: ${opt.charAt(0).toUpperCase() + opt.slice(1)}`}</option>
                  ))}
                </select>
                <Icon name="chevron-down" size={13} className="pointer-events-none absolute right-2 text-text-muted" />
              </div>
            )}
          </div>
          {!isCompatible && (() => {
            const allIds = [
              ...new Set([
                ...models,
                ...kiloFreeModels.filter((fm) => !models.some((m) => m.id === fm.id)),
                ...providerCustomModelRows.map((row) => ({ id: row.id })),
              ].filter((m) => { const k = getModelKind(m); return !k || k === "llm"; }).map((m) => m.id)),
            ];
            const activeIds = allIds.filter((id) => !disabledModelIds.includes(id));
            return (
              <div className="flex flex-wrap items-center gap-2">
                {catalogId && (
                  <>
                    {lastModelSync && (
                      <span className="text-xs text-text-muted">
                        {translate("Last sync")} {new Date(lastModelSync).toLocaleString()}
                      </span>
                    )}
                    <Button size="sm" variant="secondary" icon="refresh" disabled={refreshingModels} onClick={() => loadCatalog(true)}>
                      {refreshingModels ? translate("Syncing...") : translate("Refresh")}
                    </Button>
                  </>
                )}
                {disabledModelIds.length > 0 && (
                  <button
                    type="button"
                    disabled={updatingAllModels}
                    onClick={handleEnableAll}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
                  >
                    <Icon name="check-circle" size={14} />
                    {updatingAllModels ? "Restoring..." : "Enable All"}
                  </button>
                )}
                {activeIds.length > 0 && (
                  <button
                    type="button"
                    disabled={updatingAllModels}
                    onClick={() => handleDisableAll(activeIds)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
                  >
                    <Icon name="ban" size={14} />
                    Disable All
                  </button>
                )}
                {providerId === "zed" && <button type="button" onClick={handleGetZedModels} disabled={importingZedModels} className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main disabled:opacity-50">{importingZedModels ? "Getting models..." : "Get Models"}</button>}
                <button
                  type="button"
                  onClick={() => setShowAddCustomModel(true)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                >
                  <Icon name="plus" size={14} />
                  Add Model
                </button>
              </div>
            );
          })()}
          {isCompatible && (
            <div className="flex flex-wrap items-center gap-2">
              {connections.some((conn) => conn.isActive !== false) && (
                <button
                  type="button"
                  onClick={handleImportCompatibleModels}
                  disabled={importingCompatible}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
                  title="Import every model from the node's /models endpoint"
                >
                  <Icon name={importingCompatible ? "loader-2" : "download"} size={14} className={importingCompatible ? "animate-spin" : ""} />
                  {importingCompatible
                    ? importProgress
                      ? `Importing ${importProgress.done}/${importProgress.total}`
                      : "Importing"
                    : "Import"}
                </button>
              )}
              {importingCompatible && (
                <button
                  type="button"
                  onClick={handleStopImport}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-danger/40 bg-danger/10 px-2.5 text-xs font-medium text-danger transition-colors hover:bg-danger/15"
                  title="Stop the import after the models already sent"
                >
                  <Icon name="square" size={12} />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddCustomModel(true)}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                <Icon name="plus" size={14} />
                Add Model
              </button>
            </div>
          )}
        </div>

        {!!modelsTestError && (
          <div className="mt-3">
            <p className="break-words text-xs text-danger">{modelsTestError}</p>
            {/RegionError|hosted in China|regionNotAllowed/i.test(modelsTestError) && (() => {
              const str = typeof modelsTestError === "string" ? modelsTestError : JSON.stringify(modelsTestError);
              const linkMatch = str.match(/https:\/\/opencode\.ai\/workspace\/[^\s"')]+/);
              const wrkMatch = str.match(/wrk_[0-9A-Za-z]+/);
              const targetUrl = linkMatch
                ? (linkMatch[0].endsWith("/go") ? linkMatch[0] : `${linkMatch[0]}/go`)
                : wrkMatch
                  ? `https://opencode.ai/workspace/${wrkMatch[0]}/go`
                  : "https://opencode.ai";

              return (
                <div className="mt-1.5">
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning transition-colors hover:bg-warning/20"
                  >
                    <span>Allow China-hosted models</span>
                    <Icon name="external-link" size={12} />
                  </a>
                </div>
              );
            })()}
          </div>
        )}
        {!!liveModelsError && (
          <p className="mb-3 mt-3 break-words text-xs text-danger">{liveModelsError}</p>
        )}

        <div className="mt-4">
          {renderModelsSection()}
        </div>
      </section>

      {bulkActionModal}

      {/* Modals */}
      {providerId === "kiro" ? (
        <KiroOAuthWrapper
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "cursor" ? (
        <CursorAuthModal
          isOpen={showOAuthModal}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "zed" ? (
        <ZedAuthModal
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "gitlab" ? (
        <GitLabAuthModal
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : (
        <OAuthModal
          isOpen={showOAuthModal}
          provider={providerId}
          providerInfo={providerInfo}
          reconnectConnectionId={reconnectConnectionId}
          onSuccess={handleOAuthSuccess}
          onClose={closeOAuthModal}
        />
      )}

      {/* Xiaomi Desktop: auto-import local credentials modal */}
      <XiaomiMimoAuthModal
        isOpen={showXiaomiMimoModal}
        onSuccess={handleOAuthSuccess}
        onClose={() => setShowXiaomiMimoModal(false)}
      />
      {providerId === "iflow" && (
        <IFlowCookieModal
          isOpen={showIFlowCookieModal}
          onSuccess={handleIFlowCookieSuccess}
          onClose={() => setShowIFlowCookieModal(false)}
        />
      )}
      <AddApiKeyModal
        isOpen={showAddApiKeyModal}
        provider={providerId}
        providerName={providerInfo.name}
        isCompatible={isCompatible}
        isAnthropic={isAnthropicCompatible}
        defaultModel={providerNode?.modelId || modelIdFromConnections}
        authType={providerInfo?.authType}
        authHint={providerInfo?.authHint}
        website={providerInfo?.website}
        proxyPools={proxyPools}
        error={addConnectionError}
        existingNames={connections.map((c) => c.name).filter(Boolean)}
        onSave={handleSaveApiKey}
        onBulkDone={fetchConnections}
        onClose={() => {
          setAddConnectionError("");
          setShowAddApiKeyModal(false);
        }}
      />
      <EditConnectionModal
        isOpen={showEditModal}
        connection={selectedConnection}
        proxyPools={proxyPools}
        onSave={handleUpdateConnection}
        onReconnect={supportsReconnect ? handleReconnect : undefined}
        onClose={() => setShowEditModal(false)}
      />
      {isCompatible && (
        <CompatibleNodeModal
          mode="edit"
          isOpen={showEditNodeModal}
          node={providerNode}
          onSaved={handleUpdateNode}
          onClose={() => setShowEditNodeModal(false)}
        />
      )}
      {/* Compatible nodes register models through the same modal as built-in providers. */}
      {(
        <AddCustomModelModal
          isOpen={showAddCustomModel}
          providerAlias={providerStorageAlias}
          providerDisplayAlias={providerDisplayAlias}
          onSave={async (modelId, type, caps, transport) => {
            await handleAddCustomModel(modelId, type, providerStorageAlias, caps, transport);
            setShowAddCustomModel(false);
          }}
          onClose={() => setShowAddCustomModel(false)}
        />
      )}



      {providerId === "codex" && (
        <BulkImportCodexModal
          isOpen={showBulkImportCodex}
          onClose={() => setShowBulkImportCodex(false)}
          onSuccess={fetchConnections}
        />
      )}

      {providerId === "grok-cli" && (
        <BulkImportGrokCliModal
          isOpen={showBulkImportGrokCli}
          onClose={() => setShowBulkImportGrokCli(false)}
          onSuccess={fetchConnections}
        />
      )}

      {scheduleConnection && (
        <AutoPingScheduleModal
          isOpen={!!scheduleConnection}
          onClose={() => setScheduleConnection(null)}
          connection={scheduleConnection}
          reactive={autoPing.connections[scheduleConnection.id] === true}
          schedule={autoPing.schedules?.[scheduleConnection.id] || null}
          onSave={(result) => handleSaveAutoPing(scheduleConnection.id, result)}
        />
      )}

      {/* AG Risk Confirmation Modal */}
      <ConfirmModal
        isOpen={showAgRiskModal}
        onClose={() => setShowAgRiskModal(false)}
        onConfirm={handleAgRiskConfirm}
        title="Risk Notice"
        message={providerInfo?.deprecationNotice}
        confirmText="I Understand, Continue"
        cancelText="Cancel"
        variant="danger"
      />

      {/* Confirm Modal */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}
