export interface ArchivedAsset {
  master_id: string;
  title: string;
  creator_name: string | null;
  state: string;
  lifecycle_phase: string;
  fingerprint_hash: string;
  created_at: string;
  updated_at: string;
}

export interface PrintJob {
  job_id: string;
  master_id: string | null;
  asset_title: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
}

export interface ArchiveStats {
  archived_assets: number;
  total_print_jobs: number;
  completed_print_jobs: number;
  total_manifests: number;
  blockchain_attestations: number;
}

export interface Attestation {
  attestation_id: string;
  anchor_job_id: string;
  master_id: string;
  chain_name: string | null;
  tx_hash: string | null;
  created_at: string;
}
