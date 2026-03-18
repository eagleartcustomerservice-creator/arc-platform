export type ReportType = 'lineage' | 'chain_of_custody' | 'authenticity' | 'full';
export type EdgeType = 'derivative_of' | 'edition_of' | 'restoration_of' | 'scan_of' | 'reprint_of' | 'license_deliverable_of';

export interface ProvenanceEdge {
  edge_id: string;
  source_master_id: string;
  destination_master_id: string;
  edge_type: EdgeType;
  source_title?: string;
  destination_title?: string;
  created_at: string;
}

export interface ProvenanceLineage {
  asset: {
    master_id: string;
    title: string;
    creator_name: string | null;
    state: string;
    lifecycle_phase: string;
    fingerprint_hash: string;
    created_at: string;
  };
  ancestors: ProvenanceEdge[];
  descendants: ProvenanceEdge[];
}

export interface ProvenanceReport {
  report_id: string;
  master_id: string;
  requested_by: string;
  report_type: ReportType;
  status: string;
  summary_json: string | null;
  edge_count: number;
  created_at: string;
  completed_at: string | null;
}

export interface ProvenanceBookmark {
  bookmark_id: string;
  person_id: string;
  master_id: string;
  asset_title: string;
  creator_name: string | null;
  label: string | null;
  created_at: string;
}

export interface ProvenanceStats {
  total_edges: number;
  total_disputes: number;
  open_disputes: number;
  active_certificates: number;
  total_reports: number;
}

export const EDGE_TYPE_LABELS: Record<EdgeType, string> = {
  derivative_of: 'Derivative',
  edition_of: 'Edition',
  restoration_of: 'Restoration',
  scan_of: 'Scan',
  reprint_of: 'Reprint',
  license_deliverable_of: 'License Deliverable',
};
