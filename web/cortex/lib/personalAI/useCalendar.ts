'use client';

import { useCallback, useEffect, useState } from 'react';
import * as cal from './calendarClient';
import type { CalendarEvent } from './calendarClient';

export interface UseCalendarReturn {
  events: CalendarEvent[];
  loading: boolean;
  error: string | null;
  addEvent: (data: Omit<CalendarEvent, 'id'>) => Promise<void>;
  editEvent: (id: string, data: Partial<Omit<CalendarEvent, 'id'>>) => Promise<void>;
  removeEvent: (id: string) => Promise<void>;
  weekEvents: (weekStart: Date) => CalendarEvent[];
}

export function useCalendar(): UseCalendarReturn {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    cal.getEvents()
      .then(setEvents)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  const addEvent = useCallback(async (data: Omit<CalendarEvent, 'id'>) => {
    const ev = await cal.createEvent(data);
    setEvents((prev) => [...prev, ev]);
  }, []);

  const editEvent = useCallback(async (
    id: string, data: Partial<Omit<CalendarEvent, 'id'>>
  ) => {
    const updated = await cal.updateEvent(id, data);
    setEvents((prev) => prev.map((e) => e.id === id ? updated : e));
  }, []);

  const removeEvent = useCallback(async (id: string) => {
    await cal.deleteEvent(id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const weekEvents = useCallback((weekStart: Date): CalendarEvent[] => {
    const start = weekStart.toISOString().slice(0, 10);
    const end = new Date(weekStart.getTime() + 6 * 86400000)
      .toISOString().slice(0, 10);
    return events.filter((e) => e.date >= start && e.date <= end);
  }, [events]);

  return { events, loading, error, addEvent, editEvent, removeEvent, weekEvents };
}
