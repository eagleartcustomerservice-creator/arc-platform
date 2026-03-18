/**
 * Circuit Breaker Tests (P1)
 *
 * Tests the circuit breaker pattern implementation including:
 * - State transitions (CLOSED → OPEN → HALF_OPEN → CLOSED)
 * - Failure threshold triggering
 * - Cooldown/reset timeout
 * - Timeout handling
 * - Fallback execution
 * - Registry management
 * - Pre-configured service breakers
 *
 * 32 tests across 7 describe blocks.
 */
import { describe, it, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  CircuitBreaker,
  CircuitBreakerError,
  TimeoutError,
  getCircuitBreaker,
  getAllCircuitBreakerStats,
  resetAllCircuitBreakers,
  clearCircuitBreakerRegistry,
  stripeCircuitBreaker,
  blockchainCircuitBreaker,
  openaiCircuitBreaker,
  emailCircuitBreaker,
} from '../../dist-app/utils/circuitBreaker.js';

// Helper: create a fresh breaker (not registered)
function freshBreaker(overrides: Record<string, any> = {}): CircuitBreaker {
  return new CircuitBreaker({
    name: `test-${Date.now()}-${Math.random()}`,
    failureThreshold: 3,
    resetTimeoutMs: 100, // Short for testing
    timeoutMs: 0,
    ...overrides,
  });
}

// Helper: simulate N failures
async function failN(cb: CircuitBreaker, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    try {
      await cb.exec(async () => { throw new Error(`fail-${i}`); });
    } catch {
      // expected
    }
  }
}

afterEach(() => {
  clearCircuitBreakerRegistry();
});

// ============================================================
// 1. CLOSED state behavior
// ============================================================

describe('CircuitBreaker — CLOSED state', () => {
  it('starts in CLOSED state', () => {
    const cb = freshBreaker();
    assert.equal(cb.getState(), 'CLOSED');
  });

  it('passes through successful calls', async () => {
    const cb = freshBreaker();
    const result = await cb.exec(async () => 42);
    assert.equal(result, 42);
  });

  it('counts failures but stays CLOSED below threshold', async () => {
    const cb = freshBreaker({ failureThreshold: 3 });
    await failN(cb, 2);
    assert.equal(cb.getState(), 'CLOSED');
    assert.equal(cb.getStats().consecutiveFailures, 2);
  });

  it('resets consecutive failures on success', async () => {
    const cb = freshBreaker({ failureThreshold: 3 });
    await failN(cb, 2);
    await cb.exec(async () => 'ok');
    assert.equal(cb.getStats().consecutiveFailures, 0);
  });

  it('propagates errors to caller', async () => {
    const cb = freshBreaker();
    await assert.rejects(
      () => cb.exec(async () => { throw new Error('boom'); }),
      { message: 'boom' }
    );
  });
});

// ============================================================
// 2. CLOSED → OPEN transition
// ============================================================

describe('CircuitBreaker — CLOSED → OPEN', () => {
  it('opens after reaching failure threshold', async () => {
    const cb = freshBreaker({ failureThreshold: 3 });
    await failN(cb, 3);
    assert.equal(cb.getState(), 'OPEN');
  });

  it('rejects calls immediately when OPEN', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 60_000 });
    await failN(cb, 2);
    assert.equal(cb.getState(), 'OPEN');

    await assert.rejects(
      () => cb.exec(async () => 'should not run'),
      (err: any) => {
        assert.ok(err instanceof CircuitBreakerError);
        assert.equal(err.circuitState, 'OPEN');
        return true;
      }
    );
  });

  it('increments totalCircuitOpenRejections', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 60_000 });
    await failN(cb, 2);

    try { await cb.exec(async () => 'nope'); } catch {}
    try { await cb.exec(async () => 'nope'); } catch {}

    assert.equal(cb.getStats().totalCircuitOpenRejections, 2);
  });

  it('fires onStateChange callback', async () => {
    const transitions: Array<{ from: string; to: string }> = [];
    const cb = new CircuitBreaker({
      name: 'callback-test',
      failureThreshold: 2,
      resetTimeoutMs: 60_000,
      onStateChange: (_name, from, to) => { transitions.push({ from, to }); },
    });

    await failN(cb, 2);
    assert.equal(transitions.length, 1);
    assert.deepEqual(transitions[0], { from: 'CLOSED', to: 'OPEN' });
  });
});

// ============================================================
// 3. OPEN → HALF_OPEN → CLOSED (recovery)
// ============================================================

describe('CircuitBreaker — OPEN → HALF_OPEN → CLOSED', () => {
  it('transitions to HALF_OPEN after cooldown', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 50 });
    await failN(cb, 2);
    assert.equal(cb.getState(), 'OPEN');

    // Wait for cooldown
    await new Promise(r => setTimeout(r, 60));

    // Next call should be allowed (HALF_OPEN probe)
    const result = await cb.exec(async () => 'recovered');
    assert.equal(result, 'recovered');
    assert.equal(cb.getState(), 'CLOSED');
  });

  it('returns to OPEN if probe fails', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 50 });
    await failN(cb, 2);
    assert.equal(cb.getState(), 'OPEN');

    await new Promise(r => setTimeout(r, 60));

    // Probe fails
    try {
      await cb.exec(async () => { throw new Error('still broken'); });
    } catch {}

    assert.equal(cb.getState(), 'OPEN');
  });

  it('limits concurrent probes in HALF_OPEN', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 50, halfOpenMax: 1 });
    await failN(cb, 2);

    await new Promise(r => setTimeout(r, 60));

    // Start a slow probe
    const slowProbe = cb.exec(() => new Promise(resolve => setTimeout(() => resolve('slow'), 100)));

    // Second probe should be rejected
    await assert.rejects(
      () => cb.exec(async () => 'second'),
      (err: any) => {
        assert.ok(err instanceof CircuitBreakerError);
        return true;
      }
    );

    await slowProbe; // Clean up
  });
});

// ============================================================
// 4. Timeout handling
// ============================================================

describe('CircuitBreaker — Timeout', () => {
  it('rejects after timeout expires', async () => {
    const cb = freshBreaker({ timeoutMs: 50 });
    await assert.rejects(
      () => cb.exec(() => new Promise(resolve => setTimeout(() => resolve('late'), 200))),
      (err: any) => {
        assert.ok(err instanceof TimeoutError);
        assert.equal(err.timeoutMs, 50);
        return true;
      }
    );
  });

  it('counts timeouts as failures', async () => {
    const cb = freshBreaker({ failureThreshold: 2, timeoutMs: 20 });

    try { await cb.exec(() => new Promise(r => setTimeout(r, 100))); } catch {}
    try { await cb.exec(() => new Promise(r => setTimeout(r, 100))); } catch {}

    assert.equal(cb.getState(), 'OPEN');
    assert.equal(cb.getStats().totalTimeouts, 2);
  });

  it('succeeds if call completes before timeout', async () => {
    const cb = freshBreaker({ timeoutMs: 200 });
    const result = await cb.exec(async () => {
      await new Promise(r => setTimeout(r, 10));
      return 'fast';
    });
    assert.equal(result, 'fast');
  });
});

// ============================================================
// 5. Fallback execution
// ============================================================

describe('CircuitBreaker — Fallback', () => {
  it('executes fallback when circuit is OPEN', async () => {
    const cb = freshBreaker({ failureThreshold: 2, resetTimeoutMs: 60_000 });
    await failN(cb, 2);

    const result = await cb.exec(
      async () => 'should not run',
      () => 'fallback-value'
    );
    assert.equal(result, 'fallback-value');
  });

  it('does NOT execute fallback when CLOSED (even on error)', async () => {
    const cb = freshBreaker();
    await assert.rejects(
      () => cb.exec(
        async () => { throw new Error('real error'); },
        () => 'fallback'
      ),
      { message: 'real error' }
    );
  });
});

// ============================================================
// 6. Registry
// ============================================================

describe('CircuitBreaker — Registry', () => {
  it('getCircuitBreaker returns same instance for same name', () => {
    const a = getCircuitBreaker({ name: 'reg-test' });
    const b = getCircuitBreaker({ name: 'reg-test' });
    assert.equal(a, b);
  });

  it('getAllCircuitBreakerStats returns registered breakers', () => {
    getCircuitBreaker({ name: 'stat-a' });
    getCircuitBreaker({ name: 'stat-b' });
    const stats = getAllCircuitBreakerStats();
    assert.ok(stats.length >= 2);
    assert.ok(stats.some(s => s.name === 'stat-a'));
    assert.ok(stats.some(s => s.name === 'stat-b'));
  });

  it('resetAllCircuitBreakers resets all to CLOSED', async () => {
    const a = getCircuitBreaker({ name: 'reset-a', failureThreshold: 1 });
    const b = getCircuitBreaker({ name: 'reset-b', failureThreshold: 1 });
    await failN(a, 1);
    await failN(b, 1);
    assert.equal(a.getState(), 'OPEN');
    assert.equal(b.getState(), 'OPEN');

    resetAllCircuitBreakers();
    assert.equal(a.getState(), 'CLOSED');
    assert.equal(b.getState(), 'CLOSED');
  });

  it('clearCircuitBreakerRegistry empties registry', () => {
    getCircuitBreaker({ name: 'clear-test' });
    clearCircuitBreakerRegistry();
    assert.equal(getAllCircuitBreakerStats().length, 0);
  });
});

// ============================================================
// 7. Pre-configured service breakers
// ============================================================

describe('CircuitBreaker — Pre-configured service breakers', () => {
  it('stripeCircuitBreaker returns a breaker named "stripe"', () => {
    const cb = stripeCircuitBreaker();
    assert.equal(cb.name, 'stripe');
    assert.equal(cb.getState(), 'CLOSED');
  });

  it('blockchainCircuitBreaker returns a breaker named "blockchain"', () => {
    const cb = blockchainCircuitBreaker();
    assert.equal(cb.name, 'blockchain');
  });

  it('openaiCircuitBreaker returns a breaker named "openai"', () => {
    const cb = openaiCircuitBreaker();
    assert.equal(cb.name, 'openai');
  });

  it('emailCircuitBreaker returns a breaker named "email"', () => {
    const cb = emailCircuitBreaker();
    assert.equal(cb.name, 'email');
  });

  it('same factory returns same instance (singleton per name)', () => {
    const a = stripeCircuitBreaker();
    const b = stripeCircuitBreaker();
    assert.equal(a, b);
  });
});

// ============================================================
// 8. Stats tracking
// ============================================================

describe('CircuitBreaker — Stats', () => {
  it('tracks totalRequests across success and failure', async () => {
    const cb = freshBreaker();
    await cb.exec(async () => 'ok');
    try { await cb.exec(async () => { throw new Error('fail'); }); } catch {}
    await cb.exec(async () => 'ok2');

    const stats = cb.getStats();
    assert.equal(stats.totalRequests, 3);
    assert.equal(stats.successes, 2);
    assert.equal(stats.failures, 1);
  });

  it('records lastSuccessTime and lastFailureTime', async () => {
    const cb = freshBreaker();
    await cb.exec(async () => 'ok');
    const stats1 = cb.getStats();
    assert.ok(stats1.lastSuccessTime !== null);
    assert.equal(stats1.lastFailureTime, null);

    try { await cb.exec(async () => { throw new Error('fail'); }); } catch {}
    const stats2 = cb.getStats();
    assert.ok(stats2.lastFailureTime !== null);
  });

  it('reset() clears consecutive failures and returns to CLOSED', async () => {
    const cb = freshBreaker({ failureThreshold: 2 });
    await failN(cb, 2);
    assert.equal(cb.getState(), 'OPEN');

    cb.reset();
    assert.equal(cb.getState(), 'CLOSED');
    assert.equal(cb.getStats().consecutiveFailures, 0);
  });
});
