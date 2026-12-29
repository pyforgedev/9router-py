"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import Icon from "../Icon";
import Sidebar from "../Sidebar";
import Header from "../Header";
import BrandRuntime from "../BrandRuntime";

function getToastStyle(type) {
  if (type === "success") return { dot: "bg-success" };
  if (type === "error") return { dot: "bg-danger" };
  if (type === "warning") return { dot: "bg-warning" };
  return { dot: "bg-primary" };
}

export default function DashboardLayout({ children, initialBrand = null }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  // Next resets window scroll on navigation, but the dashboard scrolls inside
  // `.lg-scroll-region`: without this, a page left scrolled to its bottom opens
  // the next page already scrolled by that offset (top of the page cut off).
  const scrollRegionRef = useRef(null);
  useEffect(() => {
    if (scrollRegionRef.current) scrollRegionRef.current.scrollTop = 0;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const resetOuterScroll = () => {
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    };
    window.addEventListener("focusout", resetOuterScroll);
    window.visualViewport?.addEventListener("resize", resetOuterScroll);
    return () => {
      window.removeEventListener("focusout", resetOuterScroll);
      window.visualViewport?.removeEventListener("resize", resetOuterScroll);
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    document.documentElement.classList.add("lg-sidebar-open");
    const handleEscape = (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.documentElement.classList.remove("lg-sidebar-open");
      document.removeEventListener("keydown", handleEscape);
    };
  }, [sidebarOpen]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg lg-stage lg-app-shell">
      <BrandRuntime initial={initialBrand} />
      {/* Toasts: bottom-right stack, one accent dot per message, matching the reference. The
          ambient blob layer that used to sit here is gone (see globals.css): the static stage
          gradients carry the room light without a permanently composited blur surface. */}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[min(92vw,360px)] flex-col items-stretch gap-2">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              role="status"
              className="toast-in pointer-events-auto flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-text-main shadow-lg"
            >
              <span className={`size-1.5 shrink-0 rounded-full ${style.dot}`} />
              <div className="min-w-0 flex-1">
                {n.title ? <p className="mb-0.5 text-xs font-semibold">{n.title}</p> : null}
                <p className="break-words text-xs font-medium">{n.message}</p>
              </div>
              {n.dismissible ? (
                <button
                  type="button"
                  onClick={() => removeNotification(n.id)}
                  className="rounded p-0.5 text-text-subtle transition-colors hover:text-text-main"
                  aria-label="Dismiss notification"
                >
                  <Icon name="x" size={13} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 lg-scrim lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - Desktop */}
      <div className="hidden lg:flex p-3 pr-0">
        <Sidebar initialBrand={initialBrand} />
      </div>

      {/* Sidebar - Mobile */}
      <div
        className={`fixed inset-y-0 left-0 z-50 p-3 lg-mobile-sidebar transform lg:hidden transition-transform duration-500 [transition-timing-function:var(--lg-ease-spring)] ${
          sidebarOpen ? "translate-x-0" : "-translate-x-[110%]"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} initialBrand={initialBrand} />
      </div>

      {/* Main content */}
      <main className="flex flex-col flex-1 h-full min-w-0 relative transition-colors duration-300 isolate p-3">
        {/* Faint grid background */}
        <div className="landing-grid absolute inset-0 pointer-events-none -z-10" aria-hidden="true" />
        <Header key={pathname} onMenuClick={() => setSidebarOpen(true)} />
        <div ref={scrollRegionRef} className={`lg-scroll-region flex-1 overflow-y-auto custom-scrollbar ${pathname === "/dashboard/basic-chat" ? "" : "px-2 pb-8 pt-4 lg:px-4 lg:pt-5"} ${pathname === "/dashboard/basic-chat" ? "flex flex-col overflow-hidden" : ""}`}>
          <div className={`${pathname === "/dashboard/basic-chat" ? "flex-1 w-full h-full flex flex-col" : "max-w-7xl mx-auto"}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
