/**
 * Provider UI prefs store — pinned / hidden provider cards.
 *
 * Persisted server-side (GET/PUT /api/providers/prefs, stored in the settings
 * blob) so the state survives a refresh, a restart and a data-dir restore.
 * Zustand so every card can read and toggle it without prop drilling.
 */

import { create } from "zustand";

async function persist(next) {
  try {
    await fetch("/api/providers/prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: next.pinned, hidden: next.hidden }),
    });
  } catch {
    // Keep the optimistic state; the next load reconciles with the server.
  }
}

export const useProviderPrefsStore = create((set, get) => ({
  pinned: [],
  hidden: [],
  showHidden: false,
  loaded: false,

  load: async () => {
    if (get().loaded) return;
    try {
      const res = await fetch("/api/providers/prefs");
      if (!res.ok) return;
      const data = await res.json();
      set({
        pinned: Array.isArray(data.pinned) ? data.pinned : [],
        hidden: Array.isArray(data.hidden) ? data.hidden : [],
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  setShowHidden: (value) => set({ showHidden: !!value }),

  togglePin: (providerId) => {
    const { pinned, hidden } = get();
    const next = {
      pinned: pinned.includes(providerId)
        ? pinned.filter((id) => id !== providerId)
        : [...pinned, providerId],
      // A hidden card cannot also be pinned.
      hidden: hidden.filter((id) => id !== providerId),
    };
    set(next);
    persist(next);
  },

  toggleHide: (providerId) => {
    const { pinned, hidden } = get();
    const next = {
      hidden: hidden.includes(providerId)
        ? hidden.filter((id) => id !== providerId)
        : [...hidden, providerId],
      pinned: pinned.filter((id) => id !== providerId),
    };
    set(next);
    persist(next);
  },
}));
