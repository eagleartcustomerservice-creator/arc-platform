// web/cortex/lib/personalAI/emailClient.ts

export interface EmailAddress {
  name: string;
  email: string;
}

export interface ThreadListItem {
  id: string;
  subject: string;
  snippet: string;
  from: EmailAddress;
  date: string;
  labels: string[];
  unread: boolean;
  message_count: number;
}

export interface EmailMessage {
  id: string;
  thread_id: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  date: string;
  body_html: string;
  body_plain: string;
  in_reply_to: string | null;
  message_id_header: string | null;
}

export interface EmailThread {
  id: string;
  subject: string;
  labels: string[];
  messages: EmailMessage[];
}

export interface EmailLabel {
  id: string;
  name: string;
  type: 'system' | 'user';
}

export interface Signature {
  id: string;
  name: string;
  html: string;
  is_default: boolean;
}

export interface ThreadList {
  threads: ThreadListItem[];
  next_page_token: string | null;
}

export interface EmailAuthStatus {
  authenticated: boolean;
  email: string | null;
  name: string | null;
}

export interface SendRequest {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body_html: string;
}

export interface ReplyRequest {
  body_html: string;
  reply_to_message_id: string;
}

export interface ForwardRequest {
  to: string[];
  body_html: string;
  original_message_id: string;
}

export interface ModifyRequest {
  add_labels?: string[];
  remove_labels?: string[];
}

const BASE = '/api/personal/email';

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error(`Email API ${res.status}: ${path}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (null as T);
}

export const emailApi = {
  authUrl: () => req<{ url: string }>('/auth/url'),

  authStatus: () => req<EmailAuthStatus>('/auth/status'),

  profile: () => req<{ email: string; name: string }>('/profile'),

  listLabels: () => req<EmailLabel[]>('/labels'),

  listThreads: (labelId = 'INBOX', query?: string, pageToken?: string) => {
    const params = new URLSearchParams({ label_id: labelId });
    if (query) params.set('query', query);
    if (pageToken) params.set('page_token', pageToken);
    return req<ThreadList>(`/threads?${params.toString()}`);
  },

  getThread: (id: string) => req<EmailThread>(`/threads/${id}`),

  send: (body: SendRequest) =>
    req<{ id: string; thread_id: string }>('/send', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  reply: (threadId: string, body: ReplyRequest) =>
    req<{ id: string; thread_id: string }>(`/threads/${threadId}/reply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  forward: (threadId: string, body: ForwardRequest) =>
    req<{ id: string; thread_id: string }>(`/threads/${threadId}/forward`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  modify: (threadId: string, body: ModifyRequest) =>
    req<unknown>(`/threads/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  trash: (threadId: string) =>
    req<{ trashed: string }>(`/threads/${threadId}`, { method: 'DELETE' }),

  listSignatures: () => req<Signature[]>('/signatures'),

  createSignature: (body: { name: string; html: string; is_default: boolean }) =>
    req<Signature>('/signatures', { method: 'POST', body: JSON.stringify(body) }),

  updateSignature: (id: string, body: Partial<Omit<Signature, 'id'>>) =>
    req<Signature>(`/signatures/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  deleteSignature: (id: string) =>
    req<{ deleted: string }>(`/signatures/${id}`, { method: 'DELETE' }),
};
