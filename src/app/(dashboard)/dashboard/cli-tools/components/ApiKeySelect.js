"use client";

import MaterialIcon from "@/shared/components/MaterialIcon";
import { useEffect, useMemo, useState } from "react";
import { readKeyPresets, upsertKeyPreset, deleteKeyPreset, subscribeKeyPresets } from "./cliEndpointPresets";

const CUSTOM_VALUE = "__custom__";
const SAVE_VALUE = "__save_key__";
const STORED_VALUE = "__stored__";

// A user choice wins over the configured key, even when the status arrives late.
export function useCliApiKey(apiKeys, configured, cloudEnabled) {
  const [choice, setChoice] = useState("");
  const stored = typeof configured === "string" ? configured.trim() : "";
  const current = stored === "sk_9router" || stored === "your_api_key" ? "" : stored;
  const known = configured?.id && apiKeys?.find((item) => item.id === configured.id)?.key;
  const fallback = apiKeys?.find((item) => item.isActive !== false)?.key || "";
  const value = choice || current || known || (configured?.masked ? "" : fallback);
  // A masked key stays on the server. Never submit its label or substitute a default.
  const keepStored = !value && !!configured?.masked;
  const keyToUse = keepStored ? undefined : value || (cloudEnabled ? "" : "sk_9router");
  const canPreview = choice || apiKeys?.some((item) => item.key === value);
  return {
    picker: { value, onChange: setChoice, apiKeys, storedLabel: keepStored ? configured.masked : "" },
    keyToUse,
    manualKey: keepStored || (current && !canPreview) ? "<EXISTING_API_KEY>" : keyToUse || "<API_KEY_FROM_DASHBOARD>",
    resetKey: () => setChoice(""),
  };
}

export default function ApiKeySelect({ value, onChange, apiKeys = [], storedLabel = "", cloudEnabled = false, className = "" }) {
  const [savedKeys, setSavedKeys] = useState([]);
  // Custom mode is sticky once the user types, so an emptied input doesn't jump back to a dropdown option
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState("");

  useEffect(() => {
    const sync = () => setSavedKeys(readKeyPresets());
    sync();
    return subscribeKeyPresets(sync);
  }, []);

  const options = useMemo(
    () => [
      ...(storedLabel ? [{ value: STORED_VALUE, label: `Configured · ${storedLabel}`, url: "" }] : []),
      ...apiKeys.map((k) => ({ value: k.key, label: k.key })),
      ...savedKeys.map((p) => ({ value: `saved:${p.name}`, label: p.key, url: p.key, saved: true })),
      { value: CUSTOM_VALUE, label: "Custom...", url: "" },
    ],
    [apiKeys, savedKeys, storedLabel]
  );

  // Derive the active option from value — no sync effects needed when the parent updates it
  const matched = value
    ? options.find((o) => o.value === value || o.url === value)
    : (!customMode && storedLabel ? options.find((o) => o.value === STORED_VALUE) : null);
  const mode = matched ? matched.value : (customMode || value ? CUSTOM_VALUE : (options[0]?.value ?? CUSTOM_VALUE));
  const inputValue = customMode ? customInput : (value || "");
  const isSaved = typeof mode === "string" && mode.startsWith("saved:");
  const isCustom = mode === CUSTOM_VALUE;
  const canSave = isCustom && (value || "").trim().length > 0 && !apiKeys.some((k) => k.key === value);
  const noKeys = apiKeys.length === 0 && savedKeys.length === 0 && !customMode && !value && !storedLabel;

  const handleSelect = (e) => {
    const next = e.target.value;
    if (next === SAVE_VALUE) {
      upsertKeyPreset((value || "").trim());
      return;
    }
    if (next === STORED_VALUE) {
      setCustomMode(false);
      setCustomInput("");
      onChange("");
      return;
    }
    if (next === CUSTOM_VALUE) {
      setCustomMode(true);
      setCustomInput("");
      onChange("");
      return;
    }
    setCustomMode(false);
    setCustomInput("");
    const opt = options.find((o) => o.value === next);
    if (opt) onChange(opt.url ?? opt.value);
  };

  const handleCustomInput = (e) => {
    const v = e.target.value;
    setCustomMode(true);
    setCustomInput(v);
    onChange(v);
  };

  const handleDeleteSaved = () => {
    if (!isSaved) return;
    deleteKeyPreset(mode.slice(6));
    setCustomMode(false);
    setCustomInput("");
    const fallback = options.find((o) => o.value !== CUSTOM_VALUE && o.value !== mode && o.value !== STORED_VALUE);
    onChange(fallback ? (fallback.url ?? fallback.value) : "");
  };

  if (noKeys) {
    return (
      <span className={`min-w-0 rounded bg-surface/40 px-2 py-2 text-xs text-text-muted sm:py-1.5 ${className}`}>
        {cloudEnabled ? "No API keys - Create one in Keys page" : "sk_9router (default)"}
      </span>
    );
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center gap-2">
        <select
          value={mode}
          onChange={handleSelect}
          className="flex-1 min-w-0 px-2 py-2 bg-surface rounded text-xs border border-border focus:outline-none focus:ring-1 focus:ring-primary/50 sm:py-1.5"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
          {canSave && <option value={SAVE_VALUE}>+ Save current as...</option>}
        </select>
        {isSaved && (
          <button type="button" onClick={handleDeleteSaved} className="p-1 text-text-muted hover:text-red-500 rounded transition-colors shrink-0" title="Delete saved key">
            <MaterialIcon name="delete" size={14} className="text-[14px]" />
          </button>
        )}
      </div>
      {isCustom && (
        <input
          type="text"
          value={inputValue}
          onChange={handleCustomInput}
          placeholder="sk-..."
          className="w-full min-w-0 px-2 py-2 bg-surface rounded border border-border text-xs focus:outline-none focus:ring-1 focus:ring-primary/50 sm:py-1.5"
        />
      )}
    </div>
  );
}
