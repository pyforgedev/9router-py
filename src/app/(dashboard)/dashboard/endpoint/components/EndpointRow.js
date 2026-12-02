"use client";

import { Icon } from "@/shared/components";

/** One endpoint URL line: fixed-width label pill, selectable mono URL, quiet copy action. */
export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  const isChannel = badge === "CF" || badge === "TS";
  return (
    <div className="inner-row flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${
            isChannel ? "bg-primary/10 text-primary" : "bg-surface-2 text-text-muted"
          }`}
        >
          {label}
        </span>
        <code className="truncate select-all font-mono text-xs text-text-main sm:text-sm">{url}</code>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onCopy(url, copyId)}
          title="Copy endpoint URL"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text-main transition-colors hover:border-border-strong hover:bg-surface-2"
        >
          <Icon name={copied === copyId ? "check" : "copy"} size={13} className="text-text-muted" />
          <span>Copy</span>
        </button>
        {actions}
      </div>
    </div>
  );
}
