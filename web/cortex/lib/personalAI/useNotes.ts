'use client';

import { useCallback, useEffect, useState } from 'react';
import * as c from './notesClient';
import type { Note, NotesDigest } from './notesClient';

export interface UseNotesReturn {
  notes: Note[];
  digest: NotesDigest | null;
  loading: boolean;
  error: string | null;
  createNote: (data: { title?: string; body: string; tags?: string[] }) => Promise<Note>;
  updateNote: (id: string, data: Partial<Pick<Note, 'title' | 'body' | 'tags'>>) => Promise<void>;
  pinNote: (id: string, pinned: boolean) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  searchNotes: (query: string) => Promise<Note[]>;
  refreshDigest: () => Promise<void>;
}

export function useNotes(): UseNotesReturn {
  const [notes, setNotes] = useState<Note[]>([]);
  const [digest, setDigest] = useState<NotesDigest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(() => {
    setError(null);
    setLoading(true);
    Promise.all([c.listNotes(), c.getDigest()])
      .then(([n, d]) => { setNotes(n); setDigest(d); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const refreshDigest = useCallback(() =>
    c.getDigest().then(setDigest).catch((e) => setError(String(e))), []);

  const createNote = useCallback(async (data: { title?: string; body: string; tags?: string[] }) => {
    const note = await c.createNote(data);
    setNotes((prev) => [note, ...prev]);
    refreshDigest(); // fire-and-forget: digest sync is background
    return note;
  }, [refreshDigest]);

  const updateNote = useCallback(async (id: string, data: Partial<Pick<Note, 'title' | 'body' | 'tags'>>) => {
    const updated = await c.updateNote(id, data);
    setNotes((prev) => prev.map((n) => n.id === id ? updated : n));
    refreshDigest(); // fire-and-forget: digest sync is background
  }, [refreshDigest]);

  const pinNote = useCallback(async (id: string, pinned: boolean) => {
    const updated = await c.pinNote(id, pinned);
    setNotes((prev) => prev.map((n) => n.id === id ? updated : n));
  }, []);

  const deleteNote = useCallback(async (id: string) => {
    await c.deleteNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    refreshDigest(); // fire-and-forget: digest sync is background
  }, [refreshDigest]);

  const searchNotes = useCallback((query: string) => c.searchNotes(query), []);

  return { notes, digest, loading, error, createNote, updateNote, pinNote, deleteNote, searchNotes, refreshDigest };
}
