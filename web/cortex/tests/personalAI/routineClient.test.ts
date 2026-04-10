import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getDay, createBlock, updateBlock, deleteBlock,
  createHabit, updateHabit, deleteHabit, toggleHabit,
} from '../../lib/personalAI/routineClient';

describe('routineClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('getDay GETs /api/personal/routine/day with date param', async () => {
    await getDay('2026-04-08');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toBe('/api/personal/routine/day?date=2026-04-08');
  });

  it('createBlock POSTs to /api/personal/routine/blocks', async () => {
    await createBlock({ title: 'Standup', date: '2026-04-08',
                        time: '09:30', duration_min: 30, color: 'blue' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/blocks',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('deleteBlock DELETEs /api/personal/routine/blocks/:id', async () => {
    await deleteBlock('abc');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/blocks/abc',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('updateBlock PUTs to /api/personal/routine/blocks/:id', async () => {
    await updateBlock('abc', { title: 'Updated' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/blocks/abc',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('createHabit POSTs to /api/personal/routine/habits', async () => {
    await createHabit({ title: 'Run', time: '06:00',
                        duration_min: 30, color: 'green' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/habits',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('updateHabit PUTs to /api/personal/routine/habits/:id', async () => {
    await updateHabit('h1', { title: 'Updated habit' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/habits/h1',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('toggleHabit POSTs to /api/personal/routine/habits/:id/toggle with date', async () => {
    await toggleHabit('hab1', '2026-04-08');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('/api/personal/routine/habits/hab1/toggle');
    expect(url).toContain('date=2026-04-08');
  });
});
