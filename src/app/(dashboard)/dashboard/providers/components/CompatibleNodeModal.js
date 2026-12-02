"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Badge, Button, Input, Modal, Select } from "@/shared/components";

/**
 * One modal for both creating and editing a compatible provider node.
 *
 * Create and edit used to be two components with two field lists, which is how `modelId` ended up
 * saved on create but dropped on edit: only one of the two knew about it. Both modes now share this
 * single definition, and the hexagon fields travel together.
 */

const VARIANT_CONFIG = {
  openai: {
    title: "Add OpenAI Compatible",
    type: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    namePlaceholder: "OpenAI Compatible (Prod)",
    prefixPlaceholder: "oc-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your OpenAI-compatible API.",
    modelIdPlaceholder: "e.g. gpt-4, claude-3-opus",
    errorLabel: "OpenAI Compatible",
    hasApiType: true,
  },
  anthropic: {
    title: "Add Anthropic Compatible",
    type: "anthropic-compatible",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    namePlaceholder: "Anthropic Compatible (Prod)",
    prefixPlaceholder: "ac-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your Anthropic-compatible API. The system will append /messages.",
    modelIdPlaceholder: "e.g. claude-3-opus",
    errorLabel: "Anthropic Compatible",
    hasApiType: false,
  },
};

const API_TYPE_OPTIONS = [
  { value: "chat", label: "Chat Completions" },
  { value: "responses", label: "Responses API" },
];

const TEST_MODE_OPTIONS = [
  { value: "auto", label: "Automatic — model list, then chat" },
  { value: "models", label: "Model list only" },
  { value: "chat", label: "Chat request only (costs 1 token)" },
];

// Suggestion for the prefix from the name: lowercase, non-alphanumerics become "-", max 24 chars.
// Stays until the user edits the prefix field themselves.
function suggestPrefix(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

function CompatibleNodeModal({ mode = "create", variant, isOpen, node, onClose, onSaved }) {
  const isEdit = mode === "edit";
  const config = isEdit && node?.type === "anthropic-compatible" ? VARIANT_CONFIG.anthropic : VARIANT_CONFIG[variant || "openai"];
  const nodeType = isEdit ? node?.type || config.type : config.type;

  const emptyForm = () => ({
    name: "",
    prefix: "",
    apiType: "chat",
    baseUrl: config.defaultBaseUrl,
    modelId: "",
    modelsPath: "",
    testMode: "auto",
    testModel: "",
  });

  const [formData, setFormData] = useState(emptyForm);
  const [apiKey, setApiKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [error, setError] = useState(null);
  const [prefixTouched, setPrefixTouched] = useState(false);

  // The dialog is reset every time it opens, so a cancelled attempt does not leak into the next one.
  useEffect(() => {
    if (!isOpen) return;
    if (isEdit && node) {
      setFormData({
        name: node.name || "",
        prefix: node.prefix || "",
        apiType: node.apiType || "chat",
        baseUrl: node.baseUrl || config.defaultBaseUrl,
        modelId: node.modelId || "",
        modelsPath: node.modelsPath || "",
        testMode: node.testMode || "auto",
        testModel: node.testModel || "",
      });
      setPrefixTouched(true);
    } else {
      setFormData(emptyForm());
      setPrefixTouched(false);
    }
    setApiKey("");
    setValidationResult(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEdit, node]);

  const payload = () => {
    const body = {
      name: formData.name.trim(),
      prefix: formData.prefix.trim(),
      baseUrl: formData.baseUrl.trim(),
      type: nodeType,
      // Sent even when empty so clearing the field clears the stored value.
      modelId: formData.modelId.trim(),
      modelsPath: formData.modelsPath.trim(),
      testModel: formData.testModel.trim(),
      testMode: formData.testMode,
    };
    if (nodeType === "openai-compatible") body.apiType = formData.apiType;
    return body;
  };

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(isEdit ? `/api/provider-nodes/${node.id}` : "/api/provider-nodes", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Failed to ${isEdit ? "save" : "create"}`);
        return;
      }

      // The key typed for the check is the key the user wants to use: turn it into the first account
      // right here instead of asking for it a second time on the provider page. A failing check does
      // not block it — the same choice the create/edit provider flow makes.
      if (!isEdit && apiKey.trim()) {
        const accountRes = await fetch("/api/providers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: data.node.id, name: "default", apiKey: apiKey.trim() }),
        });
        if (!accountRes.ok) {
          const accountData = await accountRes.json().catch(() => ({}));
          setError(`Provider created, but the account was not: ${accountData.error || accountRes.status}`);
        }
      }

      onSaved(data.node);
      setFormData(emptyForm());
      setApiKey("");
      setValidationResult(null);
    } catch (err) {
      setError(err.message || "Request failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    setError(null);
    try {
      const res = await fetch("/api/provider-nodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: formData.baseUrl.trim(),
          apiKey: apiKey.trim() || undefined,
          // On edit the key usually lives on an existing account; the route reads it from there.
          nodeId: isEdit ? node.id : undefined,
          type: nodeType,
          apiType: nodeType === "openai-compatible" ? formData.apiType : undefined,
          modelId: formData.modelId.trim() || undefined,
          modelsPath: formData.modelsPath.trim() || undefined,
          testMode: formData.testMode,
          testModel: formData.testModel.trim() || undefined,
        }),
      });
      setValidationResult(await res.json());
    } catch {
      setValidationResult({ valid: false, error: "Network error" });
    } finally {
      setValidating(false);
    }
  };

  const renderValidationResult = () => {
    if (!validationResult) return null;
    if (validationResult.valid) {
      return (
        <span className="flex items-center gap-2">
          <Badge variant="success">Valid</Badge>
          {validationResult.method && (
            <span className="text-sm text-text-muted">
              {validationResult.method === "chat" ? "via chat request" : "via model list"}
            </span>
          )}
        </span>
      );
    }
    return (
      <span className="flex flex-col gap-1">
        <Badge variant="error">Invalid</Badge>
        {validationResult.error && <span className="text-sm text-red-500">{validationResult.error}</span>}
      </span>
    );
  };

  // On edit the stored key is reused, so the button no longer depends on retyping it.
  const canCheck = !validating && formData.baseUrl.trim() && (isEdit || apiKey.trim());

  return (
    <Modal isOpen={isOpen} title={isEdit ? `Edit ${config.errorLabel}` : config.title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Input
          label="Name"
          value={formData.name}
          onChange={(e) => {
            const name = e.target.value;
            setFormData((prev) => ({
              ...prev,
              name,
              ...(prefixTouched ? {} : { prefix: suggestPrefix(name) }),
            }));
          }}
          placeholder={config.namePlaceholder}
          hint="Required. A friendly label for this node."
        />
        <Input
          label="Prefix"
          value={formData.prefix}
          onChange={(e) => {
            setPrefixTouched(true);
            setFormData({ ...formData, prefix: e.target.value });
          }}
          placeholder={config.prefixPlaceholder}
          hint="Required. Used as the provider prefix for model IDs."
        />
        {nodeType === "openai-compatible" && (
          <Select
            label="API Type"
            options={API_TYPE_OPTIONS}
            value={formData.apiType}
            onChange={(e) => setFormData({ ...formData, apiType: e.target.value })}
          />
        )}
        <Input
          label="Base URL"
          value={formData.baseUrl}
          onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
          placeholder={config.defaultBaseUrl}
          hint={config.baseUrlHint}
        />
        <Input
          label="Model ID"
          value={formData.modelId}
          onChange={(e) => setFormData({ ...formData, modelId: e.target.value })}
          placeholder={config.modelIdPlaceholder}
          hint="Saved on the provider, prefills the default model when adding an account, and is what a chat test uses."
        />

        <details className="rounded-xl border border-border bg-surface-2/40 p-3">
          <summary className="cursor-pointer text-sm font-medium text-text-main">Advanced test settings</summary>
          <div className="mt-3 flex flex-col gap-3">
            <Select
              label="Test mode"
              options={TEST_MODE_OPTIONS}
              value={formData.testMode}
              onChange={(e) => setFormData({ ...formData, testMode: e.target.value })}
            />
            <Input
              label="Models path (optional)"
              value={formData.modelsPath}
              onChange={(e) => setFormData({ ...formData, modelsPath: e.target.value })}
              placeholder="/api/v1/models"
              hint="Use when the model list is not next to the chat endpoint, e.g. chat at /v1/chat/completions but models at /api/v1/models. Relative paths resolve against the host of the base URL."
            />
            <Input
              label="Test model (optional)"
              value={formData.testModel}
              onChange={(e) => setFormData({ ...formData, testModel: e.target.value })}
              placeholder="defaults to the Model ID above"
              hint="Only used by the chat test. Some providers answer a public model list without checking the key, so a chat test is the only one that proves the key."
            />
          </div>
        </details>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <Input
            label={isEdit ? "API Key (optional)" : "API Key"}
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="flex-1"
            hint={
              isEdit
                ? "Leave empty to check with the key already stored on this provider."
                : "Saved as the first account (named \"default\") when you create the provider."
            }
          />
          {/* The hint under the input makes it taller than the control; offsetting by the label row
              keeps the button level with the field instead of sinking to the hint line. */}
          <div className="sm:pt-[29px]">
            <Button onClick={handleValidate} disabled={!canCheck} variant="secondary" className="sm:w-auto">
              {validating ? "Checking..." : "Check"}
            </Button>
          </div>
        </div>
        {renderValidationResult()}
        {error && <span className="text-sm text-red-500">{error}</span>}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            onClick={handleSubmit}
            fullWidth
            disabled={!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim() || submitting}
          >
            {submitting ? (isEdit ? "Saving..." : "Creating...") : isEdit ? "Save" : "Create"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

CompatibleNodeModal.propTypes = {
  mode: PropTypes.oneOf(["create", "edit"]),
  variant: PropTypes.oneOf(["openai", "anthropic"]),
  isOpen: PropTypes.bool.isRequired,
  node: PropTypes.shape({
    id: PropTypes.string,
    type: PropTypes.string,
    name: PropTypes.string,
    prefix: PropTypes.string,
    apiType: PropTypes.string,
    baseUrl: PropTypes.string,
    modelId: PropTypes.string,
    modelsPath: PropTypes.string,
    testMode: PropTypes.string,
    testModel: PropTypes.string,
  }),
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

export default CompatibleNodeModal;