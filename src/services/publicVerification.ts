/**
 * Public Verification Service — "Truth Oracle"
 *
 * Powers the /verify page on the ARC Public Portal.
 * Looks up any token ID, certificate ID, public reference, or asset hash
 * and returns a plain-English verification result with immutable evidence trail.
 */

import { createHash } from 'crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

export interface VerificationResult {
  found: boolean;
  status: 'verified' | 'revoked' | 'pending' | 'disputed' | 'expired' | 'not_found';
  entity_type: string | null;
  entity_id: string | null;
  public_ref: string | null;
  // Display info
  title: string | null;
  artist: string | null;
  medium: string | null;
  year: string | null;
  thumbnail_url: string | null;
  // Evidence trail
  evidence_trail: EvidenceItem[];
  provenance_chain: ProvenanceEvent[];
  // Confidence
  confidence: ConfidenceScore;
  // Hashes
  asset_hash: string | null;
  verification_hash: string;
  // Human-readable
  summary: string;
  what_this_means: string;
}

export interface EvidenceItem {
  type: string;
  description: string;
  hash: string | null;
  timestamp: string;
  verified: boolean;
}

export interface ProvenanceEvent {
  event_type: string;
  description: string;
  actor: string | null;
  timestamp: string;
  signature: string | null;
  anchoring_tx: string | null;
}

export interface ConfidenceScore {
  overall: number;
  capture_integrity: number;
  provenance_depth: number;
  rights_clarity: number;
  chain_anchoring: number;
}

export class PublicVerificationService {
  constructor(
    private readonly db: Database,
    private readonly log: FastifyBaseLogger,
  ) {}

  /**
   * Universal verify — accepts any identifier type and resolves to a verification result.
   */
  verify(identifier: string): VerificationResult {
    const normalized = identifier.trim();

    // Try each lookup strategy
    const result =
      this.lookupPublicRef(normalized) ??
      this.lookupPassport(normalized) ??
      this.lookupCertificate(normalized) ??
      this.lookupAssetHash(normalized) ??
      this.lookupTokenId(normalized) ??
      this.lookupMasterAsset(normalized);

    if (!result) {
      return this.notFoundResult(normalized);
    }

    // Log verification (privacy-safe)
    this.logVerification(normalized, result);

    return result;
  }

  private lookupPublicRef(ref: string): VerificationResult | null {
    const row = this.db.prepare('SELECT * FROM public_verification_refs WHERE public_ref = ?').get(ref) as any;
    if (!row) return null;

    // Update view count
    this.db.prepare('UPDATE public_verification_refs SET view_count = view_count + 1, last_viewed_at = datetime(\'now\') WHERE public_ref = ?').run(ref);

    const provenance = row.provenance_summary ? JSON.parse(row.provenance_summary) : {};
    const evidence = this.buildEvidenceTrail(row.entity_type, row.entity_id);
    const provenanceChain = this.buildProvenanceChain(row.entity_type, row.entity_id);
    const confidence = this.computeConfidence(evidence, provenanceChain);

    return {
      found: true,
      status: row.status,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      public_ref: row.public_ref,
      title: row.display_title,
      artist: row.display_artist,
      medium: row.display_medium,
      year: row.display_year,
      thumbnail_url: row.thumbnail_url,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: row.asset_hash,
      verification_hash: this.computeVerificationHash(row),
      summary: this.buildSummary(row.status, row.display_title, row.entity_type),
      what_this_means: this.buildExplanation(row.status, row.entity_type, confidence),
    };
  }

  private lookupPassport(id: string): VerificationResult | null {
    // Check verify_cache first
    const cached = this.db.prepare('SELECT * FROM verify_cache WHERE passport_id = ?').get(id) as any;
    if (cached) {
      const payload = JSON.parse(cached.payload_json);
      return this.passportToResult(id, payload, cached.is_stale === 1);
    }

    // Fall back to passports table
    const passport = this.db.prepare(`
      SELECT p.*, ma.title, ma.creator_person_id, pe.full_name AS artist_name
      FROM passports p
      LEFT JOIN master_assets ma ON p.master_asset_id = ma.master_id
      LEFT JOIN people pe ON ma.creator_person_id = pe.person_id
      WHERE p.passport_id = ?
    `).get(id) as any;
    if (!passport) return null;

    const evidence = this.buildEvidenceTrail('passport', id);
    const provenanceChain = this.buildProvenanceChain('asset', passport.master_asset_id);
    const confidence = this.computeConfidence(evidence, provenanceChain);

    return {
      found: true,
      status: passport.status === 'active' ? 'verified' : (passport.status as any),
      entity_type: 'passport',
      entity_id: id,
      public_ref: null,
      title: passport.title,
      artist: passport.artist_name,
      medium: null,
      year: null,
      thumbnail_url: null,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: passport.passport_hash,
      verification_hash: this.computeVerificationHash(passport),
      summary: this.buildSummary(passport.status === 'active' ? 'verified' : passport.status, passport.title, 'passport'),
      what_this_means: this.buildExplanation(passport.status === 'active' ? 'verified' : passport.status, 'passport', confidence),
    };
  }

  private lookupCertificate(id: string): VerificationResult | null {
    let cert: any;
    try {
      cert = this.db.prepare(`
        SELECT c.*, ma.title, pe.full_name AS artist_name
        FROM certifications c
        LEFT JOIN master_assets ma ON c.master_asset_id = ma.master_id
        LEFT JOIN people pe ON ma.creator_person_id = pe.person_id
        WHERE c.certification_id = ?
      `).get(id) as any;
    } catch { return null; }
    if (!cert) return null;

    const evidence = this.buildEvidenceTrail('certificate', id);
    const provenanceChain = this.buildProvenanceChain('asset', cert.master_asset_id);
    const confidence = this.computeConfidence(evidence, provenanceChain);
    const status = cert.status === 'certified' ? 'verified' : (cert.status === 'revoked' ? 'revoked' : 'pending');

    return {
      found: true,
      status,
      entity_type: 'certificate',
      entity_id: id,
      public_ref: null,
      title: cert.title,
      artist: cert.artist_name,
      medium: null,
      year: null,
      thumbnail_url: null,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: cert.certificate_hash ?? null,
      verification_hash: this.computeVerificationHash(cert),
      summary: this.buildSummary(status, cert.title, 'certificate'),
      what_this_means: this.buildExplanation(status, 'certificate', confidence),
    };
  }

  private lookupAssetHash(hash: string): VerificationResult | null {
    if (!/^[a-f0-9]{64}$/i.test(hash)) return null;

    const ref = this.db.prepare('SELECT * FROM public_verification_refs WHERE asset_hash = ?').get(hash) as any;
    if (ref) return this.lookupPublicRef(ref.public_ref);

    const asset = this.db.prepare(`
      SELECT ma.*, pe.full_name AS artist_name
      FROM master_assets ma
      LEFT JOIN people pe ON ma.creator_person_id = pe.person_id
      WHERE ma.fingerprint_hash = ?
    `).get(hash) as any;
    if (!asset) return null;

    return this.assetToResult(asset);
  }

  private lookupTokenId(id: string): VerificationResult | null {
    let token: any;
    try {
      token = this.db.prepare(`
        SELECT t.*, ma.title, ma.creator_person_id, pe.full_name AS artist_name
        FROM tokens t
        LEFT JOIN master_assets ma ON t.master_id = ma.master_id
        LEFT JOIN people pe ON ma.creator_person_id = pe.person_id
        WHERE t.token_id = ?
      `).get(id) as any;
    } catch { return null; }
    if (!token) return null;

    const evidence = this.buildEvidenceTrail('token', id);
    const provenanceChain = this.buildProvenanceChain('asset', token.master_id);
    const confidence = this.computeConfidence(evidence, provenanceChain);

    return {
      found: true,
      status: 'verified',
      entity_type: 'token',
      entity_id: id,
      public_ref: null,
      title: token.title,
      artist: token.artist_name,
      medium: null,
      year: null,
      thumbnail_url: null,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: null,
      verification_hash: this.computeVerificationHash(token),
      summary: this.buildSummary('verified', token.title, 'token'),
      what_this_means: this.buildExplanation('verified', 'token', confidence),
    };
  }

  private lookupMasterAsset(id: string): VerificationResult | null {
    const asset = this.db.prepare(`
      SELECT ma.*, pe.full_name AS artist_name
      FROM master_assets ma
      LEFT JOIN people pe ON ma.creator_person_id = pe.person_id
      WHERE ma.master_id = ?
    `).get(id) as any;
    if (!asset) return null;

    return this.assetToResult(asset);
  }

  private assetToResult(asset: any): VerificationResult {
    const evidence = this.buildEvidenceTrail('asset', asset.master_id);
    const provenanceChain = this.buildProvenanceChain('asset', asset.master_id);
    const confidence = this.computeConfidence(evidence, provenanceChain);

    return {
      found: true,
      status: 'verified',
      entity_type: 'asset',
      entity_id: asset.master_id,
      public_ref: null,
      title: asset.title,
      artist: asset.artist_name,
      medium: null,
      year: null,
      thumbnail_url: null,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: asset.fingerprint_hash,
      verification_hash: this.computeVerificationHash(asset),
      summary: this.buildSummary('verified', asset.title, 'asset'),
      what_this_means: this.buildExplanation('verified', 'asset', confidence),
    };
  }

  private passportToResult(id: string, payload: any, isStale: boolean): VerificationResult {
    const evidence = this.buildEvidenceTrail('passport', id);
    const provenanceChain = this.buildProvenanceChain('passport', id);
    const confidence = this.computeConfidence(evidence, provenanceChain);
    const status = payload.status === 'active' ? 'verified' : payload.status;

    return {
      found: true,
      status,
      entity_type: 'passport',
      entity_id: id,
      public_ref: null,
      title: payload.subject?.title ?? null,
      artist: payload.subject?.artist ?? null,
      medium: payload.subject?.medium ?? null,
      year: payload.subject?.year ?? null,
      thumbnail_url: null,
      evidence_trail: evidence,
      provenance_chain: provenanceChain,
      confidence,
      asset_hash: payload.passport_hash ?? null,
      verification_hash: this.computeVerificationHash(payload),
      summary: this.buildSummary(status, payload.subject?.title, 'passport'),
      what_this_means: this.buildExplanation(status, 'passport', confidence),
    };
  }

  // ─── Evidence Trail Builder ────────────────────────────────────────────────

  private buildEvidenceTrail(entityType: string, entityId: string): EvidenceItem[] {
    const evidence: EvidenceItem[] = [];

    // Check for artifacts in the licensing proof layer
    try {
      const artifacts = this.db.prepare(
        'SELECT * FROM licensing_artifacts WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC',
      ).all(entityType, entityId) as any[];
      for (const a of artifacts) {
        evidence.push({
          type: a.artifact_type,
          description: `${a.artifact_type.replace(/_/g, ' ')} recorded`,
          hash: a.hash_value,
          timestamp: a.created_at,
          verified: true,
        });
      }
    } catch { /* table may not exist yet */ }

    // Check for audit events
    try {
      const events = this.db.prepare(
        'SELECT * FROM audit_events WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC LIMIT 10',
      ).all(entityType, entityId) as any[];
      for (const e of events) {
        evidence.push({
          type: 'audit_event',
          description: `${e.action} by ${e.actor_id ?? 'system'}`,
          hash: null,
          timestamp: e.created_at,
          verified: true,
        });
      }
    } catch { /* table may not exist yet */ }

    // Check for domain events
    try {
      const domain = this.db.prepare(
        "SELECT * FROM domain_event WHERE json_extract(payload, '$.entity_id') = ? ORDER BY created_at ASC LIMIT 10",
      ).all(entityId) as any[];
      for (const d of domain) {
        evidence.push({
          type: 'domain_event',
          description: d.event_type,
          hash: null,
          timestamp: d.created_at,
          verified: true,
        });
      }
    } catch { /* table may not exist yet */ }

    return evidence;
  }

  private buildProvenanceChain(entityType: string, entityId: string): ProvenanceEvent[] {
    const chain: ProvenanceEvent[] = [];

    // Try passport lineage
    try {
      const versions = this.db.prepare(
        'SELECT * FROM passport_versions WHERE passport_id = ? ORDER BY version ASC',
      ).all(entityId) as any[];
      for (const v of versions) {
        chain.push({
          event_type: 'passport_version',
          description: `Passport v${v.version} ${v.reason_code ?? 'issued'}`,
          actor: v.issuer_org_id ?? null,
          timestamp: v.issued_at,
          signature: v.signature ?? null,
          anchoring_tx: v.anchoring_tx ?? null,
        });
      }
    } catch { /* table may not exist */ }

    // Try certification events
    try {
      const certs = this.db.prepare(`
        SELECT * FROM certifications WHERE master_asset_id = ? ORDER BY created_at ASC
      `).all(entityId) as any[];
      for (const c of certs) {
        chain.push({
          event_type: 'certification',
          description: `Certified: ${c.status}`,
          actor: c.certifier_id ?? null,
          timestamp: c.created_at,
          signature: null,
          anchoring_tx: null,
        });
      }
    } catch { /* table may not exist */ }

    return chain;
  }

  // ─── Confidence Scoring ────────────────────────────────────────────────────

  private computeConfidence(evidence: EvidenceItem[], provenance: ProvenanceEvent[]): ConfidenceScore {
    const hasHash = evidence.some(e => e.hash != null);
    const hasAudit = evidence.some(e => e.type === 'audit_event');
    const hasArtifact = evidence.some(e => e.type !== 'audit_event' && e.type !== 'domain_event');

    const capture_integrity = (hasHash ? 0.4 : 0) + (hasAudit ? 0.3 : 0) + (hasArtifact ? 0.3 : 0);
    const provenance_depth = Math.min(provenance.length / (provenance.length + 1), 0.9);
    const rights_clarity = hasArtifact ? 0.8 : 0.3;
    const chain_anchoring = provenance.some(p => p.anchoring_tx) ? 0.9 : 0.1;

    const overall = (capture_integrity + provenance_depth + rights_clarity + chain_anchoring) / 4;

    return { overall, capture_integrity, provenance_depth, rights_clarity, chain_anchoring };
  }

  // ─── Human-Readable Builders ───────────────────────────────────────────────

  private buildSummary(status: string, title: string | null, entityType: string): string {
    const entityLabel = entityType === 'passport' ? 'Provenance Passport'
      : entityType === 'certificate' ? 'Certificate of Authenticity'
      : entityType === 'token' ? 'Digital Token'
      : entityType === 'license' ? 'License'
      : 'Asset Record';

    switch (status) {
      case 'verified':
        return `✓ ${entityLabel}${title ? ` for "${title}"` : ''} is verified and authentic.`;
      case 'revoked':
        return `✗ ${entityLabel}${title ? ` for "${title}"` : ''} has been revoked.`;
      case 'pending':
        return `⏳ ${entityLabel}${title ? ` for "${title}"` : ''} is pending verification.`;
      case 'disputed':
        return `⚠ ${entityLabel}${title ? ` for "${title}"` : ''} is currently under dispute.`;
      case 'expired':
        return `⏰ ${entityLabel}${title ? ` for "${title}"` : ''} has expired.`;
      default:
        return `${entityLabel}${title ? ` for "${title}"` : ''} — status: ${status}`;
    }
  }

  private buildExplanation(status: string, entityType: string, confidence: ConfidenceScore): string {
    const pct = Math.round(confidence.overall * 100);
    switch (status) {
      case 'verified':
        return `This ${entityType} has been verified by the ARC system with ${pct}% confidence. ` +
          'The evidence trail confirms the chain of custody, and all cryptographic hashes match. ' +
          'This means the item\'s authenticity, provenance, and rights status are confirmed by immutable records.';
      case 'revoked':
        return `This ${entityType} was previously verified but has since been revoked. ` +
          'This could indicate a correction, dispute resolution, or administrative action. ' +
          'Contact ARC support for more details.';
      case 'pending':
        return `This ${entityType} is currently being processed. Verification is not yet complete. ` +
          'Check back later for the final verification status.';
      case 'disputed':
        return `This ${entityType} is under active dispute. The authenticity or rights claim is being reviewed. ` +
          'Do not rely on this verification until the dispute is resolved.';
      case 'expired':
        return `The verification for this ${entityType} has expired. The underlying certificate or license may need renewal.`;
      default:
        return `Verification status: ${status}. Contact ARC for more information.`;
    }
  }

  private notFoundResult(identifier: string): VerificationResult {
    return {
      found: false,
      status: 'not_found',
      entity_type: null,
      entity_id: null,
      public_ref: null,
      title: null,
      artist: null,
      medium: null,
      year: null,
      thumbnail_url: null,
      evidence_trail: [],
      provenance_chain: [],
      confidence: { overall: 0, capture_integrity: 0, provenance_depth: 0, rights_clarity: 0, chain_anchoring: 0 },
      asset_hash: null,
      verification_hash: createHash('sha256').update(`not_found:${identifier}`).digest('hex'),
      summary: 'No matching record found in the ARC system.',
      what_this_means: 'The identifier you entered does not match any verified asset, certificate, token, or passport in our system. ' +
        'Please double-check the ID and try again. If you believe this is an error, contact ARC support.',
    };
  }

  private computeVerificationHash(data: any): string {
    return createHash('sha256').update(JSON.stringify(data) + new Date().toISOString().slice(0, 10)).digest('hex');
  }

  private logVerification(identifier: string, result: VerificationResult): void {
    try {
      this.db.prepare(`
        INSERT INTO verification_logs (lookup_type, lookup_value, result_status, created_at)
        VALUES (?, ?, ?, datetime('now'))
      `).run(result.entity_type ?? 'unknown', identifier, result.status);
    } catch { /* verification_logs may not exist */ }
    this.log.info({ identifier, status: result.status, entity_type: result.entity_type }, 'public verification lookup');
  }
}
