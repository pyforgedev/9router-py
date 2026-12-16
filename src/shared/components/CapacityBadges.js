"use client";

import MaterialIcon from "./MaterialIcon";
import { CAPACITY_META } from "@/shared/constants/models";
import Tooltip from "./Tooltip";

// Render small icon badges for a model's capabilities (only those set true).
// colorOverride: force a single color class for all badges (default: per-cap color).
// size: icon font-size in px (default 16).
export default function CapacityBadges({ caps, className = "", colorOverride, size = 16, compactTiles = false }) {
  if (!caps) return null;
  const active = Object.keys(CAPACITY_META).filter((k) => caps[k]);
  if (active.length === 0) return null;

  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      {active.map((k) => (
        <Tooltip key={k} flexible={compactTiles && (k === "vision" || k === "reasoning")} text={`${CAPACITY_META[k].label} — ${CAPACITY_META[k].desc}`}>
          <span className={compactTiles && (k === "vision" || k === "reasoning") ? `inline-flex size-5 items-center justify-center rounded-[5px] ${k === "vision" ? "bg-blue-500/10" : "bg-amber-500/10"}` : "inline-flex"}>
            <MaterialIcon
              name={CAPACITY_META[k].icon}
              size={size}
              className={`cursor-help leading-none ${colorOverride || CAPACITY_META[k].color}`}
            />
          </span>
        </Tooltip>
      ))}
    </span>
  );
}
