import type Database from 'better-sqlite3';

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

export class HubAssetIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getAssetProfile(masterId: string): AssetProfile | null {
    const row = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.lifecycle_phase,
        m.era_id, m.quality_score, m.fingerprint_hash, m.created_at, m.updated_at,
        p.full_name AS creator_name,
        (SELECT COUNT(*) FROM tokens t WHERE t.master_id = m.master_id) AS edition_count
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.master_id = ?
    `).get(masterId) as any;

    if (!row) return null;

    return {
      master_id: row.master_id,
      title: row.title,
      creator_person_id: row.creator_person_id,
      creator_name: row.creator_name,
      state: row.state,
      lifecycle_phase: row.lifecycle_phase,
      era_id: row.era_id,
      quality_score: row.quality_score,
      fingerprint_hash: row.fingerprint_hash,
      edition_count: row.edition_count,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  getQualityHistory(masterId: string): QualityRecord[] {
    return this.db.prepare(`
      SELECT score_id, quality_score, sharpness, glare_severity,
             dynamic_range, calibration_delta_e, calculated_at
      FROM quality_score_history
      WHERE master_id = ?
      ORDER BY calculated_at ASC
    `).all(masterId) as QualityRecord[];
  }

  getExhibitionHistory(masterId: string): ExhibitionRecord[] {
    return this.db.prepare(`
      SELECT loan_id, borrower_institution, exhibition_name, loan_status,
             exhibition_start_date, exhibition_end_date, exhibition_fee_usd
      FROM exhibition_loans
      WHERE master_id = ?
      ORDER BY requested_at DESC
    `).all(masterId) as ExhibitionRecord[];
  }

  getProvenance(masterId: string): ProvenanceEvent[] {
    const rows = this.db.prepare(`
      SELECT e.event_id, e.event_type, e.occurred_at, e.actor_id, e.event_data,
             p.full_name AS actor_name
      FROM domain_events e
      LEFT JOIN people p ON p.person_id = e.actor_id
      WHERE e.aggregate_id = ?
      ORDER BY e.occurred_at ASC
    `).all(masterId) as any[];

    return rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));
  }

  getAuthenticityStatus(masterId: string): AuthenticityStatus | null {
    const row = this.db.prepare(`
      SELECT scan_id, scan_type, risk_score, confidence, status, scanned_at
      FROM fraud_detection_scans
      WHERE master_id = ? AND status = 'completed'
      ORDER BY scanned_at DESC
      LIMIT 1
    `).get(masterId) as any;

    return row ?? null;
  }
}
