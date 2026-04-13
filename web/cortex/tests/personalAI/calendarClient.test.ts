import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getEvents, createEvent, updateEvent, deleteEvent,
} from '../../lib/personalAI/calendarClient';

describe('calendarClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('getEvents GETs /api/personal/calendar/events', async () => {
    await getEvents();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events', expect.objectContaining({ method: 'GET' })
    );
  });

  it('getEvents passes date range as query params', async () => {
    await getEvents('2026-04-07', '2026-04-13');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('start=2026-04-07');
    expect(url).toContain('end=2026-04-13');
  });

  it('createEvent POSTs with correct body', async () => {
    const data = { title: 'Standup', date: '2026-04-08', time: '09:30',
                   duration_min: 30, color: 'blue' as const };
    await createEvent(data);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(data),
      })
    );
  });

  it('updateEvent PUTs to /api/personal/calendar/events/:id', async () => {
    await updateEvent('abc', { title: 'New' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events/abc',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('deleteEvent DELETEs /api/personal/calendar/events/:id', async () => {
    await deleteEvent('abc');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events/abc',
      expect.objectContaining({ method: 'DELETE' })
    );
  });
});
