export interface AssetProfile {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  lifecycle_phase: string;
  era_id: string;
  quality_score: number | null;
  fingerprint_hash: string;
  edition_count: number;
  created_at: string;
  updated_at: string;
}

export interface QualityRecord {
  score_id: string;
  quality_score: number;
  sharpness: number | null;
  glare_severity: number | null;
  dynamic_range: number | null;
  calibration_delta_e: number | null;
  calculated_at: string;
}

export interface ExhibitionRecord {
  loan_id: string;
  borrower_institution: string | null;
  exhibition_name: string | null;
  loan_status: string;
  exhibition_start_date: string | null;
  exhibition_end_date: string | null;
  exhibition_fee_usd: number | null;
}

export interface ProvenanceEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  event_data: Record<string, unknown>;
}

export interface AuthenticityStatus {
  scan_id: string;
  scan_type: string;
  risk_score: number;
  confidence: number;
  status: string;
  scanned_at: string;
}

export interface AssetIntelligenceData {
  profile: AssetProfile;
  quality: QualityRecord[];
  provenance: ProvenanceEvent[];
  exhibitions: ExhibitionRecord[];
  authenticity: AuthenticityStatus | null;
}

export interface AssetIntelligenceResponse {
  ok: boolean;
  data: AssetIntelligenceData;
  timestamp: string;
}

export type AssetTab = 'overview' | 'price' | 'provenance' | 'quality' | 'exhibitions' | 'authenticity' | 'discussion' | 'cultural';
