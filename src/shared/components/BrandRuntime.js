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

// Next merender dua <link rel="icon"> (favicon.ico + favicon.svg) dari metadata.
// Browser memakai ikon terakhir yang berhasil dimuat, jadi satu link saja tidak
// cukup: semua link harus ditimpa dan satu link tambahan dipasang paling akhir.
const ICON_QUERY =
  'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]';

const ICON_TYPES = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  gif: "image/gif",
};

function iconType(url) {
  const ext = String(url).split("?")[0].split("#")[0].split(".").pop().toLowerCase();
  return ICON_TYPES[ext] || "";
}

function applyFavicon(url) {
  if (typeof document === "undefined") return;
  const links = [...document.head.querySelectorAll(ICON_QUERY)];

  if (!url) {
    // Kembali ke bawaan: buang link tambahan, pulihkan href asli setiap link.
    document.getElementById("brand-favicon")?.remove();
    links.forEach((link) => {
      const original = link.dataset.brandOriginal;
      if (original === undefined) return;
      if (original) link.setAttribute("href", original);
      else link.removeAttribute("href");
      const originalType = link.dataset.brandType;
      if (originalType) link.setAttribute("type", originalType);
      else link.removeAttribute("type");
      link.removeAttribute("data-brand-original");
      link.removeAttribute("data-brand-type");
    });
    return;
  }

  const type = iconType(url);
  links.forEach((link) => {
    if (link.dataset.brandOriginal === undefined) {
      link.dataset.brandOriginal = link.getAttribute("href") || "";
      link.dataset.brandType = link.getAttribute("type") || "";
    }
    link.setAttribute("href", url);
    if (type) link.setAttribute("type", type);
  });

  let injected = document.getElementById("brand-favicon");
  if (!injected) {
    injected = document.createElement("link");
    injected.id = "brand-favicon";
    injected.setAttribute("rel", "icon");
    injected.dataset.brandInjected = "1";
    document.head.appendChild(injected);
  }
  injected.setAttribute("href", url);
  if (type) injected.setAttribute("type", type);
  injected.setAttribute("sizes", "any");
  // Link terakhir di <head> yang menang; pindahkan ke belakang kalau Next
  // menyisipkan ikon bawaannya setelah kita.
  if (document.head.lastElementChild !== injected) document.head.appendChild(injected);
}

export default function BrandRuntime({ initial = null }) {
  // Seed before the first paint. This component is the first child of the dashboard shell,
  // so the sidebar (which subscribes to the store) renders with the server's value instead
  // of the empty default and then swapping when the client fetch lands.
  if (initial) {
    const current = useBrandStore.getState();
    const nextName = initial.name || APP_CONFIG.name;
    if (!current.loaded || current.name !== nextName || current.logoUrl !== initial.logoUrl || current.faviconUrl !== initial.faviconUrl) {
      useBrandStore.setState({
        name: nextName,
        logoUrl: initial.logoUrl || "",
        faviconUrl: initial.faviconUrl || "",
        loaded: true,
      });
    }
  }

  const { name, faviconUrl, loaded, load } = useBrandStore();

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loaded || typeof document === "undefined") return;

    if (name && name !== APP_CONFIG.name && document.title.includes(APP_CONFIG.name)) {
      document.title = document.title.split(APP_CONFIG.name).join(name);
    }

    applyFavicon(faviconUrl);

    // Navigasi klien membuat Next menyuntik ulang link ikon bawaannya.
    const observer = new MutationObserver(() => {
      const iconLinks = [...document.head.querySelectorAll(ICON_QUERY)];
      const stale =
        iconLinks.some((link) => link.getAttribute("href") !== faviconUrl) ||
        (faviconUrl && document.head.lastElementChild?.id !== "brand-favicon");
      if (stale) applyFavicon(faviconUrl);
    });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [loaded, name, faviconUrl]);

  return null;
}