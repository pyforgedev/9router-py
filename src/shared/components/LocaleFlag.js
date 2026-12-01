import PropTypes from "prop-types";
import { localeFlagCode } from "@/shared/constants/locales";

/**
 * Bendera locale sebagai gambar, bukan emoji: font emoji Windows tidak punya
 * glyph bendera sehingga "🇺🇸" tampil sebagai "US". Aset lokal di /flags.
 */
export default function LocaleFlag({ locale, size = 20, className = "" }) {
  const code = localeFlagCode(locale);
  const height = Math.round(size * 0.75);
  if (!code) {
    return (
      <span className={className} style={{ fontSize: height, lineHeight: 1 }}>
        🌐
      </span>
    );
  }
  return (
    <img
      src={`/flags/${code}.svg`}
      alt=""
      width={size}
      height={height}
      loading="lazy"
      className={`inline-block shrink-0 rounded-[2px] border border-black/10 object-cover dark:border-white/15 ${className}`}
      style={{ width: size, height }}
    />
  );
}

LocaleFlag.propTypes = {
  locale: PropTypes.string.isRequired,
  size: PropTypes.number,
  className: PropTypes.string,
};