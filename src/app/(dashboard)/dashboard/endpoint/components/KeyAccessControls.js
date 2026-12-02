"use client";

// Per-API-key access control on the Endpoint page.
// "Restrict access" toggle per key; when on, the key may call only the listed
// combos/models, shown as removable badges. Entries are picked with the same
// shared ModelSelectModal the combo editor uses (combos first, then models).
import { useState } from "react";
import PropTypes from "prop-types";
import { Toggle, ModelSelectModal, Icon } from "@/shared/components";

// `showToggle`: the Endpoint page draws the restrict switch inside the key row's control cluster
// and renders this component with showToggle={false} for the scope strip under the row, so the row
// keeps a single control cluster while the chips span the full width.
export default function KeyAccessControls({ apiKey, onChange, onRequestRestrict, showToggle = true }) {
  const access = apiKey.access || { restricted: false, allow: [] };
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProviders, setActiveProviders] = useState([]);
  const [modelAliases, setModelAliases] = useState({});

  const openPicker = async () => {
    setPickerOpen(true);
    // Same sources the combo editor feeds the picker with.
    try {
      const [providersRes, aliasRes] = await Promise.all([fetch("/api/providers"), fetch("/api/models/alias")]);
      if (providersRes.ok) setActiveProviders((await providersRes.json()).connections || []);
      if (aliasRes.ok) setModelAliases((await aliasRes.json()).aliases || {});
    } catch (error) {
      console.log("Error loading picker data:", error);
    }
  };

  const setAllow = (allow) => onChange({ restricted: true, allow });
  const add = (model) => {
    const value = model?.value;
    if (value && !access.allow.some((e) => e.toLowerCase() === value.toLowerCase())) setAllow([...access.allow, value]);
  };
  const remove = (value) => setAllow(access.allow.filter((e) => e !== value));

  return (
    <div className={showToggle ? "" : "contents"} data-testid="key-access">
      {showToggle && (
        <div className="mt-2">
          <Toggle
            size="sm"
            checked={access.restricted}
            label="Restrict access"
            onChange={(checked) => (checked ? onRequestRestrict() : onChange({ restricted: false, allow: access.allow }))}
          />
        </div>
      )}
      {access.restricted && (
        <div className={`flex flex-wrap items-center gap-2 ${showToggle ? "mt-2" : "mt-3 border-t border-border pt-2.5 sm:pl-12"}`}>
          {access.allow.length === 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-warning">
              <Icon name="alert-triangle" size={13} className="shrink-0" />
              <span>No combos or models allowed: this key can call nothing.</span>
            </span>
          )}
          {access.allow.map((entry) => (
            <span key={entry} className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-[11px] text-text-main">
              <span>{entry}</span>
              <button
                onClick={() => remove(entry)}
                className="text-text-muted transition-colors hover:text-danger"
                title={`Remove ${entry}`}
                aria-label={`Remove ${entry}`}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
          <button
            onClick={openPicker}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1 text-[11px] font-medium text-primary transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            <Icon name="plus" size={11} />
            <span>Add combo or model</span>
          </button>
        </div>
      )}
      {pickerOpen && (
        <ModelSelectModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={add}
          onDeselect={(model) => remove(access.allow.find((e) => e.toLowerCase() === String(model?.value).toLowerCase()))}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={`Allowed for "${apiKey.name}"`}
          addedModelValues={access.allow}
          closeOnSelect={false}
        />
      )}
    </div>
  );
}

KeyAccessControls.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    access: PropTypes.shape({ restricted: PropTypes.bool, allow: PropTypes.arrayOf(PropTypes.string) }),
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  onRequestRestrict: PropTypes.func,
  showToggle: PropTypes.bool,
};
