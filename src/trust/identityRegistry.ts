/**
 * Arc Data Trust Layer — Creator Identity Registry
 *
 * Unifies the scattered identity infrastructure (signer_keys, artist_verifications,
 * partner_keys, people) into a single trust identity service.
 *
 * Process chain:
 *   Creator Registration
 *         ↓
 *   Identity Verification
 *         ↓
 *   Keypair Assignment
 *         ↓
 *   Trust Profile
 *
 * Every asset submitted by a creator is linked to their trust profile.
 * The trust level determines what operations the creator can perform.
 */

import { randomUUID, createHash, generateKeyPairSync } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export type TrustLevel = 'unverified' | 'basic' | 'standard' | 'enhanced' | 'institutional';

export type VerificationMethod = 'kyc_identity' | 'portfolio_review' | 'in_person' | 'institutional_voucher';

export interface CreatorTrustProfile {
  profile_id: string;
  person_id: string;
  trust_level: TrustLevel;
  public_key: string;
  key_algorithm: 'ed25519' | 'secp256k1';
  verification_method: VerificationMethod | null;
  verification_status: 'pending' | 'approved' | 'rejected' | 'expired';
  asset_count: number;
  certificate_count: number;
  badges: string[];
  created_at: string;
  verified_at: string | null;
}

export interface IdentityRegistrationInput {
  person_id: string;
  full_name: string;
  verification_method?: VerificationMethod;
  institutional_org_id?: string;
}

export interface IdentityVerificationResult {
  profile_id: string;
  trust_level: TrustLevel;
  public_key: string;
  verified: boolean;
  reason: string;
}

// ── DDL ──

const IDENTITY_REGISTRY_DDL = `
  CREATE TABLE IF NOT EXISTS arc_creator_trust_profiles (
    profile_id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL UNIQUE,
    trust_level TEXT NOT NULL DEFAULT 'unverified'
      CHECK (trust_level IN ('unverified','basic','standard','enhanced','institutional')),
    public_key TEXT NOT NULL,
    private_key_hash TEXT NOT NULL,
    key_algorithm TEXT NOT NULL DEFAULT 'ed25519'
      CHECK (key_algorithm IN ('ed25519','secp256k1')),
    verification_method TEXT
      CHECK (verification_method IN ('kyc_identity','portfolio_review','in_person','institutional_voucher')),
    verification_status TEXT NOT NULL DEFAULT 'pending'
      CHECK (verification_status IN ('pending','approved','rejected','expired')),
    badge_codes_json TEXT NOT NULL DEFAULT '[]',
    verified_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_actp_person ON arc_creator_trust_profiles (person_id);
  CREATE INDEX IF NOT EXISTS idx_actp_trust ON arc_creator_trust_profiles (trust_level, verification_status);
  CREATE INDEX IF NOT EXISTS idx_actp_pubkey ON arc_creator_trust_profiles (public_key);
`;

// ── Identity Registry ──

export class IdentityRegistry {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(IDENTITY_REGISTRY_DDL);
  }

  /**
   * Register a new creator identity with cryptographic keypair.
   * Returns the trust profile with public key.
   * Private key is never stored — only a hash for revocation verification.
   */
  register(input: IdentityRegistrationInput): CreatorTrustProfile {
    const existing = this.getByPersonId(input.person_id);
    if (existing) return existing;

    const profileId = `ctp_${randomUUID()}`;

    // Generate Ed25519 keypair
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    const privateKeyDer = privateKey.export({ type: 'pkcs8', format: 'der' });
    const privateKeyHash = createHash('sha256').update(privateKeyDer).digest('hex');

    const now = new Date().toISOString();

    // Determine initial trust level
    const trustLevel: TrustLevel = input.institutional_org_id ? 'institutional'
      : input.verification_method ? 'basic' : 'unverified';

    const badges: string[] = [];
    if (input.institutional_org_id) badges.push('INSTITUTIONAL_MEMBER');

    this.db.prepare(`
      INSERT INTO arc_creator_trust_profiles
        (profile_id, person_id, trust_level, public_key, private_key_hash,
         key_algorithm, verification_method, verification_status,
         badge_codes_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'ed25519', ?, 'pending', ?, ?, ?)
    `).run(
      profileId, input.person_id, trustLevel,
      publicKeyPem, privateKeyHash,
      input.verification_method ?? null,
      JSON.stringify(badges), now, now,
    );

    // Link to existing signer_keys table if it exists
    this.linkSignerKey(profileId, input.person_id, publicKeyPem);

    return {
      profile_id: profileId,
      person_id: input.person_id,
      trust_level: trustLevel,
      public_key: publicKeyPem,
      key_algorithm: 'ed25519',
      verification_method: input.verification_method ?? null,
      verification_status: 'pending',
      asset_count: 0,
      certificate_count: 0,
      badges,
      created_at: now,
      verified_at: null,
    };
  }

  /**
   * Verify a creator's identity and upgrade their trust level.
   */
  verify(
    personId: string,
    method: VerificationMethod,
    approved: boolean,
  ): IdentityVerificationResult {
    const profile = this.getByPersonId(personId);
    if (!profile) {
      throw new Error(`ARC_TRUST_IDENTITY_NOT_FOUND: ${personId}`);
    }

    const now = new Date().toISOString();
    const status = approved ? 'approved' : 'rejected';

    // Determine new trust level based on verification
    let newTrustLevel = profile.trust_level;
    if (approved) {
      const levelMap: Record<VerificationMethod, TrustLevel> = {
        kyc_identity: 'standard',
        portfolio_review: 'basic',
        in_person: 'enhanced',
        institutional_voucher: 'institutional',
      };
      newTrustLevel = levelMap[method];

      // Never downgrade
      const hierarchy: TrustLevel[] = ['unverified', 'basic', 'standard', 'enhanced', 'institutional'];
      const currentIdx = hierarchy.indexOf(profile.trust_level);
      const newIdx = hierarchy.indexOf(newTrustLevel);
      if (newIdx < currentIdx) newTrustLevel = profile.trust_level;
    }

    const badges = [...profile.badges];
    if (approved && method === 'kyc_identity' && !badges.includes('KYC_VERIFIED')) {
      badges.push('KYC_VERIFIED');
    }
    if (approved && method === 'in_person' && !badges.includes('IN_PERSON_VERIFIED')) {
      badges.push('IN_PERSON_VERIFIED');
    }
    if (approved && !badges.includes('IDENTITY_VERIFIED')) {
      badges.push('IDENTITY_VERIFIED');
    }

    this.db.prepare(`
      UPDATE arc_creator_trust_profiles
      SET trust_level = ?, verification_method = ?, verification_status = ?,
          badge_codes_json = ?, verified_at = ?, updated_at = ?
      WHERE person_id = ?
    `).run(newTrustLevel, method, status, JSON.stringify(badges), now, now, personId);

    return {
      profile_id: profile.profile_id,
      trust_level: newTrustLevel,
      public_key: profile.public_key,
      verified: approved,
      reason: approved ? `Identity verified via ${method}` : `Identity verification rejected`,
    };
  }

  /**
   * Get a creator's trust profile by person_id.
   */
  getByPersonId(personId: string): CreatorTrustProfile | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_creator_trust_profiles WHERE person_id = ?',
    ).get(personId) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.hydrateProfile(row);
  }

  /**
   * Get a creator's trust profile by public key.
   */
  getByPublicKey(publicKey: string): CreatorTrustProfile | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_creator_trust_profiles WHERE public_key = ?',
    ).get(publicKey) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.hydrateProfile(row);
  }

  /**
   * Check if a person has sufficient trust level for an operation.
   */
  assertTrustLevel(personId: string, requiredLevel: TrustLevel): {
    allowed: boolean;
    current_level: TrustLevel;
    required_level: TrustLevel;
    reason: string;
  } {
    const profile = this.getByPersonId(personId);
    if (!profile) {
      return {
        allowed: false,
        current_level: 'unverified',
        required_level: requiredLevel,
        reason: 'No trust profile found for this creator',
      };
    }

    const hierarchy: TrustLevel[] = ['unverified', 'basic', 'standard', 'enhanced', 'institutional'];
    const currentIdx = hierarchy.indexOf(profile.trust_level);
    const requiredIdx = hierarchy.indexOf(requiredLevel);

    const allowed = currentIdx >= requiredIdx && profile.verification_status === 'approved';

    return {
      allowed,
      current_level: profile.trust_level,
      required_level: requiredLevel,
      reason: allowed
        ? 'Trust level sufficient'
        : profile.verification_status !== 'approved'
          ? `Identity verification status: ${profile.verification_status}`
          : `Trust level ${profile.trust_level} is below required ${requiredLevel}`,
    };
  }

  /**
   * List all trust profiles with optional filtering.
   */
  list(opts?: {
    trust_level?: TrustLevel;
    verification_status?: string;
    limit?: number;
    offset?: number;
  }): CreatorTrustProfile[] {
    let sql = 'SELECT * FROM arc_creator_trust_profiles WHERE 1=1';
    const params: unknown[] = [];

    if (opts?.trust_level) {
      sql += ' AND trust_level = ?';
      params.push(opts.trust_level);
    }
    if (opts?.verification_status) {
      sql += ' AND verification_status = ?';
      params.push(opts.verification_status);
    }

    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(opts?.limit ?? 50, opts?.offset ?? 0);

    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.hydrateProfile(r));
  }

  /**
   * Get summary statistics.
   */
  stats(): {
    total: number;
    by_level: Record<TrustLevel, number>;
    verified: number;
    pending: number;
  } {
    const rows = this.db.prepare(`
      SELECT trust_level, verification_status, COUNT(*) as c
      FROM arc_creator_trust_profiles
      GROUP BY trust_level, verification_status
    `).all() as { trust_level: TrustLevel; verification_status: string; c: number }[];

    const by_level: Record<TrustLevel, number> = {
      unverified: 0, basic: 0, standard: 0, enhanced: 0, institutional: 0,
    };
    let total = 0;
    let verified = 0;
    let pending = 0;

    for (const row of rows) {
      by_level[row.trust_level] = (by_level[row.trust_level] ?? 0) + row.c;
      total += row.c;
      if (row.verification_status === 'approved') verified += row.c;
      if (row.verification_status === 'pending') pending += row.c;
    }

    return { total, by_level, verified, pending };
  }

  // ── Internals ──

  private hydrateProfile(row: Record<string, unknown>): CreatorTrustProfile {
    // Count assets + certificates linked to this creator
    let assetCount = 0;
    let certCount = 0;
    try {
      const ac = this.db.prepare(
        'SELECT COUNT(*) as c FROM master_assets WHERE creator_person_id = ?',
      ).get(row.person_id) as { c: number } | undefined;
      assetCount = ac?.c ?? 0;

      const cc = this.db.prepare(
        'SELECT COUNT(*) as c FROM optical_certifications WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)',
      ).get(row.person_id) as { c: number } | undefined;
      certCount = cc?.c ?? 0;
    } catch {
      // Tables may not exist
    }

    return {
      profile_id: String(row.profile_id),
      person_id: String(row.person_id),
      trust_level: row.trust_level as TrustLevel,
      public_key: String(row.public_key),
      key_algorithm: (row.key_algorithm as 'ed25519' | 'secp256k1') ?? 'ed25519',
      verification_method: row.verification_method as VerificationMethod | null,
      verification_status: row.verification_status as CreatorTrustProfile['verification_status'],
      asset_count: assetCount,
      certificate_count: certCount,
      badges: safeParseBadges(row.badge_codes_json),
      created_at: String(row.created_at),
      verified_at: row.verified_at ? String(row.verified_at) : null,
    };
  }

  private linkSignerKey(profileId: string, personId: string, publicKey: string): void {
    try {
      // Extract base64url from PEM
      const b64 = publicKey.replace(/-----[A-Z\s]+-----/g, '').replace(/\s/g, '');
      const kid = `arc-creator-${personId.slice(0, 8)}-ed25519`;
      this.db.prepare(`
        INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
        VALUES (?, 'arc', ?, 'ed25519', ?, 'active', datetime('now'))
      `).run(profileId, kid, b64);
    } catch {
      // signer_keys table may not exist
    }
  }
}

function safeParseBadges(raw: unknown): string[] {
  try {
    return JSON.parse(String(raw ?? '[]'));
  } catch {
    return [];
  }
}
