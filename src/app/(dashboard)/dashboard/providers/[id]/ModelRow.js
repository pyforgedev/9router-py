import PropTypes from "prop-types";
import { CapacityBadges, Icon } from "@/shared/components";

/**
 * One catalog model inside the provider's "Available Models" grid.
 * Reference tile: identity block on the left (name, routed id, marks), quiet actions on the right.
 */
export default function ModelRow({ model, fullModel, copied, onCopy, testStatus, isCustom, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const copyKey = `model-${model.id}`;

  const stateClass = testStatus === "ok"
    ? "border-success/35"
    : testStatus === "error"
    ? "border-danger/35"
    : "border-border";

  const onRemove = isCustom ? onDeleteAlias : onDisable;
  const ghostAction = "rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main";

  return (
    <div className={`group flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-surface-2/40 px-3.5 py-2.5 transition-colors hover:border-text-muted/25 hover:bg-surface-2/70 ${stateClass}`}>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-text-muted">
          {testStatus === "ok" ? (
            <Icon name="check-circle" size={15} className="text-success" />
          ) : testStatus === "error" ? (
            <Icon name="x" size={15} className="text-danger" />
          ) : (
            <Icon name="package" size={15} />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-text-main">{model.id}</span>
            {isTesting && (
              <span className="shrink-0 font-mono text-[10px] text-primary">testing...</span>
            )}
          </div>
          <code className="mt-0.5 block truncate font-mono text-[11px] text-text-muted" title={displayModel}>
            {displayModel}
          </code>
          {(model.name || caps) && (
            <div className="mt-1 flex min-w-0 items-center gap-1.5">
              {model.name && (
                <span className="truncate text-[11px] text-text-subtle">{model.name}</span>
              )}
              <CapacityBadges caps={caps} colorOverride="text-text-subtle" size={11} />
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100">
        {onTest && (
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            title={isTesting ? "Testing..." : "Test model"}
            aria-label={`Test ${model.id}`}
            className={`${ghostAction} disabled:opacity-60`}
          >
            <Icon name={isTesting ? "loader-2" : "zap"} size={15} className={isTesting ? "animate-spin" : ""} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopy(displayModel, copyKey)}
          title={copied === copyKey ? "Copied!" : "Copy model ID"}
          aria-label={`Copy ${displayModel}`}
          className={ghostAction}
        >
          <Icon name={copied === copyKey ? "check" : "copy"} size={15} />
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            title={isCustom ? "Remove custom model" : "Disable this model"}
            aria-label={isCustom ? `Remove ${model.id}` : `Disable ${model.id}`}
            className={`${ghostAction} hover:bg-danger/10 hover:text-danger`}
          >
            <Icon name={isCustom ? "trash-2" : "minus-circle"} size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

ModelRow.propTypes = {
  model: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
  }).isRequired,
  fullModel: PropTypes.string.isRequired,
  alias: PropTypes.string,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  thinkingSuffix: PropTypes.string,
};
