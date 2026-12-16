"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const SHOW_DELAY_MS = 500;

export default function Tooltip({ text, children, position = "top", color, flexible = false }) {
  const anchorRef = useRef(null);
  const tooltipRef = useRef(null);
  const timerRef = useRef(null);
  const [style, setStyle] = useState(null);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const visible = !!style;
  useLayoutEffect(() => {
    if (!flexible || !visible) return;
    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const tip = tooltipRef.current && { width: tooltipRef.current.offsetWidth, height: tooltipRef.current.offsetHeight };
      if (!anchor || !tip) return;
      const margin = 8;
      const left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - tip.width / 2, document.documentElement.clientWidth - tip.width - margin));
      const top = anchor.top >= tip.height + margin * 2 ? anchor.top - tip.height - margin : Math.min(anchor.bottom + margin, window.innerHeight - tip.height - margin);
      setStyle({ position: "fixed", left, top: Math.max(margin, top) });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [flexible, visible]);

  // Render via portal + fixed positioning so overflow/scroll ancestors can't clip the bubble
  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const midX = rect.left + rect.width / 2;
    const midY = rect.top + rect.height / 2;
    let pos;
    if (position === "bottom") pos = { top: rect.bottom + 6, left: midX, transform: "translateX(-50%)" };
    else if (position === "left") pos = { right: window.innerWidth - rect.left + 6, top: midY, transform: "translateY(-50%)" };
    else if (position === "right") pos = { left: rect.right + 6, top: midY, transform: "translateY(-50%)" };
    else pos = { bottom: window.innerHeight - rect.top + 6, left: midX, transform: "translateX(-50%)" };
    setStyle({ position: "fixed", ...pos });
  };

  const scheduleShow = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(show, SHOW_DELAY_MS);
  };

  const hide = () => {
    window.clearTimeout(timerRef.current);
    setStyle(null);
  };

  return (
    <div
      ref={anchorRef}
      className="relative inline-flex"
      onMouseEnter={scheduleShow}
      onMouseLeave={hide}
      onFocus={flexible ? undefined : show}
      onBlur={flexible ? undefined : hide}
    >
      {children}
      {style && createPortal(
        <div
          ref={tooltipRef}
          role="tooltip"
          className={`pointer-events-none z-50 w-max max-w-56 rounded-[10px] border border-white/15 px-2.5 py-1.5 text-[11px] leading-snug text-white whitespace-normal backdrop-blur-xl shadow-[0_10px_30px_-10px_rgba(0,0,0,0.55)] lg-materialize ${color ? "" : "bg-neutral-900/85"}`}
          style={{ ...style, ...(color ? { backgroundColor: color } : {}) }}
        >
          {text}
        </div>,
        document.body
      )}
    </div>
  );
}
