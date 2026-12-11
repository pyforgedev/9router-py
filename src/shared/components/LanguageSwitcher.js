"use client";

import MaterialIcon from "@/shared/components/MaterialIcon";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LOCALES } from "@/i18n/config";
import { getPreferredLocale, savePreferredLocale } from "@/i18n/preference";
import { reloadTranslations } from "@/i18n/runtime";
import LocaleFlag from "./LocaleFlag";
import { useDialogBehavior } from "./Modal";

// Locale display names and flags - will be translated by runtime i18n
const getLocaleInfo = (locale) => {
  const locales = {
    "en": { name: "English" },
    "vi": { name: "Tiếng Việt" },
    "zh-CN": { name: "简体中文" },
    "zh-TW": { name: "繁體中文" },
    "ja": { name: "日本語" },
    "pt-BR": { name: "Português (Brasil)" },
    "pt-PT": { name: "Português (Portugal)" },
    "ko": { name: "한국어" },
    "es": { name: "Español" },
    "de": { name: "Deutsch" },
    "fr": { name: "Français" },
    "he": { name: "עברית" },
    "ar": { name: "العربية" },
    "ru": { name: "Русский" },
    "pl": { name: "Polski" },
    "cs": { name: "Čeština" },
    "nl": { name: "Nederlands" },
    "tr": { name: "Türkçe" },
    "uk": { name: "Українська" },
    "tl": { name: "Tagalog" },
    "id": { name: "Indonesia" },
    "th": { name: "ไทย" },
    "km": { name: "ខ្មែរ" },
    "hi": { name: "हिन्दी" },
    "bn": { name: "বাংলা" },
    "ur": { name: "اردو" },
    "ro": { name: "Română" },
    "sv": { name: "Svenska" },
    "it": { name: "Italiano" },
    "el": { name: "Ελληνικά" },
    "hu": { name: "Magyar" },
    "fi": { name: "Suomi" },
    "da": { name: "Dansk" },
    "no": { name: "Norsk" },
    "fa": { name: "فارسی" }
  };
  return locales[locale] || { name: locale };
};

export default function LanguageSwitcher({ className = "", isOpen: controlledOpen, onClose, hideTrigger = false }) {
  const [locale, setLocale] = useState("en");
  const [isPending, setIsPending] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const modalRef = useRef(null);

  const isControlled = typeof controlledOpen === "boolean";
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setIsOpen = (value, nextLocale = locale) => {
    if (isControlled) {
      if (!value && onClose) onClose(nextLocale);
    } else {
      setInternalOpen(value);
    }
  };

  useDialogBehavior({ isOpen, onClose: () => setIsOpen(false), panelRef: modalRef });

  useEffect(() => {
    setLocale(getPreferredLocale());
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Close modal when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (modalRef.current && !modalRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  const handleSetLocale = async (nextLocale) => {
    if (nextLocale === locale || isPending) return;

    setIsPending(true);
    try {
      await savePreferredLocale(nextLocale);
      
      // Reload translations without full page reload
      await reloadTranslations();
      setLocale(nextLocale);
      setIsOpen(false, nextLocale);
    } catch (err) {
      console.error("Failed to set locale:", err);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className={className}>
      {/* Trigger button */}
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          disabled={isPending}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-text-muted hover:text-text-main hover:bg-surface/60 transition-colors"
          title="Language"
          aria-label="Change language"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          data-i18n-skip="true"
        >
          <MaterialIcon name="language" size={20} className="text-[20px]" />
          <span className="text-sm font-medium">{getLocaleInfo(locale).name}</span>
          <LocaleFlag locale={locale} size={20} />
        </button>
      )}

      {/* Portal modal - renders at document.body to avoid parent layout constraints */}
      {isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-i18n-skip="true">
          {/* Overlay */}
          <div
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={() => setIsOpen(false)}
          />

          {/* Modal content */}
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label="Select Language"
            tabIndex={-1}
            className="relative w-full bg-surface border border-black/10 dark:border-white/10 rounded-xl shadow-2xl animate-in fade-in zoom-in-95 duration-200 max-w-2xl flex flex-col max-h-[80vh]"
          >
            {/* Modal header */}
            <div className="flex items-center justify-between p-3 border-b border-black/5 dark:border-white/5">
              <h2 className="text-lg font-semibold text-text-main">Select Language</h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                aria-label="Close"
              >
                <MaterialIcon name="close" size={20} className="text-[20px]" />
              </button>
            </div>

            {/* Modal body - fixed grid columns, equal sizing */}
            <div className="p-6 overflow-y-auto flex-1">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2">
                {LOCALES.map((item) => {
                  const active = locale === item;
                  const info = getLocaleInfo(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSetLocale(item)}
                      disabled={isPending}
                      className={`flex flex-col items-center justify-start gap-1 px-2 py-3 rounded-lg text-xs font-medium transition-colors w-full ${
                        active
                          ? "bg-primary/15 text-primary ring-2 ring-primary"
                          : "text-text-main hover:bg-black/5 dark:hover:bg-white/5"
                      } ${isPending ? "opacity-70 cursor-wait" : ""}`}
                      title={info.name}
                    >
                      <LocaleFlag locale={item} size={24} />
                      {/* Fixed 2-line height so all cards are uniform */}
                      <span className="text-center leading-tight line-clamp-2 h-8 flex items-center">{info.name}</span>
                      {active && (
                        <MaterialIcon name="check" size={16} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
