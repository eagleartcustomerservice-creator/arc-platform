'use client';

import { useEffect, useRef, useState } from 'react';
import { useCalendar } from '@/lib/personalAI/useCalendar';
import type { CalendarEvent } from '@/lib/personalAI/calendarClient';

const COLOR_MAP: Record<string, { bg: string; border: string; text: string }> = {
  blue:   { bg: 'rgba(59,130,246,0.15)',  border: '#3b82f6', text: '#93c5fd' },
  gold:   { bg: 'rgba(232,201,122,0.15)', border: '#e8c97a', text: '#e8c97a' },
  green:  { bg: 'rgba(34,197,94,0.15)',   border: '#22c55e', text: '#6ee7b7' },
  purple: { bg: 'rgba(168,85,247,0.15)',  border: '#a855f7', text: '#d8b4fe' },
  orange: { bg: 'rgba(249,115,22,0.15)',  border: '#f97316', text: '#fdba74' },
};

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;
const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DAY_MINS = 24 * 60;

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

// Shared time-grid body — used by both week and day view
function TimeGrid({ children, onColumnClick, isAdding }: {
  children: React.ReactNode;
  onColumnClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  isAdding: boolean;
}) {
  return (
    <div className="flex h-full">
      {/* Hour gutter */}
      <div className="w-9 shrink-0 relative select-none border-r border-white/15">
        {HOURS.map((h) => (
          // Only label every 3 hours to avoid clutter
          h % 3 === 0 ? (
            <div key={h} className="absolute right-1.5 text-[7px] text-white/20 leading-none"
              style={{ top: `calc(${pct(h * 60)} - 4px)` }}>
              {formatHour(h)}
            </div>
          ) : null
        ))}
      </div>
      {children}
    </div>
  );
}

function DayColumn({ iso, events, today, onRemove, addingForDay, onAddClick, addingTime, onAddSave, onAddCancel }: {
  iso: string; events: CalendarEvent[]; today: boolean;
  onRemove: (id: string) => void;
  addingForDay: string | null; onAddClick: (time: string) => void;
  addingTime: string; onAddSave: (data: Omit<CalendarEvent, 'id'>) => void; onAddCancel: () => void;
}) {
  const adding = addingForDay === iso;
  return (
    <div className={`flex-1 relative border-l-2 ${today ? 'border-arc-gold-1/30 bg-arc-gold-1/[0.04]' : 'border-white/15'}`}>
      {/* Hour lines — visible */}
      {HOURS.map((h) => (
        <div key={h} className="absolute left-0 right-0 border-t border-white/20"
          style={{ top: pct(h * 60) }} />
      ))}
      {/* Half-hour lines — subtle */}
      {HOURS.map((h) => (
        <div key={`hh${h}`} className="absolute left-0 right-0 border-t border-white/[0.06]"
          style={{ top: pct(h * 60 + 30) }} />
      ))}
      {/* NOW indicator */}
      {today && (
        <div className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
          style={{ top: nowPct() }}>
          <div className="w-1.5 h-1.5 rounded-full bg-red-400 -ml-[3px] shrink-0" />
          <div className="flex-1 h-px bg-red-400/50" />
        </div>
      )}
      {/* Events */}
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
      {/* Click-to-add overlay */}
      {!adding && (
        <div className="absolute inset-0 z-10 cursor-crosshair"
          onClick={(e) => onAddClick(clickToTime(e))} />
      )}
    </div>
  );
}

export function CalendarContent() {
  const { loading, error, addEvent, removeEvent, weekEvents } = useCalendar();
  const [view, setView] = useState<'week' | 'day'>('week');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [addingForDay, setAddingForDay] = useState<string | null>(null);
  const [addingTime, setAddingTime] = useState('09:00');
  const [, setTick] = useState(0);

  const wEvents = weekEvents(weekStart);

  // Refresh NOW indicator every minute
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const prevWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d); };
  const nextWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d); };

  const weekLabel = (() => {
    const end = new Date(weekStart); end.setDate(end.getDate() + 6);
    return `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  const openAdd = (iso: string) => (time: string) => {
    setAddingTime(time); setAddingForDay(iso);
  };
  const closeAdd = () => setAddingForDay(null);
  const saveAdd = async (data: Omit<CalendarEvent, 'id'>) => { await addEvent(data); closeAdd(); };

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d;
  });

  // ── Day view ──────────────────────────────────────────────────────────────
  if (view === 'day') {
    const dayIso = isoDate(selectedDay);
    const dayEvents = wEvents.filter((e) => e.date === dayIso);
    const today = isToday(selectedDay);

    const prevDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() - 1); setSelectedDay(d); };
    const nextDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() + 1); setSelectedDay(d); };

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
            <span className="text-[11px] font-semibold text-arc-gold-1">
              {selectedDay.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </span>
            <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
          </div>
          <div className="flex gap-1">
            <button onClick={() => setView('week')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Week</button>
            <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Day</button>
          </div>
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

  // ── Week view ─────────────────────────────────────────────────────────────
  const todayIso = isoDate(new Date());

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Nav */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
          <span className="text-[11px] font-medium text-white/60">{weekLabel}</span>
          <button onClick={nextWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
        </div>
        <div className="flex gap-1">
          <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Week</button>
          <button onClick={() => setView('day')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Day</button>
        </div>
      </div>

      {/* Day headers */}
      <div className="flex shrink-0 border-b border-white/20">
        <div className="w-9 shrink-0 border-r border-white/15" />
        {days.map((day, i) => {
          const today = isToday(day);
          return (
            <button key={i} className="flex-1 py-1.5 text-center hover:bg-white/[0.02] transition-colors"
              onClick={() => { setSelectedDay(day); setView('day'); }}>
              <div className={`text-[8px] font-medium tracking-widest ${today ? 'text-arc-gold-1' : 'text-white/25'}`}>{DAY_LABELS[i]}</div>
              <div className={`text-[13px] font-semibold leading-tight ${today ? 'text-arc-gold-1' : 'text-white/50'}`}>{day.getDate()}</div>
              {today && <div className="w-1 h-1 rounded-full bg-arc-gold-1 mx-auto mt-0.5" />}
            </button>
          );
        })}
      </div>

      {/* Time grid — no scroll, fills remaining height */}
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

      {/* Add form */}
      {addingForDay && (
        <div className="absolute bottom-4 right-4 z-50">
          <AddEventForm date={addingForDay} defaultTime={addingTime} onSave={saveAdd} onCancel={closeAdd} />
        </div>
      )}
    </div>
  );
}
