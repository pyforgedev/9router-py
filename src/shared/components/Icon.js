"use client";

import PropTypes from "prop-types";

/**
 * Lucide-geometry icons as inline SVG.
 *
 * The dashboard used Material Symbols, whose packaged stylesheet pins `font-size: 24px` and
 * ignores Tailwind size utilities, so every icon rendered at 24px regardless of its slot.
 * These are stroke icons drawn on a 24px grid: the `size` prop is the only thing that decides
 * how big they are, and they inherit `currentColor` like the reference design.
 *
 * Migration is staged: new and redesigned surfaces use this component, older pages keep
 * Material Symbols until they are touched.
 */
const PATHS = {
  "arrow-left": ["m12 19-7-7 7-7", "M19 12H5"],
  "arrow-up-right": ["M7 17 17 7", "M7 7h10v10"],
  bot: ["M12 8V4H8", "M4 8h16a0 0 0 0 1 0 0v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z", "M2 14h2", "M20 14h2", "M15 13v2", "M9 13v2"],
  ban: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "m4.9 4.9 14.2 14.2"],
  check: ["M20 6 9 17l-5-5"],
  "check-circle": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "m9 12 2 2 4-4"],
  "chevron-down": ["m6 9 6 6 6-6"],
  "chevron-right": ["m9 18 6-6-6-6"],
  "chevron-up": ["m18 15-6-6-6 6"],
  copy: ["M8 8h12v12H8z", "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"],
  download: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5", "M12 15V3"],
  "external-link": ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"],
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"],
  "eye-off": ["m3 3 18 18", "M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4", "M6.3 6.8A17 17 0 0 0 2 12s3.6 7 10 7a10.9 10.9 0 0 0 4.2-.8"],
  info: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M12 16v-4", "M12 8h.01"],
  "key-round": [
    "M2.6 17.4A2 2 0 0 0 2 18.8V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1.2a2 2 0 0 0 1.4-.6l.8-.8a6.5 6.5 0 1 0-4-4Z",
    "M16.5 7.5h.01",
  ],
  "loader-2": ["M21 12a9 9 0 1 1-6.2-8.6"],
  "minus-circle": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M8 12h8"],
  network: ["M9 2h6v6H9z", "M2 16h6v6H2z", "M16 16h6v6h-6z", "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3", "M12 12V8"],
  package: [
    "M21 8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
    "m3.3 7 8.7 5 8.7-5",
    "M12 22V12",
  ],
  pencil: ["M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5Z", "m15 5 4 4"],
  pin: ["M12 17v5", "M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1Z"],
  play: ["M6 3v18l15-9Z"],
  plus: ["M5 12h14", "M12 5v14"],
  "refresh-cw": ["M3 12a9 9 0 0 1 9-9 9.8 9.8 0 0 1 6.7 2.7L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-9 9 9.8 9.8 0 0 1-6.7-2.7L3 16", "M8 16H3v5"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.3-4.3"],
  settings: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"],
  "shield-alert": ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z", "M12 8v4", "M12 16h.01"],
  stop: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M9 9h6v6H9z"],
  "trash-2": ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", "M10 11v6", "M14 11v6"],
  "triangle-alert": ["m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z", "M12 9v4", "M12 17h.01"],
  x: ["M18 6 6 18", "m6 6 12 12"],
  zap: ["M4 14a1 1 0 0 1-.8-1.6l9.9-10.2a.5.5 0 0 1 .9.5l-1.9 6a1 1 0 0 0 1 1.3h7a1 1 0 0 1 .8 1.6l-9.9 10.2a.5.5 0 0 1-.9-.5l1.9-6a1 1 0 0 0-1-1.3Z"],
  "arrow-left-right": ["m8 3-4 4 4 4", "M4 7h16", "m16 21 4-4-4-4", "M20 17H4"],
  "badge-check": ["M3.9 8.3a2 2 0 0 1 1.1-1.1 2 2 0 0 0 1.4-1.4 2 2 0 0 1 1.1-1.1 2 2 0 0 0 2 0 2 2 0 0 1 1.1-1.1 2 2 0 0 0 2 0 2 2 0 0 1 1.1 1.1 2 2 0 0 0 1.4 1.4 2 2 0 0 1 1.1 1.1 2 2 0 0 0 0 2 2 2 0 0 1 1.1 1.1 2 2 0 0 0 0 2 2 2 0 0 1-1.1 1.1 2 2 0 0 0-1.4 1.4 2 2 0 0 1-1.1 1.1 2 2 0 0 0-2 0 2 2 0 0 1-1.1 1.1 2 2 0 0 0-2 0 2 2 0 0 1-1.1-1.1 2 2 0 0 0-1.4-1.4 2 2 0 0 1-1.1-1.1 2 2 0 0 0 0-2 2 2 0 0 1-1.1-1.1 2 2 0 0 0 0-2Z", "m9 12 2 2 4-4"],
  brain: ["M12 5a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V8a3 3 0 0 0-3-3Z", "M9 8a3 3 0 0 0-3 3v2a3 3 0 0 0 3 3", "M15 8a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3"],
  "chart-column": ["M3 3v18h18", "M8 17V9", "M13 17V5", "M18 17v-6"],
  "circle-alert": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M12 8v4", "M12 16h.01"],
  "circle-check": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "m8.5 12.5 2.5 2.5 4.5-5"],
  "circle-x": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "m15 9-6 6", "m9 9 6 6"],
  contrast: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M12 2v20"],
  "flask-conical": ["M10 2h4", "M11 2v6l-5.4 9.2A3 3 0 0 0 8 21.5h8a3 3 0 0 0 2.4-4.3L13 8V2", "M8.5 14h7"],
  gauge: ["m12 14 4-4", "M3.3 19a10 10 0 1 1 17.4 0"],
  globe: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M2 12h20", "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"],
  hexagon: ["M12 2 20.7 7v10L12 22 3.3 17V7Z"],
  image: ["M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z", "M10 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z", "m3 17 5-5 4 4 4-4 5 5"],
  keyboard: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z", "M7 9h.01", "M11 9h.01", "M15 9h.01", "M18 9h.01", "M7 13h.01", "M11 13h.01", "M15 13h.01", "M18 13h.01", "M8 16h8"],
  languages: ["m5 8 6 6", "m4 14 6-6 2-3", "M2 5h12", "M7 2h1", "m22 22-5-10-5 10", "M14 18h6"],
  layers: ["m12 2 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5", "m3 17 9 5 9-5"],
  "layout-grid": ["M3 3h7v7H3Z", "M14 3h7v7h-7Z", "M3 14h7v7H3Z", "M14 14h7v7h-7Z"],
  lock: ["M5 11h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z", "M8 11V7a4 4 0 0 1 8 0v4"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  "message-square": ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"],
  moon: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"],
  "piggy-bank": ["M19 10a4 4 0 0 0-4-4H9a6 6 0 0 0-6 6c0 2 1 3.8 2.6 5V19a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h6v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-2a6 6 0 0 0 1.4-3H19a2 2 0 0 1 0-4Z", "M16 11h.01", "M12 6V4h3"],
  power: ["M12 2v10", "M18.4 6.6a9 9 0 1 1-12.8 0"],
  puzzle: ["M15.4 4.6a2 2 0 1 1 4 0V6h1.4a1 1 0 0 1 1 1v3.4a2 2 0 1 1 0 4V19a1 1 0 0 1-1 1h-4.4a2 2 0 1 0-4 0H7a1 1 0 0 1-1-1v-4.6a2 2 0 1 0 0-4V6a1 1 0 0 1 1-1h4.4a2 2 0 1 1 4 0Z"],
  "search-x": ["M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z", "m21 21-4.3-4.3", "m8.5 8.5 5 5", "m13.5 8.5-5 5"],
  server: ["M4 3h16a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z", "M4 15h16a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z", "M7 6h.01", "M7 18h.01"],
  sun: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"],
  terminal: ["m4 17 6-6-6-6", "M12 19h8"],
  trash: ["M3 6h18", "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"],
  unlink: ["m18.8 12.2 2-2a4 4 0 0 0-5.7-5.7l-2 2", "M5.2 11.8l-2 2A4 4 0 0 0 8.9 19.5l2-2", "m8 8-2-2", "m16 16 2 2", "M3 3l18 18"],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M4 21a8 8 0 0 1 16 0"],
  cpu: ["M9 2v3", "M15 2v3", "M9 19v3", "M15 19v3", "M2 9h3", "M2 15h3", "M19 9h3", "M19 15h3", "M6 6h12v12H6Z"],
  "memory-stick": ["M4 6h16v9H4Z", "M7 15v3", "M12 15v3", "M17 15v3", "M7 9h2", "M13 9h4"],
  "hard-drive": ["M3 12h18", "M5 12 7 5h10l2 7v6a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1Z", "M8 16h.01", "M12 16h.01"],
  activity: ["M22 12h-4l-3 9L9 3l-3 9H2"],
  sliders: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M1 14h6", "M9 8h6", "M17 16h6"],
  upload: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5", "M12 3v12"],
};

export default function Icon({ name, size = 16, strokeWidth = 1.75, className = "", style, ...rest }) {
  const paths = PATHS[name];
  if (!paths) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={style}
      {...rest}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

Icon.propTypes = {
  name: PropTypes.oneOf(Object.keys(PATHS)).isRequired,
  size: PropTypes.number,
  strokeWidth: PropTypes.number,
  className: PropTypes.string,
  style: PropTypes.object,
};

export { PATHS as ICON_PATHS };

// Material Symbols glyph name -> lucide name, for nav entries and page headers that carry the
// old glyph name as data.
export const MATERIAL_TO_LUCIDE = {
  api: "key-round",
  dns: "server",
  layers: "layers",
  bar_chart: "chart-column",
  data_usage: "gauge",
  savings: "piggy-bank",
  terminal: "terminal",
  translate: "languages",
  travel_explore: "globe",
  chat: "message-square",
  extension: "puzzle",
  image: "image",
  lan: "network",
  hub: "hexagon",
  settings: "settings",
  person: "user",
  search: "search",
  search_off: "search-x",
  add: "plus",
  close: "x",
  edit: "pencil",
  delete: "trash",
  refresh: "refresh-cw",
  expand_more: "chevron-down",
  expand_less: "chevron-up",
  tune: "sliders",
  upload_file: "upload",
  chevron_right: "chevron-right",
  content_copy: "copy",
  check: "check",
  error: "circle-alert",
  play: "play",
  keyboard: "keyboard",
  push_pin: "pin",
  progress_activity: "loader-2",
  check_circle: "circle-check",
  cancel: "circle-x",
  smart_toy: "bot",
  science: "flask-conical",
  lock: "lock",
  key: "key-round",
  verified: "badge-check",
  warning: "triangle-alert",
  light_mode: "sun",
  dark_mode: "moon",
  grid_view: "layout-grid",
  contrast: "contrast",
  visibility: "eye",
  neurology: "brain",
  sync_alt: "arrow-left-right",
  link_off: "unlink",
  download: "download",
};