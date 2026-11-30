"use client";

import { useEffect } from "react";
import { useBrandStore } from "@/store/brandStore";
import { APP_CONFIG } from "@/shared/constants/config";

/**
 * Menerapkan brand kustom (nama, favicon) di sisi klien.
 *
 * Nama aplikasi hanya menggantikan nama bawaan di dalam judul yang sedang
 * dipasang Next, sehingga judul per-halaman ("Providers") tidak tertimpa.
 * Me-render null: komponen ini murni efek samping.
 */
export default function BrandRuntime() {
  const { name, faviconUrl, loaded, load } = useBrandStore();

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loaded || typeof document === "undefined") return;

    if (name && name !== APP_CONFIG.name && document.title.includes(APP_CONFIG.name)) {
      document.title = document.title.split(APP_CONFIG.name).join(name);
    }

    if (faviconUrl) {
      let link = document.head.querySelector('link[rel="icon"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.setAttribute("href", faviconUrl);
    }
  }, [loaded, name, faviconUrl]);

  return null;
}