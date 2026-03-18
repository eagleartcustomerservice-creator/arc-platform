'use client';

import type { ReactNode } from 'react';

/**
 * ARC DataTable — Readability-first table on dark backgrounds
 *
 * Rows are striped with bg-2/bg-1 alternation. Gold reserved for
 * action buttons and key status columns. Mono font for IDs/numbers.
 */

export interface Column<T> {
  key: string;
  header: string;
  /** Custom render. Default: String(row[key]) */
  render?: (row: T, index: number) => ReactNode;
  /** Alignment */
  align?: 'left' | 'center' | 'right';
  /** Use monospace font (for IDs, hashes, numbers) */
  mono?: boolean;
  /** Column width hint */
  width?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  /** Row key extractor */
  rowKey: (row: T) => string;
  /** Row click handler */
  onRowClick?: (row: T) => void;
  /** Empty state message */
  emptyMessage?: string;
  /** Compact mode (less padding) */
  compact?: boolean;
}

const alignClasses: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function DataTable<T extends Record<string, any>>({
  columns,
  data,
  rowKey,
  onRowClick,
  emptyMessage = 'No data available',
  compact = false,
}: DataTableProps<T>) {
  const cellPadding = compact ? 'px-3 py-2' : 'px-4 py-3';

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={[
                    cellPadding,
                    'text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-arc-text-3',
                    alignClasses[col.align || 'left'],
                  ].join(' ')}
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-12 text-center text-sm text-arc-text-3"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, index) => (
                <tr
                  key={rowKey(row)}
                  className={[
                    'border-b border-arc-border-1/50 last:border-0',
                    index % 2 === 0 ? 'bg-transparent' : 'bg-arc-bg-1/30',
                    onRowClick ? 'cursor-pointer hover:bg-arc-bg-3/50 transition-colors duration-[var(--arc-transition-fast)]' : '',
                  ].join(' ')}
                  onClick={() => onRowClick?.(row)}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={[
                        cellPadding,
                        'text-sm text-arc-text-1',
                        alignClasses[col.align || 'left'],
                        col.mono ? 'font-mono text-[0.8125rem] text-arc-text-2' : '',
                      ].join(' ')}
                    >
                      {col.render ? col.render(row, index) : String(row[col.key] ?? '')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default DataTable;
