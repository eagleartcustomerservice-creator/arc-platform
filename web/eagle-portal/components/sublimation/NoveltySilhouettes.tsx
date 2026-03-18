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

/* ── Drinkware ─────────────────────────────────────────────────────────────── */

/** Classic mug with handle (11oz + 15oz) */
export function MugSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body */}
      <rect x="8" y="10" width="34" height="40" rx="2" />
      {/* Rim */}
      <line x1="8" y1="10" x2="42" y2="10" />
      {/* Handle */}
      <path d="M42 18 Q54 18 54 30 Q54 42 42 42" />
      {/* Base */}
      <line x1="6" y1="52" x2="44" y2="52" />
      <line x1="8" y1="50" x2="6" y2="52" />
      <line x1="42" y1="50" x2="44" y2="52" />
    </svg>
  );
}

/** Tall narrow cylinder — skinny tumbler (20oz) */
export function SkinnyTumblerSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 40 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body — tall narrow cylinder */}
      <path d="M10 6 L8 74 H32 L30 6 Z" />
      {/* Lid */}
      <ellipse cx="20" cy="6" rx="10" ry="3" />
      {/* Base */}
      <line x1="8" y1="74" x2="32" y2="74" />
      {/* Mid ring */}
      <line x1="9" y1="40" x2="31" y2="40" />
    </svg>
  );
}

/** Shorter wider cylinder — wide tumbler (30oz) */
export function WideTumblerSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body — wider shorter cylinder */}
      <path d="M8 6 L6 64 H44 L42 6 Z" />
      {/* Lid */}
      <ellipse cx="25" cy="6" rx="17" ry="3" />
      {/* Base */}
      <line x1="6" y1="64" x2="44" y2="64" />
      {/* Mid ring */}
      <line x1="7" y1="35" x2="43" y2="35" />
    </svg>
  );
}

/** Kids cup with lid and straw */
export function KidsCupSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body — tapered cup */}
      <path d="M12 20 L10 62 H40 L38 20 Z" />
      {/* Lid */}
      <path d="M10 20 Q10 16 14 14 H36 Q40 16 40 20" />
      <line x1="10" y1="20" x2="40" y2="20" />
      {/* Straw */}
      <line x1="30" y1="4" x2="28" y2="14" />
      <line x1="32" y1="4" x2="30" y2="14" />
      {/* Base */}
      <line x1="10" y1="62" x2="40" y2="62" />
    </svg>
  );
}

/** Pint glass — tapered wider at top */
export function PintGlassSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body — tapered wider at top */}
      <path d="M8 6 L14 64 H36 L42 6 Z" />
      {/* Rim */}
      <line x1="8" y1="6" x2="42" y2="6" />
      {/* Base */}
      <line x1="14" y1="64" x2="36" y2="64" />
    </svg>
  );
}

/** Stemless wine glass */
export function WineTumblerSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Body — curved wine tumbler */}
      <path d="M10 6 Q8 30 14 44 L16 64 H34 L36 44 Q42 30 40 6 Z" />
      {/* Rim */}
      <ellipse cx="25" cy="6" rx="15" ry="3" />
      {/* Base */}
      <line x1="16" y1="64" x2="34" y2="64" />
    </svg>
  );
}

/** Water bottle with cap */
export function WaterBottleSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 40 80" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Cap */}
      <rect x="14" y="4" width="12" height="8" rx="2" />
      {/* Neck */}
      <path d="M14 12 L14 18 Q8 20 8 26" />
      <path d="M26 12 L26 18 Q32 20 32 26" />
      {/* Body */}
      <rect x="8" y="26" width="24" height="46" rx="3" />
      {/* Base */}
      <line x1="8" y1="72" x2="32" y2="72" />
    </svg>
  );
}

/* ── Home & Decor ──────────────────────────────────────────────────────────── */

/** Mouse pad — rounded rectangle */
export function MousePadSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 70 50" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      <rect x="4" y="6" width="62" height="38" rx="4" />
    </svg>
  );
}

/** Round coaster */
export function CoasterRoundSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      <circle cx="30" cy="30" r="26" />
    </svg>
  );
}

/** Square coaster with rounded corners */
export function CoasterSquareSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      <rect x="6" y="6" width="48" height="48" rx="6" />
    </svg>
  );
}

/** Tile with inset border (4" and 6") */
export function TileSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Outer border */}
      <rect x="4" y="4" width="52" height="52" rx="1" />
      {/* Inset border */}
      <rect x="10" y="10" width="40" height="40" rx="1" />
    </svg>
  );
}

/** Ornament — circle with hanging loop and ribbon */
export function OrnamentSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Hanging loop */}
      <circle cx="25" cy="8" r="4" />
      {/* Cap */}
      <path d="M21 12 L29 12 L28 18 H22 Z" />
      {/* Body — circle */}
      <circle cx="25" cy="40" r="22" />
      {/* Ribbon tails */}
      <path d="M22 8 Q18 2 14 6" />
      <path d="M28 8 Q32 2 36 6" />
    </svg>
  );
}

/** Puzzle — rectangle with jigsaw piece edges */
export function PuzzleSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 70 50" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Outer frame */}
      <rect x="4" y="4" width="62" height="42" rx="1" />
      {/* Top edge puzzle tab */}
      <path d="M28 4 Q28 -2 35 -2 Q42 -2 42 4" />
      {/* Right edge puzzle tab */}
      <path d="M66 18 Q72 18 72 25 Q72 32 66 32" />
      {/* Bottom edge puzzle tab */}
      <path d="M28 46 Q28 52 35 52 Q42 52 42 46" />
      {/* Left edge puzzle tab */}
      <path d="M4 18 Q-2 18 -2 25 Q-2 32 4 32" />
      {/* Internal grid lines */}
      <line x1="26" y1="4" x2="26" y2="46" />
      <line x1="44" y1="4" x2="44" y2="46" />
      <line x1="4" y1="25" x2="66" y2="25" />
    </svg>
  );
}

/* ── Accessories ───────────────────────────────────────────────────────────── */

/** Phone case — rounded rect with camera bump */
export function PhoneCaseSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 40 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Case body */}
      <rect x="4" y="4" width="32" height="62" rx="5" />
      {/* Camera bump — top-left corner */}
      <rect x="8" y="8" width="12" height="10" rx="3" />
      {/* Camera lenses */}
      <circle cx="12" cy="11" r="2" />
      <circle cx="17" cy="11" r="2" />
      <circle cx="12" cy="15" r="2" />
    </svg>
  );
}

/** Keychain — circle with ring */
export function KeychainSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 65" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Ring at top */}
      <circle cx="25" cy="10" r="6" />
      {/* Connector */}
      <line x1="25" y1="16" x2="25" y2="22" />
      {/* Main body — circle */}
      <circle cx="25" cy="40" r="18" />
    </svg>
  );
}

/** License plate — wide rectangle with screw holes */
export function LicensePlateSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 80 40" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Plate body */}
      <rect x="4" y="4" width="72" height="32" rx="3" />
      {/* Screw holes */}
      <circle cx="10" cy="10" r="2" />
      <circle cx="70" cy="10" r="2" />
      <circle cx="10" cy="30" r="2" />
      <circle cx="70" cy="30" r="2" />
    </svg>
  );
}

/** Pillow — square with slightly gathered/curved corners */
export function PillowSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Pillow shape — soft gathered corners */}
      <path d="M10 4 Q4 4 4 10 L4 50 Q4 56 10 56 L50 56 Q56 56 56 50 L56 10 Q56 4 50 4 Z" />
      {/* Corner gathers */}
      <path d="M10 4 Q6 6 4 10" />
      <path d="M50 4 Q54 6 56 10" />
      <path d="M4 50 Q6 54 10 56" />
      <path d="M56 50 Q54 54 50 56" />
    </svg>
  );
}

/** Garden flag — rectangle with pole sleeve on left */
export function GardenFlagSvg({ className, style }: SvgProps) {
  return (
    <svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" className={className} style={style} {...SVG_PROPS}>
      {/* Pole */}
      <line x1="10" y1="2" x2="10" y2="68" />
      {/* Pole finial */}
      <circle cx="10" cy="2" r="2" />
      {/* Sleeve (fabric loop on left) */}
      <path d="M10 12 Q6 12 6 14 L6 56 Q6 58 10 58" />
      {/* Flag body */}
      <rect x="10" y="12" width="34" height="46" rx="1" />
    </svg>
  );
}

/* ── Lookup Map ─────────────────────────────────────────────────────────────── */

export const NOVELTY_ICONS: Record<string, React.FC<{ className?: string; style?: React.CSSProperties }>> = {
  'tmpl-mug-11oz': MugSvg,
  'tmpl-mug-15oz': MugSvg,
  'tmpl-tumbler-20oz': SkinnyTumblerSvg,
  'tmpl-tumbler-30oz': WideTumblerSvg,
  'tmpl-kids-cup': KidsCupSvg,
  'tmpl-pint-glass': PintGlassSvg,
  'tmpl-wine-tumbler': WineTumblerSvg,
  'tmpl-water-bottle': WaterBottleSvg,
  'tmpl-mouse-pad': MousePadSvg,
  'tmpl-coaster-round': CoasterRoundSvg,
  'tmpl-coaster-square': CoasterSquareSvg,
  'tmpl-tile-4': TileSvg,
  'tmpl-tile-6': TileSvg,
  'tmpl-ornament': OrnamentSvg,
  'tmpl-puzzle-252': PuzzleSvg,
  'tmpl-phone-case': PhoneCaseSvg,
  'tmpl-keychain': KeychainSvg,
  'tmpl-license-plate': LicensePlateSvg,
  'tmpl-pillow-16': PillowSvg,
  'tmpl-garden-flag': GardenFlagSvg,
};
