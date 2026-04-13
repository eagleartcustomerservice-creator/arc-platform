import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  listNotes, createNote, updateNote, pinNote, deleteNote, searchNotes, getDigest,
} from '../../lib/personalAI/notesClient';

describe('notesClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('listNotes GETs /api/personal/notes', async () => {
    await listNotes();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes', expect.objectContaining({ method: 'GET' })
    );
  });

  it('listNotes passes tag as query param', async () => {
    await listNotes('work');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('tag=work');
  });

  it('createNote POSTs with body', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 'x' }) } as unknown as Response);
    await createNote({ body: 'Hello', tags: ['work'] });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ body: 'Hello', tags: ['work'] }),
      })
    );
  });

  it('updateNote PATCHes /api/personal/notes/:id', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 'abc' }) } as unknown as Response);
    await updateNote('abc', { body: 'New body' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes/abc',
      expect.objectContaining({ method: 'PATCH' })
    );
  });

  it('pinNote POSTs to /api/personal/notes/:id/pin', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: 'abc', pinned: true }) } as unknown as Response);
    await pinNote('abc', true);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes/abc/pin',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ pinned: true }),
      })
    );
  });

  it('deleteNote DELETEs /api/personal/notes/:id', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(null) } as unknown as Response);
    await deleteNote('abc');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes/abc',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('deleteNote throws on non-ok response', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 404 } as unknown as Response);
    await expect(deleteNote('abc')).rejects.toThrow('Notes API 404');
  });

  it('searchNotes GETs with q param', async () => {
    await searchNotes('groceries');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('q=groceries');
  });

  it('getDigest GETs /api/personal/notes/digest', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ count: 0, themes: [], flagged_count: 0 }) } as unknown as Response);
    await getDigest();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/notes/digest', expect.objectContaining({ method: 'GET' })
    );
  });
});
