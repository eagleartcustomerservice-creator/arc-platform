import { randomUUID, randomBytes, createHash } from 'crypto';

export class ApiKeyRotationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  rotateKey(keyId: string, developerId: string): { newKey: string; newKeyId: string; oldKeyExpiresAt: string } | null {
    const oldKey = this.db.prepare('SELECT * FROM api_keys WHERE key_id = ? AND developer_id = ?').get(keyId, developerId) as any;
    if (!oldKey || !oldKey.is_active) return null;

    // Create new key
    const newKeyRaw = `arc_${oldKey.key_type || 'live'}_` + randomBytes(32).toString('hex');
    const newKeyId = randomUUID();
    const newKeyHash = createHash('sha256').update(newKeyRaw).digest('hex');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, rate_limit_override, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).run(newKeyId, developerId, newKeyHash, newKeyRaw.slice(0, 12), `${oldKey.key_name} (rotated)`, oldKey.key_type, oldKey.scopes, oldKey.rate_limit_override, now);

    // Set grace period on old key (7 days)
    const gracePeriod = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    this.db.prepare('UPDATE api_keys SET expires_at = ? WHERE key_id = ?').run(gracePeriod, keyId);

    this.logger.info?.({ old_key_id: keyId, new_key_id: newKeyId, grace_until: gracePeriod }, 'API key rotated');

    return { newKey: newKeyRaw, newKeyId, oldKeyExpiresAt: gracePeriod };
  }

  getExpiringKeys(daysAhead: number = 7): any[] {
    const future = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    return this.db.prepare(
      'SELECT * FROM api_keys WHERE is_active = 1 AND expires_at IS NOT NULL AND expires_at BETWEEN ? AND ? ORDER BY expires_at',
    ).all(now, future);
  }

  cleanupExpiredKeys(): number {
    const now = new Date().toISOString();
    const result = this.db.prepare(
      'UPDATE api_keys SET is_active = 0, revoked_at = ? WHERE is_active = 1 AND expires_at IS NOT NULL AND expires_at < ?',
    ).run(now, now);
    this.logger.info?.({ cleaned: result.changes }, 'Expired keys cleaned up');
    return result.changes;
  }

  getKeyHealth(developerId: string): { totalKeys: number; activeKeys: number; expiringKeys: number; oldestKeyDays: number; rotationRecommended: boolean } {
    const total = (this.db.prepare('SELECT COUNT(*) as c FROM api_keys WHERE developer_id = ?').get(developerId) as any)?.c ?? 0;
    const active = (this.db.prepare('SELECT COUNT(*) as c FROM api_keys WHERE developer_id = ? AND is_active = 1').get(developerId) as any)?.c ?? 0;

    const future7 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const expiring = (this.db.prepare('SELECT COUNT(*) as c FROM api_keys WHERE developer_id = ? AND is_active = 1 AND expires_at IS NOT NULL AND expires_at BETWEEN ? AND ?').get(developerId, now, future7) as any)?.c ?? 0;

    const oldest = this.db.prepare('SELECT created_at FROM api_keys WHERE developer_id = ? AND is_active = 1 ORDER BY created_at LIMIT 1').get(developerId) as any;
    const oldestDays = oldest ? Math.floor((Date.now() - new Date(oldest.created_at).getTime()) / (24 * 60 * 60 * 1000)) : 0;

    return { totalKeys: total, activeKeys: active, expiringKeys: expiring, oldestKeyDays: oldestDays, rotationRecommended: oldestDays > 90 };
  }
}
