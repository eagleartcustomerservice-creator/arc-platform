'use client';

import { type ReactNode } from 'react';

/* ── CSS class constants ─────────────────────────────────── */

export const TH = 'px-[var(--arc-card-padding)] py-3 text-left text-[11px] font-semibold uppercase tracking-widest text-arc-text-3';
export const TD = 'px-[var(--arc-card-padding)] py-3 text-sm';
export const rowCls = (i: number) =>
  `border-b border-arc-border-1/40 last:border-b-0 ${i % 2 === 1 ? 'bg-arc-bg-1/30' : ''}`;

/* ── Helpers ─────────────────────────────────────────────── */

export function shortHash(hash: string): string {
  if (!hash) return '\u2014';
  return hash.length > 18 ? `${hash.slice(0, 18)}\u2026` : hash;
}

export function parseAllowedMedia(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* ── StatusBadge ─────────────────────────────────────────── */

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-arc-success/15 text-arc-success border-arc-success/30',
  approved: 'bg-arc-success/15 text-arc-success border-arc-success/30',
  passed: 'bg-arc-success/15 text-arc-success border-arc-success/30',
  nominal: 'bg-arc-success/15 text-arc-success border-arc-success/30',
  draft: 'bg-arc-text-3/15 text-arc-text-3 border-arc-text-3/30',
  pending: 'bg-arc-text-3/15 text-arc-text-3 border-arc-text-3/30',
  running: 'bg-arc-info/15 text-arc-info border-arc-info/30',
  paused: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
  deprecated: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
  warning: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
  retired: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
  discontinued: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
  quarantined: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  revoked: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  archived: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  failed: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  critical: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  blocked: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  decommissioned: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
  disabled: 'bg-arc-danger/15 text-arc-danger border-arc-danger/30',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2';
  return (
    <span className={`inline-flex items-center rounded-[var(--arc-radius-pill)] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${cls}`}>
      {status}
    </span>
  );
}

/* ── StatCard ────────────────────────────────────────────── */

export function StatCard({ label, value, total, color }: {
  label: string;
  value: number;
  total?: number;
  color?: string;
}) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-3 text-center">
      <p className={`text-xl font-display font-bold tabular-nums ${color ?? 'text-arc-text-1'}`}>
        {value}
        {total != null && total !== value && (
          <span className="text-sm font-normal text-arc-text-3">/{total}</span>
        )}
      </p>
      <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mt-0.5">{label}</p>
    </div>
  );
}

/* ── EmptyRow ────────────────────────────────────────────── */

export function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-[var(--arc-card-padding)] py-16 text-center text-sm text-arc-text-3">
        {message}
      </td>
    </tr>
  );
}

/* ── Spinner ─────────────────────────────────────────────── */

export function Spinner() {
  return (
    <div className="flex items-center justify-center h-48" role="status">
      <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
    </div>
  );
}

/* ── TableSpinner (inline) ───────────────────────────────── */

export function TableSpinner({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-16">
        <Spinner />
      </td>
    </tr>
  );
}

/* ── PillFilter ──────────────────────────────────────────── */

export function PillFilter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs uppercase tracking-wider text-arc-text-3">{label}:</span>
      {options.map((f) => (
        <button
          key={f}
          onClick={() => onChange(f)}
          className={[
            'px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-pill)] border transition-colors',
            value === f
              ? 'bg-arc-gold-1/15 text-arc-gold-1 border-arc-gold-1/40'
              : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-2 hover:text-arc-text-2',
          ].join(' ')}
        >
          {f.charAt(0).toUpperCase() + f.slice(1)}
        </button>
      ))}
    </div>
  );
}

/* ── TablePanel wrapper ──────────────────────────────────── */

export function TablePanel({
  title,
  count,
  rightContent,
  children,
}: {
  title: string;
  count?: number;
  rightContent?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 shadow-panel overflow-hidden">
      <div className="px-[var(--arc-card-padding)] py-3 border-b border-arc-border-1 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-arc-text-1">
          {title}
          {count != null && <span className="text-arc-text-3 font-normal ml-1">({count})</span>}
        </h2>
        {rightContent}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

/* ── InlineForm toggle panel ─────────────────────────────── */

export function InlineFormPanel({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 shadow-panel overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full px-[var(--arc-card-padding)] py-3 border-b border-arc-border-1 flex items-center justify-between text-left hover:bg-arc-bg-1/30 transition-colors"
      >
        <span className="text-sm font-semibold text-arc-text-1">{title}</span>
        <span className="text-xs text-arc-text-3">{open ? '\u25B2 Collapse' : '\u25BC Expand'}</span>
      </button>
      {open && (
        <div className="px-[var(--arc-card-padding)] py-4 space-y-3 border-b border-arc-border-1 bg-arc-bg-1/20">
          {children}
        </div>
      )}
    </div>
  );
}

/* ── Form field helpers ──────────────────────────────────── */

export const inputCls = 'w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3';
export const labelCls = 'text-xs uppercase tracking-wider text-arc-text-3 block mb-1';
export const btnPrimary = 'px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors disabled:opacity-50';
export const btnSecondary = 'px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-bg-2 text-arc-text-2 border border-arc-border-2 hover:text-arc-text-1 transition-colors';
export const btnDanger = 'px-3 py-1 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-danger/10 text-arc-danger border border-arc-danger/30 hover:bg-arc-danger/20 transition-colors';
export const btnSuccess = 'px-3 py-1 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-success/10 text-arc-success border border-arc-success/30 hover:bg-arc-success/20 transition-colors';

export function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      {children}
    </div>
  );
}

/* ── Action button ───────────────────────────────────────── */

export function ActionButton({
  label,
  submittingLabel,
  submitting,
  onClick,
  className,
  confirm: confirmMsg,
}: {
  label: string;
  submittingLabel?: string;
  submitting: boolean;
  onClick: () => void;
  className: string;
  confirm?: string;
}) {
  const handleClick = () => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    onClick();
  };
  return (
    <button onClick={handleClick} disabled={submitting} className={className}>
      {submitting ? (submittingLabel ?? 'Submitting\u2026') : label}
    </button>
  );
}
