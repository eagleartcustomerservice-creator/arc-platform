import { randomUUID } from 'crypto';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: string;
  retryAfterSeconds: number;
}

// Tier defaults: requests per minute
const TIER_LIMITS: Record<string, number> = {
  free: 60,
  starter: 300,
  professional: 1200,
  enterprise: 6000,
};

export class RateLimitEnforcer {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  checkAndDecrement(keyId: string, developerId: string): RateLimitResult {
    const windowType = 'minute';
    const now = new Date();
    const nowIso = now.toISOString();

    // Get or create bucket
    let bucket = this.db.prepare(
      'SELECT * FROM rate_limit_buckets WHERE key_id = ? AND window_type = ?',
    ).get(keyId, windowType) as any;

    if (!bucket) {
      bucket = this.createBucket(keyId, developerId, windowType);
    }

    // Refill tokens based on elapsed time
    const lastRefill = new Date(bucket.last_refill_at).getTime();
    const elapsed = (now.getTime() - lastRefill) / 1000; // seconds
    const refillAmount = Math.floor(elapsed * (bucket.refill_rate / 60)); // refill_rate is per minute

    if (refillAmount > 0) {
      const newTokens = Math.min(bucket.tokens_max, bucket.tokens_remaining + refillAmount);
      this.db.prepare(
        'UPDATE rate_limit_buckets SET tokens_remaining = ?, last_refill_at = ? WHERE bucket_id = ?',
      ).run(newTokens, nowIso, bucket.bucket_id);
      bucket.tokens_remaining = newTokens;
    }

    // Check window reset
    const windowReset = new Date(bucket.window_reset_at);
    if (now > windowReset) {
      // New window — reset tokens
      const newReset = new Date(now.getTime() + 60000).toISOString(); // 1 minute window
      this.db.prepare(
        'UPDATE rate_limit_buckets SET tokens_remaining = ?, window_reset_at = ?, last_refill_at = ? WHERE bucket_id = ?',
      ).run(bucket.tokens_max, newReset, nowIso, bucket.bucket_id);
      bucket.tokens_remaining = bucket.tokens_max;
      bucket.window_reset_at = newReset;
    }

    // Check if tokens available
    if (bucket.tokens_remaining <= 0) {
      const resetAt = bucket.window_reset_at;
      const retryAfter = Math.max(1, Math.ceil((new Date(resetAt).getTime() - now.getTime()) / 1000));
      return {
        allowed: false,
        limit: bucket.tokens_max,
        remaining: 0,
        resetAt,
        retryAfterSeconds: retryAfter,
      };
    }

    // Decrement token
    this.db.prepare(
      'UPDATE rate_limit_buckets SET tokens_remaining = tokens_remaining - 1 WHERE bucket_id = ?',
    ).run(bucket.bucket_id);

    return {
      allowed: true,
      limit: bucket.tokens_max,
      remaining: bucket.tokens_remaining - 1,
      resetAt: bucket.window_reset_at,
      retryAfterSeconds: 0,
    };
  }

  private createBucket(keyId: string, developerId: string, windowType: string): any {
    const id = randomUUID();
    const now = new Date();
    const resetAt = new Date(now.getTime() + 60000).toISOString(); // 1 minute window

    // Get tier from developer account
    const dev = this.db.prepare('SELECT tier FROM developer_accounts WHERE developer_id = ?').get(developerId) as any;
    const tier = dev?.tier ?? 'free';
    const limit = TIER_LIMITS[tier] ?? 60;

    // Check for key-specific override
    const keyRow = this.db.prepare('SELECT rate_limit_override FROM api_keys WHERE key_id = ?').get(keyId) as any;
    const tokensMax = keyRow?.rate_limit_override ?? limit;

    this.db.prepare(`
      INSERT INTO rate_limit_buckets (bucket_id, key_id, window_type, tokens_remaining, tokens_max, refill_rate, last_refill_at, window_reset_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, keyId, windowType, tokensMax, tokensMax, tokensMax, now.toISOString(), resetAt);

    return this.db.prepare('SELECT * FROM rate_limit_buckets WHERE bucket_id = ?').get(id);
  }

  /**
   * Get rate limit headers for a response.
   */
  getHeaders(result: RateLimitResult): Record<string, string> {
    const headers: Record<string, string> = {
      'X-RateLimit-Limit': String(result.limit),
      'X-RateLimit-Remaining': String(Math.max(0, result.remaining)),
      'X-RateLimit-Reset': String(Math.floor(new Date(result.resetAt).getTime() / 1000)),
    };
    if (!result.allowed) {
      headers['Retry-After'] = String(result.retryAfterSeconds);
    }
    return headers;
  }
}
