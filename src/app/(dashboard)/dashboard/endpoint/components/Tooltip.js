"use client";

import MaterialIcon from "@/shared/components/MaterialIcon";

/** Inline tooltip, Claude Code CLI style */
export default function Tooltip({ text }) {
  return (
    <span tabIndex={0} role="img" aria-label={text} className="relative group inline-flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
      <MaterialIcon name="help" size={14} className="text-[14px] text-text-muted cursor-help" aria-hidden="true" />
      <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 z-50 w-64 rounded bg-gray-900 dark:bg-gray-800 text-white text-xs px-2.5 py-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shadow-lg">
        {text}
      </span>
    </span>
  );
}
