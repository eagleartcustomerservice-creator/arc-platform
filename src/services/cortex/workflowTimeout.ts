/**
 * Cortex Workflow Timeout System — per-workflow timeout policies.
 *
 * Prevents runaway workflows from consuming resources indefinitely.
 *
 * Timeout policies:
 *   - ingest workflows → 2 minutes (120,000 ms)
 *   - derivative workflows → 15 minutes (900,000 ms)
 *   - license delivery → 30 seconds (30,000 ms)
 *   - certificate workflows → 60 seconds (60,000 ms)
 *   - mint workflows → 5 minutes (300,000 ms)
 *   - print workflows → 10 minutes (600,000 ms)
 *   - default → 5 minutes (300,000 ms)
 *
 * Usage:
 *   const guard = timeouts.start(workflowId);
 *   // ... execute steps ...
 *   guard.checkOrThrow(); // throws CORTEX_WORKFLOW_TIMEOUT if exceeded
 *   guard.complete();     // marks as completed, stops timer
 */

// ── Types ──

export interface TimeoutPolicy {
  /** Timeout in milliseconds */
  timeout_ms: number;
  /** Human-readable description */
  description: string;
}

export interface TimeoutGuard {
  /** Workflow ID being guarded */
  workflow_id: string;
  /** Job ID if associated with execution queue */
  job_id?: string;
  /** Start timestamp */
  started_at: number;
  /** Timeout deadline */
  deadline: number;
  /** Whether still active */
  active: boolean;
  /** Check if timeout exceeded — throws if yes */
  checkOrThrow: () => void;
  /** Check if timeout exceeded — returns boolean */
  isExpired: () => boolean;
  /** Remaining time in ms */
  remaining: () => number;
  /** Mark as completed (disarms the guard) */
  complete: () => void;
  /** Get elapsed time in ms */
  elapsed: () => number;
}

export interface TimeoutSnapshot {
  workflow_id: string;
  job_id?: string;
  started_at: number;
  deadline: number;
  elapsed_ms: number;
  remaining_ms: number;
  active: boolean;
  expired: boolean;
}

// ── Default timeout policies ──

const DEFAULT_POLICIES: Record<string, TimeoutPolicy> = {
  // Ingest workflows — 2 minutes
  'wf.chroma.intake': { timeout_ms: 120_000, description: 'Chroma intake pipeline' },
  'wf.chroma_intake': { timeout_ms: 120_000, description: 'Chroma intake pipeline' },
  'wf.asset.ingest': { timeout_ms: 120_000, description: 'Asset ingest pipeline' },

  // Derivative workflows — 15 minutes (heavy compute)
  'wf.derivative': { timeout_ms: 900_000, description: 'Derivative generation' },
  'wf.preview': { timeout_ms: 900_000, description: 'Preview rendering' },

  // License delivery — 30 seconds (fast, compliance-critical)
  'wf.license.delivery': { timeout_ms: 30_000, description: 'License delivery package' },
  'wf.license.grant': { timeout_ms: 60_000, description: 'License grant issuance' },

  // Certificate — 60 seconds
  'wf.certificate': { timeout_ms: 60_000, description: 'Certificate issuance' },
  'wf.certification': { timeout_ms: 60_000, description: 'Certification issuance' },

  // Mint — 5 minutes (blockchain interaction)
  'wf.mint': { timeout_ms: 300_000, description: 'Mint provenance anchoring' },

  // Print — 10 minutes (complex preset bundling)
  'wf.print': { timeout_ms: 600_000, description: 'Print preset deployment' },

  // CMS — 2 minutes
  'wf.cms': { timeout_ms: 120_000, description: 'CMS publish workflow' },
};

const DEFAULT_TIMEOUT_MS = 300_000; // 5 minutes

// ── Timeout Manager ──

export class WorkflowTimeoutManager {
  private readonly policies: Map<string, TimeoutPolicy>;
  private readonly activeGuards = new Map<string, TimeoutGuard>();
  private readonly defaultTimeoutMs: number;

  constructor(opts?: {
    policies?: Record<string, TimeoutPolicy>;
    defaultTimeoutMs?: number;
  }) {
    this.policies = new Map(Object.entries(opts?.policies ?? DEFAULT_POLICIES));
    this.defaultTimeoutMs = opts?.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /**
   * Resolve the timeout policy for a workflow ID.
   * Matches longest prefix.
   */
  resolvePolicy(workflowId: string): TimeoutPolicy {
    let bestMatch = '';
    let bestPolicy: TimeoutPolicy | null = null;

    for (const [prefix, policy] of this.policies) {
      if (workflowId.startsWith(prefix) && prefix.length > bestMatch.length) {
        bestMatch = prefix;
        bestPolicy = policy;
      }
    }

    return bestPolicy ?? { timeout_ms: this.defaultTimeoutMs, description: 'Default timeout' };
  }

  /**
   * Start a timeout guard for a workflow execution.
   */
  start(workflowId: string, jobId?: string, overrideMs?: number): TimeoutGuard {
    const policy = this.resolvePolicy(workflowId);
    const timeoutMs = overrideMs ?? policy.timeout_ms;
    const startedAt = Date.now();
    const deadline = startedAt + timeoutMs;
    const guardKey = jobId ?? `guard_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const guard: TimeoutGuard = {
      workflow_id: workflowId,
      job_id: jobId,
      started_at: startedAt,
      deadline,
      active: true,

      checkOrThrow: () => {
        if (!guard.active) return;
        if (Date.now() >= guard.deadline) {
          guard.active = false;
          this.activeGuards.delete(guardKey);
          throw new Error(
            `CORTEX_WORKFLOW_TIMEOUT:${workflowId}:${Date.now() - startedAt}ms>${timeoutMs}ms`,
          );
        }
      },

      isExpired: () => {
        if (!guard.active) return false;
        return Date.now() >= guard.deadline;
      },

      remaining: () => {
        return Math.max(0, guard.deadline - Date.now());
      },

      complete: () => {
        guard.active = false;
        this.activeGuards.delete(guardKey);
      },

      elapsed: () => {
        return Date.now() - startedAt;
      },
    };

    this.activeGuards.set(guardKey, guard);
    return guard;
  }

  /**
   * Get all active timeout guards.
   */
  getActiveGuards(): TimeoutSnapshot[] {
    const now = Date.now();
    return Array.from(this.activeGuards.values())
      .filter((g) => g.active)
      .map((g) => ({
        workflow_id: g.workflow_id,
        job_id: g.job_id,
        started_at: g.started_at,
        deadline: g.deadline,
        elapsed_ms: now - g.started_at,
        remaining_ms: Math.max(0, g.deadline - now),
        active: g.active,
        expired: now >= g.deadline,
      }));
  }

  /**
   * Reap expired guards (mark as inactive).
   * Returns the number of guards reaped.
   */
  reapExpired(): string[] {
    const expired: string[] = [];
    const now = Date.now();

    for (const [key, guard] of this.activeGuards) {
      if (guard.active && now >= guard.deadline) {
        guard.active = false;
        expired.push(guard.workflow_id);
        this.activeGuards.delete(key);
      }
    }

    return expired;
  }

  /**
   * Set or override a timeout policy.
   */
  setPolicy(prefix: string, policy: TimeoutPolicy): void {
    this.policies.set(prefix, policy);
  }

  /**
   * Get all configured policies.
   */
  getPolicies(): Record<string, TimeoutPolicy> {
    return Object.fromEntries(this.policies);
  }

  /**
   * Get count of active guards.
   */
  activeCount(): number {
    let count = 0;
    for (const g of this.activeGuards.values()) {
      if (g.active) count++;
    }
    return count;
  }
}
