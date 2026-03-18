/**
 * Cortex Circuit Breaker — per-tool failure isolation.
 *
 * State machine: CLOSED → OPEN → HALF_OPEN → CLOSED
 *
 *   CLOSED:    normal operation, failures counted
 *   OPEN:      tool blocked, fast-fail all requests
 *   HALF_OPEN: one probe request allowed, success resets to CLOSED
 *
 * Prevents cascade failures when a downstream service degrades.
 * Each tool_id gets its own breaker instance.
 */

// ── Types ──

export type BreakerState = 'closed' | 'open' | 'half_open';

/** High-level health status derived from breaker state */
export type ToolHealthStatus = 'healthy' | 'degraded' | 'offline';

export interface BreakerConfig {
  /** Number of consecutive failures before opening. Default: 5 */
  failureThreshold: number;
  /** Time in ms the breaker stays open before trying half-open. Default: 30000 */
  resetTimeoutMs: number;
  /** Number of successes in half-open needed to close. Default: 1 */
  halfOpenSuccessThreshold: number;
}

export interface BreakerSnapshot {
  tool_id: string;
  state: BreakerState;
  health: ToolHealthStatus;
  failure_count: number;
  success_count: number;
  last_failure_at: number | null;
  opened_at: number | null;
  total_tripped: number;
}

const DEFAULT_CONFIG: BreakerConfig = {
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
  halfOpenSuccessThreshold: 1,
};

// ── Single breaker ──

class Breaker {
  state: BreakerState = 'closed';
  failureCount = 0;
  successCount = 0;
  lastFailureAt: number | null = null;
  openedAt: number | null = null;
  totalTripped = 0;

  constructor(
    readonly toolId: string,
    private readonly cfg: BreakerConfig,
  ) {}

  /**
   * Check if a request is allowed.
   * Transitions OPEN → HALF_OPEN if reset timeout elapsed.
   */
  allowRequest(): boolean {
    if (this.state === 'closed') return true;

    if (this.state === 'open') {
      const elapsed = Date.now() - (this.openedAt ?? 0);
      if (elapsed >= this.cfg.resetTimeoutMs) {
        this.state = 'half_open';
        this.successCount = 0;
        return true;
      }
      return false;
    }

    // half_open: allow one probe
    return true;
  }

  /**
   * Record a successful invocation.
   */
  recordSuccess(): void {
    if (this.state === 'half_open') {
      this.successCount++;
      if (this.successCount >= this.cfg.halfOpenSuccessThreshold) {
        this.state = 'closed';
        this.failureCount = 0;
        this.successCount = 0;
        this.openedAt = null;
      }
      return;
    }

    // closed: reset failure count on success
    this.failureCount = 0;
  }

  /**
   * Record a failed invocation.
   */
  recordFailure(): void {
    this.lastFailureAt = Date.now();

    if (this.state === 'half_open') {
      // Probe failed — reopen
      this.state = 'open';
      this.openedAt = Date.now();
      this.totalTripped++;
      return;
    }

    // closed: count failures
    this.failureCount++;
    if (this.failureCount >= this.cfg.failureThreshold) {
      this.state = 'open';
      this.openedAt = Date.now();
      this.totalTripped++;
    }
  }

  /**
   * Derive health status from breaker state:
   *   closed + low failures → healthy
   *   closed + high failures OR half_open → degraded
   *   open → offline
   */
  health(): ToolHealthStatus {
    if (this.state === 'open') return 'offline';
    if (this.state === 'half_open') return 'degraded';
    // closed: check if approaching threshold
    if (this.failureCount >= Math.floor(this.cfg.failureThreshold * 0.6)) return 'degraded';
    return 'healthy';
  }

  snapshot(): BreakerSnapshot {
    return {
      tool_id: this.toolId,
      state: this.state,
      health: this.health(),
      failure_count: this.failureCount,
      success_count: this.successCount,
      last_failure_at: this.lastFailureAt,
      opened_at: this.openedAt,
      total_tripped: this.totalTripped,
    };
  }

  /**
   * Force-reset to closed (manual recovery).
   */
  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.successCount = 0;
    this.openedAt = null;
  }
}

// ── Circuit Breaker Registry ──

export class CircuitBreakerRegistry {
  private breakers = new Map<string, Breaker>();
  private readonly cfg: BreakerConfig;

  constructor(cfg?: Partial<BreakerConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
  }

  private getOrCreate(toolId: string): Breaker {
    let b = this.breakers.get(toolId);
    if (!b) {
      b = new Breaker(toolId, this.cfg);
      this.breakers.set(toolId, b);
    }
    return b;
  }

  /**
   * Check if a tool invocation is allowed.
   * Throws CORTEX_CIRCUIT_OPEN if the breaker is open.
   */
  guard(toolId: string): void {
    const b = this.getOrCreate(toolId);
    if (!b.allowRequest()) {
      throw new Error(`CORTEX_CIRCUIT_OPEN:${toolId}`);
    }
  }

  /**
   * Record a successful tool invocation.
   */
  recordSuccess(toolId: string): void {
    this.getOrCreate(toolId).recordSuccess();
  }

  /**
   * Record a failed tool invocation.
   */
  recordFailure(toolId: string): void {
    this.getOrCreate(toolId).recordFailure();
  }

  /**
   * Get snapshot of all breakers.
   */
  getAll(): BreakerSnapshot[] {
    return Array.from(this.breakers.values()).map((b) => b.snapshot());
  }

  /**
   * Get snapshot of a single breaker.
   */
  get(toolId: string): BreakerSnapshot | undefined {
    return this.breakers.get(toolId)?.snapshot();
  }

  /**
   * Force-reset a breaker to closed.
   */
  reset(toolId: string): void {
    this.breakers.get(toolId)?.reset();
  }

  /**
   * Force-reset all breakers.
   */
  resetAll(): void {
    for (const b of this.breakers.values()) b.reset();
  }

  /**
   * Get health status for a tool.
   */
  getHealth(toolId: string): ToolHealthStatus {
    return this.breakers.get(toolId)?.health() ?? 'healthy';
  }

  /**
   * Get health summary: count of healthy, degraded, offline tools.
   */
  getHealthSummary(): { healthy: number; degraded: number; offline: number } {
    let healthy = 0, degraded = 0, offline = 0;
    for (const b of this.breakers.values()) {
      const h = b.health();
      if (h === 'healthy') healthy++;
      else if (h === 'degraded') degraded++;
      else offline++;
    }
    return { healthy, degraded, offline };
  }
}
