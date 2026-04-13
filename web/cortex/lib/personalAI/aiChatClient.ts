const BASE = '/api/personal/ai';

export interface ActionTaken {
  type: string;
  description: string;
}

export interface ChatResponse {
  reply: string;
  actions_taken: ActionTaken[];
}

export interface AIAlert {
  id: string;
  type: 'rule' | 'ai';
  message: string;
  severity: 'info' | 'warn' | 'critical';
  created_at: string;
  dismissed: boolean;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export function sendMessage(session_id: string, message: string): Promise<ChatResponse> {
  return fetch(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id, message }),
  }).then(json<ChatResponse>);
}

export function getAlerts(): Promise<AIAlert[]> {
  return fetch(`${BASE}/alerts`).then(json<AIAlert[]>);
}

export function dismissAlert(id: string): Promise<void> {
  return fetch(`${BASE}/alerts/dismiss/${id}`, { method: 'POST' }).then((res) => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  });
}

export function triggerScan(): Promise<{ alerts_created: number; last_scan: string }> {
  return fetch(`${BASE}/scan`, { method: 'POST' }).then(json<{ alerts_created: number; last_scan: string }>);
}

export function clearConversation(session_id: string): Promise<void> {
  return fetch(`${BASE}/conversation/${session_id}`, { method: 'DELETE' }).then((res) => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  });
}
