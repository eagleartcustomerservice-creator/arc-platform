'use client';

import React from 'react';

type SvgProps = {
  className?: string;
  style?: React.CSSProperties;
};

const SVG_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/* ── T-Shirt ────────────────────────────────────────────── */
export function TShirtSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Collar */}
      <path d="M22 4 Q30 10 38 4" />
      {/* Left shoulder + sleeve */}
      <path d="M22 4 L8 14 L4 26 L16 28 L16 70 H44 L44 28 L56 26 L52 14 L38 4" />
      {/* Left sleeve bottom */}
      <line x1="4" y1="26" x2="16" y2="28" />
      {/* Right sleeve bottom */}
      <line x1="44" y1="28" x2="56" y2="26" />
    </svg>
  );
}

/* ── Long Sleeve ────────────────────────────────────────── */
export function LongSleeveSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Collar */}
      <path d="M22 4 Q30 10 38 4" />
      {/* Body + long sleeves */}
      <path d="M22 4 L6 18 L2 54 L16 56 L16 70 H44 L44 56 L58 54 L54 18 L38 4" />
      {/* Sleeve cuff lines */}
      <line x1="2" y1="54" x2="16" y2="56" />
      <line x1="44" y1="56" x2="58" y2="54" />
    </svg>
  );
}

/* ── Hoodie ─────────────────────────────────────────────── */
export function HoodieSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Hood outline */}
      <path d="M20 4 Q30 0 40 4 Q44 10 40 16 Q30 22 20 16 Q16 10 20 4Z" />
      {/* Body + long sleeves */}
      <path d="M20 16 L6 18 L2 54 L16 56 L16 70 H44 L44 56 L58 54 L54 18 L40 16" />
      {/* Sleeve cuffs */}
      <line x1="2" y1="54" x2="16" y2="56" />
      <line x1="44" y1="56" x2="58" y2="54" />
      {/* Kangaroo pocket line */}
      <path d="M20 46 Q30 50 40 46" />
    </svg>
  );
}

/* ── Tank Top ───────────────────────────────────────────── */
export function TankTopSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Straps + body */}
      <path d="M22 4 L18 14 L10 20 L10 70 H50 L50 20 L42 14 L38 4" />
      {/* Neckline */}
      <path d="M22 4 Q30 12 38 4" />
      {/* Arm hole left */}
      <path d="M18 14 Q12 18 10 20" />
      {/* Arm hole right */}
      <path d="M42 14 Q48 18 50 20" />
    </svg>
  );
}

/* ── Leggings ───────────────────────────────────────────── */
export function LeggingsSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 90" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Waistband */}
      <rect x="6" y="4" width="38" height="6" rx="1" />
      {/* Left leg */}
      <path d="M6 10 L8 86 H20 L25 10" />
      {/* Right leg */}
      <path d="M44 10 L42 86 H30 L25 10" />
      {/* Crotch seam */}
      <line x1="25" y1="10" x2="25" y2="30" />
    </svg>
  );
}

/* ── Shorts ─────────────────────────────────────────────── */
export function ShortsSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Waistband */}
      <rect x="6" y="4" width="38" height="6" rx="1" />
      {/* Left leg */}
      <path d="M6 10 L8 50 H22 L25 10" />
      {/* Right leg */}
      <path d="M44 10 L42 50 H28 L25 10" />
      {/* Crotch seam */}
      <line x1="25" y1="10" x2="25" y2="26" />
    </svg>
  );
}

/* ── Joggers ────────────────────────────────────────────── */
export function JoggersSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 90" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Waistband */}
      <rect x="6" y="4" width="38" height="6" rx="1" />
      {/* Left leg (tapered) */}
      <path d="M6 10 L4 76 H18 L25 10" />
      {/* Right leg (tapered) */}
      <path d="M44 10 L46 76 H32 L25 10" />
      {/* Crotch seam */}
      <line x1="25" y1="10" x2="25" y2="30" />
      {/* Left cuff */}
      <line x1="4" y1="76" x2="18" y2="76" />
      {/* Right cuff */}
      <line x1="32" y1="76" x2="46" y2="76" />
      {/* Left cuff band */}
      <rect x="4" y="78" width="14" height="4" rx="1" />
      {/* Right cuff band */}
      <rect x="32" y="78" width="14" height="4" rx="1" />
    </svg>
  );
}

/* ── Sports Bra ─────────────────────────────────────────── */
export function SportsBraSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 50" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Left strap */}
      <path d="M22 4 L16 16" />
      {/* Right strap */}
      <path d="M38 4 L44 16" />
      {/* Top band */}
      <path d="M22 4 Q30 8 38 4" />
      {/* Body */}
      <path d="M16 16 L10 42 H50 L44 16" />
      {/* Under-bust band */}
      <line x1="10" y1="42" x2="50" y2="42" />
      {/* Center front seam */}
      <line x1="30" y1="16" x2="30" y2="42" />
    </svg>
  );
}

/* ── Socks ──────────────────────────────────────────────── */
export function SocksSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Left sock */}
      <path d="M8 4 H18 L18 36 Q18 42 22 46 L30 50 Q32 52 30 54 Q26 58 20 56 L10 48 Q4 42 4 36 L4 16 Q4 10 8 8Z" />
      {/* Left cuff top */}
      <line x1="8" y1="10" x2="18" y2="10" />
      {/* Right sock */}
      <path d="M42 4 H52 L52 36 Q52 42 56 46 L56 48 Q56 52 52 54 Q48 58 40 56 L34 48 Q28 42 28 36 L28 16 Q28 10 32 8Z" />
      {/* Right cuff top */}
      <line x1="42" y1="10" x2="52" y2="10" />
    </svg>
  );
}

/* ── Tote Bag ───────────────────────────────────────────── */
export function ToteBagSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Bag body */}
      <rect x="6" y="22" width="48" height="52" rx="2" />
      {/* Left handle */}
      <path d="M18 22 Q18 8 24 6 Q30 4 30 4" />
      {/* Right handle */}
      <path d="M42 22 Q42 8 36 6 Q30 4 30 4" />
      {/* Horizontal divider seam */}
      <line x1="6" y1="44" x2="54" y2="44" />
    </svg>
  );
}

/* ── Lookup map ─────────────────────────────────────────── */

export const GARMENT_ICONS: Record<string, React.FC<{ className?: string; style?: React.CSSProperties }>> = {
  t_shirt:     TShirtSvg,
  long_sleeve: LongSleeveSvg,
  hoodie:      HoodieSvg,
  tank_top:    TankTopSvg,
  leggings:    LeggingsSvg,
  shorts:      ShortsSvg,
  joggers:     JoggersSvg,
  sports_bra:  SportsBraSvg,
  socks:       SocksSvg,
  tote_bag:    ToteBagSvg,
};
