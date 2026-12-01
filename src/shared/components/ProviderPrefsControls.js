"use client";

import PropTypes from "prop-types";
import { useProviderPrefsStore } from "@/store/providerPrefsStore";

/**
 * Pin / hide controls for a provider card.
 *
 * Both buttons always render together — never one alone — so the pair reads as
 * one quiet affordance: low opacity at rest, full on card hover, and the button
 * that carries a state (pinned, hidden) keeps its colour either way. No frame:
 * the card is the only box.
 *
 * Rendered inside the card's <Link>, so every click stops the navigation.
 */

// Ikon inline dengan geometri lucide (pin, eye, eye-off) supaya bentuknya sama
// dengan referensi tanpa menambah dependensi.
export function PinIcon({ filled, size = 14 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

function EyeIcon({ off }) {
  return off ? (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function ProviderPrefsControls({ providerId, className = "" }) {
  const pinned = useProviderPrefsStore((s) => s.pinned);
  const hidden = useProviderPrefsStore((s) => s.hidden);
  const togglePin = useProviderPrefsStore((s) => s.togglePin);
  const toggleHide = useProviderPrefsStore((s) => s.toggleHide);

  const isPinned = pinned.includes(providerId);
  const isHidden = hidden.includes(providerId);

  const run = (event, fn) => {
    event.preventDefault();
    event.stopPropagation();
    fn(providerId);
  };

  const buttonClass =
    "flex size-6 items-center justify-center rounded-md transition-colors";

  return (
    <div
      className={`flex shrink-0 items-center gap-0.5 ${
        isPinned || isHidden
          ? "opacity-100"
          : "opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
      } ${className}`}
    >
      <button
        type="button"
        onClick={(event) => run(event, togglePin)}
        title={isPinned ? "Unpin provider" : "Pin provider to the top"}
        aria-label={isPinned ? "Unpin provider" : "Pin provider"}
        aria-pressed={isPinned}
        className={`${buttonClass} ${
          isPinned
            ? "text-primary"
            : "text-text-muted hover:bg-black/5 hover:text-text-main dark:hover:bg-white/10"
        }`}
      >
        <PinIcon filled={isPinned} />
      </button>
      <button
        type="button"
        onClick={(event) => run(event, toggleHide)}
        title={isHidden ? "Show provider" : "Hide provider"}
        aria-label={isHidden ? "Show provider" : "Hide provider"}
        aria-pressed={isHidden}
        className={`${buttonClass} ${
          isHidden
            ? "text-amber-500"
            : "text-text-muted hover:bg-black/5 hover:text-text-main dark:hover:bg-white/10"
        }`}
      >
        <EyeIcon off={!isHidden} />
      </button>
    </div>
  );
}

ProviderPrefsControls.propTypes = {
  providerId: PropTypes.string.isRequired,
  className: PropTypes.string,
};