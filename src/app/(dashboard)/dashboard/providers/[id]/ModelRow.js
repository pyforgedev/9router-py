import { useState, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { CapacityBadges, Icon } from "@/shared/components";

export default function ModelRow({ model, fullModel, copied, onCopy, testStatus, isCustom, onDeleteAlias, onTest, isTesting, onDisable, caps, limits, thinkingSuffix }) {
  const [hovered, setHovered] = useState(false);
  const [position, setPosition] = useState(null);
  const anchorRef = useRef(null);
  const tooltipRef = useRef(null);
  const open = hovered;
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const tip = tooltipRef.current?.getBoundingClientRect();
      if (!anchor || !tip) return;
      const margin = 8;
      const left = Math.max(margin, Math.min(anchor.right - tip.width, window.innerWidth - tip.width - margin));
      const top = anchor.top >= tip.height + margin * 2 ? anchor.top - tip.height - margin : Math.min(anchor.bottom + margin, window.innerHeight - tip.height - margin);
      setPosition({ left, top: Math.max(margin, top) });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open]);
  const context = model.contextLength ?? limits?.contextWindow;
  const output = model.maxOutputTokens ?? limits?.maxOutput;
  const formatTokens = (value) => Number.isFinite(value) && value > 0 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value) : "—";
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const copyKey = `model-${model.id}`;
  const variant = model.id.match(/\[([^\]]+)\]$/)?.[1];
  const displayName = (model.name || model.id).replace(/\s*\(extended context\)$/i, "").replace(/\[[^\]]+\]$/, "");
  const stateClass = testStatus === "ok" ? "border-success/35" : testStatus === "error" ? "border-danger/35" : "border-border";
  const onRemove = isCustom ? onDeleteAlias : onDisable;
  const ghostAction = "rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main";
  const limitLabel = `Context: ${context > 0 ? context.toLocaleString("en") : "unknown"} tokens; Max output: ${output > 0 ? output.toLocaleString("en") : "unknown"} tokens`;

  return (
    <div className={`group flex min-w-0 items-center gap-[11px] rounded-xl border bg-surface-2/40 px-[13px] py-[11px] transition-colors hover:border-text-muted/25 hover:bg-surface-2/70 ${stateClass}`}>
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-text-muted">
        {testStatus === "ok" ? <Icon name="check-circle" size={17} className="text-success" /> : testStatus === "error" ? <Icon name="x" size={17} className="text-danger" /> : <Icon name="package" size={17} />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-text-main" title={displayName}>{displayName}</span>
            {variant && <span className="shrink-0 rounded border border-primary/25 bg-primary/10 px-1.5 font-mono text-[10px] font-semibold uppercase text-primary">{variant}</span>}
            {isTesting && <span className="shrink-0 font-mono text-[10px] text-primary">testing...</span>}
          </div>
          <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100">
            {onTest && <button type="button" onClick={onTest} disabled={isTesting} title={isTesting ? "Testing..." : "Test model"} aria-label={`Test ${model.id}`} className={`${ghostAction} disabled:opacity-60`}><Icon name={isTesting ? "loader-2" : "zap"} size={15} className={isTesting ? "animate-spin" : ""} /></button>}
            <button type="button" onClick={() => onCopy(displayModel, copyKey)} title={copied === copyKey ? "Copied!" : "Copy model ID"} aria-label={`Copy ${displayModel}`} className={ghostAction}><Icon name={copied === copyKey ? "check" : "copy"} size={15} /></button>
            {onRemove && <button type="button" onClick={onRemove} title={isCustom ? "Remove custom model" : "Disable this model"} aria-label={isCustom ? `Remove ${model.id}` : `Disable ${model.id}`} className={`${ghostAction} hover:bg-danger/10 hover:text-danger`}><Icon name={isCustom ? "trash-2" : "minus-circle"} size={15} /></button>}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <button type="button" onClick={() => onCopy(displayModel, copyKey)} title={`Copy ${displayModel}`} className="min-w-0 flex-1 truncate text-left font-mono text-[11px] text-text-muted hover:text-text-main">{displayModel}</button>
          <div className="flex shrink-0 items-center gap-2">
            <span ref={anchorRef} aria-label={limitLabel} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} className="inline-flex cursor-help items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] tabular-nums">
              <span className="text-sky-700 dark:text-sky-300">{formatTokens(context)}</span><span className="text-text-muted">/</span><span className="text-orange-700 dark:text-orange-300">{formatTokens(output)}</span>
            </span>
            {open && createPortal(<span ref={tooltipRef} aria-hidden="true" style={{ position: "fixed", left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? "visible" : "hidden" }} className="pointer-events-none z-[100] w-44 max-w-[calc(100vw-16px)] rounded-lg border border-border bg-surface p-2.5 font-sans text-[11px] text-text-muted shadow-xl">
              <span className="flex justify-between gap-3"><span>Context</span><span className="font-mono font-semibold text-text-main">{context > 0 ? context.toLocaleString("en") : "—"}</span></span>
              <span className="mt-1 flex justify-between gap-3"><span>Max Output</span><span className="font-mono font-semibold text-text-main">{output > 0 ? output.toLocaleString("en") : "—"}</span></span>
            </span>, document.body)}
            <CapacityBadges caps={caps} size={12} compactTiles />
          </div>
        </div>
      </div>
    </div>
  );
}

ModelRow.propTypes = {
  model: PropTypes.shape({ id: PropTypes.string.isRequired, name: PropTypes.string }).isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isCustom: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  limits: PropTypes.object,
  thinkingSuffix: PropTypes.string,
};
