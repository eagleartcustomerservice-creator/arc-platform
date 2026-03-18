import { randomUUID } from 'crypto';

export class CreatorVerificationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getVerificationStatus(personId: string): {
    isVerified: boolean;
    methods: any[];
    identityScore: number;
    certificateCount: number;
  } {
    // Check artist_identity_verifications
    const verifications = this.db.prepare(
      'SELECT * FROM artist_identity_verifications WHERE person_id = ? ORDER BY created_at DESC',
    ).all(personId) as any[];

    const approved = verifications.filter((v: any) => v.status === 'approved');
    const isVerified = approved.length > 0;

    // Compute identity score from ArtistIdentityService pattern
    let identityScore = 0;
    for (const v of approved) {
      const weights: Record<string, number> = {
        portfolio_review: 15, institutional_endorsement: 25,
        exhibition_history: 20, gallery_representation: 20,
        peer_attestation: 10, document_verification: 10,
      };
      identityScore += weights[v.verification_method] ?? 10;
    }
    identityScore = Math.min(100, identityScore);

    // Certificate count
    const certs = (this.db.prepare(
      `SELECT COUNT(*) as c FROM ave_authorship_certificates WHERE artist_id = ? AND status = 'active'`,
    ).get(personId) as any)?.c ?? 0;

    return {
      isVerified,
      methods: verifications,
      identityScore,
      certificateCount: certs,
    };
  }

  initiateVerification(personId: string, method: string): any {
    const now = new Date().toISOString();
    const id = randomUUID();

    // Check if table exists (it's from migration 031)
    try {
      this.db.prepare(`
        INSERT INTO artist_identity_verifications (
          verification_id, person_id, verification_method, verification_level,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, 'standard', 'pending', ?, ?)
      `).run(id, personId, method, now, now);
    } catch (err: any) {
      // Table may not have updated_at — try without
      try {
        this.db.prepare(`
          INSERT INTO artist_identity_verifications (
            verification_id, person_id, verification_method, verification_level,
            status, created_at
          ) VALUES (?, ?, ?, 'standard', 'pending', ?)
        `).run(id, personId, method, now);
      } catch {
        this.logger.error?.({ error: err.message }, 'Failed to initiate verification');
        return null;
      }
    }

    this.logger.info?.({ person_id: personId, method }, 'Verification initiated');
    return { verification_id: id, person_id: personId, method, status: 'pending' };
  }

  getVerificationHistory(personId: string): any[] {
    try {
      return this.db.prepare(
        'SELECT * FROM artist_identity_verifications WHERE person_id = ? ORDER BY created_at DESC',
      ).all(personId);
    } catch {
      return [];
    }
  }
}
