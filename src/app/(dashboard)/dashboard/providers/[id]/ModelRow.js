import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";

/**
 * One catalog model inside the provider's "Available Models" grid.
 * Left: the model id and its full routed id. Right: copy / test / disable, quiet until hover.
 */
export default function ModelRow({ model, fullModel, copied, onCopy, testStatus, isCustom, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const copyKey = `model-${model.id}`;

  const stateClass = testStatus === "ok"
    ? "border-success/40"
    : testStatus === "error"
    ? "border-danger/40"
    : "border-border";

  const icon = testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy";
  const iconColor = testStatus === "ok" ? "#16A34A" : testStatus === "error" ? "#DC2626" : undefined;

  const onRemove = isCustom ? onDeleteAlias : onDisable;

  return (
    <div className={`group flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-surface-2/30 px-3.5 py-3 transition-colors hover:border-text-muted/30 hover:bg-surface-2/60 ${stateClass}`}>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-text-muted">
          <span
            className="material-symbols-outlined text-[18px]"
            style={iconColor ? { color: iconColor } : undefined}
          >
            {icon}
          </span>
        </div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium text-text-main">{model.id}</span>
            {isTesting && (
              <span className="shrink-0 animate-pulse font-mono text-[10px] text-primary">testing...</span>
            )}
          </div>
          <code className="mt-0.5 block truncate font-mono text-[11px] text-text-muted" title={displayModel}>
            {displayModel}
          </code>
          <div className="mt-1 flex min-w-0 items-center gap-1.5">
            {model.name && (
              <span className="truncate text-[10px] italic text-text-subtle">{model.name}</span>
            )}
            <CapacityBadges caps={caps} colorOverride="text-text-subtle" size={12} />
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-65 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        {onTest && (
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            title={isTesting ? "Testing..." : "Test model"}
            aria-label={`Test ${model.id}`}
            className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-3 hover:text-primary disabled:opacity-60"
          >
            <span
              className="material-symbols-outlined text-[16px]"
              style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}
            >
              {isTesting ? "progress_activity" : "science"}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopy(displayModel, copyKey)}
          title={copied === copyKey ? "Copied!" : "Copy model ID"}
          aria-label={`Copy ${displayModel}`}
          className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-3 hover:text-primary"
        >
          <span className="material-symbols-outlined text-[16px]">
            {copied === copyKey ? "check" : "content_copy"}
          </span>
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            title={isCustom ? "Remove custom model" : "Disable this model"}
            aria-label={isCustom ? `Remove ${model.id}` : `Disable ${model.id}`}
            className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <span className="material-symbols-outlined text-[16px]">
              {isCustom ? "delete" : "do_not_disturb_on"}
            </span>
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
