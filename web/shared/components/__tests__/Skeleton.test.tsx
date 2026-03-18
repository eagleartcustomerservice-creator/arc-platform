import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Skeleton, SkeletonCard, SkeletonTable, SkeletonKpiRow, SkeletonStyles } from '../Skeleton';

describe('Skeleton', () => {
  // ── Basic Rendering ─────────────────────────────────────────────────

  it('renders a single skeleton element', () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector('.arc-skeleton')).toBeInTheDocument();
  });

  it('renders with aria-hidden', () => {
    const { container } = render(<Skeleton />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders with presentation role', () => {
    render(<Skeleton />);
    expect(screen.getByRole('presentation', { hidden: true })).toBeInTheDocument();
  });

  // ── Variants ────────────────────────────────────────────────────────

  it('renders text variant with small radius', () => {
    const { container } = render(<Skeleton variant="text" />);
    const el = container.querySelector('.arc-skeleton');
    expect(el?.className).toContain('rounded-');
  });

  it('renders circular variant', () => {
    const { container } = render(<Skeleton variant="circular" width={40} />);
    const el = container.querySelector('.arc-skeleton');
    expect(el?.className).toContain('rounded-full');
  });

  it('renders rectangular variant', () => {
    const { container } = render(<Skeleton variant="rectangular" />);
    const el = container.querySelector('.arc-skeleton');
    expect(el).toBeInTheDocument();
  });

  // ── Dimensions ──────────────────────────────────────────────────────

  it('applies custom width and height', () => {
    const { container } = render(<Skeleton width="200px" height="40px" />);
    const el = container.querySelector('.arc-skeleton') as HTMLElement;
    expect(el.style.width).toBe('200px');
    expect(el.style.height).toBe('40px');
  });

  it('accepts numeric dimensions', () => {
    const { container } = render(<Skeleton width={150} height={30} />);
    const el = container.querySelector('.arc-skeleton') as HTMLElement;
    expect(el.style.width).toBe('150px');
    expect(el.style.height).toBe('30px');
  });

  // ── Count / Repetition ──────────────────────────────────────────────

  it('renders multiple lines with count', () => {
    const { container } = render(<Skeleton count={3} />);
    const elements = container.querySelectorAll('.arc-skeleton');
    expect(elements).toHaveLength(3);
  });

  it('last line is shorter for text variant (natural look)', () => {
    const { container } = render(<Skeleton count={3} variant="text" />);
    const elements = container.querySelectorAll('.arc-skeleton');
    const lastEl = elements[2] as HTMLElement;
    expect(lastEl.style.width).toBe('60%');
  });

  it('renders single element when count is 1', () => {
    const { container } = render(<Skeleton count={1} />);
    const elements = container.querySelectorAll('.arc-skeleton');
    expect(elements).toHaveLength(1);
  });

  // ── Custom className ────────────────────────────────────────────────

  it('applies custom className', () => {
    const { container } = render(<Skeleton className="my-custom" />);
    const el = container.querySelector('.arc-skeleton');
    expect(el?.className).toContain('my-custom');
  });
});

describe('SkeletonCard', () => {
  it('renders a card skeleton', () => {
    const { container } = render(<SkeletonCard />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    const skeletons = container.querySelectorAll('.arc-skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders without image when showImage is false', () => {
    const { container } = render(<SkeletonCard showImage={false} />);
    // Fewer skeleton elements when image is hidden
    const skeletons = container.querySelectorAll('.arc-skeleton');
    const { container: withImage } = render(<SkeletonCard showImage={true} />);
    const withImageSkeletons = withImage.querySelectorAll('.arc-skeleton');
    expect(skeletons.length).toBeLessThan(withImageSkeletons.length);
  });
});

describe('SkeletonTable', () => {
  it('renders a table skeleton with default rows and columns', () => {
    const { container } = render(<SkeletonTable />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders specified number of rows', () => {
    const { container } = render(<SkeletonTable rows={3} columns={2} />);
    // 1 header + 3 data rows = 4 row divs
    const rowDivs = container.querySelectorAll('.flex.gap-4');
    expect(rowDivs).toHaveLength(4); // header + 3 rows
  });
});

describe('SkeletonKpiRow', () => {
  it('renders specified number of KPI skeletons', () => {
    const { container } = render(<SkeletonKpiRow count={3} />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    const kpiCards = container.querySelectorAll('.bg-arc-bg-2');
    expect(kpiCards).toHaveLength(3);
  });
});

describe('SkeletonStyles', () => {
  it('renders style tag with shimmer animation', () => {
    const { container } = render(<SkeletonStyles />);
    const style = container.querySelector('style');
    expect(style).toBeInTheDocument();
    expect(style?.textContent).toContain('arc-shimmer');
  });
});
