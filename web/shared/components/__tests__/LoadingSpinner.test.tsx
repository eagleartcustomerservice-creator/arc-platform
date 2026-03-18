import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingSpinner, FullPageLoader } from '../LoadingSpinner';

describe('LoadingSpinner', () => {
  // ── Basic Rendering ─────────────────────────────────────────────────

  it('renders an SVG element', () => {
    const { container } = render(<LoadingSpinner />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('SVG has animate-spin class', () => {
    const { container } = render(<LoadingSpinner />);
    const svg = container.querySelector('svg');
    expect(svg?.className.baseVal).toContain('animate-spin');
  });

  // ── Size Variants ─────────────────────────────────────────────────

  it('defaults to md size (h-6 w-6)', () => {
    const { container } = render(<LoadingSpinner />);
    const svg = container.querySelector('svg');
    expect(svg?.className.baseVal).toContain('h-6');
    expect(svg?.className.baseVal).toContain('w-6');
  });

  it('sm size applies h-4 w-4', () => {
    const { container } = render(<LoadingSpinner size="sm" />);
    const svg = container.querySelector('svg');
    expect(svg?.className.baseVal).toContain('h-4');
    expect(svg?.className.baseVal).toContain('w-4');
  });

  it('lg size applies h-10 w-10', () => {
    const { container } = render(<LoadingSpinner size="lg" />);
    const svg = container.querySelector('svg');
    expect(svg?.className.baseVal).toContain('h-10');
    expect(svg?.className.baseVal).toContain('w-10');
  });

  // ── Custom className ──────────────────────────────────────────────

  it('applies custom className to wrapper div', () => {
    const { container } = render(<LoadingSpinner className="my-custom-class" />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('my-custom-class');
  });
});

describe('FullPageLoader', () => {
  // ── Basic Rendering ─────────────────────────────────────────────────

  it('renders a spinner', () => {
    const { container } = render(<FullPageLoader />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('has min-h-screen class', () => {
    const { container } = render(<FullPageLoader />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('min-h-screen');
  });

  // ── Message ───────────────────────────────────────────────────────

  it('shows message text when provided', () => {
    render(<FullPageLoader message="Loading your artwork..." />);
    expect(screen.getByText('Loading your artwork...')).toBeInTheDocument();
  });

  it('does not render message element when message is not provided', () => {
    const { container } = render(<FullPageLoader />);
    const paragraph = container.querySelector('p');
    expect(paragraph).not.toBeInTheDocument();
  });
});
