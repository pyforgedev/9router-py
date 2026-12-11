"use client";

import MaterialIcon from "@/shared/components/MaterialIcon";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { useDialogBehavior } from "./Modal";
import { GITHUB_CONFIG } from "@/shared/constants/config";

export default function ChangelogModal({ isOpen, onClose }) {
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const modalRef = useRef(null);
  useDialogBehavior({ isOpen, onClose, panelRef: modalRef });

  useEffect(() => {
    if (!isOpen || html) return;
    setLoading(true);
    setError("");
    const fetchText = (url) =>
      fetch(url).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      });

    // Changelog fork wajib tampil; catatan upstream pelengkap di bawahnya, dan
    // kegagalan mengambil upstream tidak boleh menggagalkan dialog.
    Promise.all([
      fetchText(GITHUB_CONFIG.changelogUrl),
      GITHUB_CONFIG.upstreamChangelogUrl
        ? fetchText(GITHUB_CONFIG.upstreamChangelogUrl).catch(() => "")
        : Promise.resolve(""),
      import("marked"),
    ])
      .then(([forkMd, upstreamMd, { marked }]) => {
        marked.setOptions({ gfm: true, breaks: true });
        const upstream = upstreamMd
          ? `${marked.parse(upstreamMd)}`
          : "";
        setHtml(
          marked.parse(forkMd) +
            (upstream
              ? '<hr class="changelog-sep" /><p class="changelog-upstream-title">Catatan upstream</p>' +
                upstream
              : ""),
        );
      })
      .catch((err) => setError(err.message || "Failed to load"))
      .finally(() => setLoading(false));
  }, [isOpen, html]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modalRef.current && !modalRef.current.contains(e.target)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Overlay */}
      <div
        className="absolute inset-0 lg-scrim"
        onClick={onClose}
      />

      {/* Modal content */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Change Log"
        tabIndex={-1}
        className="relative w-full lg-glass-strong rounded-[28px] lg-materialize max-w-3xl flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-3 border-b border-border">
          <h2 className="text-lg font-semibold text-text-main">Change Log</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full text-text-muted hover:bg-white/45 dark:hover:bg-white/8 transition-colors"
            aria-label="Close"
          >
            <MaterialIcon name="close" size={20} className="text-[20px]" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {loading && (
            <div className="flex items-center justify-center py-10 text-text-muted">
              <MaterialIcon name="progress_activity" size={16} className="animate-spin mr-2" />
              Loading...
            </div>
          )}
          {error && (
            <div className="text-red-500 py-4">Failed to load changelog: {error}</div>
          )}
          {!loading && !error && html && (
            <div
              className="changelog-body text-text-main"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

ChangelogModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};
