export interface ContactEmail { value: string; type: string; }
export interface ContactPhone { value: string; type: string; }

export interface Contact {
  id: string;
  source: 'local' | 'google' | 'merged';
  google_resource_name: string | null;
  name: string;
  emails: ContactEmail[];
  phones: ContactPhone[];
  company: string;
  address: string;
  birthday: string | null;
  tags: string[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SyncPreview {
  new: Contact[];
  updated: { local: Contact; google: Contact; diff: Record<string, { local: unknown; google: unknown }> }[];
  duplicates: { local: Contact; google: Contact; match_reason: string }[];
  unchanged_count: number;
}

export interface SyncApplyRequest {
  import_new: boolean;
  apply_updates: boolean;
  merge_ids: [string, string][];
}

export interface SyncApplyResult { imported: number; updated: number; merged: number; }
export interface AuthStatus { authenticated: boolean; last_sync: string | null; }

const BASE = '/api/personal/contacts';

const ok = (res: Response) => {
  if (!res.ok) throw new Error(`Contacts API ${res.status}`);
  return res.json();
};

export const contactsApi = {
  list: (query?: string, tag?: string): Promise<Contact[]> => {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    if (tag) params.set('tag', tag);
    const qs = params.toString();
    return fetch(`${BASE}${qs ? `?${qs}` : ''}`).then(ok);
  },
  get: (id: string): Promise<Contact> =>
    fetch(`${BASE}/${id}`).then(ok),
  create: (data: Omit<Partial<Contact>, 'id' | 'source' | 'created_at' | 'updated_at'>): Promise<Contact> =>
    fetch(BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(ok),
  update: (id: string, data: Omit<Partial<Contact>, 'id' | 'created_at' | 'updated_at'>): Promise<Contact> =>
    fetch(`${BASE}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(ok),
  delete: (id: string): Promise<void> =>
    fetch(`${BASE}/${id}`, { method: 'DELETE' }).then(res => {
      if (!res.ok) throw new Error(`Contacts API ${res.status}`);
    }),
  authUrl: (): Promise<{ url: string }> =>
    fetch(`${BASE}/auth/url`).then(ok),
  authStatus: (): Promise<AuthStatus> =>
    fetch(`${BASE}/auth/status`).then(ok),
  syncPreview: (): Promise<SyncPreview> =>
    fetch(`${BASE}/sync/preview`).then(ok),
  syncApply: (req: SyncApplyRequest): Promise<SyncApplyResult> =>
    fetch(`${BASE}/sync/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    }).then(ok),
};
