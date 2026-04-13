export interface ScheduleBlock {
  id: string;
  title: string;
  date: string;
  time: string;
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

export interface Habit {
  id: string;
  title: string;
  time: string;
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

export interface HabitCompletion {
  habit_id: string;
  date: string;
  done: boolean;
}

export interface DayPayload {
  blocks: ScheduleBlock[];
  habits: Habit[];
  completions: HabitCompletion[];
}

const BASE = '/api/personal/routine';

const json = (res: Response) => {
  if (!res.ok) throw new Error(`Routine API ${res.status}`);
  return res.json();
};

export const getDay = (date: string): Promise<DayPayload> =>
  fetch(`${BASE}/day?date=${date}`, { method: 'GET' }).then(json);

export const createBlock = (
  data: Omit<ScheduleBlock, 'id'>
): Promise<ScheduleBlock> =>
  fetch(`${BASE}/blocks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateBlock = (
  id: string,
  data: Partial<Omit<ScheduleBlock, 'id'>>
): Promise<ScheduleBlock> =>
  fetch(`${BASE}/blocks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteBlock = (id: string): Promise<void> =>
  fetch(`${BASE}/blocks/${id}`, { method: 'DELETE' }).then(json);

export const createHabit = (
  data: Omit<Habit, 'id'>
): Promise<Habit> =>
  fetch(`${BASE}/habits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateHabit = (
  id: string,
  data: Partial<Omit<Habit, 'id'>>
): Promise<Habit> =>
  fetch(`${BASE}/habits/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteHabit = (id: string): Promise<void> =>
  fetch(`${BASE}/habits/${id}`, { method: 'DELETE' }).then(json);

export const toggleHabit = (id: string, date: string): Promise<{ done: boolean }> =>
  fetch(`${BASE}/habits/${id}/toggle?date=${date}`, { method: 'POST' }).then(json);
