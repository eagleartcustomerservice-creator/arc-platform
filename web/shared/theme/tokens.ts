/**
 * ARC Design Tokens
 *
 * Single source of truth for the ARC Black/Gold design system.
 * All color values, spacing, typography, and motion constants
 * are defined here and consumed by Tailwind config + components.
 *
 * Rule: Gold is a signal, not wallpaper.
 * Gold indicates: certify, lock, pay, mint, ship.
 */

// ---------------------------------------------------------------------------
// Color Tokens
// ---------------------------------------------------------------------------

export const colors = {
  // Neutrals (dark foundations)
  black: '#07070A',         // True black — page bg
  'bg-1': '#0E0F14',       // Charcoal — primary surfaces
  'bg-2': '#141622',       // Panel — elevated surfaces
  'bg-3': '#1A1D2E',       // Tertiary — hover states, input bg
  'border-1': '#24273A',   // Primary border
  'border-2': '#2F3347',   // Secondary border (hover/focus)
  'text-1': '#E7E7EE',     // Primary text
  'text-2': '#A7A9B7',     // Muted text
  'text-3': '#6B6E80',     // Disabled / placeholder

  // Gold system (accent + signals)
  'gold-1': '#D6B15E',     // Primary accent
  'gold-2': '#E3C77A',     // Hover / glow
  'gold-3': '#A8842D',     // Deep / pressed
  'gold-dim': 'rgba(214, 177, 94, 0.12)', // Subtle gold wash for backgrounds
  'gold-border': 'rgba(214, 177, 94, 0.25)', // Gold border at low opacity

  // Semantic states (cinematic but clear)
  'success': '#2D8A5E',
  'success-dim': 'rgba(45, 138, 94, 0.15)',
  'warning': '#C9952A',
  'warning-dim': 'rgba(201, 149, 42, 0.15)',
  'danger': '#A63D3D',
  'danger-dim': 'rgba(166, 61, 61, 0.15)',
  'info': '#4A7FB5',
  'info-dim': 'rgba(74, 127, 181, 0.15)',
} as const;

// ---------------------------------------------------------------------------
// Typography
// ---------------------------------------------------------------------------

export const fontFamily = {
  sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
  display: ['"Inter Tight"', 'Inter', 'system-ui', 'sans-serif'],
  mono: ['"JetBrains Mono"', '"SF Mono"', '"Fira Code"', 'monospace'],
} as const;

export const fontSize = {
  // Display / hero (condensed feel via Inter Tight)
  'display-xl': ['3.5rem', { lineHeight: '1.1', letterSpacing: '-0.03em', fontWeight: '700' }],
  'display-lg': ['2.5rem', { lineHeight: '1.15', letterSpacing: '-0.025em', fontWeight: '700' }],
  'display-md': ['2rem', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '600' }],

  // Headings
  'heading-lg': ['1.5rem', { lineHeight: '1.3', letterSpacing: '-0.01em', fontWeight: '600' }],
  'heading-md': ['1.25rem', { lineHeight: '1.35', letterSpacing: '-0.005em', fontWeight: '600' }],
  'heading-sm': ['1rem', { lineHeight: '1.4', fontWeight: '600' }],

  // Body
  'body-lg': ['1rem', { lineHeight: '1.6', fontWeight: '400' }],
  'body-md': ['0.875rem', { lineHeight: '1.5', fontWeight: '400' }],
  'body-sm': ['0.8125rem', { lineHeight: '1.5', fontWeight: '400' }],

  // UI / captions
  'caption': ['0.75rem', { lineHeight: '1.4', fontWeight: '500' }],
  'overline': ['0.6875rem', { lineHeight: '1.3', letterSpacing: '0.08em', fontWeight: '600', textTransform: 'uppercase' as const }],
} as const;

// ---------------------------------------------------------------------------
// Spacing
// ---------------------------------------------------------------------------

export const spacing = {
  'page-x': '1.5rem',       // Default horizontal page padding
  'page-x-lg': '2rem',      // Large screen page padding
  'section-gap': '2.5rem',   // Gap between major sections
  'card-padding': '1.25rem', // Interior card padding
  'nav-width': '16rem',      // Sidebar nav width (256px)
  'nav-collapsed': '4rem',   // Collapsed sidebar (64px)
  'topbar-height': '3.5rem', // Top bar height (56px)
} as const;

// ---------------------------------------------------------------------------
// Radii
// ---------------------------------------------------------------------------

export const borderRadius = {
  'panel': '1rem',     // 16px — panels, modals
  'card': '0.75rem',   // 12px — cards, popovers
  'button': '0.5rem',  // 8px — buttons, inputs
  'pill': '9999px',    // Pill badges
  'small': '0.375rem', // 6px — small elements
} as const;

// ---------------------------------------------------------------------------
// Shadows (subtle, large radius, low opacity — matte feel)
// ---------------------------------------------------------------------------

export const boxShadow = {
  'card': '0 2px 8px rgba(0, 0, 0, 0.25), 0 0 1px rgba(0, 0, 0, 0.3)',
  'card-hover': '0 4px 16px rgba(0, 0, 0, 0.35), 0 0 1px rgba(0, 0, 0, 0.4)',
  'panel': '0 8px 32px rgba(0, 0, 0, 0.4)',
  'dropdown': '0 4px 24px rgba(0, 0, 0, 0.5), 0 0 1px rgba(0, 0, 0, 0.3)',
  'gold-glow': '0 0 20px rgba(214, 177, 94, 0.15), 0 0 4px rgba(214, 177, 94, 0.3)',
  'gold-glow-lg': '0 0 40px rgba(214, 177, 94, 0.2), 0 0 8px rgba(214, 177, 94, 0.4)',
  'inner': 'inset 0 1px 2px rgba(0, 0, 0, 0.3)',
} as const;

// ---------------------------------------------------------------------------
// Motion (premium — 150–220ms)
// ---------------------------------------------------------------------------

export const transition = {
  'fast': '150ms cubic-bezier(0.4, 0, 0.2, 1)',
  'base': '200ms cubic-bezier(0.4, 0, 0.2, 1)',
  'slow': '300ms cubic-bezier(0.4, 0, 0.2, 1)',
  'spring': '500ms cubic-bezier(0.34, 1.56, 0.64, 1)',
} as const;

// ---------------------------------------------------------------------------
// Z-Index layers
// ---------------------------------------------------------------------------

export const zIndex = {
  'nav': '40',
  'topbar': '50',
  'dropdown': '60',
  'modal-backdrop': '70',
  'modal': '80',
  'toast': '90',
  'tooltip': '100',
} as const;

// ---------------------------------------------------------------------------
// Portal Identity Colors
// ---------------------------------------------------------------------------

export const portalAccent = {
  marketplace: colors['gold-1'],
  'artist-portal': colors['gold-1'],
  admin: colors['gold-1'],
  'lab-console': '#D6B15E',
  'gallery-tv': '#D6B15E',
} as const;

export default {
  colors,
  fontFamily,
  fontSize,
  spacing,
  borderRadius,
  boxShadow,
  transition,
  zIndex,
  portalAccent,
};
