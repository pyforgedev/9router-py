"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Modal, Icon } from "@/shared/components";
import { CAPACITY_META } from "@/shared/constants/models";

// Per-capability presentation. The keys are the engine's own vocabulary
// (`audioInput`), so what the user ticks here is exactly what the combo capacity
// adapter reads at call time.
const CAP_UI = {
  vision: {
    icon: "eye",
    activeIcon: "text-sky-600 dark:text-sky-400",
    idleIcon: "text-sky-600/70 dark:text-sky-400/70",
    activeBox: "border-sky-300 bg-sky-50/70 dark:border-sky-500/40 dark:bg-sky-500/[0.08]",
    dot: "bg-sky-500 dark:bg-sky-400",
  },
  reasoning: {
    icon: "brain",
    activeIcon: "text-amber-600 dark:text-amber-400",
    idleIcon: "text-amber-600/70 dark:text-amber-400/70",
    activeBox: "border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-500/[0.08]",
    dot: "bg-amber-500 dark:bg-amber-400",
  },
  audioInput: {
    icon: "audio-lines",
    activeIcon: "text-violet-600 dark:text-violet-400",
    idleIcon: "text-violet-600/70 dark:text-violet-400/70",
    activeBox: "border-violet-300 bg-violet-50/70 dark:border-violet-500/40 dark:bg-violet-500/[0.08]",
    dot: "bg-violet-500 dark:bg-violet-400",
  },
};

const defaultCaps = () => Object.fromEntries(Object.keys(CAPACITY_META).map((key) => [key, false]));

export default function AddCustomModelModal({ isOpen, providerAlias, providerDisplayAlias, onSave, onClose }) {
  const [modelId, setModelId] = useState("");
  const [caps, setCaps] = useState(defaultCaps);
  const [testStatus, setTestStatus] = useState(null); // null | "testing" | "ok" | "error"
  const [testError, setTestError] = useState("");
  const [testMs, setTestMs] = useState(null);
  const [showRaw, setShowRaw] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setModelId("");
      setCaps(defaultCaps());
      setTestStatus(null);
      setTestError("");
      setTestMs(null);
      setShowRaw(false);
    }
  }, [isOpen]);

  // Strip provider's own alias prefix (e.g. "cc/model" -> "model" for cc provider)
  const stripAlias = (id) => {
    const prefix = `${providerAlias}/`;
    return id.startsWith(prefix) ? id.slice(prefix.length) : id;
  };

  const cleanId = stripAlias(modelId.trim());
  const enabledCaps = Object.fromEntries(Object.entries(caps).filter(([, value]) => value === true));
  const enabledCount = Object.keys(enabledCaps).length;

  const handleTest = async () => {
    if (!cleanId || testStatus === "testing") return;
    setTestStatus("testing");
    setTestError("");
    setTestMs(null);
    const startedAt = performance.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerAlias}/${cleanId}`, kind: "llm" }),
      });
      const data = await res.json();
      setTestMs(Math.round(performance.now() - startedAt));
      setTestStatus(data.ok ? "ok" : "error");
      setTestError(data.error || "");
    } catch (err) {
      setTestMs(Math.round(performance.now() - startedAt));
      setTestStatus("error");
      setTestError(err.message);
    }
  };

  const handleSave = async () => {
    if (!cleanId || saving) return;
    setSaving(true);
    try {
      // Only the ticks that are on: caps are additive claims, and a stored false
      // would suppress a capability the catalog declares.
      await onSave(cleanId, "llm", enabledCaps);
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleTest();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Custom Model"
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-5 py-2 text-xs font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!cleanId || saving}
            className="rounded-xl bg-primary px-6 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-45"
          >
            {saving ? "Adding..." : "Add Model"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Model type — fixed. This page registers chat models only; STT models
            belong to the Media Providers STT lane. */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-text-main">Model Type</span>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                <Icon name="message-square" size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight text-text-main sm:text-sm">Chat / LLM</div>
                <div className="text-[11px] text-text-muted">Appears in this provider&apos;s Available Models</div>
              </div>
            </div>
            <span className="shrink-0 rounded-md bg-surface-3 px-2 py-0.5 font-mono text-[10px] font-medium text-text-muted">
              Fixed
            </span>
          </div>
        </div>

        {/* Model ID + Test */}
        <div className="space-y-2">
          <label htmlFor="custom-model-id" className="block text-xs font-semibold text-text-main">
            Model ID
          </label>
          <div className="flex items-stretch gap-2">
            <input
              id="custom-model-id"
              type="text"
              value={modelId}
              onChange={(e) => {
                setModelId(e.target.value);
                setTestStatus(null);
                setTestError("");
              }}
              onKeyDown={handleKeyDown}
              placeholder="e.g. gpt-4o or deepseek-v4.1-flash"
              autoFocus
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5 font-mono text-sm text-text-main placeholder-text-muted transition-colors focus:border-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={handleTest}
              disabled={!cleanId || testStatus === "testing"}
              className="inline-flex min-w-[92px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs font-semibold text-text-main transition-colors hover:bg-surface-3 disabled:opacity-50"
            >
              <Icon
                name={testStatus === "testing" ? "loader-2" : "flask-conical"}
                size={14}
                className={testStatus === "testing" ? "animate-spin text-primary" : "text-success"}
              />
              <span>{testStatus === "testing" ? "Testing..." : "Test"}</span>
            </button>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-muted">
            <span className="shrink-0">Sent to provider as:</span>
            <code className="truncate rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-text-main">
              {cleanId || "—"}
            </code>
          </div>

          {testStatus === "ok" && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-success/25 bg-success/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs text-success">
                <Icon name="circle-check" size={15} className="shrink-0" />
                <span className="font-medium">Model responded cleanly</span>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-success">
                200 OK{testMs != null ? ` · ${testMs}ms` : ""}
              </span>
            </div>
          )}

          {testStatus === "error" && (
            <div className="space-y-2 rounded-xl border border-danger/25 bg-danger/[0.07] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <Icon name="circle-x" size={15} className="mt-0.5 shrink-0 text-danger" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-danger">Test failed</div>
                    <div className="mt-0.5 text-[11px] text-text-muted">
                      Provider rejected <code className="font-mono">{cleanId}</code>
                      {testMs != null ? ` · ${testMs}ms` : ""}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRaw((v) => !v)}
                  className="shrink-0 rounded-md bg-danger/15 px-2 py-0.5 text-[10px] font-medium text-danger transition-colors hover:bg-danger/25"
                >
                  {showRaw ? "Hide raw" : "Details"}
                </button>
              </div>
              {showRaw && (
                <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-danger/20 bg-surface px-2.5 py-2 font-mono text-[10px] text-danger">
                  {testError || "No error detail returned"}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Capabilities */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-main">Capabilities</span>
            <span className="font-mono text-[11px] text-text-subtle">{enabledCount} enabled</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(CAPACITY_META).map(([key, meta]) => {
              const ui = CAP_UI[key] || {};
              const active = caps[key] === true;
              return (
                <button
                  key={key}
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() => setCaps((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className={`flex flex-col gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active ? ui.activeBox : "border-border bg-surface-2/40 hover:bg-surface-2"
                  }`}
                >
                  <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Icon name={ui.icon} size={14} className={`shrink-0 ${active ? ui.activeIcon : ui.idleIcon}`} />
                      <span className={`truncate text-xs font-semibold ${active ? "text-text-main" : "text-text-muted"}`}>
                        {meta.label}
                      </span>
                    </div>
                    <span className={`size-2 shrink-0 rounded-full ${active ? ui.dot : "bg-border"}`} />
                  </div>
                  <span className="truncate text-[11px] text-text-subtle">{meta.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

AddCustomModelModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  providerAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
