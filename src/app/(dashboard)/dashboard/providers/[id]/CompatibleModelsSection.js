"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Icon } from "@/shared/components";
import ModelRow from "./ModelRow";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
export default function CompatibleModelsSection({ providerStorageAlias, providerDisplayAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onAddCustomModel, onDeleteCustomModel, connections, isAnthropic, searchQuery = "" }) {
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingModelId, setTestingModelId] = useState(null);
  const [modelTestResults, setModelTestResults] = useState({});

  const handleTestModel = async (modelId) => {
    if (testingModelId) return;
    setTestingModelId(modelId);
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerStorageAlias}/${modelId}` }),
      });
      const data = await res.json();
      setModelTestResults((prev) => ({ ...prev, [modelId]: data.ok ? "ok" : "error" }));
    } catch {
      setModelTestResults((prev) => ({ ...prev, [modelId]: "error" }));
    } finally {
      setTestingModelId(null);
    }
  };

  const allModels = getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias: providerStorageAlias,
    type: "llm",
  });

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();
    if (allModels.some((model) => model.id === modelId)) {
      alert("Model already exists for this provider.");
      return;
    }

    setAdding(true);
    try {
      await onAddCustomModel(modelId);
      setNewModel("");
    } catch (error) {
      console.log("Error adding model:", error);
    } finally {
      setAdding(false);
    }
  };

  const handleImport = async () => {
    if (importing) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) return;

    setImporting(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to import models");
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        alert("No models returned from /models.");
        return;
      }
      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name || model.model;
        if (!modelId) continue;
        if (allModels.some((entry) => entry.id === modelId)) continue;
        await onAddCustomModel(modelId);
        importedCount += 1;
      }
      if (importedCount === 0) {
        alert("No new models were added.");
      }
    } catch (error) {
      console.log("Error importing models:", error);
    } finally {
      setImporting(false);
    }
  };

  const canImport = connections.some((conn) => conn.isActive !== false);
  const query = searchQuery.trim().toLowerCase();
  const visibleModels = query
    ? allModels.filter((model) => `${model.id} ${model.alias || ""}`.toLowerCase().includes(query))
    : allModels;

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAdd();
        }}
        className="flex flex-col items-stretch gap-2 rounded-xl border border-border bg-surface-2/40 p-3 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <input
            id="new-compatible-model-input"
            type="text"
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            placeholder={isAnthropic ? "claude-3-opus-20240229" : "gpt-4o"}
            aria-label="Model ID"
            className="h-7 w-full rounded-lg border border-border bg-bg px-3 font-mono text-xs text-text-main transition-colors placeholder:font-sans placeholder:text-text-subtle focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="submit"
            disabled={!newModel.trim() || adding}
            className="h-7 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
          >
            {adding ? "Adding..." : "Add to Active"}
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={!canImport || importing}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 disabled:opacity-50"
            title={canImport ? "Import every model from the provider's /models endpoint" : "Add a connection to enable importing models"}
          >
            <Icon name="download" size={14} />
            {importing ? "Importing..." : "Import"}
          </button>
        </div>
      </form>

      {allModels.length > 0 && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {visibleModels.map(({ id, alias, source }) => (
            <ModelRow
              key={`${source}-${providerStorageAlias}/${id}`}
              model={{ id }}
              fullModel={`${providerDisplayAlias}/${id}`}
              copied={copied}
              onCopy={onCopy}
              testStatus={modelTestResults[id]}
              isCustom
              onDeleteAlias={() => source === "custom" ? onDeleteCustomModel(id) : onDeleteAlias(alias)}
              onTest={connections.length > 0 ? () => handleTestModel(id) : undefined}
              isTesting={testingModelId === id}
            />
          ))}
        </div>
      )}
      {allModels.length > 0 && visibleModels.length === 0 && (
        <p className="rounded-xl border border-dashed border-border bg-surface-2/30 px-3 py-6 text-center text-xs text-text-muted">
          No models match your filter.
        </p>
      )}
    </div>
  );
}

CompatibleModelsSection.propTypes = {
  searchQuery: PropTypes.string,
  providerStorageAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
  connections: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
  isAnthropic: PropTypes.bool,
};
