'use client';

import { useEffect, useState } from 'react';
import { useCalendar } from '@/lib/personalAI/useCalendar';
import type { CalendarEvent } from '@/lib/personalAI/calendarClient';
import { holidaysByDate } from '@/lib/personalAI/holidays';
import type { Holiday } from '@/lib/personalAI/holidays';

// ── Color maps ────────────────────────────────────────────────────────────────

const COLOR_MAP: Record<string, { bg: string; border: string; text: string }> = {
  blue:   { bg: 'rgba(59,130,246,0.15)',  border: '#3b82f6', text: '#93c5fd' },
  gold:   { bg: 'rgba(232,201,122,0.15)', border: '#e8c97a', text: '#e8c97a' },
  green:  { bg: 'rgba(34,197,94,0.15)',   border: '#22c55e', text: '#6ee7b7' },
  purple: { bg: 'rgba(168,85,247,0.15)',  border: '#a855f7', text: '#d8b4fe' },
  orange: { bg: 'rgba(249,115,22,0.15)',  border: '#f97316', text: '#fdba74' },
};

const HOLIDAY_COLORS: Record<Holiday['type'], string> = {
  federal:     '#f87171',  // soft red
  cultural:    '#e8c97a',  // gold
  observance:  '#5eead4',  // teal
};

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;
const DAY_LABELS   = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MONTH_LABELS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const HOURS   = Array.from({ length: 24 }, (_, i) => i);
const DAY_MINS = 24 * 60;

// ── Pure helpers ──────────────────────────────────────────────────────────────

function formatHour(h: number): string {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const ampm = h < 12 ? 'AM' : 'PM';
  const hour = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return m === 0 ? `${hour} ${ampm}` : `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
}

function pct(minutes: number): string { return `${(minutes / DAY_MINS) * 100}%`; }
function eventTopPct(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return pct(h * 60 + m);
}
function eventHeightPct(duration_min: number): string {
  return `${Math.max((duration_min / DAY_MINS) * 100, 1.2)}%`;
}
function nowPct(): string { return pct(new Date().getHours() * 60 + new Date().getMinutes()); }

function getMonday(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  mon.setHours(0, 0, 0, 0);
  return mon;
}

function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isToday(d: Date): boolean { return isoDate(d) === isoDate(new Date()); }

function clickToTime(e: React.MouseEvent<HTMLDivElement>): string {
  const rect = e.currentTarget.getBoundingClientRect();
  const y = e.clientY - rect.top;
  const totalMin = Math.round((y / rect.height) * DAY_MINS / 30) * 30;
  const h = Math.min(Math.floor(totalMin / 60), 23);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ── AddEventForm ──────────────────────────────────────────────────────────────

function AddEventForm({ date, defaultTime = '09:00', onSave, onCancel }: {
  date: string; defaultTime?: string;
  onSave: (data: Omit<CalendarEvent, 'id'>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState(defaultTime);
  const [duration, setDuration] = useState('60');
  const [color, setColor] = useState<(typeof COLORS)[number]>('blue');

  const save = () => {
    if (!title.trim()) return;
    onSave({ title: title.trim(), date, time, duration_min: parseInt(duration, 10) || 60, color });
  };

  return (
    <div className="bg-[#1c1c1e] border border-white/15 rounded-lg p-3 flex flex-col gap-2 shadow-2xl" style={{ minWidth: 210 }}>
      <input
        className="bg-white/5 border border-white/15 rounded px-2 py-1.5 text-[11px] text-white/80 w-full outline-none focus:border-white/30"
        placeholder="Event title" value={title} autoFocus
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <div className="grid grid-cols-2 gap-1">
        <input className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 outline-none focus:border-white/30"
          value={time} onChange={(e) => setTime(e.target.value)} placeholder="09:00" />
        <input className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 outline-none focus:border-white/30"
          value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="60 min" />
      </div>
      <div className="flex gap-1.5">
        {COLORS.map((c) => (
          <button key={c} onClick={() => setColor(c)}
            className="w-4 h-4 rounded-full transition-all"
            style={{ background: COLOR_MAP[c].border, opacity: color === c ? 1 : 0.3, transform: color === c ? 'scale(1.25)' : 'scale(1)' }}
          />
        ))}
      </div>
      <div className="flex gap-1 justify-end">
        <button onClick={onCancel} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/60">Cancel</button>
        <button onClick={save} className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1 hover:bg-arc-gold-1/20">Save</button>
      </div>
    </div>
  );
}

// ── TimeGrid (shared by week and day view) ───────────────────────────────────

function TimeGrid({ children, isAdding }: {
  children: React.ReactNode;
  isAdding: boolean;
}) {
  return (
    <div className="flex h-full">
      <div className="w-9 shrink-0 relative select-none border-r border-white/15">
        {HOURS.map((h) =>
          h % 3 === 0 ? (
            <div key={h} className="absolute right-1.5 text-[7px] text-white/20 leading-none"
              style={{ top: `calc(${pct(h * 60)} - 4px)` }}>
              {formatHour(h)}
            </div>
          ) : null
        )}
      </div>
      {children}
    </div>
  );
}

// ── DayColumn ────────────────────────────────────────────────────────────────

function DayColumn({ iso, events, today, onRemove, addingForDay, onAddClick, addingTime, onAddSave, onAddCancel }: {
  iso: string; events: CalendarEvent[]; today: boolean;
  onRemove: (id: string) => void;
  addingForDay: string | null; onAddClick: (time: string) => void;
  addingTime: string; onAddSave: (data: Omit<CalendarEvent, 'id'>) => void; onAddCancel: () => void;
}) {
  const adding = addingForDay === iso;
  return (
    <div className={`flex-1 relative border-l-2 ${today ? 'border-arc-gold-1/30 bg-arc-gold-1/[0.04]' : 'border-white/15'}`}>
      {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
        <div key={h} className="absolute left-0 right-0 border-t border-white/20"
          style={{ top: pct(h * 60) }} />
      ))}
      {today && (
        <div className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
          style={{ top: nowPct() }}>
          <div className="w-1.5 h-1.5 rounded-full bg-red-400 -ml-[3px] shrink-0" />
          <div className="flex-1 h-px bg-red-400/50" />
        </div>
      )}
      {events.map((ev) => {
        const c = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
        return (
          <div key={ev.id}
            className="absolute left-0.5 right-0.5 rounded px-1 py-px group cursor-default overflow-hidden z-10"
            style={{ top: eventTopPct(ev.time), height: eventHeightPct(ev.duration_min), background: c.bg, borderLeft: `2px solid ${c.border}` }}>
            <div className="text-[7.5px] font-semibold leading-tight truncate" style={{ color: c.text }}>{ev.title}</div>
            <button onClick={() => onRemove(ev.id)}
              className="absolute top-0 right-0.5 text-[8px] text-white/20 hover:text-white/70 opacity-0 group-hover:opacity-100 transition-opacity leading-tight">×</button>
          </div>
        );
      })}
      {!adding && (
        <div className="absolute inset-0 z-10 cursor-crosshair"
          onClick={(e) => onAddClick(clickToTime(e))} />
      )}
    </div>
  );
}

// ── ViewToggle ────────────────────────────────────────────────────────────────

function ViewToggle({ current, onChange }: { current: 'month' | 'week' | 'day'; onChange: (v: 'month' | 'week' | 'day') => void }) {
  const btn = (v: 'month' | 'week' | 'day', label: string) =>
    current === v
      ? <button key={v} className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">{label}</button>
      : <button key={v} onClick={() => onChange(v)} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">{label}</button>;
  return <div className="flex gap-1">{btn('month', 'Month')}{btn('week', 'Week')}{btn('day', 'Day')}</div>;
}

// ── Month view ────────────────────────────────────────────────────────────────

function MonthView({
  monthDate,
  events,
  onPrev,
  onNext,
  onDayClick,
  onViewChange,
}: {
  monthDate: Date;
  events: CalendarEvent[];
  onPrev: () => void;
  onNext: () => void;
  onDayClick: (d: Date) => void;
  onViewChange: (v: 'month' | 'week' | 'day') => void;
}) {
  const year  = monthDate.getFullYear();
  const month = monthDate.getMonth(); // 0-indexed

  // Build holiday lookup for this year (and next/prev if month boundary straddles it)
  const hMap = holidaysByDate(year);
  // Also include adjacent year if needed
  const prevYearHMap = month === 0 ? holidaysByDate(year - 1) : null;
  const nextYearHMap = month === 11 ? holidaysByDate(year + 1) : null;
  const allHolidays = (date: string): Holiday[] => {
    return hMap.get(date) ?? prevYearHMap?.get(date) ?? nextYearHMap?.get(date) ?? [];
  };

  // Build calendar grid (Sun → Sat weeks)
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Grid cells: fill to complete rows of 7
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const cells: Date[] = Array.from({ length: totalCells }, (_, i) => {
    const d = new Date(year, month, 1 - startOffset + i);
    return d;
  });
  const weeks: Date[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const todayIso = isoDate(new Date());

  // Events indexed by date
  const eventsByDate = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const arr = eventsByDate.get(ev.date) ?? [];
    arr.push(ev);
    eventsByDate.set(ev.date, arr);
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={onPrev} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
          <span className="text-[12px] font-semibold text-white/70 min-w-[120px] text-center">
            {MONTH_LABELS[month]} {year}
          </span>
          <button onClick={onNext} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
        </div>
        <ViewToggle current="month" onChange={onViewChange} />
      </div>

      {/* Day-of-week header */}
      <div className="grid grid-cols-7 shrink-0 border-b border-white/10">
        {['SUN','MON','TUE','WED','THU','FRI','SAT'].map((d) => (
          <div key={d} className="py-1 text-center text-[8px] font-semibold tracking-widest text-white/20">{d}</div>
        ))}
      </div>

      {/* Calendar grid — flex rows so every week stretches to fill remaining height */}
      <div className="flex-1 overflow-hidden flex flex-col border-t border-white/[0.06]">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-1 border-b border-white/[0.06] last:border-b-0">
            {week.map((day, di) => {
              const iso       = isoDate(day);
              const inMonth   = day.getMonth() === month;
              const todayCell = iso === todayIso;
              const dayHolidays = allHolidays(iso);
              const dayEvents   = eventsByDate.get(iso) ?? [];

              return (
                <div
                  key={di}
                  onClick={() => onDayClick(day)}
                  className={`flex-1 border-r border-white/[0.06] last:border-r-0 p-1.5 cursor-pointer transition-colors flex flex-col
                    ${inMonth ? 'hover:bg-white/[0.03]' : 'opacity-30'}
                    ${todayCell ? 'bg-arc-gold-1/[0.06]' : ''}
                  `}
                >
                  {/* Date number */}
                  <div className={`text-[11px] font-semibold leading-none mb-1 w-5 h-5 flex items-center justify-center rounded-full shrink-0
                    ${todayCell ? 'bg-arc-gold-1 text-black' : inMonth ? 'text-white/60' : 'text-white/25'}`}>
                    {day.getDate()}
                  </div>

                  {/* Holiday names */}
                  {dayHolidays.slice(0, 2).map((h) => (
                    <div key={h.name}
                      className="text-[8px] leading-tight truncate rounded px-1 py-px mb-0.5 font-medium shrink-0"
                      style={{ color: HOLIDAY_COLORS[h.type], background: `${HOLIDAY_COLORS[h.type]}20` }}>
                      {h.short}
                    </div>
                  ))}

                  {/* Event dots */}
                  {dayEvents.length > 0 && (
                    <div className="flex items-center gap-0.5 flex-wrap mt-auto pt-1">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <div key={ev.id} className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ background: COLOR_MAP[ev.color]?.border ?? '#3b82f6' }} />
                      ))}
                      {dayEvents.length > 3 && (
                        <span className="text-[7px] text-white/30 leading-none">+{dayEvents.length - 3}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Holiday legend */}
      <div className="shrink-0 flex items-center gap-3 px-3 py-1.5 border-t border-white/[0.06]">
        {(['federal','cultural','observance'] as const).map((type) => (
          <div key={type} className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm" style={{ background: HOLIDAY_COLORS[type] }} />
            <span className="text-[8px] text-white/30 capitalize">{type}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main CalendarContent ──────────────────────────────────────────────────────

export function CalendarContent() {
  const { loading, error, events, addEvent, removeEvent, weekEvents } = useCalendar();
  const [view, setView] = useState<'month' | 'week' | 'day'>('week');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [monthDate, setMonthDate] = useState<Date>(() => {
    const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d;
  });
  const [addingForDay, setAddingForDay] = useState<string | null>(null);
  const [addingTime, setAddingTime] = useState('09:00');
  const [, setTick] = useState(0);

  const wEvents = weekEvents(weekStart);

  // Holiday lookup for current week/day view
  const weekYear = weekStart.getFullYear();
  const hMap = holidaysByDate(weekYear);
  // also cover year boundary
  const hMapNext = weekStart.getMonth() >= 11 ? holidaysByDate(weekYear + 1) : null;
  const getHolidaysForDate = (iso: string): import('@/lib/personalAI/holidays').Holiday[] =>
    hMap.get(iso) ?? hMapNext?.get(iso) ?? [];

  // Refresh NOW indicator every minute
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const openAdd = (iso: string) => (time: string) => { setAddingTime(time); setAddingForDay(iso); };
  const closeAdd = () => setAddingForDay(null);
  const saveAdd  = async (data: Omit<CalendarEvent, 'id'>) => { await addEvent(data); closeAdd(); };

  const handleViewChange = (v: 'month' | 'week' | 'day') => {
    if (v === 'day') setSelectedDay(new Date());
    setView(v);
  };

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error)   return <div className="text-red-400 text-sm p-4">{error}</div>;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d;
  });

  // ── Month view ──────────────────────────────────────────────────────────────
  if (view === 'month') {
    return (
      <MonthView
        monthDate={monthDate}
        events={events}
        onPrev={() => { const d = new Date(monthDate); d.setMonth(d.getMonth() - 1); setMonthDate(d); }}
        onNext={() => { const d = new Date(monthDate); d.setMonth(d.getMonth() + 1); setMonthDate(d); }}
        onDayClick={(d) => { setSelectedDay(d); setWeekStart(getMonday(d)); setView('day'); }}
        onViewChange={handleViewChange}
      />
    );
  }

  // ── Day view ────────────────────────────────────────────────────────────────
  if (view === 'day') {
    const dayIso    = isoDate(selectedDay);
    const dayEvents = wEvents.filter((e) => e.date === dayIso);
    const today     = isToday(selectedDay);
    const dayHols   = getHolidaysForDate(dayIso);

    const prevDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() - 1); setSelectedDay(d); setWeekStart(getMonday(d)); };
    const nextDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() + 1); setSelectedDay(d); setWeekStart(getMonday(d)); };

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
            <div>
              <span className="text-[11px] font-semibold text-arc-gold-1">
                {selectedDay.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
              </span>
              {dayHols.length > 0 && (
                <div className="flex items-center gap-1 mt-0.5">
                  {dayHols.map((h) => (
                    <span key={h.name} className="text-[8px] px-1 rounded"
                      style={{ color: HOLIDAY_COLORS[h.type], background: `${HOLIDAY_COLORS[h.type]}20` }}>
                      {h.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
          </div>
          <ViewToggle current="day" onChange={handleViewChange} />
        </div>
        <div className="flex-1 overflow-hidden py-1">
          <TimeGrid isAdding={addingForDay === dayIso}>
            <DayColumn iso={dayIso} events={dayEvents} today={today}
              onRemove={removeEvent} addingForDay={addingForDay}
              onAddClick={openAdd(dayIso)} addingTime={addingTime}
              onAddSave={saveAdd} onAddCancel={closeAdd} />
          </TimeGrid>
        </div>
        {addingForDay === dayIso && (
          <div className="absolute bottom-4 right-4 z-50">
            <AddEventForm date={dayIso} defaultTime={addingTime} onSave={saveAdd} onCancel={closeAdd} />
          </div>
        )}
      </div>
    );
  }

  // ── Week view ───────────────────────────────────────────────────────────────
  const todayIso = isoDate(new Date());

  const weekLabel = (() => {
    const end = new Date(weekStart); end.setDate(end.getDate() + 6);
    return `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  const prevWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d); };
  const nextWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d); };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Nav */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
          <span className="text-[11px] font-medium text-white/60">{weekLabel}</span>
          <button onClick={nextWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
        </div>
        <ViewToggle current="week" onChange={handleViewChange} />
      </div>

      {/* Day headers */}
      <div className="flex shrink-0 border-b border-white/20">
        <div className="w-9 shrink-0 border-r border-white/15" />
        {days.map((day, i) => {
          const today = isToday(day);
          const iso   = isoDate(day);
          const hols  = getHolidaysForDate(iso);
          return (
            <button key={i}
              className="flex-1 py-1.5 text-center hover:bg-white/[0.02] transition-colors"
              onClick={() => { setSelectedDay(day); setView('day'); }}>
              <div className={`text-[8px] font-medium tracking-widest ${today ? 'text-arc-gold-1' : 'text-white/25'}`}>{DAY_LABELS[i]}</div>
              <div className={`text-[13px] font-semibold leading-tight ${today ? 'text-arc-gold-1' : 'text-white/50'}`}>{day.getDate()}</div>
              {today && <div className="w-1 h-1 rounded-full bg-arc-gold-1 mx-auto mt-0.5" />}
              {/* Holiday indicator */}
              {hols.length > 0 && (
                <div className="text-[6.5px] truncate px-0.5 mt-0.5 leading-tight"
                  style={{ color: HOLIDAY_COLORS[hols[0].type] }}>
                  {hols[0].short}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Time grid */}
      <div className="flex-1 overflow-hidden py-1">
        <TimeGrid isAdding={!!addingForDay}>
          {days.map((day, i) => {
            const iso = isoDate(day);
            return (
              <DayColumn key={i} iso={iso} today={iso === todayIso}
                events={wEvents.filter((e) => e.date === iso)}
                onRemove={removeEvent} addingForDay={addingForDay}
                onAddClick={openAdd(iso)} addingTime={addingTime}
                onAddSave={saveAdd} onAddCancel={closeAdd} />
            );
          })}
        </TimeGrid>
      </div>

      {addingForDay && (
        <div className="absolute bottom-4 right-4 z-50">
          <AddEventForm date={addingForDay} defaultTime={addingTime} onSave={saveAdd} onCancel={closeAdd} />
        </div>
      )}
    </div>
  );
}
