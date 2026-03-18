/**
 * Circuit Breaker Pattern
 *
 * Prevents cascading failures when external services go down.
 *
 * States:
 *   CLOSED   → Normal operation. Failures are counted.
 *   OPEN     → Service is down. Requests fail fast without calling the service.
 *   HALF_OPEN → After cooldown, one probe request is allowed through.
 *              If it succeeds → CLOSED. If it fails → OPEN again.
 *
 * Configuration:
 *   failureThreshold — Number of consecutive failures before opening (default: 5)
 *   resetTimeoutMs   — How long to stay OPEN before trying HALF_OPEN (default: 30s)
 *   halfOpenMax      — Max concurrent probes in HALF_OPEN state (default: 1)
 *   timeoutMs        — Per-call timeout; 0 = no timeout (default: 0)
 *   onStateChange    — Optional callback for observability
 *
 * Zero dependencies. Zero npm installs.
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  /** Name for logging / metrics */
  name: string;
  /** Consecutive failures before opening the circuit (default: 5) */
  failureThreshold?: number;
  /** Time in ms to stay OPEN before probing HALF_OPEN (default: 30000) */
  resetTimeoutMs?: number;
  /** Max concurrent probe requests in HALF_OPEN (default: 1) */
  halfOpenMax?: number;
  /** Per-call timeout in ms; 0 = no timeout (default: 0) */
  timeoutMs?: number;
  /** Callback on state transitions */
  onStateChange?: (name: string, from: CircuitState, to: CircuitState) => void;
}

export interface CircuitBreakerStats {
  name: string;
  state: CircuitState;
  failures: number;
  successes: number;
  consecutiveFailures: number;
  lastFailureTime: number | null;
  lastSuccessTime: number | null;
  totalRequests: number;
  totalTimeouts: number;
  totalCircuitOpenRejections: number;
}

export class CircuitBreakerError extends Error {
  constructor(
    public readonly circuitName: string,
    public readonly circuitState: CircuitState,
    message?: string,
  ) {
    super(message || `Circuit breaker "${circuitName}" is ${circuitState} — request rejected`);
    this.name = 'CircuitBreakerError';
  }
}

export class CircuitBreaker {
  readonly name: string;

  private state: CircuitState = 'CLOSED';
  private failureThreshold: number;
  private resetTimeoutMs: number;
  private halfOpenMax: number;
  private timeoutMs: number;
  private onStateChange?: (name: string, from: CircuitState, to: CircuitState) => void;

  // Counters
  private consecutiveFailures = 0;
  private halfOpenActiveCount = 0;
  private lastFailureTime: number | null = null;
  private lastSuccessTime: number | null = null;

  // Lifetime stats
  private totalFailures = 0;
  private totalSuccesses = 0;
  private totalRequests = 0;
  private totalTimeouts = 0;
  private totalCircuitOpenRejections = 0;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.halfOpenMax = options.halfOpenMax ?? 1;
    this.timeoutMs = options.timeoutMs ?? 0;
    this.onStateChange = options.onStateChange;
  }

  /**
   * Execute a function through the circuit breaker.
   *
   * @param fn — The async function to protect
   * @param fallback — Optional fallback when circuit is OPEN
   * @returns The result of fn() or fallback()
   */
  async exec<T>(fn: () => Promise<T>, fallback?: () => T | Promise<T>): Promise<T> {
    this.totalRequests++;

    // ── OPEN state ────────────────────────────────────────────
    if (this.state === 'OPEN') {
      // Check if cooldown has elapsed
      if (this.shouldProbe()) {
        this.transitionTo('HALF_OPEN');
      } else {
        this.totalCircuitOpenRejections++;
        if (fallback) return fallback();
        throw new CircuitBreakerError(this.name, this.state);
      }
    }

    // ── HALF_OPEN state — limit concurrency ──────────────────
    if (this.state === 'HALF_OPEN') {
      if (this.halfOpenActiveCount >= this.halfOpenMax) {
        this.totalCircuitOpenRejections++;
        if (fallback) return fallback();
        throw new CircuitBreakerError(
          this.name,
          this.state,
          `Circuit breaker "${this.name}" is HALF_OPEN — max probes (${this.halfOpenMax}) reached`,
        );
      }
      this.halfOpenActiveCount++;
    }

    // ── Execute the call ─────────────────────────────────────
    try {
      const result = this.timeoutMs > 0 ? await this.withTimeout(fn(), this.timeoutMs) : await fn();

      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure(error);
      throw error;
    }
  }

  /**
   * Get current circuit breaker stats
   */
  getStats(): CircuitBreakerStats {
    return {
      name: this.name,
      state: this.state,
      failures: this.totalFailures,
      successes: this.totalSuccesses,
      consecutiveFailures: this.consecutiveFailures,
      lastFailureTime: this.lastFailureTime,
      lastSuccessTime: this.lastSuccessTime,
      totalRequests: this.totalRequests,
      totalTimeouts: this.totalTimeouts,
      totalCircuitOpenRejections: this.totalCircuitOpenRejections,
    };
  }

  /**
   * Get current state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Force reset the circuit breaker to CLOSED
   */
  reset(): void {
    this.consecutiveFailures = 0;
    this.halfOpenActiveCount = 0;
    this.transitionTo('CLOSED');
  }

  // ── Internal ─────────────────────────────────────────────

  private onSuccess(): void {
    this.totalSuccesses++;
    this.lastSuccessTime = Date.now();

    if (this.state === 'HALF_OPEN') {
      this.halfOpenActiveCount = Math.max(0, this.halfOpenActiveCount - 1);
    }

    // Any success resets failure count and closes the circuit
    this.consecutiveFailures = 0;
    if (this.state !== 'CLOSED') {
      this.transitionTo('CLOSED');
    }
  }

  private onFailure(error: unknown): void {
    this.totalFailures++;
    this.consecutiveFailures++;
    this.lastFailureTime = Date.now();

    if (error instanceof TimeoutError) {
      this.totalTimeouts++;
    }

    if (this.state === 'HALF_OPEN') {
      this.halfOpenActiveCount = Math.max(0, this.halfOpenActiveCount - 1);
      // Probe failed — reopen
      this.transitionTo('OPEN');
    } else if (this.consecutiveFailures >= this.failureThreshold) {
      this.transitionTo('OPEN');
    }
  }

  private shouldProbe(): boolean {
    if (!this.lastFailureTime) return true;
    return Date.now() - this.lastFailureTime >= this.resetTimeoutMs;
  }

  private transitionTo(newState: CircuitState): void {
    if (this.state === newState) return;
    const oldState = this.state;
    this.state = newState;

    if (newState === 'CLOSED') {
      this.halfOpenActiveCount = 0;
    }

    this.onStateChange?.(this.name, oldState, newState);
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new TimeoutError(this.name, ms));
      }, ms);

      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}

export class TimeoutError extends Error {
  constructor(
    public readonly circuitName: string,
    public readonly timeoutMs: number,
  ) {
    super(`Circuit breaker "${circuitName}" call timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
  }
}

// ── Registry ─────────────────────────────────────────────────

const registry = new Map<string, CircuitBreaker>();

/**
 * Get or create a named circuit breaker.
 * Subsequent calls with the same name return the same instance.
 */
export function getCircuitBreaker(options: CircuitBreakerOptions): CircuitBreaker {
  const existing = registry.get(options.name);
  if (existing) return existing;

  const cb = new CircuitBreaker(options);
  registry.set(options.name, cb);
  return cb;
}

/**
 * Get stats for all registered circuit breakers.
 */
export function getAllCircuitBreakerStats(): CircuitBreakerStats[] {
  return Array.from(registry.values()).map((cb) => cb.getStats());
}

/**
 * Reset all circuit breakers (useful for testing).
 */
export function resetAllCircuitBreakers(): void {
  for (const cb of registry.values()) {
    cb.reset();
  }
}

/**
 * Clear the registry (useful for testing).
 */
export function clearCircuitBreakerRegistry(): void {
  registry.clear();
}

// ── Pre-configured breakers for ARC services ─────────────────

/**
 * Circuit breaker for Stripe API calls.
 * - 3 failures → open (Stripe outages are real)
 * - 30s cooldown before probing
 * - 10s per-call timeout
 */
export function stripeCircuitBreaker(logger?: any): CircuitBreaker {
  return getCircuitBreaker({
    name: 'stripe',
    failureThreshold: 3,
    resetTimeoutMs: 30_000,
    timeoutMs: 10_000,
    onStateChange: (name, from, to) => {
      (logger || console).warn({ circuit: name, from, to }, `Circuit breaker state change: ${name} ${from} → ${to}`);
    },
  });
}

/**
 * Circuit breaker for blockchain RPC calls.
 * - 5 failures → open (RPCs can be flaky)
 * - 60s cooldown (blockchain operations are slower)
 * - 30s per-call timeout (block confirmations take time)
 */
export function blockchainCircuitBreaker(logger?: any): CircuitBreaker {
  return getCircuitBreaker({
    name: 'blockchain',
    failureThreshold: 5,
    resetTimeoutMs: 60_000,
    timeoutMs: 30_000,
    onStateChange: (name, from, to) => {
      (logger || console).warn({ circuit: name, from, to }, `Circuit breaker state change: ${name} ${from} → ${to}`);
    },
  });
}

/**
 * Circuit breaker for OpenAI API calls (vision + embeddings).
 * - 3 failures → open
 * - 60s cooldown
 * - 60s per-call timeout (vision analysis is slow)
 */
export function openaiCircuitBreaker(logger?: any): CircuitBreaker {
  return getCircuitBreaker({
    name: 'openai',
    failureThreshold: 3,
    resetTimeoutMs: 60_000,
    timeoutMs: 60_000,
    onStateChange: (name, from, to) => {
      (logger || console).warn({ circuit: name, from, to }, `Circuit breaker state change: ${name} ${from} → ${to}`);
    },
  });
}

/**
 * Circuit breaker for SendGrid email API.
 * - 5 failures → open (email is already queued/retried)
 * - 120s cooldown
 * - 15s per-call timeout
 */
export function emailCircuitBreaker(logger?: any): CircuitBreaker {
  return getCircuitBreaker({
    name: 'email',
    failureThreshold: 5,
    resetTimeoutMs: 120_000,
    timeoutMs: 15_000,
    onStateChange: (name, from, to) => {
      (logger || console).warn({ circuit: name, from, to }, `Circuit breaker state change: ${name} ${from} → ${to}`);
    },
  });
}
