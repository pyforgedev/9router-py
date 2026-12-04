"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import ModelRow from "./ModelRow";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
import { useModelCaps } from "@/shared/hooks/useModelCaps";

/**
 * Compatible-node model list. Adding and importing live on the card header (the built-in
 * AddCustomModelModal and the /models import), so this section is only the tiles.
 */
export default function CompatibleModelsSection({ providerStorageAlias, providerDisplayAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onDeleteCustomModel, connections }) {
  const [testingModelId, setTestingModelId] = useState(null);
  const [modelTestResults, setModelTestResults] = useState({});
  const { getCaps } = useModelCaps();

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

  if (allModels.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-surface-2/30 px-3 py-6 text-center text-xs text-text-muted">
        No models yet. Use Add Model to register one, or Import to pull the node&apos;s /models list.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
      {allModels.map((row) => (
        <ModelRow
          key={`${row.source}-${providerStorageAlias}/${row.id}`}
          model={{ id: row.id, name: row.name }}
          fullModel={`${providerDisplayAlias}/${row.id}`}
          caps={row.caps || getCaps(`${providerStorageAlias}/${row.id}`)}
          copied={copied}
          onCopy={onCopy}
          testStatus={modelTestResults[row.id]}
          isCustom
          onDeleteAlias={() => row.source === "custom" ? onDeleteCustomModel(row.id) : onDeleteAlias(row.alias)}
          onTest={connections.length > 0 ? () => handleTestModel(row.id) : undefined}
          isTesting={testingModelId === row.id}
        />
      ))}
    </div>
  );
}

CompatibleModelsSection.propTypes = {
  providerStorageAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
  connections: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
};