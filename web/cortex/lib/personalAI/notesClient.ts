export interface Note {
  id: string;
  title?: string;
  body: string;
  tags: string[];
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotesDigest {
  count: number;
  themes: string[];
  flagged_count: number;
}

const BASE = '/api/personal/notes';

const json = <T>(res: Response): Promise<T> => {
  if (!res.ok) throw new Error(`Notes API ${res.status}`);
  return res.json() as Promise<T>;
};

export const listNotes = (tag?: string, pinnedOnly?: boolean): Promise<Note[]> => {
  const params = new URLSearchParams();
  if (tag) params.set('tag', tag);
  if (pinnedOnly) params.set('pinned_only', 'true');
  const qs = params.toString();
  return fetch(`${BASE}${qs ? `?${qs}` : ''}`, { method: 'GET' }).then(json<Note[]>);
};

export const createNote = (data: {
  title?: string; body: string; tags?: string[]; pinned?: boolean;
}): Promise<Note> =>
  fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json<Note>);

export const updateNote = (
  id: string,
  data: Partial<Pick<Note, 'title' | 'body' | 'tags'>>,
): Promise<Note> =>
  fetch(`${BASE}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json<Note>);

export const pinNote = (id: string, pinned: boolean): Promise<Note> =>
  fetch(`${BASE}/${id}/pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pinned }),
  }).then(json<Note>);

export const deleteNote = (id: string): Promise<void> =>
  fetch(`${BASE}/${id}`, { method: 'DELETE' }).then((res) => {
    if (!res.ok) throw new Error(`Notes API ${res.status}`);
  });

export const searchNotes = (query: string): Promise<Note[]> =>
  fetch(`${BASE}/search?q=${encodeURIComponent(query)}`, { method: 'GET' }).then(json<Note[]>);

export const getDigest = (): Promise<NotesDigest> =>
  fetch(`${BASE}/digest`, { method: 'GET' }).then(json<NotesDigest>);
