'use client';

import { useCallback, useEffect, useState } from 'react';
import * as r from './routineClient';
import type {
  DayPayload, ScheduleBlock, Habit,
} from './routineClient';

export type TimelineItem =
  | { type: 'block'; item: ScheduleBlock; status: 'done' | 'upcoming' }
  | { type: 'habit'; item: Habit; status: 'done' | 'missed' | 'upcoming' }
  | { type: 'now' };

export interface UseRoutineReturn {
  day: DayPayload | null;
  loading: boolean;
  error: string | null;
  selectedDate: string;
  setDate: (date: string) => void;
  addBlock: (data: Omit<ScheduleBlock, 'id'>) => Promise<void>;
  removeBlock: (id: string) => Promise<void>;
  addHabit: (data: Omit<Habit, 'id'>) => Promise<void>;
  removeHabit: (id: string) => Promise<void>;
  toggleCompletion: (habitId: string) => Promise<void>;
  timelineItems: TimelineItem[];
}

function toIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildTimeline(
  day: DayPayload,
  date: string,
): TimelineItem[] {
  const now = new Date();
  const nowTime = now.getHours() * 60 + now.getMinutes();
  const isToday = toIso(now) === date;

  const toMinutes = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };

  const completionMap = new Map<string, boolean>(
    day.completions.map((c) => [c.habit_id, c.done])
  );

  const items: Array<{ time: number; item: TimelineItem }> = [];

  for (const block of day.blocks) {
    const t = toMinutes(block.time);
    const status = !isToday || t < nowTime ? 'done' : 'upcoming';
    items.push({ time: t, item: { type: 'block', item: block, status } });
  }

  for (const habit of day.habits) {
    const t = toMinutes(habit.time);
    const done = completionMap.get(habit.id) ?? false;
    let status: 'done' | 'missed' | 'upcoming';
    if (done) {
      status = 'done';
    } else if (!isToday || t < nowTime) {
      status = 'missed';
    } else {
      status = 'upcoming';
    }
    items.push({ time: t, item: { type: 'habit', item: habit, status } });
  }

  items.sort((a, b) => a.time - b.time);

  if (!isToday) return items.map((i) => i.item);

  const result: TimelineItem[] = [];
  let nowInserted = false;
  for (const { time, item } of items) {
    if (!nowInserted && time >= nowTime) {
      result.push({ type: 'now' });
      nowInserted = true;
    }
    result.push(item);
  }
  if (!nowInserted) result.push({ type: 'now' });
  return result;
}

export function useRoutine(): UseRoutineReturn {
  const [selectedDate, setSelectedDate] = useState<string>(toIso(new Date()));
  const [day, setDay] = useState<DayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDay = useCallback((date: string) => {
    setLoading(true);
    r.getDay(date)
      .then(setDay)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadDay(selectedDate); }, [selectedDate, loadDay]);

  const setDate = useCallback((date: string) => setSelectedDate(date), []);

  const addBlock = useCallback(async (data: Omit<ScheduleBlock, 'id'>) => {
    const b = await r.createBlock(data);
    setDay((prev) => prev ? { ...prev, blocks: [...prev.blocks, b] } : prev);
  }, []);

  const removeBlock = useCallback(async (id: string) => {
    await r.deleteBlock(id);
    setDay((prev) => prev ? { ...prev, blocks: prev.blocks.filter((b) => b.id !== id) } : prev);
  }, []);

  const addHabit = useCallback(async (data: Omit<Habit, 'id'>) => {
    const h = await r.createHabit(data);
    setDay((prev) => prev ? { ...prev, habits: [...prev.habits, h] } : prev);
  }, []);

  const removeHabit = useCallback(async (id: string) => {
    await r.deleteHabit(id);
    setDay((prev) => prev
      ? { ...prev, habits: prev.habits.filter((h) => h.id !== id) }
      : prev);
  }, []);

  const toggleCompletion = useCallback(async (habitId: string) => {
    const result = await r.toggleHabit(habitId, selectedDate);
    setDay((prev) => {
      if (!prev) return prev;
      const existing = prev.completions.find(
        (c) => c.habit_id === habitId && c.date === selectedDate
      );
      if (existing) {
        return {
          ...prev,
          completions: prev.completions.map((c) =>
            c.habit_id === habitId && c.date === selectedDate
              ? { ...c, done: result.done }
              : c
          ),
        };
      }
      return {
        ...prev,
        completions: [
          ...prev.completions,
          { habit_id: habitId, date: selectedDate, done: result.done },
        ],
      };
    });
  }, [selectedDate]);

  const timelineItems = day ? buildTimeline(day, selectedDate) : [];

  return {
    day, loading, error, selectedDate, setDate,
    addBlock, removeBlock, addHabit, removeHabit,
    toggleCompletion, timelineItems,
  };
}
