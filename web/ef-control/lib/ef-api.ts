const BASE =
  process.env.NEXT_PUBLIC_EF_SIDECAR_URL ?? 'http://localhost:8080';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`EF API ${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`EF API ${path} → ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

// ── Types ──────────────────────────────────────────────────────────────────

export type DBMSState = 'healthy' | 'flagged' | 'degraded' | 'locked';

export interface StatusData {
  state: DBMSState;
  anomaly_count: number;
  cycle_count: number;
  last_cycle: string;
}

export interface Chain { name: string; }
export interface ChainsData { chains: Chain[]; count: number; }

export interface IntegrityFile {
  path: string;
  filename: string;
  hash: string;
  registered_at: string;
  ok: boolean;
}
export interface IntegrityData {
  files: IntegrityFile[];
  count: number;
  registry_ok: boolean;
}

export interface Role { tier: string; name: string; }
export interface RolesData { roles: Role[]; count: number; }

export interface KBChain { name: string; type: string; }
export interface KBData {
  process_chains: KBChain[];
  chain_count: number;
  vector_store: { path: string; file_count: number };
}

export interface ComplianceRecord {
  record_id: string;
  timestamp: string;
  event_type: string;
  source: string;
  details: Record<string, unknown>;
}
export interface ComplianceData { records: ComplianceRecord[]; count: number; }

export interface FactoryJob {
  record_id: string | null;
  timestamp: string | null;
  job_id: string | null;
  role_type: 'builder' | 'engineer' | 'designer' | null;
  status: 'complete' | 'fail' | null;
  duration_ms: number | null;
}
export interface FactoryData { jobs: FactoryJob[]; count: number; }

export interface DispatchJob {
  record_id: string | null;
  timestamp: string | null;
  project_title: string | null;
  status: 'complete' | 'partial' | 'failed' | null;
  dispatch_id: string | null;
}
export interface DispatchData { jobs: DispatchJob[]; count: number; }

export interface SidecarHealth { status: string; }

export interface DispatchCard {
  type: string;
  title: string;
  content: string;
}

export interface DispatchRequest {
  dispatch_id: string;
  project_title: string;
  instructions: string;
  priority: 'high' | 'medium' | 'low';
  assembled_cards: DispatchCard[];
}

export interface SpecialistResult {
  assignment_id: string;
  specialist_type: string;
  status: string;
  output: Record<string, unknown>;
}

export interface DispatchResult {
  result_id: string;
  dispatch_id: string;
  project_title: string;
  status: string;
  specialist_results: SpecialistResult[];
  compliance_record_id: string;
  timestamp: string;
}

export interface CanvasInboxItem {
  output_id: string;
  session_id: string;
  summary: string;
  card_state: string;
  source_domains: string[];
  received_at: string;
  has_diagram: boolean;
  has_template: boolean;
  has_code_spec: boolean;
}
export interface CanvasData { items: CanvasInboxItem[]; count: number; }

export interface PyramidRequest {
  inputs: string[];
  destination?: 'personal_canvas' | 'enterprise_fleet';
  session_id?: string;
}

export interface PyramidItem {
  text: string;
  domain: string;
  card_state: 'VERIFIED' | 'LOW_CONFIDENCE' | 'QUARANTINED' | 'UNVERIFIABLE';
  confidence: number;
  source: string;
  urgency: string;
}

export interface PyramidResult {
  session_id: string;
  item_count: number;
  items: PyramidItem[];
  dispatch: {
    result_id: string;
    destination: string;
    status: string;
    output_id: string;
    inbox_path: string | null;
    fleet_result_id: string | null;
  };
}

export interface FactoryRequest {
  job_id: string;
  task_type: 'build' | 'engineer' | 'design';
  payload: { title: string; description: string };
}

export interface FactoryResult {
  log_id: string;
  job_id: string;
  role_type: string;
  outcome: string;
  compliance_record_id: string;
  result: {
    result_id: string;
    status: string;
    output: Record<string, unknown>;
    anomalies: unknown[];
    duration_ms: number;
  };
}

// ── API calls ──────────────────────────────────────────────────────────────

export const efApi = {
  status:         () => get<StatusData>('/management/status'),
  chains:         () => get<ChainsData>('/management/chains'),
  integrity:      () => get<IntegrityData>('/management/integrity'),
  roles:          () => get<RolesData>('/management/roles'),
  kb:             () => get<KBData>('/management/kb'),
  compliance:     () => get<ComplianceData>('/management/compliance'),
  canvas:         () => get<CanvasData>('/management/canvas'),
  factory:        () => get<FactoryData>('/management/factory'),
  dispatch:       () => get<DispatchData>('/management/dispatch'),
  health:         () => get<SidecarHealth>('/health'),
  submitDispatch: (req: DispatchRequest)  => post<DispatchResult>('/fleet/dispatch', req),
  submitFactory:  (req: FactoryRequest)   => post<FactoryResult>('/factory/job', req),
  submitPyramid:  (req: PyramidRequest)   => post<PyramidResult>('/pyramid/run', req),
};
