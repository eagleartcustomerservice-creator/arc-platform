'use client';

import { useState } from 'react';
import { useRoutine } from '@/lib/personalAI/useRoutine';
import type { ScheduleBlock, Habit } from '@/lib/personalAI/routineClient';

const COLOR_BORDER: Record<string, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};
const COLOR_TEXT: Record<string, string> = {
  blue: 'text-blue-300', gold: 'text-yellow-300', green: 'text-emerald-300',
  purple: 'text-purple-300', orange: 'text-orange-300',
};

function computeStreak(completions: { habit_id: string; date: string; done: boolean }[], habitId: string): number {
  const done = new Set(
    completions.filter((c) => c.habit_id === habitId && c.done).map((c) => c.date)
  );
  let streak = 0;
  const d = new Date();
  d.setDate(d.getDate() - 1);
  while (true) {
    const pad = (n: number) => String(n).padStart(2, '0');
    const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (!done.has(iso)) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

function last14Dates(): string[] {
  const dates: string[] = [];
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  for (let i = 13; i >= 0; i--) {
    const dd = new Date(d);
    dd.setDate(d.getDate() - i);
    dates.push(`${dd.getFullYear()}-${pad(dd.getMonth() + 1)}-${pad(dd.getDate())}`);
  }
  return dates;
}

export function RoutineContent() {
  const {
    day, loading, error, selectedDate, setDate,
    addBlock, addHabit,
    toggleCompletion, timelineItems,
  } = useRoutine();

  const [expandedHabitId, setExpandedHabitId] = useState<string | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const [addType, setAddType] = useState<'block' | 'habit'>('block');
  const [addTitle, setAddTitle] = useState('');
  const [addTime, setAddTime] = useState('09:00');
  const [addDuration, setAddDuration] = useState('30');

  const prevDay = () => {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() - 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    setDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  };
  const nextDay = () => {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    setDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  };

  const dayLabel = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
  });

  const habitCount = day?.habits.length ?? 0;
  const doneCount = day?.completions.filter((c) => c.date === selectedDate && c.done).length ?? 0;
  const blockCount = day?.blocks.length ?? 0;

  const handleAdd = async () => {
    if (!addTitle.trim()) return;
    const dur = parseInt(addDuration, 10) || 30;
    if (addType === 'block') {
      await addBlock({ title: addTitle.trim(), date: selectedDate, time: addTime, duration_min: dur, color: 'blue' });
    } else {
      await addHabit({ title: addTitle.trim(), time: addTime, duration_min: dur, color: 'green' });
    }
    setAddTitle('');
    setAddingOpen(false);
  };

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  const dates14 = last14Dates();
  const completionDoneSet = new Set(
    (day?.completions ?? []).filter((c) => c.done).map((c) => `${c.habit_id}|${c.date}`)
  );

  const todayIso = (() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  })();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Nav */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹ prev</button>
        <span className="text-[11px] font-semibold text-arc-gold-1">{dayLabel}</span>
        <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">next ›</button>
      </div>

      {/* Summary */}
      <div className="flex gap-4 px-3 py-1.5 border-b border-white/5 bg-white/[0.02] shrink-0">
        <span className="text-[9px] text-white/40">
          Habits <span className="text-emerald-400 font-semibold">{doneCount}/{habitCount}</span>
        </span>
        <span className="text-[9px] text-white/40">
          Schedule <span className="text-blue-300 font-semibold">{blockCount} blocks</span>
        </span>
      </div>

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-0">
        {timelineItems.map((item, idx) => {
          if (item.type === 'now') {
            return (
              <div key="now" className="flex gap-2.5 items-center my-1">
                <div className="w-9 text-right text-[8px] text-arc-gold-1 font-semibold shrink-0">NOW</div>
                <div className="flex-1 h-px bg-gradient-to-r from-arc-gold-1/50 to-arc-gold-1/10 relative">
                  <div className="absolute left-0 -top-[3px] w-1.5 h-1.5 rounded-full bg-arc-gold-1" />
                </div>
              </div>
            );
          }

          if (item.type === 'block') {
            const b = item.item as ScheduleBlock;
            const upcoming = item.status === 'upcoming';
            return (
              <div key={b.id} className={`flex gap-2.5 items-start mb-1.5 ${upcoming ? 'opacity-60' : ''}`}>
                <div className="w-9 text-right text-[8px] text-white/30 pt-1.5 shrink-0">{b.time}</div>
                <div
                  className="flex-1 bg-blue-500/10 border-l-2 rounded-r px-2 py-1.5"
                  style={{ borderLeftColor: COLOR_BORDER[b.color] ?? '#3b82f6' }}
                >
                  <div className={`text-[10px] font-semibold ${COLOR_TEXT[b.color] ?? 'text-blue-300'}`}>{b.title}</div>
                  <div className="text-[8px] text-white/25">{b.duration_min} min{upcoming ? ' · upcoming' : ''}</div>
                </div>
              </div>
            );
          }

          // habit
          const h = item.item as Habit;
          const done = item.status === 'done';
          const missed = item.status === 'missed';
          const upcoming = item.status === 'upcoming';
          const streak = computeStreak(day?.completions ?? [], h.id);
          const expanded = expandedHabitId === h.id;

          return (
            <div key={`${h.id}-${idx}`} className={`mb-1.5 ${upcoming ? 'opacity-60' : ''}`}>
              <div className="flex gap-2.5 items-start">
                <div className="w-9 text-right text-[8px] text-white/30 pt-1.5 shrink-0">{h.time}</div>
                <div
                  className={`flex-1 border rounded-lg px-2 py-1.5 ${missed ? 'bg-white/[0.03] border-white/10' : 'bg-white/[0.02] border-white/8'}`}
                  style={done ? { borderColor: `${COLOR_BORDER[h.color]}30`, background: `${COLOR_BORDER[h.color]}10` } : {}}
                >
                  <div className="flex items-center gap-2">
                    <button
                      aria-label={`toggle ${h.id}`}
                      onClick={() => toggleCompletion(h.id)}
                      className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 flex-shrink-0 cursor-pointer transition-colors"
                      style={done
                        ? { background: COLOR_BORDER[h.color], borderColor: COLOR_BORDER[h.color] }
                        : { borderColor: '#ffffff30', background: 'transparent' }
                      }
                    >
                      {done && <span className="text-[8px] text-black font-bold leading-none">✓</span>}
                    </button>
                    <button
                      className="flex-1 text-left"
                      onClick={() => setExpandedHabitId(expanded ? null : h.id)}
                    >
                      <div className={`text-[10px] font-semibold ${done ? COLOR_TEXT[h.color] : missed ? 'text-white/35' : 'text-white/45'}`}>
                        {h.title}
                      </div>
                      <div className="text-[7px] text-white/25">
                        Habit · {h.duration_min} min · {done ? '✓ done' : missed ? 'missed' : 'upcoming'}
                      </div>
                    </button>
                    {streak > 0 && (
                      <span className="text-[8px] text-white/40 shrink-0">🔥 {streak}</span>
                    )}
                  </div>

                  {expanded && (
                    <div className="mt-2 pt-2 border-t border-white/8">
                      <div className="text-[8px] text-white/30 mb-1.5 tracking-wide">LAST 14 DAYS</div>
                      <div className="flex gap-1">
                        {dates14.map((d) => {
                          const isToday = d === todayIso;
                          const isDone = completionDoneSet.has(`${h.id}|${d}`);
                          return (
                            <div
                              key={d}
                              title={d}
                              className="w-3 h-3 rounded-[2px]"
                              style={{
                                background: isDone ? COLOR_BORDER[h.color] : '#ffffff10',
                                opacity: isDone ? 0.7 : 1,
                                border: isToday ? `1px solid ${COLOR_BORDER[h.color]}` : 'none',
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Add form */}
        {addingOpen ? (
          <div className="mt-2 flex gap-2.5">
            <div className="w-9 shrink-0" />
            <div className="flex-1 bg-white/5 border border-white/10 rounded-lg p-3 flex flex-col gap-2">
              <div className="flex gap-1">
                <button
                  onClick={() => setAddType('block')}
                  className={`flex-1 text-[9px] rounded px-2 py-1 border transition-colors ${addType === 'block' ? 'bg-blue-500/15 border-blue-500/40 text-blue-300' : 'bg-transparent border-white/10 text-white/40'}`}
                >Schedule block</button>
                <button
                  onClick={() => setAddType('habit')}
                  className={`flex-1 text-[9px] rounded px-2 py-1 border transition-colors ${addType === 'habit' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-transparent border-white/10 text-white/40'}`}
                >Habit</button>
              </div>
              <input
                className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[11px] text-white/80 w-full"
                placeholder="Title"
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                autoFocus
              />
              <div className="grid grid-cols-2 gap-1">
                <input
                  className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full"
                  value={addTime}
                  onChange={(e) => setAddTime(e.target.value)}
                />
                <input
                  className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full"
                  value={addDuration}
                  onChange={(e) => setAddDuration(e.target.value)}
                />
              </div>
              <div className="flex gap-1 justify-end">
                <button onClick={() => setAddingOpen(false)} className="text-[10px] text-white/35 border border-white/10 rounded px-2 py-1">Cancel</button>
                <button onClick={handleAdd} className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1">Save</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex gap-2.5 mt-2">
            <div className="w-9 shrink-0" />
            <button
              onClick={() => setAddingOpen(true)}
              className="flex-1 text-[9px] text-white/25 border border-dashed border-white/10 rounded py-1.5 hover:text-white/50 hover:border-white/25 text-left px-2"
            >+ Add block or habit</button>
          </div>
        )}
      </div>
    </div>
  );
}
