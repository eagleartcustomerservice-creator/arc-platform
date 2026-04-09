const BASE =
  process.env.NEXT_PUBLIC_EF_SIDECAR_URL ?? 'http://localhost:8080';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`EF API ${path} → ${res.status}`);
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

export interface DispatchJob {
  record_id: string | null;
  timestamp: string | null;
  project_title: string | null;
  status: 'complete' | 'partial' | 'failed' | null;
  dispatch_id: string | null;
}
export interface DispatchData { jobs: DispatchJob[]; count: number; }

export interface SidecarHealth { status: string; }

// ── API calls ──────────────────────────────────────────────────────────────

export const efApi = {
  status:     () => get<StatusData>('/management/status'),
  chains:     () => get<ChainsData>('/management/chains'),
  integrity:  () => get<IntegrityData>('/management/integrity'),
  roles:      () => get<RolesData>('/management/roles'),
  kb:         () => get<KBData>('/management/kb'),
  compliance: () => get<ComplianceData>('/management/compliance'),
  dispatch:   () => get<DispatchData>('/management/dispatch'),
  health:     () => get<SidecarHealth>('/health'),
};
