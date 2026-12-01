/**
 * Notification Store — Zustand-based global toast notification system.
 * Centralized feedback for dashboard actions.
 */

import { create } from "zustand";

let idCounter = 0;

export const useNotificationStore = create((set, get) => ({
  notifications: [],

  addNotification: (notification) => {
    // A repeated message (copy the same id twice) refreshes the toast that is already on
    // screen instead of stacking a second copy of it.
    const existing = get().notifications.find((n) => n.message === notification.message);
    if (existing) {
      get().removeNotification(existing.id);
      const refreshed = { ...existing, createdAt: Date.now() };
      set((state) => ({ notifications: [...state.notifications, refreshed] }));
      if (refreshed.duration > 0) {
        setTimeout(() => get().removeNotification(refreshed.id), refreshed.duration);
      }
      return refreshed.id;
    }

    const id = ++idCounter;
    const entry = {
      id,
      type: notification.type || "info",
      message: notification.message,
      title: notification.title || null,
      duration: notification.duration ?? 2600,
      dismissible: notification.dismissible ?? true,
      createdAt: Date.now(),
    };

    set((s) => ({ notifications: [...s.notifications, entry] }));

    // Auto-dismiss
    if (entry.duration > 0) {
      setTimeout(() => get().removeNotification(id), entry.duration);
    }

    return id;
  },

  removeNotification: (id) => {
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) }));
  },

  clearAll: () => set({ notifications: [] }),

  success: (message, title) => get().addNotification({ type: "success", message, title }),
  error: (message, title) => get().addNotification({ type: "error", message, title, duration: 6000 }),
  warning: (message, title) => get().addNotification({ type: "warning", message, title }),
  info: (message, title) => get().addNotification({ type: "info", message, title }),
}));
