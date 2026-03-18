'use client';

import { useState, useEffect, useMemo, useCallback, type KeyboardEvent } from 'react';

/**
 * BookingCalendar — Inline month-view calendar for scheduling
 *
 * Purpose-built for the Chroma booking flow. Shows a full month grid
 * with availability dots, month navigation, and WCAG keyboard support.
 * Designed to sit inline on the page (not a dropdown).
 */

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface BookingCalendarProps {
  /** Currently selected date (ISO YYYY-MM-DD) */
  selectedDate: string | null;
  /** Called when user selects a date */
  onDateSelect: (date: string) => void;
  /** Set of ISO date strings that have available slots */
  availableDates: Set<string>;
  /** Called when the displayed month changes so the parent can fetch availability */
  onMonthChange?: (year: number, month: number) => void;
  /** Earliest selectable date (ISO YYYY-MM-DD). Past dates are always disabled. */
  minDate?: string;
  /** Latest selectable date (ISO YYYY-MM-DD) */
  maxDate?: string;
  /** Show shimmer/pulse while availability is loading */
  loading?: boolean;
  /** Accent color — defaults to Chroma cyan #00b4d8 */
  accentColor?: string;
  /** Additional className for the outer container */
  className?: string;
}

/* ------------------------------------------------------------------ */
/*  Date helpers (mirrored from DatePicker.tsx — small & self-contained) */
/* ------------------------------------------------------------------ */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function BookingCalendar({
  selectedDate,
  onDateSelect,
  availableDates,
  onMonthChange,
  minDate,
  maxDate,
  loading = false,
  accentColor = '#00b4d8',
  className = '',
}: BookingCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const minD = toDate(minDate);
  const maxD = toDate(maxDate);

  // Determine initial view month from selectedDate, or today
  const initial = useMemo(() => {
    const base = toDate(selectedDate) || today;
    return { year: base.getFullYear(), month: base.getMonth() };
  }, []);

  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [focusDate, setFocusDate] = useState<Date | null>(null);

  // Notify parent when view month changes
  useEffect(() => {
    onMonthChange?.(viewYear, viewMonth);
  }, [viewYear, viewMonth, onMonthChange]);

  // Is a given date disabled?
  const isDateDisabled = useCallback((d: Date): boolean => {
    // Past dates (before today)
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (d < startOfToday) return true;
    if (minD && d < minD) return true;
    if (maxD && d > maxD) return true;
    return false;
  }, [today, minD, maxD]);

  // Navigate months
  const goToPrevMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 0) {
        setViewYear((y) => y - 1);
        return 11;
      }
      return m - 1;
    });
  }, []);

  const goToNextMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 11) {
        setViewYear((y) => y + 1);
        return 0;
      }
      return m + 1;
    });
  }, []);

  // Can we go to prev month? Disable if it would go before the current month
  const canGoPrev = useMemo(() => {
    const now = new Date();
    return viewYear > now.getFullYear() || (viewYear === now.getFullYear() && viewMonth > now.getMonth());
  }, [viewYear, viewMonth]);

  // Select a date
  const handleSelect = useCallback((day: number) => {
    const d = new Date(viewYear, viewMonth, day);
    if (isDateDisabled(d)) return;
    onDateSelect(formatISO(d));
  }, [viewYear, viewMonth, isDateDisabled, onDateSelect]);

  // Keyboard navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const current = focusDate || toDate(selectedDate) || today;
    let next = new Date(current);

    switch (e.key) {
      case 'ArrowLeft':  next.setDate(next.getDate() - 1); break;
      case 'ArrowRight': next.setDate(next.getDate() + 1); break;
      case 'ArrowUp':    next.setDate(next.getDate() - 7); break;
      case 'ArrowDown':  next.setDate(next.getDate() + 7); break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (focusDate && !isDateDisabled(focusDate)) {
          handleSelect(focusDate.getDate());
        }
        return;
      case 'Escape':
        e.preventDefault();
        setFocusDate(null);
        return;
      default:
        return;
    }

    e.preventDefault();
    setFocusDate(next);

    // Navigate view if focus leaves current month
    if (next.getMonth() !== viewMonth || next.getFullYear() !== viewYear) {
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
    }
  }, [focusDate, selectedDate, today, viewMonth, viewYear, isDateDisabled, handleSelect]);

  // Build calendar grid cells
  const calendarCells = useMemo(() => {
    const daysInMonth = getDaysInMonth(viewYear, viewMonth);
    const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const selectedD = toDate(selectedDate);

  return (
    <div
      className={`bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 ${className}`}
      role="region"
      aria-label="Booking calendar"
    >
      {/* Month/year header */}
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={goToPrevMonth}
          disabled={!canGoPrev}
          aria-label="Previous month"
          className="p-1.5 rounded-[var(--arc-radius-small)] text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none">
            <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="text-sm font-semibold text-arc-text-1">
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={goToNextMonth}
          aria-label="Next month"
          className="p-1.5 rounded-[var(--arc-radius-small)] text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none">
            <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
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
      <div
        className={`grid grid-cols-7 ${loading ? 'animate-pulse' : ''}`}
        role="grid"
        aria-label={`${MONTHS[viewMonth]} ${viewYear}`}
        onKeyDown={handleKeyDown}
      >
        {calendarCells.map((day, i) => {
          if (day === null) return <div key={`empty-${i}`} className="h-10" />;

          const cellDate = new Date(viewYear, viewMonth, day);
          const iso = formatISO(cellDate);
          const isToday = isSameDay(cellDate, today);
          const isSelected = selectedD ? isSameDay(cellDate, selectedD) : false;
          const isFocused = focusDate ? isSameDay(cellDate, focusDate) : false;
          const disabled = isDateDisabled(cellDate);
          const hasSlots = availableDates.has(iso);

          return (
            <button
              key={day}
              type="button"
              onClick={() => handleSelect(day)}
              disabled={disabled}
              tabIndex={isFocused || (isSelected && !focusDate) ? 0 : -1}
              aria-label={`${MONTHS[viewMonth]} ${day}, ${viewYear}${hasSlots ? ' — slots available' : ''}`}
              aria-selected={isSelected}
              className={[
                'relative w-10 h-10 mx-auto rounded-[var(--arc-radius-small)] text-[0.8125rem]',
                'flex flex-col items-center justify-center transition-all duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-1',
                disabled
                  ? 'text-arc-text-3/30 cursor-not-allowed'
                  : isSelected
                    ? 'font-semibold text-white'
                    : isToday
                      ? 'font-semibold'
                      : isFocused
                        ? 'bg-arc-bg-3 text-arc-text-1'
                        : hasSlots
                          ? 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
                          : 'text-arc-text-3 hover:bg-arc-bg-3',
              ].join(' ')}
              style={{
                ...(isSelected && !disabled ? { backgroundColor: accentColor } : {}),
                ...(isToday && !isSelected && !disabled ? { boxShadow: `inset 0 0 0 1px ${accentColor}60` } : {}),
                ...(!disabled ? { outlineColor: accentColor } : {}),
              }}
            >
              <span>{day}</span>
              {/* Availability dot */}
              {hasSlots && !isSelected && !disabled && (
                <span
                  className="absolute bottom-1 w-1 h-1 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-3 pt-3 border-t border-arc-border-1">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentColor }} />
          <span className="text-[0.6875rem] text-arc-text-3">Available</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-[var(--arc-radius-small)] text-white text-[0.5625rem] font-semibold flex items-center justify-center" style={{ backgroundColor: accentColor }}>
            D
          </span>
          <span className="text-[0.6875rem] text-arc-text-3">Selected</span>
        </div>
      </div>
    </div>
  );
}

export default BookingCalendar;
