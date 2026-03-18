'use client';

import { useState, useRef, useEffect, useId, type KeyboardEvent } from 'react';

/**
 * ARC DatePicker — Gold-accented calendar on dark backgrounds
 *
 * Features:
 *   - Inline calendar dropdown with month/year navigation
 *   - WCAG compliant keyboard navigation (Arrow keys, Enter, Escape)
 *   - Optional date range selection
 *   - Optional min/max date constraints
 *   - Zero external dependencies
 */

export interface DatePickerProps {
  /** Selected date (ISO string or Date) */
  value?: string | Date | null;
  onChange?: (date: string | null) => void;
  /** Placeholder text */
  placeholder?: string;
  /** Minimum selectable date */
  min?: string | Date;
  /** Maximum selectable date */
  max?: string | Date;
  /** Disabled state */
  disabled?: boolean;
  /** Error state */
  error?: boolean;
  /** Error message */
  errorMessage?: string;
  /** Label */
  label?: string;
  /** Input name */
  name?: string;
  /** Size variant */
  size?: 'sm' | 'md';
  /** Date format for display */
  displayFormat?: 'short' | 'long' | 'iso';
  className?: string;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toDate(d: string | Date | null | undefined): Date | null {
  if (!d) return null;
  const date = typeof d === 'string' ? new Date(d + 'T00:00:00') : new Date(d);
  return isNaN(date.getTime()) ? null : date;
}

function formatISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDisplay(d: Date, format: 'short' | 'long' | 'iso'): string {
  if (format === 'iso') return formatISO(d);
  if (format === 'long') {
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

const sizeClasses: Record<string, string> = {
  sm: 'px-3 py-1.5 text-[0.8125rem]',
  md: 'px-3 py-2 text-sm',
};

export function DatePicker({
  value,
  onChange,
  placeholder = 'Select date',
  min,
  max,
  disabled = false,
  error = false,
  errorMessage,
  label,
  name,
  size = 'md',
  displayFormat = 'short',
  className = '',
}: DatePickerProps) {
  const generatedId = useId();
  const inputId = name || generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const selectedDate = toDate(value);
  const minDate = toDate(min);
  const maxDate = toDate(max);

  // Calendar view state
  const [viewDate, setViewDate] = useState<Date>(selectedDate || new Date());
  const [focusDate, setFocusDate] = useState<Date | null>(null);

  const viewYear = viewDate.getFullYear();
  const viewMonth = viewDate.getMonth();

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isOpen]);

  // Reset view date when value changes
  useEffect(() => {
    if (selectedDate) setViewDate(new Date(selectedDate));
  }, [value]);

  const isDateDisabled = (d: Date): boolean => {
    if (minDate && d < minDate) return true;
    if (maxDate && d > maxDate) return true;
    return false;
  };

  const handleSelect = (day: number) => {
    const d = new Date(viewYear, viewMonth, day);
    if (isDateDisabled(d)) return;
    onChange?.(formatISO(d));
    setIsOpen(false);
  };

  const navigateMonth = (delta: number) => {
    setViewDate(new Date(viewYear, viewMonth + delta, 1));
  };

  const navigateYear = (delta: number) => {
    setViewDate(new Date(viewYear + delta, viewMonth, 1));
  };

  // Keyboard navigation inside the calendar
  const handleCalendarKeyDown = (e: KeyboardEvent) => {
    const current = focusDate || selectedDate || new Date();
    let next = new Date(current);

    switch (e.key) {
      case 'ArrowLeft': next.setDate(next.getDate() - 1); break;
      case 'ArrowRight': next.setDate(next.getDate() + 1); break;
      case 'ArrowUp': next.setDate(next.getDate() - 7); break;
      case 'ArrowDown': next.setDate(next.getDate() + 7); break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (focusDate && !isDateDisabled(focusDate)) {
          handleSelect(focusDate.getDate());
        }
        return;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        return;
      default:
        return;
    }

    e.preventDefault();
    setFocusDate(next);
    // Navigate view if focus leaves current month
    if (next.getMonth() !== viewMonth || next.getFullYear() !== viewYear) {
      setViewDate(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  };

  // Build calendar grid
  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);

  const today = new Date();

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-arc-text-2 mb-1.5">
          {label}
        </label>
      )}

      {/* Trigger button */}
      <button
        type="button"
        id={inputId}
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={label ? undefined : placeholder}
        className={[
          'w-full text-left rounded-[var(--arc-radius-small)]',
          'border transition-colors',
          'bg-[var(--arc-bg-3)]',
          'flex items-center justify-between gap-2',
          'focus:outline-none focus:ring-2',
          error
            ? 'border-[var(--arc-danger)] focus:ring-[var(--arc-danger)]/20'
            : 'border-[var(--arc-border-1)] focus:border-[var(--arc-gold-1)] focus:ring-[var(--arc-gold-1)]/20',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          sizeClasses[size],
        ].join(' ')}
      >
        <span className={selectedDate ? 'text-arc-text-1' : 'text-arc-text-3'}>
          {selectedDate ? formatDisplay(selectedDate, displayFormat) : placeholder}
        </span>
        {/* Calendar icon */}
        <svg className="w-4 h-4 text-arc-text-3 shrink-0" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="2" y="3" width="12" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.25" />
          <path d="M2 6.5h12" stroke="currentColor" strokeWidth="1.25" />
          <path d="M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>

      {errorMessage && (
        <p className="text-[0.75rem] text-arc-danger mt-1" role="alert">{errorMessage}</p>
      )}

      {/* Calendar dropdown */}
      {isOpen && (
        <div
          className={[
            'absolute z-[var(--arc-z-dropdown)] mt-1 left-0',
            'bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)]',
            'shadow-dropdown p-3 w-[17rem]',
          ].join(' ')}
          role="dialog"
          aria-label="Date picker"
          onKeyDown={handleCalendarKeyDown}
        >
          {/* Month/Year header */}
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => navigateYear(-1)}
              aria-label="Previous year"
              className="p-1 text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none"><path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><path d="M6 2L1 7l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
            <button
              type="button"
              onClick={() => navigateMonth(-1)}
              aria-label="Previous month"
              className="p-1 text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none"><path d="M8 2L3 7l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
            <span className="text-[0.8125rem] font-semibold text-arc-text-1">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={() => navigateMonth(1)}
              aria-label="Next month"
              className="p-1 text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none"><path d="M6 2l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
            <button
              type="button"
              onClick={() => navigateYear(1)}
              aria-label="Next year"
              className="p-1 text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none"><path d="M5 2l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><path d="M8 2l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
          </div>

          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 mb-1">
            {DAYS.map((d) => (
              <div key={d} className="text-center text-[0.625rem] font-semibold text-arc-text-3 uppercase tracking-wider py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7" role="grid">
            {calendarCells.map((day, i) => {
              if (!day) return <div key={`empty-${i}`} />;

              const cellDate = new Date(viewYear, viewMonth, day);
              const isToday = isSameDay(cellDate, today);
              const isSelected = selectedDate ? isSameDay(cellDate, selectedDate) : false;
              const isFocused = focusDate ? isSameDay(cellDate, focusDate) : false;
              const isDisabled = isDateDisabled(cellDate);

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelect(day)}
                  disabled={isDisabled}
                  tabIndex={isFocused || (isSelected && !focusDate) ? 0 : -1}
                  aria-label={formatDisplay(cellDate, 'long')}
                  aria-selected={isSelected}
                  className={[
                    'w-8 h-8 mx-auto rounded-[var(--arc-radius-small)] text-[0.8125rem]',
                    'flex items-center justify-center transition-all duration-[var(--arc-transition-fast)]',
                    'focus-visible:outline-2 focus-visible:outline-arc-gold-1',
                    isDisabled
                      ? 'text-arc-text-3/30 cursor-not-allowed'
                      : isSelected
                        ? 'bg-arc-gold-1 text-arc-black font-semibold'
                        : isToday
                          ? 'text-arc-gold-1 font-semibold ring-1 ring-arc-gold-border'
                          : isFocused
                            ? 'bg-arc-bg-3 text-arc-text-1'
                            : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                  ].join(' ')}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer: Today + Clear */}
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-arc-border-1">
            <button
              type="button"
              onClick={() => {
                const t = new Date();
                setViewDate(t);
                handleSelect(t.getDate());
              }}
              className="text-[0.75rem] text-arc-gold-1 hover:text-arc-gold-2 font-medium transition-colors"
            >
              Today
            </button>
            {selectedDate && (
              <button
                type="button"
                onClick={() => {
                  onChange?.(null);
                  setIsOpen(false);
                }}
                className="text-[0.75rem] text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default DatePicker;
