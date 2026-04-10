export interface CalendarEvent {
  id: string;
  title: string;
  date: string;         // "YYYY-MM-DD"
  time: string;         // "HH:MM" 24h
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

const BASE = '/api/personal/calendar/events';

const json = (res: Response) => {
  if (!res.ok) throw new Error(`Calendar API ${res.status}`);
  return res.json();
};

export const getEvents = (start?: string, end?: string): Promise<CalendarEvent[]> => {
  const params = new URLSearchParams();
  if (start) params.set('start', start);
  if (end) params.set('end', end);
  const qs = params.toString();
  return fetch(`${BASE}${qs ? `?${qs}` : ''}`, { method: 'GET' }).then(json);
};

export const createEvent = (
  data: Omit<CalendarEvent, 'id'>
): Promise<CalendarEvent> =>
  fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateEvent = (
  id: string,
  data: Partial<Omit<CalendarEvent, 'id'>>
): Promise<CalendarEvent> =>
  fetch(`${BASE}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteEvent = (id: string): Promise<void> =>
  fetch(`${BASE}/${id}`, { method: 'DELETE' }).then((res) => {
    if (!res.ok) throw new Error(`Calendar API ${res.status}`);
  });
