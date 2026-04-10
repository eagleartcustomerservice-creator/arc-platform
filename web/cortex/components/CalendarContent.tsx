'use client';

import { useEffect, useRef, useState } from 'react';
import { useCalendar } from '@/lib/personalAI/useCalendar';
import type { CalendarEvent } from '@/lib/personalAI/calendarClient';

const COLOR_MAP: Record<string, { bg: string; border: string; text: string }> = {
  blue:   { bg: 'rgba(59,130,246,0.15)',   border: '#3b82f6', text: '#93c5fd' },
  gold:   { bg: 'rgba(232,201,122,0.15)',  border: '#e8c97a', text: '#e8c97a' },
  green:  { bg: 'rgba(34,197,94,0.15)',    border: '#22c55e', text: '#6ee7b7' },
  purple: { bg: 'rgba(168,85,247,0.15)',   border: '#a855f7', text: '#d8b4fe' },
  orange: { bg: 'rgba(249,115,22,0.15)',   border: '#f97316', text: '#fdba74' },
};

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;

const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const HOUR_H = 52; // px per hour
const HOURS = Array.from({ length: 24 }, (_, i) => i);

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

function isToday(d: Date): boolean {
  return isoDate(d) === isoDate(new Date());
}

function nowMinutes(): number {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

function eventTop(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h + m / 60) * HOUR_H;
}

function eventHeight(duration_min: number): number {
  return Math.max((duration_min / 60) * HOUR_H, 18);
}

function AddEventForm({
  date, defaultTime = '09:00',
  onSave, onCancel,
}: {
  date: string; defaultTime?: string;
  onSave: (data: Omit<CalendarEvent, 'id'>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState(defaultTime);
  const [duration, setDuration] = useState('60');
  const [color, setColor] = useState<(typeof COLORS)[number]>('blue');

  const handleSave = () => {
    if (!title.trim()) return;
    onSave({ title: title.trim(), date, time, duration_min: parseInt(duration, 10) || 60, color });
  };

  return (
    <div className="bg-[#1a1a1a] border border-white/15 rounded-lg p-3 flex flex-col gap-2 shadow-xl z-50" style={{ minWidth: 200 }}>
      <input
        className="bg-white/5 border border-white/15 rounded px-2 py-1.5 text-[11px] text-white/80 w-full outline-none focus:border-white/30"
        placeholder="Event title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-1">
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full outline-none focus:border-white/30"
          value={time} onChange={(e) => setTime(e.target.value)}
          placeholder="09:00"
        />
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full outline-none focus:border-white/30"
          value={duration} onChange={(e) => setDuration(e.target.value)}
          placeholder="60 min"
        />
      </div>
      <div className="flex gap-1.5">
        {COLORS.map((c) => (
          <button key={c} onClick={() => setColor(c)}
            className="w-4 h-4 rounded-full transition-all"
            style={{
              background: COLOR_MAP[c].border,
              opacity: color === c ? 1 : 0.3,
              transform: color === c ? 'scale(1.25)' : 'scale(1)',
            }}
          />
        ))}
      </div>
      <div className="flex gap-1 justify-end">
        <button onClick={onCancel} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/60">Cancel</button>
        <button onClick={handleSave} className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1 hover:bg-arc-gold-1/20">Save</button>
      </div>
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
  const gridRef = useRef<HTMLDivElement>(null);
  const [nowPct, setNowPct] = useState(nowMinutes());

  const wEvents = weekEvents(weekStart);

  // Scroll to current time on mount
  useEffect(() => {
    if (gridRef.current) {
      const scrollTo = Math.max(0, (new Date().getHours() - 2) * HOUR_H);
      gridRef.current.scrollTop = scrollTo;
    }
  }, []);

  // Update NOW indicator every minute
  useEffect(() => {
    const id = setInterval(() => setNowPct(nowMinutes()), 60_000);
    return () => clearInterval(id);
  }, []);

  const prevWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d); };
  const nextWeek = () => { const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d); };

  const weekLabel = (() => {
    const end = new Date(weekStart); end.setDate(end.getDate() + 6);
    return `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  // ── Day view ─────────────────────────────────────────────────────────────
  if (view === 'day') {
    const dayIso = isoDate(selectedDay);
    const dayEvents = wEvents.filter((e) => e.date === dayIso).sort((a, b) => a.time.localeCompare(b.time));
    const todayDay = isToday(selectedDay);
    const nowTop = (nowPct / 60) * HOUR_H;

    const prevDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() - 1); setSelectedDay(d); };
    const nextDay = () => { const d = new Date(selectedDay); d.setDate(d.getDate() + 1); setSelectedDay(d); };

    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Header */}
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

        {/* Time grid - day */}
        <div ref={gridRef} className="flex-1 overflow-y-auto">
          <div className="flex" style={{ height: 24 * HOUR_H }}>
            {/* Time gutter */}
            <div className="w-10 shrink-0 relative select-none">
              {HOURS.map((h) => (
                <div key={h} className="absolute right-2 text-[8px] text-white/20 leading-none"
                  style={{ top: h * HOUR_H - 5 }}>
                  {h === 0 ? '' : `${h}:00`}
                </div>
              ))}
            </div>
            {/* Day column */}
            <div className="flex-1 relative border-l border-white/5">
              {/* Hour lines */}
              {HOURS.map((h) => (
                <div key={h} className="absolute left-0 right-0 border-t border-white/5"
                  style={{ top: h * HOUR_H }} />
              ))}
              {/* Half-hour lines */}
              {HOURS.map((h) => (
                <div key={`h${h}`} className="absolute left-0 right-0 border-t border-white/[0.03]"
                  style={{ top: h * HOUR_H + HOUR_H / 2 }} />
              ))}
              {/* NOW line */}
              {todayDay && (
                <div className="absolute left-0 right-0 z-20 flex items-center" style={{ top: nowTop }}>
                  <div className="w-1.5 h-1.5 rounded-full bg-red-400 -ml-[3px] shrink-0" />
                  <div className="flex-1 h-px bg-red-400/60" />
                </div>
              )}
              {/* Events */}
              {dayEvents.map((ev) => {
                const c = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
                return (
                  <div key={ev.id} className="absolute left-1 right-1 rounded px-1.5 py-1 group cursor-default overflow-hidden"
                    style={{ top: eventTop(ev.time), height: eventHeight(ev.duration_min), background: c.bg, borderLeft: `2px solid ${c.border}` }}>
                    <div className="text-[9px] font-semibold leading-tight truncate" style={{ color: c.text }}>{ev.time} {ev.title}</div>
                    {ev.duration_min >= 30 && <div className="text-[7px] text-white/30">{ev.duration_min}m</div>}
                    <button onClick={() => removeEvent(ev.id)}
                      className="absolute top-0.5 right-1 text-[9px] text-white/20 hover:text-white/70 opacity-0 group-hover:opacity-100 transition-opacity">×</button>
                  </div>
                );
              })}
              {/* Click to add */}
              {addingForDay === dayIso ? null : (
                <div className="absolute inset-0 z-10"
                  onClick={(e) => {
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    const y = e.clientY - rect.top;
                    const totalMin = Math.round((y / HOUR_H) * 60 / 30) * 30;
                    const h = Math.floor(totalMin / 60);
                    const m = totalMin % 60;
                    const pad = (n: number) => String(n).padStart(2, '0');
                    setAddingTime(`${pad(Math.min(h, 23))}:${pad(m)}`);
                    setAddingForDay(dayIso);
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Add form overlay */}
        {addingForDay === dayIso && (
          <div className="absolute bottom-4 right-4 z-50">
            <AddEventForm
              date={dayIso}
              defaultTime={addingTime}
              onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
              onCancel={() => setAddingForDay(null)}
            />
          </div>
        )}
      </div>
    );
  }

  // ── Week view ─────────────────────────────────────────────────────────────
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const nowTop = (nowPct / 60) * HOUR_H;
  const todayIso = isoDate(new Date());

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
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

      {/* Day header row */}
      <div className="flex shrink-0 border-b border-white/10">
        <div className="w-10 shrink-0" />
        {days.map((day, i) => {
          const today = isToday(day);
          return (
            <button key={i} className="flex-1 py-1.5 text-center hover:bg-white/[0.02]"
              onClick={() => { setSelectedDay(day); setView('day'); }}>
              <div className={`text-[8px] font-medium tracking-widest ${today ? 'text-arc-gold-1' : 'text-white/25'}`}>
                {DAY_LABELS[i]}
              </div>
              <div className={`text-[14px] font-semibold leading-tight ${today ? 'text-arc-gold-1' : 'text-white/50'}`}>
                {day.getDate()}
              </div>
              {today && <div className="w-1 h-1 rounded-full bg-arc-gold-1 mx-auto mt-0.5" />}
            </button>
          );
        })}
      </div>

      {/* Time grid */}
      <div ref={gridRef} className="flex-1 overflow-y-auto">
        <div className="flex" style={{ height: 24 * HOUR_H }}>
          {/* Time gutter */}
          <div className="w-10 shrink-0 relative select-none">
            {HOURS.map((h) => (
              <div key={h} className="absolute right-2 text-[8px] text-white/20 leading-none"
                style={{ top: h * HOUR_H - 5 }}>
                {h === 0 ? '' : `${h}:00`}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((day, i) => {
            const iso = isoDate(day);
            const today = iso === todayIso;
            const dayEvs = wEvents.filter((e) => e.date === iso);

            return (
              <div key={i} className={`flex-1 relative border-l border-white/5 ${today ? 'bg-arc-gold-1/[0.02]' : ''}`}>
                {/* Hour lines */}
                {HOURS.map((h) => (
                  <div key={h} className="absolute left-0 right-0 border-t border-white/5"
                    style={{ top: h * HOUR_H }} />
                ))}
                {/* Half-hour lines */}
                {HOURS.map((h) => (
                  <div key={`h${h}`} className="absolute left-0 right-0 border-t border-white/[0.03]"
                    style={{ top: h * HOUR_H + HOUR_H / 2 }} />
                ))}
                {/* NOW indicator */}
                {today && (
                  <div className="absolute left-0 right-0 z-20 flex items-center pointer-events-none" style={{ top: nowTop }}>
                    <div className="w-1.5 h-1.5 rounded-full bg-red-400 -ml-[3px] shrink-0" />
                    <div className="flex-1 h-px bg-red-400/50" />
                  </div>
                )}
                {/* Events */}
                {dayEvs.map((ev) => {
                  const c = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
                  return (
                    <div key={ev.id} className="absolute left-0.5 right-0.5 rounded px-1 py-0.5 group cursor-default overflow-hidden z-10"
                      style={{ top: eventTop(ev.time), height: eventHeight(ev.duration_min), background: c.bg, borderLeft: `2px solid ${c.border}` }}>
                      <div className="text-[8px] font-semibold leading-tight truncate" style={{ color: c.text }}>{ev.title}</div>
                      {ev.duration_min >= 45 && <div className="text-[7px] text-white/25">{ev.time}</div>}
                      <button onClick={() => removeEvent(ev.id)}
                        className="absolute top-0.5 right-0.5 text-[8px] text-white/20 hover:text-white/70 opacity-0 group-hover:opacity-100 transition-opacity leading-none">×</button>
                    </div>
                  );
                })}
                {/* Click to add */}
                {addingForDay === iso ? null : (
                  <div className="absolute inset-0 z-10"
                    onClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const y = e.clientY - rect.top;
                      const totalMin = Math.round((y / HOUR_H) * 60 / 30) * 30;
                      const h = Math.floor(totalMin / 60);
                      const m = totalMin % 60;
                      const pad = (n: number) => String(n).padStart(2, '0');
                      setAddingTime(`${pad(Math.min(h, 23))}:${pad(m)}`);
                      setAddingForDay(iso);
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add form overlay */}
      {addingForDay && (
        <div className="absolute bottom-4 right-4 z-50">
          <AddEventForm
            date={addingForDay}
            defaultTime={addingTime}
            onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
            onCancel={() => setAddingForDay(null)}
          />
        </div>
      )}
    </div>
  );
}
