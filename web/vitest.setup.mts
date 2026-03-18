import '@testing-library/jest-dom/vitest';

// Mock CSS custom properties for jsdom
const arcCssVars: Record<string, string> = {
  '--arc-bg-1': '#0E0F14',
  '--arc-bg-2': '#141622',
  '--arc-bg-3': '#1A1D2E',
  '--arc-black': '#07070A',
  '--arc-border-1': '#24273A',
  '--arc-border-2': '#2F3347',
  '--arc-text-1': '#E7E7EE',
  '--arc-text-2': '#A7A9B7',
  '--arc-text-3': '#6B6E80',
  '--arc-gold-1': '#D6B15E',
  '--arc-gold-2': '#E3C77A',
  '--arc-gold-3': '#A8842D',
  '--arc-gold-dim': 'rgba(214, 177, 94, 0.12)',
  '--arc-gold-border': 'rgba(214, 177, 94, 0.25)',
  '--arc-success': '#2D8A5E',
  '--arc-success-dim': 'rgba(45, 138, 94, 0.15)',
  '--arc-warning': '#C9952A',
  '--arc-warning-dim': 'rgba(201, 149, 42, 0.15)',
  '--arc-danger': '#A63D3D',
  '--arc-danger-dim': 'rgba(166, 61, 61, 0.15)',
  '--arc-info': '#4A7FB5',
  '--arc-info-dim': 'rgba(74, 127, 181, 0.15)',
  '--arc-radius-panel': '1rem',
  '--arc-radius-card': '0.75rem',
  '--arc-radius-button': '0.5rem',
  '--arc-radius-pill': '9999px',
  '--arc-radius-small': '0.375rem',
  '--arc-transition-fast': '150ms cubic-bezier(0.4, 0, 0.2, 1)',
  '--arc-transition-base': '200ms cubic-bezier(0.4, 0, 0.2, 1)',
  '--arc-card-padding': '1.25rem',
  '--arc-z-dropdown': '60',
  '--arc-z-modal': '80',
};

// Apply CSS variables to root (skip when running in node environment)
if (typeof document !== 'undefined') {
  Object.entries(arcCssVars).forEach(([key, value]) => {
    document.documentElement.style.setProperty(key, value);
  });
}

// Stub IntersectionObserver for jsdom
if (typeof IntersectionObserver === 'undefined') {
  (globalThis as any).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Stub ResizeObserver for jsdom
if (typeof ResizeObserver === 'undefined') {
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
