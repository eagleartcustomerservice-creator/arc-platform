'use client';

import type { ReactNode } from 'react';

/**
 * ARC Skeleton — Shimmer loading placeholders on dark backgrounds
 *
 * Features:
 *   - Gold-tinted shimmer animation
 *   - Pre-built variants: text, circle, card, table, chart
 *   - Composable for custom layouts
 *   - Matches dark ARC design system
 */

export interface SkeletonProps {
  /** Width (CSS value) */
  width?: string | number;
  /** Height (CSS value) */
  height?: string | number;
  /** Border radius variant */
  variant?: 'text' | 'rectangular' | 'circular';
  /** Custom className override */
  className?: string;
  /** Number of repeated elements */
  count?: number;
  /** Gap between repeated elements */
  gap?: string;
}

export function Skeleton({
  width,
  height,
  variant = 'text',
  className = '',
  count = 1,
  gap = '0.5rem',
}: SkeletonProps) {
  const radiusClass: Record<string, string> = {
    text: 'rounded-[var(--arc-radius-small)]',
    rectangular: 'rounded-[var(--arc-radius-card)]',
    circular: 'rounded-full',
  };

  const defaultHeight: Record<string, string> = {
    text: '1rem',
    rectangular: '4rem',
    circular: '3rem',
  };

  const style = {
    width: typeof width === 'number' ? `${width}px` : width || '100%',
    height: typeof height === 'number' ? `${height}px` : height || defaultHeight[variant],
  };

  if (count === 1) {
    return (
      <div
        className={[
          'arc-skeleton',
          radiusClass[variant],
          variant === 'circular' ? 'aspect-square' : '',
          className,
        ].join(' ')}
        style={variant === 'circular' ? { width: style.width, height: style.width } : style}
        aria-hidden="true"
        role="presentation"
      />
    );
  }

  return (
    <div className="flex flex-col" style={{ gap }} aria-hidden="true" role="presentation">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={[
            'arc-skeleton',
            radiusClass[variant],
            className,
          ].join(' ')}
          style={{
            ...style,
            // Vary width slightly for text lines to look natural
            width: variant === 'text' && i === count - 1 ? '60%' : style.width,
          }}
        />
      ))}
    </div>
  );
}

// ── Pre-built Skeleton Patterns ────────────────────────────────────────────

export interface SkeletonCardProps {
  className?: string;
  showImage?: boolean;
}

export function SkeletonCard({ className = '', showImage = true }: SkeletonCardProps) {
  return (
    <div
      className={`bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-[var(--arc-card-padding)] ${className}`}
      aria-hidden="true"
      role="presentation"
    >
      {showImage && (
        <Skeleton variant="rectangular" height="160px" className="mb-3" />
      )}
      <Skeleton width="70%" height="1.25rem" className="mb-2" />
      <Skeleton count={2} height="0.875rem" />
      <div className="flex gap-2 mt-3">
        <Skeleton width="5rem" height="1.75rem" variant="rectangular" />
        <Skeleton width="5rem" height="1.75rem" variant="rectangular" />
      </div>
    </div>
  );
}

export interface SkeletonTableProps {
  rows?: number;
  columns?: number;
  className?: string;
}

export function SkeletonTable({ rows = 5, columns = 4, className = '' }: SkeletonTableProps) {
  return (
    <div
      className={`bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden ${className}`}
      aria-hidden="true"
      role="presentation"
    >
      {/* Header */}
      <div className="flex gap-4 px-4 py-3 border-b border-arc-border-1">
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} width={i === 0 ? '30%' : `${100 / columns}%`} height="0.75rem" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className={`flex gap-4 px-4 py-3 ${row < rows - 1 ? 'border-b border-arc-border-1/50' : ''}`}
        >
          {Array.from({ length: columns }, (_, col) => (
            <Skeleton key={col} width={col === 0 ? '30%' : `${100 / columns}%`} height="0.875rem" />
          ))}
        </div>
      ))}
    </div>
  );
}

export interface SkeletonKpiRowProps {
  count?: number;
  className?: string;
}

export function SkeletonKpiRow({ count = 4, className = '' }: SkeletonKpiRowProps) {
  return (
    <div className={`grid grid-cols-${count} gap-4 ${className}`} aria-hidden="true" role="presentation">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-[var(--arc-card-padding)]"
        >
          <Skeleton width="40%" height="0.75rem" className="mb-2" />
          <Skeleton width="60%" height="1.75rem" className="mb-1" />
          <Skeleton width="50%" height="0.75rem" />
        </div>
      ))}
    </div>
  );
}

// Inline styles for the shimmer animation (avoids global CSS dependency)
const skeletonStyles = `
.arc-skeleton {
  background: var(--arc-bg-3);
  background-image: linear-gradient(
    90deg,
    var(--arc-bg-3) 0%,
    rgba(214, 177, 94, 0.06) 40%,
    rgba(214, 177, 94, 0.06) 60%,
    var(--arc-bg-3) 100%
  );
  background-size: 200% 100%;
  animation: arc-shimmer 1.5s ease-in-out infinite;
}

@keyframes arc-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
`;

/**
 * Inject skeleton styles once. Place <SkeletonStyles /> in your layout or Providers.
 */
export function SkeletonStyles() {
  return <style dangerouslySetInnerHTML={{ __html: skeletonStyles }} />;
}

export default Skeleton;
