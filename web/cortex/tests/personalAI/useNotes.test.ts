import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Note, NotesDigest } from '../../lib/personalAI/notesClient';

vi.mock('../../lib/personalAI/notesClient', () => ({
  listNotes: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  pinNote: vi.fn(),
  deleteNote: vi.fn(),
  searchNotes: vi.fn(),
  getDigest: vi.fn(),
}));

import * as client from '../../lib/personalAI/notesClient';
import { useNotes } from '../../lib/personalAI/useNotes';

const mockNote = (): Note => ({
  id: 'n1', body: 'Test note', tags: [], pinned: false,
  created_at: '2026-04-12T09:00:00', updated_at: '2026-04-12T09:00:00',
});

const mockDigest = (): NotesDigest => ({ count: 1, themes: ['test'], flagged_count: 0 });

beforeEach(() => {
  vi.mocked(client.listNotes).mockResolvedValue([mockNote()]);
  vi.mocked(client.getDigest).mockResolvedValue(mockDigest());
  vi.mocked(client.createNote).mockResolvedValue({ ...mockNote(), id: 'n2', body: 'New' });
  vi.mocked(client.deleteNote).mockResolvedValue(undefined);
  vi.mocked(client.pinNote).mockResolvedValue({ ...mockNote(), pinned: true });
  vi.mocked(client.updateNote).mockResolvedValue({ ...mockNote(), body: 'Updated' });
});

describe('useNotes', () => {
  it('loads notes and digest on mount', async () => {
    const { result } = renderHook(() => useNotes());
    await act(async () => {});
    expect(result.current.notes).toHaveLength(1);
    expect(result.current.digest?.count).toBe(1);
    expect(result.current.loading).toBe(false);
  });

  it('createNote adds to notes list', async () => {
    const { result } = renderHook(() => useNotes());
    await act(async () => {});
    await act(async () => {
      await result.current.createNote({ body: 'New' });
    });
    expect(result.current.notes).toHaveLength(2);
  });

  it('deleteNote removes from notes list', async () => {
    const { result } = renderHook(() => useNotes());
    await act(async () => {});
    await act(async () => {
      await result.current.deleteNote('n1');
    });
    expect(result.current.notes).toHaveLength(0);
  });

  it('pinNote updates note in list', async () => {
    const { result } = renderHook(() => useNotes());
    await act(async () => {});
    await act(async () => {
      await result.current.pinNote('n1', true);
    });
    expect(result.current.notes[0].pinned).toBe(true);
  });
});
