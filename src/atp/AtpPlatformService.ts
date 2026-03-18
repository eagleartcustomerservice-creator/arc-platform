import { randomUUID } from 'node:crypto';
import type { AtpRequestType } from './AtpVerificationCache.js';

export interface AtpPlatformRow {
  platform_id: string;
  partner_key_id: string;
  display_name: string;
  platform_type: string;
  trust_scope_json: string;
  verification_level: string;
  public_key_pem: string | null;
  webhook_url: string | null;
  monthly_quota: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePlatformInput {
  partner_key_id: string;
  display_name: string;
  platform_type: 'ai_training' | 'marketplace' | 'social_media' | 'museum' | 'search_engine' | 'publisher';
  trust_scope?: AtpRequestType[];
  verification_level?: 'basic' | 'standard' | 'enterprise';
  public_key_pem?: string;
  webhook_url?: string;
  monthly_quota?: number;
}

export interface UpdatePlatformInput {
  display_name?: string;
  platform_type?: string;
  trust_scope?: AtpRequestType[];
  verification_level?: string;
  public_key_pem?: string | null;
  webhook_url?: string | null;
  monthly_quota?: number;
}

export class AtpPlatformService {
  constructor(private db: any, private logger?: any) {}

  create(input: CreatePlatformInput): AtpPlatformRow {
    const platformId = randomUUID();
    const now = new Date().toISOString();
    const trustScope = JSON.stringify(input.trust_scope ?? ['fingerprint_match', 'rights_check']);

    this.db.prepare(`
      INSERT INTO atp_platforms
        (platform_id, partner_key_id, display_name, platform_type,
         trust_scope_json, verification_level, public_key_pem, webhook_url,
         monthly_quota, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      platformId,
      input.partner_key_id,
      input.display_name,
      input.platform_type,
      trustScope,
      input.verification_level ?? 'basic',
      input.public_key_pem ?? null,
      input.webhook_url ?? null,
      input.monthly_quota ?? 10000,
      now,
      now,
    );

    return this.getById(platformId)!;
  }

  getById(platformId: string): AtpPlatformRow | null {
    return this.db.prepare(
      `SELECT * FROM atp_platforms WHERE platform_id = ?`,
    ).get(platformId) as AtpPlatformRow | null;
  }

  getByPartnerKeyId(keyId: string): AtpPlatformRow | null {
    return this.db.prepare(
      `SELECT * FROM atp_platforms WHERE partner_key_id = ?`,
    ).get(keyId) as AtpPlatformRow | null;
  }

  update(platformId: string, fields: UpdatePlatformInput): AtpPlatformRow | null {
    const existing = this.getById(platformId);
    if (!existing) return null;

    const sets: string[] = [];
    const values: unknown[] = [];

    if (fields.display_name !== undefined) { sets.push('display_name = ?'); values.push(fields.display_name); }
    if (fields.platform_type !== undefined) { sets.push('platform_type = ?'); values.push(fields.platform_type); }
    if (fields.trust_scope !== undefined) { sets.push('trust_scope_json = ?'); values.push(JSON.stringify(fields.trust_scope)); }
    if (fields.verification_level !== undefined) { sets.push('verification_level = ?'); values.push(fields.verification_level); }
    if (fields.public_key_pem !== undefined) { sets.push('public_key_pem = ?'); values.push(fields.public_key_pem); }
    if (fields.webhook_url !== undefined) { sets.push('webhook_url = ?'); values.push(fields.webhook_url); }
    if (fields.monthly_quota !== undefined) { sets.push('monthly_quota = ?'); values.push(fields.monthly_quota); }

    if (sets.length === 0) return existing;

    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(platformId);

    this.db.prepare(
      `UPDATE atp_platforms SET ${sets.join(', ')} WHERE platform_id = ?`,
    ).run(...values);

    return this.getById(platformId);
  }

  list(opts?: { platform_type?: string; limit?: number; offset?: number }): AtpPlatformRow[] {
    const clauses: string[] = [];
    const values: unknown[] = [];

    if (opts?.platform_type) {
      clauses.push('platform_type = ?');
      values.push(opts.platform_type);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = opts?.limit ?? 100;
    const offset = opts?.offset ?? 0;
    values.push(limit, offset);

    return this.db.prepare(
      `SELECT * FROM atp_platforms ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).all(...values) as AtpPlatformRow[];
  }

  delete(platformId: string): boolean {
    const result = this.db.prepare(
      `DELETE FROM atp_platforms WHERE platform_id = ?`,
    ).run(platformId);
    return result.changes > 0;
  }

  getMonthlyUsage(platformId: string): number {
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const row = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM atp_verification_log
      WHERE platform_id = ? AND created_at >= ?
    `).get(platformId, startOfMonth.toISOString()) as { cnt: number };

    return row.cnt;
  }

  isScopeAllowed(platform: AtpPlatformRow, requestType: AtpRequestType): boolean {
    try {
      const scopes: string[] = JSON.parse(platform.trust_scope_json);
      // full_verify is allowed if any scope is allowed
      if (requestType === 'full_verify') return scopes.length > 0;
      return scopes.includes(requestType);
    } catch {
      return false;
    }
  }

  getStats(): {
    total_platforms: number;
    by_type: Record<string, number>;
    by_level: Record<string, number>;
    total_verifications_this_month: number;
  } {
    const total = (this.db.prepare(
      `SELECT COUNT(*) as cnt FROM atp_platforms`,
    ).get() as { cnt: number }).cnt;

    const byType: Record<string, number> = {};
    const typeRows = this.db.prepare(
      `SELECT platform_type, COUNT(*) as cnt FROM atp_platforms GROUP BY platform_type`,
    ).all() as { platform_type: string; cnt: number }[];
    for (const r of typeRows) byType[r.platform_type] = r.cnt;

    const byLevel: Record<string, number> = {};
    const levelRows = this.db.prepare(
      `SELECT verification_level, COUNT(*) as cnt FROM atp_platforms GROUP BY verification_level`,
    ).all() as { verification_level: string; cnt: number }[];
    for (const r of levelRows) byLevel[r.verification_level] = r.cnt;

    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);
    const monthCount = (this.db.prepare(
      `SELECT COUNT(*) as cnt FROM atp_verification_log WHERE created_at >= ?`,
    ).get(startOfMonth.toISOString()) as { cnt: number }).cnt;

    return {
      total_platforms: total,
      by_type: byType,
      by_level: byLevel,
      total_verifications_this_month: monthCount,
    };
  }
}
