"use client";

import { Fragment, useState, useEffect } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { Card, Button, Modal, Input, CardSkeleton, ModelSelectModal, ConfirmModal, CapacityBadges, Select, Toggle, Badge, SmartPolicyModal } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useModelCaps } from "@/shared/hooks/useModelCaps";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import { resolveProviderId, AI_PROVIDERS } from "@/shared/constants/providers";

// Validate combo name: only a-z, A-Z, 0-9, -, _
const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

// Capacity adapter: global fallback pools of models per input-modality capability.
// A request needing a capability the target model/combo lacks switches straight
// to the first enabled model here instead of erroring or dropping the data.
const CAPACITY_ADAPTER_CAPS = [
  { key: "vision", label: "Vision", icon: "visibility", desc: "images (png, jpg, webp, …)" },
  // pdf, videoInput temporarily hidden — no translator support yet for those blocks.
  { key: "audioInput", label: "Audio", icon: "graphic_eq", desc: "audio input" },
];
const DEFAULT_FALLBACK_MODEL = "oc/mimo-v2.6-flash-free";
const EMPTY_CAP_ENTRY = { enabled: true, roundRobin: false, models: [] };
const EMPTY_CAPACITY_ADAPTER = {
  vision: { ...EMPTY_CAP_ENTRY },
  pdf: { ...EMPTY_CAP_ENTRY },
  audioInput: { ...EMPTY_CAP_ENTRY },
  videoInput: { ...EMPTY_CAP_ENTRY },
};
const upgradeLegacyModel = (m) => (m === "oc/mimo-v2.5-free" ? DEFAULT_FALLBACK_MODEL : m);

// Backward-compat: legacy stored form was an array of {model, enabled}.
function normalizeCapEntry(entry) {
  if (Array.isArray(entry)) {
    return { enabled: true, roundRobin: false, models: entry.map((e) => upgradeLegacyModel(e?.model || e)).filter(Boolean) };
  }
  if (entry && typeof entry === "object") {
    return {
      enabled: entry.enabled !== false,
      roundRobin: !!entry.roundRobin,
      models: Array.isArray(entry.models) ? entry.models.map(upgradeLegacyModel).filter(Boolean) : [],
    };
  }
  return { ...EMPTY_CAP_ENTRY };
}

const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback — try in order" },
  { value: "round-robin", label: "Round Robin — rotate" },
  { value: "smart", label: "Smart Router — System One" },
  { value: "fusion", label: "Fusion — panel + judge" },
];

// Same set as STRATEGY_OPTIONS plus the "no filter" entry; the filter only
// narrows the visible list, it never writes state.
const STRATEGY_FILTER_OPTIONS = [
  { value: "all", label: "All strategies" },
  { value: "fallback", label: "Fallback" },
  { value: "round-robin", label: "Round Robin" },
  { value: "smart", label: "Smart Router" },
  { value: "fusion", label: "Fusion" },
];

// Compact labels for the per-row selector: the row already sits next to the
// combo it belongs to, so the explanatory tail of STRATEGY_OPTIONS is noise.
const STRATEGY_COMPACT_OPTIONS = [
  { value: "fallback", label: "Fallback" },
  { value: "round-robin", label: "Round Robin" },
  { value: "smart", label: "Smart" },
  { value: "fusion", label: "Fusion" },
];

const LATENCY_KEY = "9router.comboLatency.v1";

const STRATEGY_META = {
  fallback: { label: "Fallback", dot: "bg-brand-500" },
  "round-robin": { label: "Round Robin", dot: "bg-sky-500" },
  smart: { label: "Smart Router", dot: "bg-emerald-500" },
  fusion: { label: "Fusion", dot: "bg-amber-500" },
};

// Modality formats per adapter. Informational only — the router sniffs the
// payload itself, this list just tells the operator what the pool is for.
const ADAPTER_FORMATS = {
  vision: ["PNG", "JPG", "WEBP"],
  audioInput: ["MP3", "WAV", "OGG"],
};

const ADAPTER_BLURB = {
  fallback: "Tries models in listed order and steps to the next on failure.",
  "round-robin": "Rotates models across incoming requests to balance quota and load.",
  smart: "Uses a System One decision model with Smart Switch, Strict Lock, or Per-Turn cache lock.",
  fusion: "Queries all models in parallel and synthesizes via a judge (bills N+1 calls).",
};

function getPolicyBadgeLabel(strategy = {}) {
  const policy = strategy.smartPolicy || (strategy.sessionSticky === false ? "per-turn" : "smart");
  if (policy === "strict") return "Strict Lock";
  if (policy === "per-turn") return "Per-Turn";
  if (policy === "custom") {
    const raw = strategy.confidenceThreshold;
    const pct = Math.round((raw || 0.8) * (raw && raw <= 1 ? 100 : 1));
    return `Custom (≥${pct || 80}%)`;
  }
  return "Smart (≥80%)";
}

export default function CombosPage() {
  const [combos, setCombos] = useState([]);
  // comboName -> [{ at, servedBy, totalMs, attempts }], newest first. In-memory on the
  // server, so it is empty right after a restart.
  const [comboTraces, setComboTraces] = useState({});
  const [comboHealth, setComboHealth] = useState({});
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingCombo, setEditingCombo] = useState(null);
  const [activeProviders, setActiveProviders] = useState([]);
  const [comboStrategies, setComboStrategies] = useState({});
  const [capacityAdapter, setCapacityAdapter] = useState(EMPTY_CAPACITY_ADAPTER);
  const { getCaps } = useModelCaps();
  const [confirmState, setConfirmState] = useState(null);
  const [presetLoading, setPresetLoading] = useState(null); // "cursor" | "claude" | null
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [strategyFilter, setStrategyFilter] = useState("all");
  // Combo latency is measured by the test endpoint and kept per browser: it is
  // an observation about the last run, not combo configuration.
  const [latency, setLatency] = useState({});
  const [testingNames, setTestingNames] = useState([]);
  const [testingAll, setTestingAll] = useState(false);
  const { copied, copy } = useCopyToClipboard();

  useEffect(() => {
    fetchData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Drop stale selection when the combo list changes (delete / refresh).
  useEffect(() => {
    const alive = new Set(combos.map((c) => c.id));
    setSelectedIds((prev) => prev.filter((id) => alive.has(id)));
  }, [combos]);

  const selectedCombos = combos.filter((c) => selectedIds.includes(c.id));
  const someSelected = selectedIds.length > 0;

  // Case-insensitive search over the combo name and its model ids, so both
  // "deepseek" and "deepseek-v4.1-flash" find the right rows.
  const normalizedQuery = searchQuery.trim().toLowerCase();
  // Filter empty state must distinguish "search found nothing" from "strategy
  // filter found nothing", so keep the strategy filter as its own predicate.
  const strategyOf = (name) => comboStrategies[name]?.fallbackStrategy || "fallback";
  const filteredCombos = combos.filter((c) => {
    if (strategyFilter !== "all" && strategyOf(c.name) !== strategyFilter) return false;
    if (!normalizedQuery) return true;
    if (String(c.name || "").toLowerCase().includes(normalizedQuery)) return true;
    return (c.models || []).some((m) => String(m).toLowerCase().includes(normalizedQuery));
  });

  // Select-all follows the search: with a query active it must only reach the
  // rows on screen, otherwise the bulk Delete would take out hidden combos.
  const allSelected = filteredCombos.length > 0 && filteredCombos.every((c) => selectedIds.includes(c.id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    ));
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : filteredCombos.map((c) => c.id));
  };

  const clearSelection = () => setSelectedIds([]);

  // Restore the last measured latencies so the badges survive a reload; the
  // timestamp lets the row say how stale a number is.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LATENCY_KEY);
      if (raw) setLatency(JSON.parse(raw));
    } catch {}
  }, []);

  const storeLatency = (name, entry) => {
    setLatency((prev) => {
      const next = { ...prev, [name]: entry };
      try {
        window.localStorage.setItem(LATENCY_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const runComboTest = async (name) => {
    setTestingNames((prev) => (prev.includes(name) ? prev : [...prev, name]));
    try {
      const res = await fetch("/api/combos/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      storeLatency(name, {
        ms: typeof data.latencyMs === "number" ? data.latencyMs : null,
        ok: !!data.ok,
        at: Date.now(),
        error: data.ok ? null : data.error || `HTTP ${res.status}`,
      });
    } catch (err) {
      storeLatency(name, { ms: null, ok: false, at: Date.now(), error: err.message });
    } finally {
      setTestingNames((prev) => prev.filter((n) => n !== name));
    }
  };

  // Two workers: enough to finish a list quickly, few enough that the router is
  // not the thing being measured.
  const runTestAll = async () => {
    if (testingAll) return;
    const queue = filteredCombos.map((c) => c.name);
    if (queue.length === 0) return;
    setTestingAll(true);
    const worker = async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        await runComboTest(next);
      }
    };
    try {
      await Promise.all([worker(), worker()]);
    } finally {
      setTestingAll(false);
    }
  };

  const handleGeneratePresets = async (source) => {
    const label = source === "cursor" ? "Cursor Default" : "Claude Default";
    setPresetLoading(source);
    try {
      const previewRes = await fetch(`/api/combos/presets?source=${source}`);
      const preview = await previewRes.json();
      if (!previewRes.ok) {
        alert(preview.error || `Failed to preview ${label}`);
        return;
      }

      const toCreate = preview.toCreate ?? (preview.items || []).filter((i) => !i.exists).length;
      const toSkip = preview.toSkip ?? (preview.items || []).filter((i) => i.exists).length;
      const total = (preview.items || []).length;

      if (total === 0) {
        alert(`No ${label} models available to generate.`);
        return;
      }

      if (toCreate === 0) {
        alert(`All ${total} ${label} combos already exist. Nothing to create.`);
        return;
      }

      setConfirmState({
        title: `Generate ${label}`,
        message: `Create ${toCreate} combo${toCreate === 1 ? "" : "s"} named like ${source === "cursor" ? "Cursor" : "Claude"} model IDs (seeded with cu/… or cc/…). ${toSkip} already exist and will be skipped. You can edit any combo afterward to add fallbacks.`,
        confirmText: "Generate",
        variant: "primary",
        onConfirm: async () => {
          setConfirmState((prev) => prev ? { ...prev, loading: true } : null);
          try {
            const res = await fetch("/api/combos/presets", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ source }),
            });
            const data = await res.json();
            if (!res.ok) {
              alert(data.error || `Failed to generate ${label}`);
              return;
            }
            await fetchData();
            setConfirmState(null);
          } catch (error) {
            console.log(`Error generating ${label}:`, error);
            alert(`Failed to generate ${label}`);
            setConfirmState((prev) => prev ? { ...prev, loading: false } : null);
          }
        },
      });
    } catch (error) {
      console.log(`Error previewing ${label}:`, error);
      alert(`Failed to preview ${label}`);
    } finally {
      setPresetLoading(null);
    }
  };

  const fetchData = async () => {
    try {
      const [combosRes, providersRes, settingsRes] = await Promise.all([
        fetch("/api/combos"),
        fetch("/api/providers"),
        fetch("/api/settings"),
      ]);
      const combosData = await combosRes.json();
      const providersData = await providersRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};

      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web
      if (combosRes.ok) {
        setCombos((combosData.combos || []).filter(c => !c.kind || c.kind === "llm"));
        setComboTraces(combosData.traces || {});
        setComboHealth(combosData.memberHealth || {});
      }
      if (providersRes.ok) {
        setActiveProviders((providersData.connections || []).filter((c) => c.isActive !== false));
      }
      setComboStrategies(settingsData.comboStrategies || {});
      const rawAdapter = settingsData.capacityAdapter || {};
      const normalized = {};
      for (const cap of CAPACITY_ADAPTER_CAPS) {
        normalized[cap.key] = normalizeCapEntry(rawAdapter[cap.key]);
      }
      setCapacityAdapter(normalized);
    } catch (error) {
      console.log("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSetCapacityAdapter = async (next) => {
    setCapacityAdapter(next);
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capacityAdapter: next }),
      });
    } catch (error) {
      console.log("Error updating capacity adapter:", error);
    }
  };

  const handleCreate = async (data) => {
    try {
      const res = await fetch("/api/combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        await fetchData();
        setShowCreateModal(false);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to create combo");
      }
    } catch (error) {
      console.log("Error creating combo:", error);
    }
  };

  const handleUpdate = async (id, data) => {
    try {
      const res = await fetch(`/api/combos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        await fetchData();
        setEditingCombo(null);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to update combo");
      }
    } catch (error) {
      console.log("Error updating combo:", error);
    }
  };

  const pruneStrategiesForNames = (names, base = comboStrategies) => {
    const updated = { ...base };
    for (const name of names) delete updated[name];
    return updated;
  };

  const persistComboStrategies = async (updated) => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comboStrategies: updated }),
    });
    setComboStrategies(updated);
  };

  const handleDelete = async (id) => {
    const combo = combos.find((c) => c.id === id);
    setConfirmState({
      title: "Delete Combo",
      message: combo ? `Delete combo "${combo.name}"?` : "Delete this combo?",
      onConfirm: async () => {
        setConfirmState((prev) => prev ? { ...prev, loading: true } : null);
        try {
          const res = await fetch(`/api/combos/${id}`, { method: "DELETE" });
          if (res.ok) {
            if (combo?.name) {
              await persistComboStrategies(pruneStrategiesForNames([combo.name]));
            }
            setCombos((prev) => prev.filter((c) => c.id !== id));
            setSelectedIds((prev) => prev.filter((x) => x !== id));
          }
          setConfirmState(null);
        } catch (error) {
          console.log("Error deleting combo:", error);
          setConfirmState((prev) => prev ? { ...prev, loading: false } : null);
        }
      }
    });
  };

  const handleBulkDelete = () => {
    if (selectedCombos.length === 0) return;
    const count = selectedCombos.length;
    setConfirmState({
      title: "Delete Selected Combos",
      message: `Delete ${count} selected combo${count === 1 ? "" : "s"}? This cannot be undone.`,
      confirmText: "Delete",
      variant: "danger",
      onConfirm: async () => {
        setConfirmState((prev) => prev ? { ...prev, loading: true } : null);
        setBulkBusy(true);
        try {
          const ids = selectedCombos.map((c) => c.id);
          const names = selectedCombos.map((c) => c.name);
          const results = await Promise.all(
            ids.map((id) => fetch(`/api/combos/${id}`, { method: "DELETE" }))
          );
          const failed = results.filter((r) => !r.ok).length;
          await persistComboStrategies(pruneStrategiesForNames(names));
          setCombos((prev) => prev.filter((c) => !ids.includes(c.id)));
          clearSelection();
          setConfirmState(null);
          if (failed > 0) alert(`Deleted with ${failed} failure${failed === 1 ? "" : "s"}.`);
        } catch (error) {
          console.log("Error bulk deleting combos:", error);
          alert("Failed to delete selected combos");
          setConfirmState((prev) => prev ? { ...prev, loading: false } : null);
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  // Merge a per-combo strategy patch into settings.comboStrategies. Passing an empty
  // patch (strategy back to default "fallback") drops the entry entirely.
  const handleSetComboStrategy = async (comboName, patch) => {
    try {
      const updated = { ...comboStrategies };
      const next = { ...(updated[comboName] || {}), ...patch };
      // Prune to keep settings clean: default fallback with no extras = no entry.
      if (!next.fallbackStrategy || next.fallbackStrategy === "fallback") {
        delete updated[comboName];
      } else {
        updated[comboName] = next;
      }

      await persistComboStrategies(updated);
    } catch (error) {
      console.log("Error updating combo strategy:", error);
    }
  };

  const handleBulkSetStrategy = async (strategy) => {
    if (selectedCombos.length === 0 || !strategy) return;
    setBulkBusy(true);
    try {
      const updated = { ...comboStrategies };
      for (const combo of selectedCombos) {
        if (!strategy || strategy === "fallback") {
          delete updated[combo.name];
        } else {
          updated[combo.name] = {
            ...(updated[combo.name] || {}),
            fallbackStrategy: strategy,
          };
        }
      }
      await persistComboStrategies(updated);
    } catch (error) {
      console.log("Error bulk updating combo strategy:", error);
      alert("Failed to update strategy for selected combos");
    } finally {
      setBulkBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      {/* Header. The navbar already renders the "Combos" title, so this row only
          carries the count and the primary action — a second title here reads as
          a duplicate. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="text-sm text-text-muted">Group multiple models under one alias.</span>
          <span className="inline-flex items-center rounded-md border border-brand-500/25 bg-brand-500/10 px-2 py-0.5 font-mono text-xs font-medium text-brand-600 dark:text-brand-400">
            {combos.length}
          </span>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Button
            variant="secondary"
            icon="play_arrow"
            onClick={runTestAll}
            loading={testingAll}
            disabled={testingAll || combos.length === 0}
            className="whitespace-nowrap"
            title="Run a real completion through every visible combo and time it"
          >
            {testingAll ? "Testing" : "Test All"}
          </Button>
          <div className="hidden">
            <Button
              variant="secondary"
              size="sm"
              icon="edit_note"
              loading={presetLoading === "cursor"}
              disabled={!!presetLoading}
              onClick={() => handleGeneratePresets("cursor")}
            >
              Cursor Default
            </Button>
          </div>
          <Button icon="add" onClick={() => setShowCreateModal(true)} className="w-full whitespace-nowrap sm:w-auto">
            Create Combo
          </Button>
        </div>
      </div>

      <StrategyGuide />

      {/* Combos List */}
      {combos.length === 0 ? (
        <Card>
          <div className="text-center py-12">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 text-primary mb-4">
              <span className="material-symbols-outlined" style={{ fontSize: 32 }}>layers</span>
            </div>
            <p className="text-text-main font-medium mb-1">No combos yet</p>
            <p className="text-sm text-text-muted mb-4">Create model combos with fallback support</p>
            <Button icon="add" onClick={() => setShowCreateModal(true)} className="w-full sm:w-auto">
              Create Combo
            </Button>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Toolbar: selection + bulk actions on the left, list filters on the
              right. Search lives here rather than in the page header so it sits
              with the strategy filter that narrows the same list. */}
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <label className="flex cursor-pointer select-none items-center gap-2 rounded-lg border border-border/60 bg-surface-2 px-3 py-1.5 text-xs text-text-muted transition-colors hover:text-text-main">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={toggleSelectAll}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-brand-500 focus:ring-brand-500"
                />
                <span>
                  {someSelected ? `${selectedIds.length} selected` : `Select all (${filteredCombos.length})`}
                </span>
              </label>

              {someSelected && (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-brand-500/25 bg-brand-500/10 px-2.5 py-1">
                  <div className="w-full min-w-[150px] sm:w-[170px]">
                    <Select
                      options={STRATEGY_OPTIONS}
                      value=""
                      placeholder="Set strategy..."
                      disabled={bulkBusy}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v) handleBulkSetStrategy(v);
                      }}
                      selectClassName="py-1 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    icon="delete"
                    disabled={bulkBusy}
                    loading={bulkBusy}
                    onClick={handleBulkDelete}
                    className="whitespace-nowrap"
                  >
                    Delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={clearSelection} disabled={bulkBusy}>
                    Clear
                  </Button>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" style={{ fontSize: 18 }}>
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search combos or models..."
                  aria-label="Search combos"
                  className="w-full rounded-lg border border-border/60 bg-surface-2 py-1.5 pl-10 pr-9 text-xs text-text-main transition-all duration-150 ease-out placeholder-text-muted/70 focus:border-brand-500/40 focus:outline-none focus:ring-2 focus:ring-brand-500/30 sm:w-56"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted transition-colors hover:text-text-main"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
                  </button>
                )}
              </div>

              <div className="w-full sm:w-[160px]">
                <Select
                  options={STRATEGY_FILTER_OPTIONS}
                  value={strategyFilter}
                  onChange={(e) => setStrategyFilter(e.target.value)}
                  selectClassName="py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {(() => {
              const comboByName = Object.fromEntries(combos.map((c) => [c.name, c.models]));
              if (filteredCombos.length === 0) {
                return (
                  <Card>
                    <div className="py-10 text-center">
                      <p className="mb-1 font-medium text-text-main">
                        {normalizedQuery ? `No combos match “${searchQuery.trim()}”` : "No combos use this strategy"}
                      </p>
                      <p className="mb-4 text-sm text-text-muted">
                        {normalizedQuery
                          ? `Try a shorter query, or clear the search to see all ${combos.length} combos.`
                          : `Clear the strategy filter to see all ${combos.length} combos.`}
                      </p>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setSearchQuery("");
                          setStrategyFilter("all");
                        }}
                      >
                        Clear filters
                      </Button>
                    </div>
                  </Card>
                );
              }
              return filteredCombos.map((combo) => (
                <ComboCard
                  key={combo.id}
                  combo={combo}
                  getCaps={getCaps}
                  comboByName={comboByName}
                  activeProviders={activeProviders}
                  copied={copied}
                  onCopy={copy}
                  onEdit={() => setEditingCombo(combo)}
                  onDelete={() => handleDelete(combo.id)}
                  strategy={comboStrategies[combo.name] || {}}
                  onSetStrategy={(patch) => handleSetComboStrategy(combo.name, patch)}
                  selected={selectedIds.includes(combo.id)}
                  onToggleSelect={() => toggleSelect(combo.id)}
                  latencyEntry={latency[combo.name]}
                  trace={comboTraces[combo.name]?.[0] || null}
                  memberHealth={comboHealth[combo.name] || null}
                  isTesting={testingNames.includes(combo.name)}
                  onTest={() => runComboTest(combo.name)}
                />
              ));
            })()}
          </div>
        </div>
      )}

      {/* Capacity Adapter */}
      <CapacityAdapterSection
        capacityAdapter={capacityAdapter}
        onChange={handleSetCapacityAdapter}
        activeProviders={activeProviders}
        getCaps={getCaps}
      />

      {/* Create Modal - Use key to force remount and reset state */}
      {showCreateModal && (
        <ComboFormModal
          key="create"
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onSave={handleCreate}
          activeProviders={activeProviders}
        />
      )}

      {editingCombo && (
        <ComboFormModal
          key={editingCombo.id}
          isOpen={!!editingCombo}
          combo={editingCombo}
          onClose={() => setEditingCombo(null)}
          onSave={(data) => handleUpdate(editingCombo.id, data)}
          activeProviders={activeProviders}
        />
      )}

      {/* Confirm (delete / generate presets) */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => !confirmState?.loading && setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        confirmText={confirmState?.confirmText || "Confirm"}
        variant={confirmState?.variant || "danger"}
        loading={!!confirmState?.loading}
      />
    </div>
  );
}

const fmtK = (n) => {
  if (!n) return "?";
  if (n >= 1000000) {
    const m = n / 1000000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  return `${Math.round(n / 1000)}k`;
};

function getRouterModelStatus(routerModel, activeProviders) {
  const effectiveModel = (typeof routerModel === "string" && routerModel.trim())
    ? routerModel.trim()
    : "oc/jev-1.13-free";
  const slashIdx = effectiveModel.indexOf("/");
  const prefix = slashIdx !== -1 ? effectiveModel.slice(0, slashIdx) : effectiveModel;
  const providerId = resolveProviderId(prefix);
  const providerDef = AI_PROVIDERS[providerId];
  const isNoAuth = !!providerDef?.noAuth;

  if (isNoAuth) {
    return { ready: true, label: "Ready (Free)", providerId };
  }

  const isConnected = (activeProviders || []).some((c) => c.provider === providerId && c.isActive !== false);
  if (isConnected) {
    return { ready: true, label: "Connected", providerId };
  }

  return { ready: false, label: "Not configured", providerId };
}

function StrategyGuide() {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-surface-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-main">
            <span className="material-symbols-outlined text-brand-500" style={{ fontSize: 14 }}>account_tree</span>
            Routing Strategies
          </span>
          <span className="hidden text-text-muted sm:inline">|</span>
          <div className="hidden items-center gap-1.5 sm:flex">
            {Object.values(STRATEGY_META).map((meta) => (
              <span
                key={meta.label}
                className="rounded bg-black/[0.04] px-1.5 py-0.5 font-mono text-[11px] text-text-muted dark:bg-white/[0.05]"
              >
                {meta.label}
              </span>
            ))}
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-text-muted">
          {open ? "Hide details" : "Show details"}
          <span className={`material-symbols-outlined transition-transform ${open ? "rotate-180" : ""}`} style={{ fontSize: 16 }}>
            expand_more
          </span>
        </span>
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-3 border-t border-border/50 px-4 pb-4 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(STRATEGY_META).map(([key, meta]) => (
            <div key={key} className="rounded-lg border border-border/50 bg-black/[0.015] p-3 dark:bg-white/[0.02]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-main">
                <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                {meta.label}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-text-muted">{ADAPTER_BLURB[key]}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ComboCard({ combo, getCaps, comboByName = {}, activeProviders = [], copied, onCopy, onEdit, onDelete, strategy = {}, onSetStrategy, selected = false, onToggleSelect, latencyEntry = null, trace = null, memberHealth = null, isTesting = false, onTest }) {
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showRouterSelect, setShowRouterSelect] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const current = strategy.fallbackStrategy || "fallback";
  const judge = strategy.judgeModel || "";
  const routerModel = strategy.routerModel || "";
  const isFusion = current === "fusion";
  const isSmart = current === "smart";
  // The synced catalog is server-only, so resolving here would fall back to the
  // generic patterns and under-report the limits. getCaps carries the server's
  // answer for /api/models.
  const comboCaps = aggregateComboCapabilities(combo.models, comboByName, getCaps);

  const strategyMeta = STRATEGY_META[current] || STRATEGY_META.fallback;
  const chainVisible = expanded ? combo.models.length : 3;
  const visibleModels = combo.models.slice(0, chainVisible);
  const hiddenCount = combo.models.length - visibleModels.length;

  return (
    <Card padding="sm" className={`group ${selected ? "ring-1 ring-brand-500/40 bg-brand-500/[0.03]" : ""}`}>
      <div className="flex min-w-0 flex-col gap-3.5 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <label className="flex shrink-0 cursor-pointer items-center pt-1.5" title="Select combo">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelect}
              onClick={(e) => e.stopPropagation()}
              className="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500"
              aria-label={`Select ${combo.name}`}
            />
          </label>
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-600 dark:text-brand-400">
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>layers</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="truncate font-mono text-sm font-semibold tracking-tight text-text-main">{combo.name}</code>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-text-muted">
                {comboCaps && (
                  <>
                    <span className="rounded border border-border/60 bg-black/[0.03] px-1.5 py-0.5 dark:bg-white/[0.04]">
                      ctx {fmtK(comboCaps.contextWindow)}
                    </span>
                    <span className="rounded border border-border/60 bg-black/[0.03] px-1.5 py-0.5 dark:bg-white/[0.04]">
                      max {fmtK(comboCaps.maxOutput)}
                    </span>
                  </>
                )}
                <span>
                  {combo.models.length} {combo.models.length === 1 ? "model" : "models"}
                </span>
                {isTesting ? (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-600 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    testing...
                  </span>
                ) : latencyEntry ? (
                  latencyEntry.ok ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                        latencyEntry.ms != null && latencyEntry.ms < 4000
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      }`}
                      title={`Responded in ${latencyEntry.ms}ms, measured ${new Date(latencyEntry.at).toLocaleTimeString()}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          latencyEntry.ms != null && latencyEntry.ms < 4000 ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      {latencyEntry.ms != null ? `${latencyEntry.ms}ms` : "ok"}
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 rounded border border-red-500/25 bg-red-500/10 px-1.5 py-0.5 text-red-600 dark:text-red-400"
                      title={latencyEntry.error || "Last test failed"}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                      failed
                    </span>
                  )
                ) : null}
              </div>
            </div>

            {/* What the last request through this combo actually did: which member served
                it and how many tries it took. In-memory on the server, so it is gone
                after a restart — it exists to answer "why was that request slow?". */}
            {trace?.servedBy ? (
              <div className="mt-2">
                <span
                  className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-xs text-text-muted"
                  title={trace.attempts.map((a) => `${a.model} ${a.outcome} ${a.ms}ms`).join(" → ")}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${trace.attempts.length > 1 ? "bg-amber-500" : "bg-emerald-500"}`} />
                  last: {trace.servedBy.split("/").pop()} · {trace.attempts.length} try · {trace.totalMs}ms
                </span>
              </div>
            ) : null}

            {/* Routing chain. Order is the fallback order, so a chevron between
                pills carries real meaning and is only drawn for that strategy. */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {combo.models.length === 0 ? (
                <span className="text-xs italic text-text-muted">No models</span>
              ) : (
                <>
                  {visibleModels.map((model, index) => (
                    <Fragment key={`${model}-${index}`}>
                      {index > 0 && current === "fallback" && (
                        <span className="material-symbols-outlined leading-none text-text-muted/60" style={{ fontSize: 12 }}>chevron_right</span>
                      )}
                      <code className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-border/60 bg-black/[0.03] px-2 py-1 font-mono text-[11px] text-text-main dark:bg-white/[0.045]">
                        <span className="text-[10px] font-semibold text-text-muted">{index + 1}</span>
                        <span className="max-w-[230px] truncate sm:max-w-[280px]">{model}</span>
                        {memberHealth?.[model] && (
                          <span
                            className="material-symbols-outlined leading-none text-amber-500"
                            style={{ fontSize: 12 }}
                            title={`Demoted to the back of this combo${memberHealth[model].demotedAt ? ` at ${new Date(memberHealth[model].demotedAt).toLocaleString()}` : ""} · ${memberHealth[model].hits} failure(s)`}
                          >
                            south
                          </span>
                        )}
                        <CapacityBadges
                          size={12}
                          caps={
                            comboByName[model]
                              ? aggregateComboCapabilities(comboByName[model], comboByName, getCaps)
                              : getCaps?.(model)
                          }
                        />
                      </code>
                    </Fragment>
                  ))}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpanded(true)}
                      className="rounded-lg border border-brand-500/25 bg-brand-500/10 px-2 py-1 font-mono text-[11px] font-medium text-brand-600 transition-colors hover:bg-brand-500/20 dark:text-brand-400"
                    >
                      +{hiddenCount} more
                    </button>
                  )}
                  {hiddenCount === 0 && expanded && combo.models.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      className="px-2 py-1 font-mono text-[11px] font-medium text-text-muted transition-colors hover:text-text-main"
                    >
                      Show less
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Fusion: judge picker (Auto = first model) */}
            {isFusion && (
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-text-muted">Judge</span>
                <button
                  onClick={() => setShowJudgeSelect(true)}
                  className="inline-flex max-w-full items-center gap-1 rounded border border-dashed border-primary/40 px-1.5 py-0.5 font-mono text-[11px] text-primary hover:border-primary hover:bg-primary/5 transition-colors"
                  title="Pick the model that fuses panel answers"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 13 }}>gavel</span>
                  <span className="truncate">{judge || `Auto — ${combo.models[0] || "first model"}`}</span>
                </button>
                {judge && (
                  <button
                    onClick={() => onSetStrategy({ judgeModel: "" })}
                    className="p-0.5 rounded text-text-muted hover:text-red-500 hover:bg-red-500/10 transition-colors"
                    title="Reset judge to Auto"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 13 }}>close</span>
                  </button>
                )}
              </div>
            )}
            {/* Smart: System One router picker and policy modal trigger */}
            {isSmart && (() => {
              const routerStatus = getRouterModelStatus(routerModel, activeProviders);
              const policyLabel = getPolicyBadgeLabel(strategy);
              return (
                <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-text-muted">Router</span>
                  <button
                    onClick={() => setShowRouterSelect(true)}
                    className="inline-flex max-w-full items-center gap-1 rounded border border-dashed border-primary/40 px-1.5 py-0.5 font-mono text-[11px] text-primary hover:border-primary hover:bg-primary/5 transition-colors"
                    title="Pick the System One model that decides model routing"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 13 }}>psychology</span>
                    <span className="truncate">{routerModel || "Auto — oc/jev-1.13-free"}</span>
                  </button>
                  {routerStatus.ready ? (
                    <Badge variant="success" size="sm" dot>{routerStatus.label}</Badge>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Badge variant="error" size="sm" dot>{routerStatus.label}</Badge>
                      <Link
                        href={`/dashboard/media-providers/systemone/${routerStatus.providerId}`}
                        className="text-[10px] text-primary hover:underline font-medium"
                        title="Configure in Media Providers"
                      >
                        Configure
                      </Link>
                    </span>
                  )}
                  <button
                    onClick={() => setShowPolicyModal(true)}
                    className="inline-flex items-center gap-1 rounded border border-border/70 bg-black/[0.02] dark:bg-white/[0.02] px-2 py-0.5 text-[11px] text-text-main hover:border-primary/50 hover:bg-primary/5 transition-colors"
                    title="Configure routing policy and prompt cache retention"
                  >
                    <span className="material-symbols-outlined text-text-muted" style={{ fontSize: 13 }}>tune</span>
                    <span className="font-medium">{policyLabel}</span>
                  </button>
                  {routerModel && (
                    <button
                      onClick={() => onSetStrategy({ routerModel: "" })}
                      className="p-0.5 rounded text-text-muted hover:text-red-500 hover:bg-red-500/10 transition-colors"
                      title="Reset router to Auto"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 13 }}>close</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Strategy + quiet row actions. No test/latency control: the app has no
            latency source, and a button without behaviour is what the owner
            prunes. */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/50 pl-7 pt-2 md:justify-end md:border-t-0 md:pl-0 md:pt-0">
          <div className="relative inline-flex items-center">
            <span className={`pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full ${strategyMeta.dot}`} />
            <select
              value={current}
              onChange={(e) => onSetStrategy({ fallbackStrategy: e.target.value })}
              aria-label={`Strategy for ${combo.name}`}
              className="cursor-pointer appearance-none rounded-lg border border-border/60 bg-surface-2 py-1 pl-5 pr-6 font-medium text-text-main transition-colors hover:border-border focus:outline-none"
              style={{ fontSize: 11 }}
            >
              {STRATEGY_COMPACT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <span
              className="material-symbols-outlined pointer-events-none absolute right-1.5 text-text-muted"
              style={{ fontSize: 14 }}
            >
              expand_more
            </span>
          </div>

          <div className="tile-actions flex items-center gap-0.5 border-l border-border/50 pl-1">
            <button
              onClick={(e) => { e.stopPropagation(); onTest?.(); }}
              disabled={isTesting}
              className={`rounded-lg p-1.5 transition-colors ${
                isTesting
                  ? "cursor-wait text-emerald-500"
                  : "text-text-muted hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400"
              }`}
              title="Test this combo and time the response"
              aria-label={`Test ${combo.name}`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>speed</span>
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onCopy(combo.name, `combo-${combo.id}`); }}
              className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-black/5 hover:text-text-main dark:hover:bg-white/5"
              title="Copy combo name"
              aria-label={`Copy ${combo.name}`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>
                {copied === `combo-${combo.id}` ? "check" : "content_copy"}
              </span>
            </button>
            <button
              onClick={onEdit}
              className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-black/5 hover:text-text-main dark:hover:bg-white/5"
              title="Edit combo"
              aria-label={`Edit ${combo.name}`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>edit</span>
            </button>
            <button
              onClick={onDelete}
              className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-red-500/10 hover:text-red-500"
              title="Delete combo"
              aria-label={`Delete ${combo.name}`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>delete</span>
            </button>
          </div>
        </div>
      </div>

      {/* Judge model picker (single-select; combo members make natural judges too) */}
      {showJudgeSelect && (
        <ModelSelectModal
          isOpen={showJudgeSelect}
          onClose={() => setShowJudgeSelect(false)}
          onSelect={(m) => { onSetStrategy({ judgeModel: m?.value || "" }); setShowJudgeSelect(false); }}
          activeProviders={activeProviders}
          title="Select Judge Model"
          addedModelValues={judge ? [judge] : []}
          closeOnSelect={true}
        />
      )}

      {/* System One Router model picker (single-select from systemone kind) */}
      {showRouterSelect && (
        <ModelSelectModal
          isOpen={showRouterSelect}
          onClose={() => setShowRouterSelect(false)}
          onSelect={(m) => { onSetStrategy({ routerModel: m?.value || "" }); setShowRouterSelect(false); }}
          activeProviders={activeProviders}
          title="Select System One Router Model"
          kindFilter="systemone"
          addedModelValues={routerModel ? [routerModel] : []}
          closeOnSelect={true}
        />
      )}

      {/* Smart Router Policy Settings Modal */}
      {showPolicyModal && (
        <SmartPolicyModal
          isOpen={showPolicyModal}
          onClose={() => setShowPolicyModal(false)}
          comboName={combo.name}
          currentPolicy={strategy.smartPolicy || (strategy.sessionSticky === false ? "per-turn" : "smart")}
          currentThreshold={strategy.confidenceThreshold ?? 80}
          onSave={onSetStrategy}
        />
      )}
    </Card>
  );
}

function CapacityAdapterSection({ capacityAdapter, onChange, activeProviders, getCaps }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border/60 pt-5">
      <div className="min-w-0">
        <p className="text-sm font-semibold tracking-tight text-text-main">Vision &amp; Audio Adapter</p>
        <p className="mt-0.5 text-xs text-text-muted">
          Automatically switches to a multimodal model in the pool below when the active model cannot read images or audio.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {CAPACITY_ADAPTER_CAPS.map((cap) => (
          <CapacityAdapterCap
            key={cap.key}
            cap={cap}
            entry={capacityAdapter[cap.key] || EMPTY_CAP_ENTRY}
            onChange={(entry) => onChange({ ...capacityAdapter, [cap.key]: entry })}
            activeProviders={activeProviders}
            getCaps={getCaps}
          />
        ))}
      </div>
    </section>
  );
}

function CapacityAdapterCap({ cap, entry, onChange, activeProviders, getCaps }) {
  const [showModelSelect, setShowModelSelect] = useState(false);
  const { enabled, roundRobin, models } = entry;

  const patch = (p) => onChange({ ...entry, ...p });

  const handleAdd = (model) => {
    const value = model?.value || model?.name || model;
    if (!value || models.includes(value)) return;
    patch({ models: [...models, value] });
  };

  const handleDeselect = (model) => {
    const value = model?.value || model?.name || model;
    const next = models.filter((m) => m !== value);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleRemove = (index) => {
    const next = models.filter((_, i) => i !== index);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleMove = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= models.length) return;
    const next = [...models];
    [next[index], next[target]] = [next[target], next[index]];
    patch({ models: next });
  };

  const isVision = cap.key === "vision";
  const iconClass = isVision
    ? "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400"
    : "border-brand-500/25 bg-brand-500/10 text-brand-600 dark:text-brand-400";

  return (
    <Card padding="sm" className="flex flex-col gap-4">
      {/* Header: identity on the left, master switch on the right */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex size-8 shrink-0 items-center justify-center rounded-xl border ${iconClass}`}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{cap.icon}</span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold text-text-main">{cap.label}</span>
              {(ADAPTER_FORMATS[cap.key] || []).map((f) => (
                <span
                  key={f}
                  className="rounded border border-border/60 bg-black/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-text-muted dark:bg-white/[0.05]"
                >
                  {f}
                </span>
              ))}
            </div>
            <p className="mt-0.5 text-[11px] text-text-muted">
              {!enabled ? "Adapter disabled" : roundRobin ? "Round robin active" : "Priority order active"}
            </p>
          </div>
        </div>
        <Toggle
          checked={enabled}
          onChange={(v) => patch({ enabled: v })}
          aria-label={`Enable ${cap.label} adapter`}
        />
      </div>

      {/* Pool. Disabling the adapter dims the pool but keeps the switch legible. */}
      <div className={enabled ? "" : "opacity-60"}>
        {models.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 bg-black/[0.015] px-4 py-6 text-center dark:bg-white/[0.015]">
            <p className="text-xs text-text-muted">No models in pool</p>
            <p className="mt-1 font-mono text-[11px] text-text-muted/80">Fallback: {DEFAULT_FALLBACK_MODEL}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {models.map((model, index) => (
              <div
                key={`${model}-${index}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-black/[0.02] px-3 py-2 dark:bg-white/[0.03]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-5 shrink-0 font-mono text-[11px] font-semibold text-text-muted">#{index + 1}</span>
                  <span className="truncate font-mono text-xs text-text-main">{model}</span>
                  <CapacityBadges size={12} caps={getCaps?.(model)} />
                  {model === DEFAULT_FALLBACK_MODEL && (
                    <span className="shrink-0 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                      free default
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleMove(index, -1)}
                    disabled={!enabled || index === 0}
                    className={`rounded-md p-1 transition-colors ${
                      !enabled || index === 0
                        ? "cursor-not-allowed text-text-muted/30"
                        : "text-text-muted hover:bg-black/5 hover:text-text-main dark:hover:bg-white/5"
                    }`}
                    title="Move up"
                    aria-label={`Move ${model} up`}
                  >
                    <span className="material-symbols-outlined leading-none" style={{ fontSize: 14 }}>arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(index, 1)}
                    disabled={!enabled || index === models.length - 1}
                    className={`rounded-md p-1 transition-colors ${
                      !enabled || index === models.length - 1
                        ? "cursor-not-allowed text-text-muted/30"
                        : "text-text-muted hover:bg-black/5 hover:text-text-main dark:hover:bg-white/5"
                    }`}
                    title="Move down"
                    aria-label={`Move ${model} down`}
                  >
                    <span className="material-symbols-outlined leading-none" style={{ fontSize: 14 }}>arrow_downward</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(index)}
                    disabled={!enabled}
                    className={`rounded-md p-1 transition-colors ${
                      !enabled
                        ? "cursor-not-allowed text-text-muted/30"
                        : "text-text-muted hover:bg-red-500/10 hover:text-red-500"
                    }`}
                    title="Remove model"
                    aria-label={`Remove ${model}`}
                  >
                    <span className="material-symbols-outlined leading-none" style={{ fontSize: 14 }}>close</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer: rotation mode + add */}
      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-text-muted select-none">
          <Toggle
            checked={roundRobin}
            onChange={(v) => patch({ roundRobin: v })}
            disabled={!enabled}
            aria-label={`Round-robin ${cap.label} adapter`}
          />
          <span>Round Robin</span>
        </label>
        <Button
          icon="add"
          variant="ghost"
          size="sm"
          onClick={() => setShowModelSelect(true)}
          disabled={!enabled}
          title={`Add ${cap.label} model`}
        >
          Add Model
        </Button>
      </div>

      {showModelSelect && (
        <ModelSelectModal
          isOpen={showModelSelect}
          onClose={() => setShowModelSelect(false)}
          onSelect={handleAdd}
          onDeselect={handleDeselect}
          activeProviders={activeProviders}
          title={`Add ${cap.label} Model`}
          addedModelValues={models}
          capFilter={cap.key}
          closeOnSelect={false}
        />
      )}
    </Card>
  );
}

function ModelItem({ id, index, model, isFirst, isLast, onEdit, onMoveUp, onMoveDown, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    // no transition — prevents the CSS settle animation fighting React's re-render on drop
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 999 : undefined,
  };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(model);
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== model) onEdit(trimmed);
    else setDraft(model);
    setEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { setDraft(model); setEditing(false); }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 bg-black/[0.02] hover:bg-black/[0.04] dark:bg-white/[0.02] dark:hover:bg-white/[0.04] transition-colors ${isDragging ? "shadow-md ring-1 ring-primary/30" : ""}`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        type="button"
        className="cursor-grab touch-none p-0.5 rounded text-text-muted hover:text-primary active:cursor-grabbing shrink-0"
        title="Drag to reorder"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="4" r="2"/><circle cx="15" cy="4" r="2"/>
          <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
          <circle cx="9" cy="20" r="2"/><circle cx="15" cy="20" r="2"/>
        </svg>
      </button>

      {/* Index badge */}
      <span className="text-[10px] font-medium text-text-muted w-3 text-center shrink-0">{index + 1}</span>

      {/* Inline editable model value */}
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 rounded border border-primary/40 bg-white px-1.5 py-0.5 font-mono text-xs text-text-main outline-none dark:bg-black/20"
        />
      ) : (
        <div
          className="min-w-0 flex-1 cursor-text truncate rounded px-1.5 py-0.5 font-mono text-xs text-text-main hover:bg-black/5 dark:hover:bg-white/5"
          onClick={() => setEditing(true)}
          title="Click to edit"
        >
          {model}
        </div>
      )}

      {/* Priority arrows */}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          onClick={onMoveUp}
          disabled={isFirst}
          className={`p-0.5 rounded ${isFirst ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-primary hover:bg-black/5 dark:hover:bg-white/5"}`}
          title="Move up"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 12 }}>arrow_upward</span>
        </button>
        <button
          onClick={onMoveDown}
          disabled={isLast}
          className={`p-0.5 rounded ${isLast ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-primary hover:bg-black/5 dark:hover:bg-white/5"}`}
          title="Move down"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 12 }}>arrow_downward</span>
        </button>
      </div>

      {/* Remove */}
      <button
        onClick={onRemove}
        className="p-0.5 hover:bg-red-500/10 rounded text-text-muted hover:text-red-500 transition-all"
        title="Remove"
      >
        <span className="material-symbols-outlined" style={{ fontSize: 12 }}>close</span>
      </button>
    </div>
  );
}

function ComboFormModal({ isOpen, combo, onClose, onSave, activeProviders, kindFilter = null }) {
  // Initialize state with combo values - key prop on parent handles reset on remount
  const [name, setName] = useState(combo?.name || "");
  const [models, setModels] = useState(combo?.models || []);
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [modelAliases, setModelAliases] = useState({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Use stable index-based IDs so duplicates and similar names are handled correctly
  const modelItems = models.map((model, i) => ({ uid: `item-${i}`, model }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = modelItems.findIndex((m) => m.uid === active.id);
      const newIndex = modelItems.findIndex((m) => m.uid === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        setModels((prev) => arrayMove(prev, oldIndex, newIndex));
      }
    }
  };

  const fetchModalData = async () => {
    try {
      const aliasesRes = await fetch("/api/models/alias");
      if (!aliasesRes.ok) return;
      const aliasesData = await aliasesRes.json();
      setModelAliases(aliasesData.aliases || {});
    } catch (error) {
      console.error("Error fetching modal data:", error);
    }
  };

  useEffect(() => {
    if (isOpen) fetchModalData();
  }, [isOpen]);

  const validateName = (value) => {
    if (!value.trim()) {
      setNameError("Name is required");
      return false;
    }
    if (!VALID_NAME_REGEX.test(value)) {
      setNameError("Only letters, numbers, -, _ and . allowed");
      return false;
    }
    setNameError("");
    return true;
  };

  const handleNameChange = (e) => {
    const value = e.target.value;
    setName(value);
    if (value) validateName(value);
    else setNameError("");
  };

  const handleAddModel = (model) => {
    if (!models.includes(model.value)) {
      setModels([...models, model.value]);
    }
  };

  const handleDeselectModel = (model) => {
    setModels(models.filter((m) => m !== model.value));
  };

  const handleRemoveModel = (index) => {
    setModels(models.filter((_, i) => i !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    const newModels = [...models];
    [newModels[index - 1], newModels[index]] = [newModels[index], newModels[index - 1]];
    setModels(newModels);
  };

  const handleMoveDown = (index) => {
    if (index === models.length - 1) return;
    const newModels = [...models];
    [newModels[index], newModels[index + 1]] = [newModels[index + 1], newModels[index]];
    setModels(newModels);
  };

  const handleSave = async () => {
    if (!validateName(name)) return;
    setSaving(true);
    await onSave({ name: name.trim(), models });
    setSaving(false);
  };

  const isEdit = !!combo;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={isEdit ? "Edit Combo" : "Create Combo"}
      >
        <div className="flex flex-col gap-3">
          {/* Name */}
          <div>
            <Input
              label="Combo Name"
              value={name}
              onChange={handleNameChange}
              placeholder="my-combo"
              error={nameError}
            />
            <p className="text-[10px] text-text-muted mt-0.5">
              Only letters, numbers, -, _ and . allowed
            </p>
          </div>

          {/* Models */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">Models</label>

            {models.length === 0 ? (
              <div className="text-center py-4 border border-dashed border-black/10 dark:border-white/10 rounded-lg bg-black/[0.01] dark:bg-white/[0.01]">
                <span className="material-symbols-outlined text-text-muted text-xl mb-1">layers</span>
                <p className="text-xs text-text-muted">No models added yet</p>
              </div>
            ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
              <SortableContext items={modelItems.map((m) => m.uid)} strategy={verticalListSortingStrategy}>
                <div className="flex max-h-[55vh] min-w-0 flex-col gap-1 overflow-y-auto sm:max-h-[350px]">
                  {modelItems.map(({ uid, model }, index) => (
                    <ModelItem
                      key={uid}
                      id={uid}
                      index={index}
                      model={model}
                      isFirst={index === 0}
                      isLast={index === modelItems.length - 1}
                      onEdit={(newVal) => {
                        const updated = [...models];
                        updated[index] = newVal;
                        setModels(updated);
                      }}
                      onMoveUp={() => handleMoveUp(index)}
                      onMoveDown={() => handleMoveDown(index)}
                      onRemove={() => handleRemoveModel(index)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
            )}

            {/* Add Model button */}
            <button
              onClick={() => setShowModelSelect(true)}
              className="w-full mt-2 py-2 border border-dashed border-black/10 dark:border-white/10 rounded-lg text-xs text-primary font-medium hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>add</span>
              Add Model
            </button>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <Button onClick={onClose} variant="ghost" fullWidth size="sm">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              fullWidth
              size="sm"
              disabled={!name.trim() || !!nameError || saving}
            >
              {saving ? "Saving..." : isEdit ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Model Select Modal */}
      {showModelSelect && (
        <ModelSelectModal
          isOpen={showModelSelect}
          onClose={() => setShowModelSelect(false)}
          onSelect={handleAddModel}
          onDeselect={handleDeselectModel}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title="Add Model to Combo"
          kindFilter={kindFilter}
          addedModelValues={models}
          closeOnSelect={false}
        />
      )}
    </>
  );
}
