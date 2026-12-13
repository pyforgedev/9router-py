"use client";

import MaterialIcon from "@/shared/components/MaterialIcon";
import { useState } from "react";
import NineRemotePromoModal from "./NineRemotePromoModal";

export default function NineRemoteButton() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all text-text-muted hover:text-text-main hover:bg-white/45 dark:hover:bg-white/8"
        title="9Remote"
      >
        <MaterialIcon name="computer" size={18} className="text-[18px]" />
        <span className="text-xs font-medium">Remote</span>
      </button>

      <NineRemotePromoModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
