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
    "flex size-[26px] items-center justify-center rounded-[7px] transition-colors";

  return (
    <div
      className={`flex shrink-0 items-center ${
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
        <span
          className="material-symbols-outlined text-[16px]"
          style={isPinned ? { fontVariationSettings: "'FILL' 1" } : undefined}
        >
          push_pin
        </span>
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
        <span className="material-symbols-outlined text-[16px]">
          {isHidden ? "visibility" : "visibility_off"}
        </span>
      </button>
    </div>
  );
}

ProviderPrefsControls.propTypes = {
  providerId: PropTypes.string.isRequired,
  className: PropTypes.string,
};