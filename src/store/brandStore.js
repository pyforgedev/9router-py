/**
 * Brand store — nama aplikasi, logo sidebar dan favicon.
 *
 * Disimpan di blob settings (GET/PATCH /api/settings) supaya ikut data dir dan
 * bertahan setelah restart. Nilai kosong berarti "pakai bawaan" (APP_CONFIG).
 */

import { create } from "zustand";
import { APP_CONFIG } from "@/shared/constants/config";

export const useBrandStore = create((set, get) => ({
  name: APP_CONFIG.name,
  logoUrl: "",
  faviconUrl: "",
  loaded: false,

  load: async (force = false) => {
    if (get().loaded && !force) return;
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) {
        set({ loaded: true });
        return;
      }
      const data = await res.json();
      set({
        name: String(data.appName || "").trim() || APP_CONFIG.name,
        logoUrl: String(data.logoUrl || "").trim(),
        faviconUrl: String(data.faviconUrl || "").trim(),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },
}));