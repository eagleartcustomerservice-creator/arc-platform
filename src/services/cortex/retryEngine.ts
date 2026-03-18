/**
 * Cortex Retry Engine — configurable per-tool retry with exponential backoff.
 *
 * Retry policies:
 *   - Per-tool config: max retries, base delay, jitter, retryable error patterns
 *   - Exponential backoff: delay = baseMs * 2^attempt (capped at maxDelayMs)
 *   - Jitter: ± jitterFraction of computed delay
 *   - Non-retryable errors: policy violations, auth failures, validation errors
 *
 * Synchronous design — uses blocking sleep for backoff delays
 * (acceptable for server-side SQLite-backed tool invocations).
 */

// ── Types ──

export interface RetryPolicy {
  /** Max retry attempts (0 = no retries). Default: 3 */
  maxRetries: number;
  /** Base delay in ms for exponential backoff. Default: 500 */
  baseDelayMs: number;
  /** Maximum delay cap in ms. Default: 10000 */
  maxDelayMs: number;
  /** Jitter fraction (0-1). Default: 0.2 */
  jitterFraction: number;
  /** Error patterns that are retryable (regex strings). Empty = retry all non-fatal. */
  retryablePatterns: string[];
}

export interface RetryResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
  attempts: number;
  total_delay_ms: number;
  retries_exhausted: boolean;
}

export interface RetryStats {
  tool_id: string;
  total_invocations: number;
  total_retries: number;
  total_successes: number;
  total_exhaustions: number;
}

const DEFAULT_POLICY: RetryPolicy = {
  maxRetries: 3,
  baseDelayMs: 500,
  maxDelayMs: 10_000,
  jitterFraction: 0.2,
  retryablePatterns: [],
};

/** Error patterns that should never be retried (deterministic failures) */
const NON_RETRYABLE_PATTERNS = [
  'CORTEX_POLICY_DENY',
  'CORTEX_CIRCUIT_OPEN',
  'CORTEX_CONCURRENCY_LIMIT',
  'CORTEX_WORKFLOW_CONCURRENCY_LIMIT',
  'CORTEX_WORKFLOW_SANITY_PREFAIL',
  'CORTEX_WORKFLOW_SANITY_POSTFAIL',
  'CORTEX_TOOL_NOT_FOUND',
  'CORTEX_VALIDATION_FAILED',
  'CORTEX_CAPABILITY_GRAPH_CYCLE_DETECTED',
  'CORTEX_AUTH_DENIED',
  'CORTEX_IDEMPOTENCY_DUPLICATE',
];

// ── Engine ──

export class RetryEngine {
  private readonly policies = new Map<string, RetryPolicy>();
  private readonly stats = new Map<string, RetryStats>();
  private readonly defaultPolicy: RetryPolicy;

  constructor(defaultPolicy?: Partial<RetryPolicy>) {
    this.defaultPolicy = { ...DEFAULT_POLICY, ...defaultPolicy };
  }

  /**
   * Set a custom retry policy for a specific tool_id.
   */
  setPolicy(toolId: string, policy: Partial<RetryPolicy>): void {
    this.policies.set(toolId, { ...this.defaultPolicy, ...policy });
  }

  /**
   * Get the effective retry policy for a tool_id.
   */
  getPolicy(toolId: string): RetryPolicy {
    return this.policies.get(toolId) ?? this.defaultPolicy;
  }

  /**
   * Execute a function with retry logic.
   *
   * @param toolId - Tool ID for policy lookup and stats tracking
   * @param fn - Function to execute (synchronous)
   * @returns RetryResult with outcome and attempt metrics
   */
  execute<T>(toolId: string, fn: () => T): RetryResult<T> {
    const policy = this.getPolicy(toolId);
    const stat = this.getOrCreateStats(toolId);
    stat.total_invocations++;

    let attempts = 0;
    let totalDelayMs = 0;

    while (true) {
      attempts++;
      try {
        const value = fn();
        stat.total_successes++;
        return { ok: true, value, attempts, total_delay_ms: totalDelayMs, retries_exhausted: false };
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);

        // Check non-retryable patterns
        if (this.isNonRetryable(errorMsg)) {
          return {
            ok: false,
            error: errorMsg,
            attempts,
            total_delay_ms: totalDelayMs,
            retries_exhausted: false,
          };
        }

        // Check if retryable per policy
        if (policy.retryablePatterns.length > 0 && !this.matchesRetryable(errorMsg, policy)) {
          return {
            ok: false,
            error: errorMsg,
            attempts,
            total_delay_ms: totalDelayMs,
            retries_exhausted: false,
          };
        }

        // Check max retries
        if (attempts > policy.maxRetries) {
          stat.total_exhaustions++;
          return {
            ok: false,
            error: errorMsg,
            attempts,
            total_delay_ms: totalDelayMs,
            retries_exhausted: true,
          };
        }

        // Backoff
        stat.total_retries++;
        const delay = this.computeDelay(attempts - 1, policy);
        totalDelayMs += delay;
        this.sleep(delay);
      }
    }
  }

  /**
   * Compute backoff delay for an attempt.
   */
  computeDelay(attempt: number, policy: RetryPolicy): number {
    const base = Math.min(
      policy.baseDelayMs * Math.pow(2, attempt),
      policy.maxDelayMs,
    );
    const jitter = base * policy.jitterFraction * (Math.random() * 2 - 1);
    return Math.max(0, Math.round(base + jitter));
  }

  /**
   * Check if an error message matches non-retryable patterns.
   */
  private isNonRetryable(errorMsg: string): boolean {
    return NON_RETRYABLE_PATTERNS.some((p) => errorMsg.includes(p));
  }

  /**
   * Check if an error message matches configured retryable patterns.
   */
  private matchesRetryable(errorMsg: string, policy: RetryPolicy): boolean {
    return policy.retryablePatterns.some((pattern) => {
      try {
        return new RegExp(pattern).test(errorMsg);
      } catch {
        return errorMsg.includes(pattern);
      }
    });
  }

  /**
   * Synchronous sleep (blocking).
   */
  private sleep(ms: number): void {
    if (ms <= 0) return;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Busy-wait — acceptable for short backoff delays in sync context
    }
  }

  private getOrCreateStats(toolId: string): RetryStats {
    let s = this.stats.get(toolId);
    if (!s) {
      s = {
        tool_id: toolId,
        total_invocations: 0,
        total_retries: 0,
        total_successes: 0,
        total_exhaustions: 0,
      };
      this.stats.set(toolId, s);
    }
    return s;
  }

  /**
   * Get retry stats for all tools.
   */
  getAllStats(): RetryStats[] {
    return Array.from(this.stats.values());
  }

  /**
   * Get retry stats for a specific tool.
   */
  getStats(toolId: string): RetryStats | undefined {
    return this.stats.get(toolId);
  }

  /**
   * Reset all stats.
   */
  resetStats(): void {
    this.stats.clear();
  }
}
