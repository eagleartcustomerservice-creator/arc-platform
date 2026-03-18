import { createHash } from 'crypto';

export interface ApiKeyContext {
  developerId: string;
  keyId: string;
  keyType: string;
  scopes: string[];
}

export class ApiKeyAuthMiddleware {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Verify an API key and return context if valid.
   * Extracts key from "Authorization: Bearer arc_..." header value.
   */
  verify(authHeader: string | undefined): { valid: boolean; context: ApiKeyContext | null; error: string } {
    if (!authHeader) {
      return { valid: false, context: null, error: 'Missing Authorization header' };
    }

    const key = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
    if (!key || !key.startsWith('arc_')) {
      return { valid: false, context: null, error: 'Invalid API key format — must start with arc_' };
    }

    // Hash the key and look up
    const keyHash = createHash('sha256').update(key).digest('hex');

    const row = this.db.prepare(`
      SELECT k.key_id, k.developer_id, k.key_type, k.scopes, k.is_active, k.expires_at, k.revoked_at,
             d.account_status
      FROM api_keys k
      JOIN developer_accounts d ON k.developer_id = d.developer_id
      WHERE k.key_hash = ?
    `).get(keyHash) as any;

    if (!row) {
      return { valid: false, context: null, error: 'API key not found' };
    }

    if (!row.is_active || row.revoked_at) {
      return { valid: false, context: null, error: 'API key has been revoked' };
    }

    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      return { valid: false, context: null, error: 'API key has expired' };
    }

    if (row.account_status === 'suspended') {
      return { valid: false, context: null, error: 'Developer account is suspended' };
    }

    // Update last_used_at
    const now = new Date().toISOString();
    this.db.prepare('UPDATE api_keys SET last_used_at = ? WHERE key_id = ?').run(now, row.key_id);

    let scopes: string[] = [];
    try { scopes = JSON.parse(row.scopes || '[]'); } catch { scopes = []; }

    return {
      valid: true,
      context: {
        developerId: row.developer_id,
        keyId: row.key_id,
        keyType: row.key_type,
        scopes,
      },
      error: '',
    };
  }

  /**
   * Check if context has a required scope.
   */
  hasScope(context: ApiKeyContext, requiredScope: string): boolean {
    if (context.scopes.length === 0) return true; // empty = all scopes
    return context.scopes.includes(requiredScope) || context.scopes.includes('*');
  }
}
