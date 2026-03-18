'use client';

/**
 * ARC Pagination — Gold-accented page navigator on dark backgrounds
 *
 * Features:
 *   - Page numbers with ellipsis for large ranges
 *   - Previous/Next navigation
 *   - Optional page size selector
 *   - WCAG compliant (aria-label, aria-current)
 *   - Shows total items / page range info
 */

export interface PaginationProps {
  /** Current page (1-indexed) */
  page: number;
  /** Total number of pages */
  totalPages: number;
  /** Total number of items (optional — shows "X–Y of Z" text) */
  totalItems?: number;
  /** Items per page (optional — for range display) */
  pageSize?: number;
  /** Page change handler */
  onPageChange: (page: number) => void;
  /** Optional page size options */
  pageSizeOptions?: number[];
  onPageSizeChange?: (size: number) => void;
  /** Max page buttons visible (default: 7) */
  maxVisible?: number;
  className?: string;
}

function getPageRange(current: number, total: number, maxVisible: number): (number | 'ellipsis')[] {
  if (total <= maxVisible) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages: (number | 'ellipsis')[] = [];
  const sideWidth = Math.floor((maxVisible - 3) / 2); // Pages on each side of current

  // Always show page 1
  pages.push(1);

  const startPage = Math.max(2, current - sideWidth);
  const endPage = Math.min(total - 1, current + sideWidth);

  // Left ellipsis
  if (startPage > 2) {
    pages.push('ellipsis');
  }

  // Middle pages
  for (let i = startPage; i <= endPage; i++) {
    pages.push(i);
  }

  // Right ellipsis
  if (endPage < total - 1) {
    pages.push('ellipsis');
  }

  // Always show last page
  if (total > 1) {
    pages.push(total);
  }

  return pages;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  maxVisible = 7,
  className = '',
}: PaginationProps) {
  if (totalPages <= 1 && !pageSizeOptions) return null;

  const pages = getPageRange(page, totalPages, maxVisible);

  // Range text: "1–20 of 200"
  const rangeStart = pageSize ? (page - 1) * pageSize + 1 : null;
  const rangeEnd = pageSize && totalItems ? Math.min(page * pageSize, totalItems) : null;

  return (
    <nav
      aria-label="Pagination"
      className={`flex items-center justify-between gap-4 ${className}`}
    >
      {/* Left: Range text + page size selector */}
      <div className="flex items-center gap-3">
        {totalItems != null && rangeStart != null && rangeEnd != null && (
          <span className="text-[0.8125rem] text-arc-text-3 tabular-nums">
            {rangeStart}–{rangeEnd} of {totalItems.toLocaleString()}
          </span>
        )}
        {pageSizeOptions && onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Items per page"
            className={[
              'text-[0.8125rem] px-2 py-1 rounded-[var(--arc-radius-small)]',
              'bg-arc-bg-3 border border-arc-border-1 text-arc-text-2',
              'focus:outline-none focus:border-arc-gold-1 focus:ring-1 focus:ring-arc-gold-1/20',
              'appearance-none cursor-pointer',
            ].join(' ')}
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>{opt} / page</option>
            ))}
          </select>
        )}
      </div>

      {/* Right: Page buttons */}
      <div className="flex items-center gap-1">
        {/* Previous */}
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className={[
            'inline-flex items-center justify-center w-8 h-8 rounded-[var(--arc-radius-small)]',
            'text-sm transition-colors duration-[var(--arc-transition-fast)]',
            'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-1',
            page <= 1
              ? 'text-arc-text-3/40 cursor-not-allowed'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
          ].join(' ')}
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {/* Page numbers */}
        {pages.map((p, i) =>
          p === 'ellipsis' ? (
            <span key={`ellipsis-${i}`} className="w-8 h-8 flex items-center justify-center text-arc-text-3" aria-hidden="true">
              &hellip;
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              aria-label={`Page ${p}`}
              aria-current={page === p ? 'page' : undefined}
              className={[
                'inline-flex items-center justify-center w-8 h-8 rounded-[var(--arc-radius-small)]',
                'text-[0.8125rem] font-medium tabular-nums',
                'transition-colors duration-[var(--arc-transition-fast)]',
                'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-1',
                page === p
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              {p}
            </button>
          )
        )}

        {/* Next */}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Next page"
          className={[
            'inline-flex items-center justify-center w-8 h-8 rounded-[var(--arc-radius-small)]',
            'text-sm transition-colors duration-[var(--arc-transition-fast)]',
            'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-1',
            page >= totalPages
              ? 'text-arc-text-3/40 cursor-not-allowed'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
          ].join(' ')}
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </nav>
  );
}

export default Pagination;
