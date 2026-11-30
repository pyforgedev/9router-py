"use client";

import PropTypes from "prop-types";
import { useProviderPrefsStore } from "@/store/providerPrefsStore";

/**
 * Pin / hide controls for a provider card. Rendered inside the card's <Link>,
 * so every click stops propagation before it reaches the navigation.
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

  return (
    <div className={`flex shrink-0 items-center gap-0.5 ${className}`}>
      <button
        type="button"
        onClick={(event) => run(event, togglePin)}
        title={isPinned ? "Unpin provider" : "Pin provider to the top"}
        aria-label={isPinned ? "Unpin provider" : "Pin provider"}
        aria-pressed={isPinned}
        className={`flex size-6 items-center justify-center rounded-md transition-colors ${
          isPinned
            ? "text-primary"
            : "text-text-muted opacity-0 hover:text-text-main group-hover:opacity-100 focus-visible:opacity-100"
        }`}
      >
        <span
          className="material-symbols-outlined text-[15px]"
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
        className={`flex size-6 items-center justify-center rounded-md transition-colors ${
          isHidden
            ? "text-amber-500"
            : "text-text-muted opacity-0 hover:text-text-main group-hover:opacity-100 focus-visible:opacity-100"
        }`}
      >
        <span className="material-symbols-outlined text-[15px]">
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
