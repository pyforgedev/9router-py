"use client";

import PropTypes from "prop-types";
import Icon, { MATERIAL_TO_LUCIDE } from "./Icon";

/**
 * Renders a Material Symbols glyph name through the lucide icon set. Files being migrated can
 * swap `<span className="material-symbols-outlined">{name}</span>` for this one component and
 * keep the glyph name as data; anything the map does not cover still renders the old font so a
 * half-migrated page never loses an icon.
 */
export default function MaterialIcon({ name, size = 18, className = "", style }) {
  const lucide = MATERIAL_TO_LUCIDE[name];
  if (lucide) return <Icon name={lucide} size={size} className={className} style={style} />;
  return (
    <span className={`material-symbols-outlined ${className}`} style={{ fontSize: size }}>
      {name}
    </span>
  );
}

MaterialIcon.propTypes = {
  name: PropTypes.string.isRequired,
  size: PropTypes.number,
  className: PropTypes.string,
  style: PropTypes.object,
};