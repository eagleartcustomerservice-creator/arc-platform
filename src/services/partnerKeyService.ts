/**
 * Partner Key Service — Sprint 3
 *
 * Manages partner API keys for the public verification surface.
 * Raw keys are never stored — only sha256(raw_key) is persisted.
 *
 * Key lifecycle:
 *   generate → issue (returns raw key once) → hash stored → lookup by hash → revoke
 *
 * Webhook subscriptions: partners register a URL + secret to receive
 * passport state-change events (passport.verified, passport.revoked, etc.)
 *
 * Event dispatch: uses WebhookDispatchService — subscriptions in
 * passport_webhook_subscriptions fire via the outbox pattern (same as
 * the existing developer portal webhooks).
 */

import { createHash, createHmac, randomBytes } from 'crypto';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PartnerKeyRow {
  key_id: string;
  org_name: string;
  contact_email: string;
  key_hash: string;
  key_prefix: string;
  status: 'active' | 'suspended' | 'revoked';
  rate_limit_tier: 'partner' | 'premium_partner';
  allowed_actions: string;  // JSON array string
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  notes: string | null;
}

export interface PartnerKeyIssueResult {
  key_id: string;
  raw_key: string;   // shown ONCE — caller must save it
  key_prefix: string;
  org_name: string;
}

export interface PartnerWebhookSubscriptionRow {
  subscription_id: string;
  key_id: string;
  webhook_url: string;
  webhook_secret: string;
  event_types: string;   // JSON array string
  passport_filter: string | null; // JSON array string | null
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePartnerKeyOpts {
  orgName: string;
  contactEmail: string;
  rateLimitTier?: 'partner' | 'premium_partner';
  allowedActions?: string[];
  notes?: string;
}

export interface CreateWebhookSubscriptionOpts {
  keyId: string;
  webhookUrl: string;
  webhookSecret: string;
  eventTypes?: string[];
  passportFilter?: string[];  // specific passport_ids, or omit for all
}

export type PartnerAction = 'verify' | 'rights_now' | 'lineage' | 'fingerprint_match';

// ── Helpers ───────────────────────────────────────────────────────────────────

const DEFAULT_ACTIONS: PartnerAction[] = ['verify', 'rights_now', 'lineage', 'fingerprint_match'];

const DEFAULT_EVENTS = [
  'passport.verified',
  'passport.revoked',
  'passport.disputed',
  'passport.superseded',
  'rights.snapshot.updated',
];

export function hashKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

function generateRawKey(): string {
  // Format: arc_pk_<32 random bytes as base64url> → ~43 chars of randomness
  return `arc_pk_${randomBytes(32).toString('base64url')}`;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class PartnerKeyService {
  constructor(private db: any, private logger?: any) {}

  // ── Key Management ──────────────────────────────────────────────────────────

  /**
   * Issue a new partner API key.
   * Returns the raw key ONCE — it is never stored and cannot be retrieved again.
   */
  issueKey(opts: CreatePartnerKeyOpts): PartnerKeyIssueResult {
    const rawKey = generateRawKey();
    const keyHash = hashKey(rawKey);
    const keyPrefix = rawKey.slice(0, 12);   // "arc_pk_XXXX" prefix for display
    const now = new Date().toISOString();

    const allowedActions = opts.allowedActions ?? DEFAULT_ACTIONS;

    const row: PartnerKeyRow = this.db
      .prepare(
        `INSERT INTO partner_keys
           (org_name, contact_email, key_hash, key_prefix, rate_limit_tier,
            allowed_actions, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.orgName,
        opts.contactEmail,
        keyHash,
        keyPrefix,
        opts.rateLimitTier ?? 'partner',
        JSON.stringify(allowedActions),
        opts.notes ?? null,
        now,
      );

    if (!row) throw new Error(`Failed to issue partner key for org=${opts.orgName}`);

    this.logger?.info({ key_id: row.key_id, org_name: opts.orgName }, 'Partner key issued');

    return {
      key_id: row.key_id,
      raw_key: rawKey,
      key_prefix: keyPrefix,
      org_name: opts.orgName,
    };
  }

  /**
   * Look up a partner key by raw key value.
   * Updates last_used_at on successful lookup.
   * Returns null if not found or not active.
   */
  authenticateKey(rawKey: string): PartnerKeyRow | null {
    if (!rawKey || typeof rawKey !== 'string') return null;
    const keyHash = hashKey(rawKey);
    const row: PartnerKeyRow | undefined = this.db
      .prepare(`SELECT * FROM partner_keys WHERE key_hash = ? AND status = 'active'`)
      .get(keyHash);

    if (!row) return null;

    // Update last_used_at (non-fatal)
    try {
      this.db
        .prepare(`UPDATE partner_keys SET last_used_at = ? WHERE key_id = ?`)
        .run(new Date().toISOString(), row.key_id);
    } catch { /* non-fatal */ }

    return row;
  }

  /**
   * Get partner key by key_id (admin use).
   */
  getById(keyId: string): PartnerKeyRow | null {
    return this.db.prepare(`SELECT * FROM partner_keys WHERE key_id = ?`).get(keyId) ?? null;
  }

  /**
   * List all partner keys (admin use).
   */
  listKeys(opts: { status?: string; limit?: number } = {}): PartnerKeyRow[] {
    const limit = opts.limit ?? 100;
    if (opts.status) {
      return this.db
        .prepare(`SELECT * FROM partner_keys WHERE status = ? ORDER BY created_at DESC LIMIT ?`)
        .all(opts.status, limit);
    }
    return this.db
      .prepare(`SELECT * FROM partner_keys ORDER BY created_at DESC LIMIT ?`)
      .all(limit);
  }

  /**
   * Suspend a partner key (reversible).
   */
  suspendKey(keyId: string): void {
    this.db
      .prepare(`UPDATE partner_keys SET status = 'suspended' WHERE key_id = ?`)
      .run(keyId);
    this.logger?.info({ key_id: keyId }, 'Partner key suspended');
  }

  /**
   * Reactivate a suspended partner key.
   */
  activateKey(keyId: string): void {
    this.db
      .prepare(`UPDATE partner_keys SET status = 'active' WHERE key_id = ?`)
      .run(keyId);
    this.logger?.info({ key_id: keyId }, 'Partner key activated');
  }

  /**
   * Permanently revoke a partner key. Irreversible.
   */
  revokeKey(keyId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE partner_keys SET status = 'revoked', revoked_at = ? WHERE key_id = ?`)
      .run(now, keyId);
    // Also deactivate any webhook subscriptions
    this.db
      .prepare(`UPDATE passport_webhook_subscriptions SET is_active = 0 WHERE key_id = ?`)
      .run(keyId);
    this.logger?.info({ key_id: keyId }, 'Partner key revoked');
  }

  /**
   * Check if a partner key is allowed to perform an action.
   */
  isActionAllowed(partnerKey: PartnerKeyRow, action: PartnerAction): boolean {
    try {
      const allowed: string[] = JSON.parse(partnerKey.allowed_actions);
      return allowed.includes(action);
    } catch {
      return false;
    }
  }

  // ── Webhook Subscriptions ───────────────────────────────────────────────────

  /**
   * Register a webhook subscription for a partner key.
   */
  createWebhookSubscription(opts: CreateWebhookSubscriptionOpts): PartnerWebhookSubscriptionRow {
    const now = new Date().toISOString();
    const eventTypes = opts.eventTypes ?? DEFAULT_EVENTS;

    const row: PartnerWebhookSubscriptionRow = this.db
      .prepare(
        `INSERT INTO passport_webhook_subscriptions
           (key_id, webhook_url, webhook_secret, event_types, passport_filter,
            is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.keyId,
        opts.webhookUrl,
        opts.webhookSecret,
        JSON.stringify(eventTypes),
        opts.passportFilter ? JSON.stringify(opts.passportFilter) : null,
        now,
        now,
      );

    if (!row) throw new Error(`Failed to create webhook subscription for key_id=${opts.keyId}`);
    this.logger?.info({ subscription_id: row.subscription_id, key_id: opts.keyId }, 'Webhook subscription created');
    return row;
  }

  /**
   * Get all active subscriptions for a partner key.
   */
  getSubscriptionsForKey(keyId: string): PartnerWebhookSubscriptionRow[] {
    return this.db
      .prepare(`SELECT * FROM passport_webhook_subscriptions WHERE key_id = ? AND is_active = 1`)
      .all(keyId);
  }

  /**
   * Get all active subscriptions (for dispatch).
   * Optionally filter to those subscribing to a specific event type.
   */
  getActiveSubscriptions(eventType?: string): PartnerWebhookSubscriptionRow[] {
    const rows: PartnerWebhookSubscriptionRow[] = this.db
      .prepare(`SELECT * FROM passport_webhook_subscriptions WHERE is_active = 1`)
      .all();

    if (!eventType) return rows;

    return rows.filter((sub) => {
      try {
        const events: string[] = JSON.parse(sub.event_types);
        return events.includes(eventType);
      } catch {
        return false;
      }
    });
  }

  /**
   * Deactivate a webhook subscription.
   */
  deactivateSubscription(subscriptionId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE passport_webhook_subscriptions SET is_active = 0, updated_at = ? WHERE subscription_id = ?`)
      .run(now, subscriptionId);
  }

  /**
   * Dispatch a passport state-change event to all matching subscriptions.
   * Uses direct HMAC-signed HTTP delivery via fetch (or skips in test env).
   * Non-fatal: never throws; logs errors.
   */
  dispatchPassportEvent(
    eventType: string,
    passportId: string,
    payload: Record<string, unknown>,
  ): void {
    const subscriptions = this.getActiveSubscriptions(eventType);

    for (const sub of subscriptions) {
      // Check passport filter: if filter set, only dispatch for listed passport_ids
      if (sub.passport_filter) {
        try {
          const filter: string[] = JSON.parse(sub.passport_filter);
          if (filter.length > 0 && !filter.includes(passportId)) continue;
        } catch { /* ignore malformed filter — treat as no filter */ }
      }

      try {
        this.deliverWebhookEvent(sub, eventType, passportId, payload);
      } catch (err: any) {
        this.logger?.warn({ subscription_id: sub.subscription_id, eventType, passportId, err: err?.message }, 'Webhook delivery failed');
      }
    }
  }

  private deliverWebhookEvent(
    sub: PartnerWebhookSubscriptionRow,
    eventType: string,
    passportId: string,
    payload: Record<string, unknown>,
  ): void {
    const body = JSON.stringify({
      event_type: eventType,
      passport_id: passportId,
      occurred_at: new Date().toISOString(),
      data: payload,
    });

    const signature = this.signPayload(body, sub.webhook_secret);

    // Record delivery intent in a simple log table (reuse events table if present)
    try {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO events
             (type, entity_type, entity_id, payload_json, created_at, actor_id, idempotency_key)
           VALUES (?, 'passport_webhook', ?, ?, ?, 'partner_sdk',
                   ?)`,
        )
        .run(
          eventType,
          passportId,
          body,
          new Date().toISOString(),
          `${sub.subscription_id}:${eventType}:${passportId}:${Date.now()}`,
        );
    } catch { /* events table may not exist in all test environments — non-fatal */ }

    // In production, fetch would be called here. In test/dev, we record intent only.
    if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'development') {
      // Non-blocking fire-and-forget delivery
      fetch(sub.webhook_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ARC-Signature': signature,
          'X-ARC-Event-Type': eventType,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      }).catch((err: Error) => {
        this.logger?.warn({ subscription_id: sub.subscription_id, err: err?.message }, 'Webhook HTTP delivery failed');
      });
    }
  }

  private signPayload(payload: string, secret: string): string {
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  // ── Stats ───────────────────────────────────────────────────────────────────

  getStats(): {
    total_keys: number;
    active_keys: number;
    suspended_keys: number;
    revoked_keys: number;
    total_subscriptions: number;
    active_subscriptions: number;
  } {
    const keyStats: any = this.db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
           SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) as suspended,
           SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) as revoked
         FROM partner_keys`,
      )
      .get();

    const subStats: any = this.db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active
         FROM passport_webhook_subscriptions`,
      )
      .get();

    return {
      total_keys: keyStats?.total ?? 0,
      active_keys: keyStats?.active ?? 0,
      suspended_keys: keyStats?.suspended ?? 0,
      revoked_keys: keyStats?.revoked ?? 0,
      total_subscriptions: subStats?.total ?? 0,
      active_subscriptions: subStats?.active ?? 0,
    };
  }
}
