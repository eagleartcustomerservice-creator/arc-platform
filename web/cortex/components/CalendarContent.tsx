'use client';

import { useState } from 'react';
import { useCalendar } from '@/lib/personalAI/useCalendar';
import type { CalendarEvent } from '@/lib/personalAI/calendarClient';

const COLOR_MAP: Record<string, { bg: string; border: string; text: string }> = {
  blue:   { bg: 'bg-blue-500/10',   border: 'border-blue-500/40',   text: 'text-blue-300'   },
  gold:   { bg: 'bg-yellow-400/10', border: 'border-yellow-400/40', text: 'text-yellow-300' },
  green:  { bg: 'bg-emerald-500/10',border: 'border-emerald-500/40',text: 'text-emerald-300'},
  purple: { bg: 'bg-purple-500/10', border: 'border-purple-500/40', text: 'text-purple-300' },
  orange: { bg: 'bg-orange-500/10', border: 'border-orange-500/40', text: 'text-orange-300' },
};

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;
const COLOR_DOT: Record<string, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};

const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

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

function AddEventForm({
  date,
  onSave,
  onCancel,
}: {
  date: string;
  onSave: (data: Omit<CalendarEvent, 'id'>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');
  const [duration, setDuration] = useState('30');
  const [color, setColor] = useState<(typeof COLORS)[number]>('blue');

  const handleSave = () => {
    if (!title.trim()) return;
    onSave({ title: title.trim(), date, time, duration_min: parseInt(duration, 10), color });
  };

  return (
    <div className="bg-white/5 border border-white/10 rounded-lg p-3 flex flex-col gap-2 mt-1">
      <input
        className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[11px] text-white/80 w-full"
        placeholder="Event title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-1">
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/70 w-full"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/70 w-full"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
      </div>
      <div className="flex gap-1">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className="w-4 h-4 rounded-full border-2 transition-opacity"
            style={{
              background: COLOR_DOT[c],
              borderColor: COLOR_DOT[c],
              opacity: color === c ? 1 : 0.35,
            }}
          />
        ))}
      </div>
      <div className="flex gap-1 justify-end">
        <button
          onClick={onCancel}
          className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/60"
        >Cancel</button>
        <button
          onClick={handleSave}
          className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1 hover:bg-arc-gold-1/20"
        >Save</button>
      </div>
    </div>
  );
}

function EventCard({ ev, onDelete }: { ev: CalendarEvent; onDelete: () => void }) {
  const c = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
  return (
    <div className={`group relative ${c.bg} border ${c.border} rounded px-2 py-1`}>
      <div className={`text-[8px] font-semibold ${c.text}`}>
        {ev.time} · {ev.title}
      </div>
      <div className="text-[7px] text-white/30">{ev.duration_min}m</div>
      <button
        onClick={onDelete}
        className="absolute top-0.5 right-1 text-[9px] text-white/20 hover:text-white/60 opacity-0 group-hover:opacity-100 transition-opacity"
      >×</button>
    </div>
  );
}

export function CalendarContent() {
  const { loading, error, addEvent, removeEvent, weekEvents } = useCalendar();
  const [view, setView] = useState<'week' | 'day'>('week');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [addingForDay, setAddingForDay] = useState<string | null>(null);

  const wEvents = weekEvents(weekStart);

  const prevWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() - 7);
    setWeekStart(d);
  };
  const nextWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + 7);
    setWeekStart(d);
  };

  const weekLabel = (() => {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 6);
    return `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  if (view === 'day') {
    const dayIso = isoDate(selectedDay);
    const dayEvents = wEvents
      .filter((e) => e.date === dayIso)
      .sort((a, b) => a.time.localeCompare(b.time));
    const prevDay = () => {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() - 1);
      setSelectedDay(d);
    };
    const nextDay = () => {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() + 1);
      setSelectedDay(d);
    };
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
          <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹ prev</button>
          <span className="text-[11px] font-semibold text-arc-gold-1">
            {selectedDay.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </span>
          <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">next ›</button>
        </div>
        <div className="flex items-center justify-end gap-2 px-3 py-1 shrink-0">
          <button onClick={() => setView('week')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Week</button>
          <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Day</button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2">
          {dayEvents.map((ev) => (
            <div key={ev.id} className={`flex gap-2 items-stretch`}>
              <div className="w-8 text-right text-[8px] text-white/25 pt-1 shrink-0">{ev.time}</div>
              <div
                className={`flex-1 ${COLOR_MAP[ev.color]?.bg} border-l-2 rounded-r px-2 py-1.5`}
                style={{ borderLeftColor: COLOR_DOT[ev.color] }}
              >
                <div className={`text-[10px] font-semibold ${COLOR_MAP[ev.color]?.text}`}>{ev.title}</div>
                <div className="text-[8px] text-white/30">{ev.duration_min} min</div>
              </div>
            </div>
          ))}
          {addingForDay === dayIso ? (
            <AddEventForm
              date={dayIso}
              onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
              onCancel={() => setAddingForDay(null)}
            />
          ) : (
            <button
              onClick={() => setAddingForDay(dayIso)}
              className="text-[10px] text-white/25 border border-dashed border-white/10 rounded py-1.5 hover:text-white/50 hover:border-white/25 mt-1"
            >+ Add event</button>
          )}
        </div>
      </div>
    );
  }

  // Week view
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
          <span className="text-[11px] font-medium text-white/70">{weekLabel}</span>
          <button onClick={nextWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
        </div>
        <div className="flex gap-1">
          <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Week</button>
          <button onClick={() => setView('day')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Day</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-7 gap-1 p-3">
          {Array.from({ length: 7 }).map((_, i) => {
            const day = new Date(weekStart);
            day.setDate(weekStart.getDate() + i);
            const iso = isoDate(day);
            const today = isToday(day);
            const dayEvs = wEvents
              .filter((e) => e.date === iso)
              .sort((a, b) => a.time.localeCompare(b.time));

            return (
              <div key={iso}>
                <button
                  className="w-full text-center mb-1.5"
                  onClick={() => { setSelectedDay(day); setView('day'); }}
                >
                  <div className={`text-[9px] font-medium tracking-wide ${today ? 'text-arc-gold-1' : 'text-white/30'}`}>
                    {DAY_LABELS[i]}{today ? ' ●' : ''}
                  </div>
                  <div className={`text-[13px] font-semibold ${today ? 'text-arc-gold-1' : 'text-white/50'}`}>
                    {day.getDate()}
                  </div>
                </button>
                <div className={`flex flex-col gap-1 min-h-[80px] p-1 rounded ${today ? 'bg-arc-gold-1/5 border border-arc-gold-1/10' : ''}`}>
                  {dayEvs.map((ev) => (
                    <EventCard
                      key={ev.id}
                      ev={ev}
                      onDelete={() => removeEvent(ev.id)}
                    />
                  ))}
                  {addingForDay === iso ? (
                    <AddEventForm
                      date={iso}
                      onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
                      onCancel={() => setAddingForDay(null)}
                    />
                  ) : (
                    <button
                      onClick={() => setAddingForDay(iso)}
                      className={`text-[9px] border border-dashed rounded py-0.5 mt-0.5 ${today ? 'text-white/30 border-arc-gold-1/15' : 'text-white/20 border-white/10'} hover:text-white/50`}
                    >+ Add</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
