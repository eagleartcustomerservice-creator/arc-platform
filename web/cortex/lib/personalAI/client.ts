const BASE = process.env.NEXT_PUBLIC_PERSONAL_AI_URL ?? 'http://localhost:8000';

export interface IngestResponse {
  session_id: string;
  item: {
    text: string;
    domain: string;
    card_state: CardState;
    confidence: number;
  };
  announcement: string | null;
}

export interface ReasonResponse {
  session_id: string;
  output_id: string;
  dispatch_status: string;
  destination: string;
}

export interface HealthResponse {
  online: boolean;
  ollama_available: boolean;
  active_sessions: number;
  mode: string;
}

export type CardState =
  | 'RAW'
  | 'SORTED'
  | 'VERIFIED'
  | 'QUARANTINED'
  | 'LINKED'
  | 'ASSEMBLED'
  | 'INTERACTIVE';

export interface CanvasItem {
  output_id: string;
  session_id: string;
  summary: string;
  formalized: string;
  diagram_spec: string | null;
  template: string | null;
  code_spec: string | null;
  card_state: CardState;
  source_domains: string[];
  received_at: string;
}

export const ingest = (text: string, sessionId: string | null): Promise<IngestResponse> =>
  fetch(`${BASE}/personal/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, session_id: sessionId ?? null }),
  }).then((r) => {
    if (!r.ok) throw new Error(`Personal AI API error: ${r.status}`);
    return r.json();
  });

export const reason = (sessionId: string): Promise<ReasonResponse> =>
  fetch(`${BASE}/personal/reason`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  }).then((r) => {
    if (!r.ok) throw new Error(`Personal AI API error: ${r.status}`);
    return r.json();
  });

export const fetchInbox = (): Promise<CanvasItem[]> =>
  fetch(`${BASE}/personal/inbox`).then((r) => {
    if (!r.ok) throw new Error(`Personal AI API error: ${r.status}`);
    return r.json();
  });

export const fetchSession = (sessionId: string): Promise<unknown> =>
  fetch(`${BASE}/personal/session/${sessionId}`).then((r) => {
    if (!r.ok) throw new Error(`Personal AI API error: ${r.status}`);
    return r.json();
  });

export const fetchHealth = (): Promise<HealthResponse> =>
  fetch(`${BASE}/health`).then((r) => {
    if (!r.ok) throw new Error(`Personal AI API error: ${r.status}`);
    return r.json();
  });
