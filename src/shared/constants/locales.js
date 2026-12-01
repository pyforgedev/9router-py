// Centralized locale display flags (shared across UI components)
export const LOCALE_FLAGS = {
  "en": "🇺🇸",
  "vi": "🇻🇳",
  "zh-CN": "🇨🇳",
  "zh-TW": "🇹🇼",
  "ja": "🇯🇵",
  "pt-BR": "🇧🇷",
  "pt-PT": "🇵🇹",
  "ko": "🇰🇷",
  "es": "🇪🇸",
  "de": "🇩🇪",
  "fr": "🇫🇷",
  "he": "🇮🇱",
  "ar": "🇸🇦",
  "ru": "🇷🇺",
  "pl": "🇵🇱",
  "cs": "🇨🇿",
  "nl": "🇳🇱",
  "tr": "🇹🇷",
  "uk": "🇺🇦",
  "tl": "🇵🇭",
  "id": "🇮🇩",
  "th": "🇹🇭",
  "km": "🇰🇭",
  "hi": "🇮🇳",
  "bn": "🇧🇩",
  "ur": "🇵🇰",
  "ro": "🇷🇴",
  "sv": "🇸🇪",
  "it": "🇮🇹",
  "el": "🇬🇷",
  "hu": "🇭🇺",
  "fi": "🇫🇮",
  "da": "🇩🇰",
  "no": "🇳🇴",
  "fa": "🇮🇷",
};


// Emoji flags only render on platforms whose emoji font ships flag glyphs —
// Windows (Segoe UI Emoji) draws the bare regional-indicator letters instead,
// which is why "🇺🇸" shows up as "US" there. Render /flags/<cc>.svg instead:
// the two regional indicators of the emoji already spell the country code.
export function localeFlagCode(locale) {
  const emoji = LOCALE_FLAGS[locale];
  if (!emoji) return null;
  const points = [...emoji].map((ch) => ch.codePointAt(0));
  const isRegional = (cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff;
  if (points.length !== 2 || !points.every(isRegional)) return null;
  return String.fromCharCode(...points.map((cp) => cp - 0x1f1e6 + 97));
}
