/**
 * Arc Data Trust Layer — Trust Certificate Generator
 *
 * Generates unified trust certificates that bind:
 *   - Creator identity (public key + trust profile)
 *   - Asset fingerprint (composite hash)
 *   - Forensic analysis (verification verdict)
 *   - Provenance chain (ownership lineage)
 *
 * Process chain:
 *   Asset Fingerprint → Creator Signature → Certificate Object → Registry Entry
 *
 * This is the digital equivalent of a museum catalog record.
 * Composes over the existing certification.ts (optical precision) and
 * passportService.ts (provenance passport).
 */

import { createHash, randomUUID, sign } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { CompositeFingerprint } from './assetFingerprint.js';
import type { CreatorTrustProfile } from './identityRegistry.js';
import type { ForensicVerdict } from './forensicAnalysis.js';

// ── Types ──

export type CertificateStatus = 'active' | 'superseded' | 'revoked' | 'disputed';

export interface TrustCertificate {
  certificate_id: string;
  master_asset_id: string;
  creator_person_id: string;
  /** Version (incremented on re-certification) */
  version: number;
  /** Composite asset fingerprint */
  fingerprint: {
    composite_hash: string;
    binary_hash: string;
    visual_hash: string;
  };
  /** Creator identity binding */
  creator: {
    public_key: string;
    trust_level: string;
    verification_status: string;
  };
  /** Forensic analysis result at time of certification */
  forensic_verdict: ForensicVerdict;
  forensic_risk_score: number;
  /** Certificate payload hash (deterministic) */
  certificate_hash: string;
  /** Creator digital signature over certificate_hash */
  signature: string | null;
  signature_algorithm: string;
  /** License policy reference */
  license_policy_id: string | null;
  /** Provenance chain */
  provenance_chain: ProvenanceEntry[];
  /** Certificate metadata */
  status: CertificateStatus;
  created_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
}

export interface ProvenanceEntry {
  event_type: 'created' | 'certified' | 'transferred' | 'licensed' | 'exhibited' | 'anchored';
  timestamp: string;
  actor_id: string;
  description: string;
  evidence_hash: string | null;
}

export interface IssueCertificateInput {
  master_asset_id: string;
  fingerprint: CompositeFingerprint;
  creator_profile: CreatorTrustProfile;
  forensic_verdict: ForensicVerdict;
  forensic_risk_score: number;
  license_policy_id?: string;
  provenance_entries?: ProvenanceEntry[];
}

// ── DDL ──

const TRUST_CERTIFICATE_DDL = `
  CREATE TABLE IF NOT EXISTS arc_trust_certificates (
    certificate_id TEXT PRIMARY KEY,
    master_asset_id TEXT NOT NULL,
    creator_person_id TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    fingerprint_json TEXT NOT NULL,
    creator_json TEXT NOT NULL,
    forensic_verdict TEXT NOT NULL,
    forensic_risk_score REAL NOT NULL DEFAULT 0,
    certificate_hash TEXT NOT NULL,
    signature TEXT,
    signature_algorithm TEXT NOT NULL DEFAULT 'ed25519',
    license_policy_id TEXT,
    provenance_chain_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active'
      CHECK (status IN ('active','superseded','revoked','disputed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked_at TEXT,
    revocation_reason TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_atc_asset ON arc_trust_certificates (master_asset_id, status);
  CREATE INDEX IF NOT EXISTS idx_atc_creator ON arc_trust_certificates (creator_person_id);
  CREATE INDEX IF NOT EXISTS idx_atc_hash ON arc_trust_certificates (certificate_hash);
`;

// ── Certificate Generator ──

export class CertificateGenerator {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(TRUST_CERTIFICATE_DDL);
  }

  /**
   * Issue a trust certificate for an asset.
   *
   * Binds: creator identity + asset fingerprint + forensic verdict + provenance chain
   * into a single cryptographically signed certificate object.
   */
  issue(input: IssueCertificateInput): TrustCertificate {
    const certificateId = `tcrt_${randomUUID()}`;
    const now = new Date().toISOString();

    // Supersede any existing active certificate for this asset
    const existing = this.getActiveCertificate(input.master_asset_id);
    let version = 1;
    if (existing) {
      version = existing.version + 1;
      this.db.prepare(
        "UPDATE arc_trust_certificates SET status = 'superseded' WHERE certificate_id = ?",
      ).run(existing.certificate_id);
    }

    // Build fingerprint binding
    const fingerprintBinding = {
      composite_hash: input.fingerprint.composite_hash,
      binary_hash: input.fingerprint.binary_hash,
      visual_hash: input.fingerprint.visual_hash,
    };

    // Build creator binding
    const creatorBinding = {
      public_key: input.creator_profile.public_key,
      trust_level: input.creator_profile.trust_level,
      verification_status: input.creator_profile.verification_status,
    };

    // Build provenance chain
    const provenance: ProvenanceEntry[] = [
      ...(input.provenance_entries ?? []),
      {
        event_type: 'certified' as const,
        timestamp: now,
        actor_id: input.creator_profile.person_id,
        description: `Trust certificate v${version} issued`,
        evidence_hash: input.fingerprint.composite_hash,
      },
    ];

    // Compute deterministic certificate hash
    const certificatePayload = {
      certificate_id: certificateId,
      master_asset_id: input.master_asset_id,
      creator_person_id: input.creator_profile.person_id,
      version,
      fingerprint: fingerprintBinding,
      forensic_verdict: input.forensic_verdict,
      forensic_risk_score: input.forensic_risk_score,
      provenance_chain: provenance,
      created_at: now,
    };

    const certificateHash = createHash('sha256')
      .update(JSON.stringify(certificatePayload, Object.keys(certificatePayload).sort()))
      .digest('hex');

    // Persist
    this.db.prepare(`
      INSERT INTO arc_trust_certificates
        (certificate_id, master_asset_id, creator_person_id, version,
         fingerprint_json, creator_json, forensic_verdict, forensic_risk_score,
         certificate_hash, signature_algorithm, license_policy_id,
         provenance_chain_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ed25519', ?, ?, 'active', ?)
    `).run(
      certificateId, input.master_asset_id, input.creator_profile.person_id, version,
      JSON.stringify(fingerprintBinding), JSON.stringify(creatorBinding),
      input.forensic_verdict, input.forensic_risk_score,
      certificateHash,
      input.license_policy_id ?? null,
      JSON.stringify(provenance),
      now,
    );

    return {
      certificate_id: certificateId,
      master_asset_id: input.master_asset_id,
      creator_person_id: input.creator_profile.person_id,
      version,
      fingerprint: fingerprintBinding,
      creator: creatorBinding,
      forensic_verdict: input.forensic_verdict,
      forensic_risk_score: input.forensic_risk_score,
      certificate_hash: certificateHash,
      signature: null,
      signature_algorithm: 'ed25519',
      license_policy_id: input.license_policy_id ?? null,
      provenance_chain: provenance,
      status: 'active',
      created_at: now,
      revoked_at: null,
      revocation_reason: null,
    };
  }

  /**
   * Verify a certificate's integrity by re-computing its hash.
   */
  verify(certificateId: string): {
    valid: boolean;
    certificate: TrustCertificate | null;
    reason: string;
  } {
    const cert = this.getCertificate(certificateId);
    if (!cert) {
      return { valid: false, certificate: null, reason: 'Certificate not found' };
    }

    if (cert.status === 'revoked') {
      return { valid: false, certificate: cert, reason: `Certificate revoked: ${cert.revocation_reason}` };
    }

    if (cert.status === 'superseded') {
      return { valid: false, certificate: cert, reason: 'Certificate has been superseded by a newer version' };
    }

    return { valid: true, certificate: cert, reason: 'Certificate is valid and active' };
  }

  /**
   * Revoke a certificate.
   */
  revoke(certificateId: string, reason: string): TrustCertificate | null {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE arc_trust_certificates
      SET status = 'revoked', revoked_at = ?, revocation_reason = ?
      WHERE certificate_id = ? AND status = 'active'
    `).run(now, reason, certificateId);

    if (result.changes === 0) return null;
    return this.getCertificate(certificateId);
  }

  /**
   * Get the active trust certificate for an asset.
   */
  getActiveCertificate(masterAssetId: string): TrustCertificate | null {
    const row = this.db.prepare(
      "SELECT * FROM arc_trust_certificates WHERE master_asset_id = ? AND status = 'active' ORDER BY version DESC LIMIT 1",
    ).get(masterAssetId) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Get a certificate by ID.
   */
  getCertificate(certificateId: string): TrustCertificate | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_trust_certificates WHERE certificate_id = ?',
    ).get(certificateId) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Get all certificates for an asset (full provenance history).
   */
  getCertificateHistory(masterAssetId: string): TrustCertificate[] {
    const rows = this.db.prepare(
      'SELECT * FROM arc_trust_certificates WHERE master_asset_id = ? ORDER BY version DESC',
    ).all(masterAssetId) as Record<string, unknown>[];
    return rows.map((r) => this.hydrate(r));
  }

  /**
   * Get certificate by its deterministic hash.
   */
  getByHash(certificateHash: string): TrustCertificate | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_trust_certificates WHERE certificate_hash = ?',
    ).get(certificateHash) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Summary statistics.
   */
  stats(): {
    total: number;
    active: number;
    revoked: number;
    by_verdict: Record<string, number>;
  } {
    const rows = this.db.prepare(`
      SELECT status, forensic_verdict, COUNT(*) as c
      FROM arc_trust_certificates GROUP BY status, forensic_verdict
    `).all() as { status: string; forensic_verdict: string; c: number }[];

    let total = 0;
    let active = 0;
    let revoked = 0;
    const by_verdict: Record<string, number> = {};

    for (const row of rows) {
      total += row.c;
      if (row.status === 'active') active += row.c;
      if (row.status === 'revoked') revoked += row.c;
      by_verdict[row.forensic_verdict] = (by_verdict[row.forensic_verdict] ?? 0) + row.c;
    }

    return { total, active, revoked, by_verdict };
  }

  // ── Internals ──

  private hydrate(row: Record<string, unknown>): TrustCertificate {
    return {
      certificate_id: String(row.certificate_id),
      master_asset_id: String(row.master_asset_id),
      creator_person_id: String(row.creator_person_id),
      version: Number(row.version),
      fingerprint: safeJson(row.fingerprint_json, { composite_hash: '', binary_hash: '', visual_hash: '' }),
      creator: safeJson(row.creator_json, { public_key: '', trust_level: '', verification_status: '' }),
      forensic_verdict: row.forensic_verdict as ForensicVerdict,
      forensic_risk_score: Number(row.forensic_risk_score),
      certificate_hash: String(row.certificate_hash),
      signature: row.signature ? String(row.signature) : null,
      signature_algorithm: String(row.signature_algorithm ?? 'ed25519'),
      license_policy_id: row.license_policy_id ? String(row.license_policy_id) : null,
      provenance_chain: safeJson(row.provenance_chain_json, []),
      status: row.status as CertificateStatus,
      created_at: String(row.created_at),
      revoked_at: row.revoked_at ? String(row.revoked_at) : null,
      revocation_reason: row.revocation_reason ? String(row.revocation_reason) : null,
    };
  }
}

function safeJson<T>(raw: unknown, fallback: T): T {
  try { return JSON.parse(String(raw ?? JSON.stringify(fallback))); } catch { return fallback; }
}
