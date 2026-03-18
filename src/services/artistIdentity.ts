/**
 * ArtistIdentityService — Art-World Identity Verification
 *
 * Provides artist-specific identity verification beyond generic KYC:
 * portfolio review, institutional endorsement, exhibition history,
 * gallery representation, peer attestation, document verification.
 *
 * Follows KycVerificationService pattern: constructor(db, logger),
 * audit logging, status workflow.
 */

import { randomUUID } from 'node:crypto';

// ── Types ────────────────────────────────────────────────────────────────────

export interface ArtistVerification {
  verification_id: string;
  person_id: string;
  verification_method: VerificationMethod;
  status: VerificationStatus;
  confidence_score: number | null;
  verifier_person_id: string | null;
  verifier_notes: string | null;
  evidence_json: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export type VerificationMethod =
  | 'portfolio_review'
  | 'institutional_endorsement'
  | 'exhibition_history'
  | 'gallery_representation'
  | 'peer_attestation'
  | 'document_verification';

export type VerificationStatus =
  | 'pending'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'revoked';

export interface ArtistCredential {
  credential_id: string;
  person_id: string;
  credential_type: CredentialType;
  title: string;
  institution: string | null;
  description: string | null;
  date_from: string | null;
  date_to: string | null;
  evidence_url: string | null;
  evidence_json: string;
  verification_status: string;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export type CredentialType =
  | 'education'
  | 'gallery_representation'
  | 'award'
  | 'exhibition'
  | 'publication'
  | 'collection'
  | 'residency'
  | 'commission';

export interface ArtistEndorsement {
  endorsement_id: string;
  person_id: string;
  endorser_person_id: string | null;
  endorser_type: EndorserType;
  endorser_name: string | null;
  endorser_institution: string | null;
  endorsement_text: string | null;
  weight: number;
  verification_status: string;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

export type EndorserType = 'museum' | 'gallery' | 'artist' | 'curator' | 'institution' | 'collector';

export interface IdentityScore {
  total: number;
  kyc_score: number;
  credentials_score: number;
  endorsements_score: number;
  verification_methods_score: number;
}

// ── Service ──────────────────────────────────────────────────────────────────

export class ArtistIdentityService {
  constructor(
    private db: any,
    private logger?: any,
  ) {}

  // ── Verification ──────────────────────────────────────────────────────────

  initiateVerification(
    personId: string,
    method: VerificationMethod,
    opts?: { evidence?: Record<string, unknown> },
  ): ArtistVerification {
    // Validate person exists and is an artist
    const person: any = this.db
      .prepare(`SELECT person_id, identity_type FROM people WHERE person_id = ?`)
      .get(personId);
    if (!person) throw new Error('Person not found');
    if (person.identity_type !== 'artist') throw new Error('Person is not an artist');

    const verificationId = randomUUID();
    const evidenceJson = opts?.evidence ? JSON.stringify(opts.evidence) : '{}';
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO artist_identity_verifications
           (verification_id, person_id, verification_method, status, evidence_json, created_at, updated_at)
         VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
      )
      .run(verificationId, personId, method, evidenceJson, now, now);

    this.logAudit(personId, 'verification_initiated', 'verification', verificationId, null, {
      method,
    });

    this.logger?.info({ verification_id: verificationId, person_id: personId, method }, 'Artist verification initiated');

    return this.db
      .prepare(`SELECT * FROM artist_identity_verifications WHERE verification_id = ?`)
      .get(verificationId);
  }

  updateVerificationStatus(
    verificationId: string,
    status: VerificationStatus,
    verifierId: string,
    opts?: { notes?: string; confidenceScore?: number },
  ): ArtistVerification {
    const existing: ArtistVerification | undefined = this.db
      .prepare(`SELECT * FROM artist_identity_verifications WHERE verification_id = ?`)
      .get(verificationId);
    if (!existing) throw new Error('Verification not found');

    const now = new Date().toISOString();
    const expiresAt = status === 'approved'
      ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
      : existing.expires_at;

    this.db
      .prepare(
        `UPDATE artist_identity_verifications
         SET status = ?, verifier_person_id = ?, verifier_notes = ?,
             confidence_score = ?, expires_at = ?, updated_at = ?
         WHERE verification_id = ?`,
      )
      .run(
        status,
        verifierId,
        opts?.notes ?? null,
        opts?.confidenceScore ?? existing.confidence_score,
        expiresAt,
        now,
        verificationId,
      );

    const action = status === 'approved' ? 'verification_approved' : 'verification_rejected';
    this.logAudit(existing.person_id, action, 'verification', verificationId, verifierId, {
      old_status: existing.status,
      new_status: status,
    });

    return this.db
      .prepare(`SELECT * FROM artist_identity_verifications WHERE verification_id = ?`)
      .get(verificationId);
  }

  getVerifications(
    personId: string,
    filters?: { status?: VerificationStatus; method?: VerificationMethod },
  ): ArtistVerification[] {
    let sql = `SELECT * FROM artist_identity_verifications WHERE person_id = ?`;
    const params: any[] = [personId];

    if (filters?.status) {
      sql += ` AND status = ?`;
      params.push(filters.status);
    }
    if (filters?.method) {
      sql += ` AND verification_method = ?`;
      params.push(filters.method);
    }
    sql += ` ORDER BY created_at DESC`;

    return this.db.prepare(sql).all(...params);
  }

  // ── Credentials ───────────────────────────────────────────────────────────

  addCredential(
    personId: string,
    credential: {
      credentialType: CredentialType;
      title: string;
      institution?: string;
      description?: string;
      dateFrom?: string;
      dateTo?: string;
      evidenceUrl?: string;
      evidence?: Record<string, unknown>;
    },
  ): ArtistCredential {
    const credentialId = randomUUID();
    const now = new Date().toISOString();
    const evidenceJson = credential.evidence ? JSON.stringify(credential.evidence) : '{}';

    this.db
      .prepare(
        `INSERT INTO artist_credentials
           (credential_id, person_id, credential_type, title, institution,
            description, date_from, date_to, evidence_url, evidence_json,
            created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        credentialId,
        personId,
        credential.credentialType,
        credential.title,
        credential.institution ?? null,
        credential.description ?? null,
        credential.dateFrom ?? null,
        credential.dateTo ?? null,
        credential.evidenceUrl ?? null,
        evidenceJson,
        now,
        now,
      );

    this.logAudit(personId, 'credential_added', 'credential', credentialId, null, {
      type: credential.credentialType,
      title: credential.title,
    });

    return this.db
      .prepare(`SELECT * FROM artist_credentials WHERE credential_id = ?`)
      .get(credentialId);
  }

  verifyCredential(
    credentialId: string,
    verifierId: string,
    status: 'verified' | 'rejected',
  ): ArtistCredential {
    const existing: ArtistCredential | undefined = this.db
      .prepare(`SELECT * FROM artist_credentials WHERE credential_id = ?`)
      .get(credentialId);
    if (!existing) throw new Error('Credential not found');

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE artist_credentials
         SET verification_status = ?, verified_by = ?, verified_at = ?, updated_at = ?
         WHERE credential_id = ?`,
      )
      .run(status, verifierId, now, now, credentialId);

    this.logAudit(
      existing.person_id,
      status === 'verified' ? 'credential_verified' : 'credential_rejected',
      'credential',
      credentialId,
      verifierId,
    );

    return this.db
      .prepare(`SELECT * FROM artist_credentials WHERE credential_id = ?`)
      .get(credentialId);
  }

  getCredentials(
    personId: string,
    filters?: { type?: CredentialType; status?: string },
  ): ArtistCredential[] {
    let sql = `SELECT * FROM artist_credentials WHERE person_id = ?`;
    const params: any[] = [personId];

    if (filters?.type) {
      sql += ` AND credential_type = ?`;
      params.push(filters.type);
    }
    if (filters?.status) {
      sql += ` AND verification_status = ?`;
      params.push(filters.status);
    }
    sql += ` ORDER BY created_at DESC`;

    return this.db.prepare(sql).all(...params);
  }

  // ── Endorsements ──────────────────────────────────────────────────────────

  submitEndorsement(
    personId: string,
    endorsement: {
      endorserPersonId?: string;
      endorserType: EndorserType;
      endorserName?: string;
      endorserInstitution?: string;
      endorsementText?: string;
      weight?: number;
    },
  ): ArtistEndorsement {
    const endorsementId = randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO artist_endorsements
           (endorsement_id, person_id, endorser_person_id, endorser_type,
            endorser_name, endorser_institution, endorsement_text, weight, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        endorsementId,
        personId,
        endorsement.endorserPersonId ?? null,
        endorsement.endorserType,
        endorsement.endorserName ?? null,
        endorsement.endorserInstitution ?? null,
        endorsement.endorsementText ?? null,
        endorsement.weight ?? 1.0,
        now,
      );

    this.logAudit(personId, 'endorsement_submitted', 'endorsement', endorsementId, null, {
      endorser_type: endorsement.endorserType,
    });

    return this.db
      .prepare(`SELECT * FROM artist_endorsements WHERE endorsement_id = ?`)
      .get(endorsementId);
  }

  verifyEndorsement(
    endorsementId: string,
    verifierId: string,
    status: 'verified' | 'rejected',
  ): ArtistEndorsement {
    const existing: ArtistEndorsement | undefined = this.db
      .prepare(`SELECT * FROM artist_endorsements WHERE endorsement_id = ?`)
      .get(endorsementId);
    if (!existing) throw new Error('Endorsement not found');

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE artist_endorsements
         SET verification_status = ?, verified_by = ?, verified_at = ?
         WHERE endorsement_id = ?`,
      )
      .run(status, verifierId, now, endorsementId);

    this.logAudit(
      existing.person_id,
      status === 'verified' ? 'endorsement_verified' : 'endorsement_rejected',
      'endorsement',
      endorsementId,
      verifierId,
    );

    return this.db
      .prepare(`SELECT * FROM artist_endorsements WHERE endorsement_id = ?`)
      .get(endorsementId);
  }

  getEndorsements(
    personId: string,
    filters?: { status?: string; endorserType?: EndorserType },
  ): ArtistEndorsement[] {
    let sql = `SELECT * FROM artist_endorsements WHERE person_id = ?`;
    const params: any[] = [personId];

    if (filters?.status) {
      sql += ` AND verification_status = ?`;
      params.push(filters.status);
    }
    if (filters?.endorserType) {
      sql += ` AND endorser_type = ?`;
      params.push(filters.endorserType);
    }
    sql += ` ORDER BY created_at DESC`;

    return this.db.prepare(sql).all(...params);
  }

  // ── Identity Score ────────────────────────────────────────────────────────

  computeIdentityScore(personId: string): IdentityScore {
    // KYC component (0-25)
    let kycScore = 0;
    try {
      const kyc: any = this.db
        .prepare(
          `SELECT status FROM kyc_verifications
           WHERE person_id = ? ORDER BY created_at DESC LIMIT 1`,
        )
        .get(personId);
      if (kyc?.status === 'approved') kycScore = 25;
      else if (kyc?.status === 'pending' || kyc?.status === 'in_progress') kycScore = 10;
    } catch { /* kyc_verifications may not exist */ }

    // Credentials component (0-30): min(verified_count * 6, 30)
    const credCount: any = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM artist_credentials
         WHERE person_id = ? AND verification_status = 'verified'`,
      )
      .get(personId);
    const credentialsScore = Math.min((credCount?.c ?? 0) * 6, 30);

    // Endorsements component (0-25): min(SUM(weight) * 5, 25)
    const endorseWeight: any = this.db
      .prepare(
        `SELECT COALESCE(SUM(weight), 0) as w FROM artist_endorsements
         WHERE person_id = ? AND verification_status = 'verified'`,
      )
      .get(personId);
    const endorsementsScore = Math.min(Math.round((endorseWeight?.w ?? 0) * 5), 25);

    // Verification methods component (0-20): min(distinct_approved_methods * 5, 20)
    const methodCount: any = this.db
      .prepare(
        `SELECT COUNT(DISTINCT verification_method) as c FROM artist_identity_verifications
         WHERE person_id = ? AND status = 'approved'`,
      )
      .get(personId);
    const verificationMethodsScore = Math.min((methodCount?.c ?? 0) * 5, 20);

    const total = Math.min(kycScore + credentialsScore + endorsementsScore + verificationMethodsScore, 100);

    this.logAudit(personId, 'identity_score_computed', 'score', personId, null, {
      total,
      kyc_score: kycScore,
      credentials_score: credentialsScore,
      endorsements_score: endorsementsScore,
      verification_methods_score: verificationMethodsScore,
    });

    return {
      total,
      kyc_score: kycScore,
      credentials_score: credentialsScore,
      endorsements_score: endorsementsScore,
      verification_methods_score: verificationMethodsScore,
    };
  }

  // ── Identity Profile ──────────────────────────────────────────────────────

  getIdentityProfile(personId: string): {
    person: any;
    verifications: ArtistVerification[];
    credentials: ArtistCredential[];
    endorsements: ArtistEndorsement[];
    score: IdentityScore;
  } | null {
    const person: any = this.db
      .prepare(`SELECT * FROM people WHERE person_id = ?`)
      .get(personId);
    if (!person) return null;

    return {
      person,
      verifications: this.getVerifications(personId),
      credentials: this.getCredentials(personId),
      endorsements: this.getEndorsements(personId),
      score: this.computeIdentityScore(personId),
    };
  }

  // ── Audit Log ─────────────────────────────────────────────────────────────

  getAuditLog(
    personId: string,
    opts?: { limit?: number; offset?: number },
  ): any[] {
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;

    return this.db
      .prepare(
        `SELECT * FROM artist_identity_audit_log
         WHERE person_id = ?
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(personId, limit, offset);
  }

  private logAudit(
    personId: string,
    action: string,
    entityType: string,
    entityId: string,
    actorPersonId?: string | null,
    details?: Record<string, unknown>,
  ): void {
    try {
      this.db
        .prepare(
          `INSERT INTO artist_identity_audit_log
             (person_id, action, entity_type, entity_id, actor_person_id, details_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          personId,
          action,
          entityType,
          entityId,
          actorPersonId ?? null,
          details ? JSON.stringify(details) : '{}',
        );
    } catch { /* non-fatal */ }
  }
}
