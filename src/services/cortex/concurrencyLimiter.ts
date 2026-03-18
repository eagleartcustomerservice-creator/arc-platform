/**
 * Cortex Concurrency Limiter — per-tool and per-workflow semaphores.
 *
 * Prevents resource exhaustion by limiting concurrent executions:
 *   - Per-tool limits: max N concurrent calls to the same tool_id
 *   - Per-workflow limits: max N concurrent workflow executions
 *   - Global limit: max total concurrent operations across all tools
 *
 * All synchronous — no async semaphores needed for better-sqlite3 backend.
 */

// ── Types ──

export interface ConcurrencyConfig {
  /** Max concurrent executions per tool_id. Default: 10 */
  perToolLimit: number;
  /** Max concurrent workflow executions. Default: 5 */
  perWorkflowLimit: number;
  /** Max total concurrent operations. Default: 50 */
  globalLimit: number;
}

export interface ConcurrencySnapshot {
  tool_id: string;
  active: number;
  limit: number;
  total_acquired: number;
  total_rejected: number;
}

const DEFAULT_CONFIG: ConcurrencyConfig = {
  perToolLimit: 10,
  perWorkflowLimit: 5,
  globalLimit: 50,
};

// ── Slot tracker ──

class SlotTracker {
  active = 0;
  totalAcquired = 0;
  totalRejected = 0;

  constructor(readonly id: string, readonly limit: number) {}

  tryAcquire(): boolean {
    if (this.active >= this.limit) {
      this.totalRejected++;
      return false;
    }
    this.active++;
    this.totalAcquired++;
    return true;
  }

  release(): void {
    if (this.active > 0) this.active--;
  }

  snapshot(): ConcurrencySnapshot {
    return {
      tool_id: this.id,
      active: this.active,
      limit: this.limit,
      total_acquired: this.totalAcquired,
      total_rejected: this.totalRejected,
    };
  }
}

// ── Concurrency Limiter ──

export class ConcurrencyLimiter {
  private readonly tools = new Map<string, SlotTracker>();
  private readonly workflows = new Map<string, SlotTracker>();
  private globalActive = 0;
  private globalTotalAcquired = 0;
  private globalTotalRejected = 0;
  private readonly cfg: ConcurrencyConfig;

  constructor(cfg?: Partial<ConcurrencyConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
  }

  private getToolTracker(toolId: string): SlotTracker {
    let t = this.tools.get(toolId);
    if (!t) {
      t = new SlotTracker(toolId, this.cfg.perToolLimit);
      this.tools.set(toolId, t);
    }
    return t;
  }

  private getWorkflowTracker(workflowId: string): SlotTracker {
    let t = this.workflows.get(workflowId);
    if (!t) {
      t = new SlotTracker(workflowId, this.cfg.perWorkflowLimit);
      this.workflows.set(workflowId, t);
    }
    return t;
  }

  /**
   * Acquire a tool execution slot.
   * Returns a release function on success, or null if limit reached.
   */
  acquireTool(toolId: string): (() => void) | null {
    // Check global limit
    if (this.globalActive >= this.cfg.globalLimit) {
      this.globalTotalRejected++;
      return null;
    }

    const tracker = this.getToolTracker(toolId);
    if (!tracker.tryAcquire()) return null;

    this.globalActive++;
    this.globalTotalAcquired++;

    let released = false;
    return () => {
      if (released) return;
      released = true;
      tracker.release();
      if (this.globalActive > 0) this.globalActive--;
    };
  }

  /**
   * Acquire a workflow execution slot.
   * Returns a release function on success, or null if limit reached.
   */
  acquireWorkflow(workflowId: string): (() => void) | null {
    if (this.globalActive >= this.cfg.globalLimit) {
      this.globalTotalRejected++;
      return null;
    }

    const tracker = this.getWorkflowTracker(workflowId);
    if (!tracker.tryAcquire()) return null;

    this.globalActive++;
    this.globalTotalAcquired++;

    let released = false;
    return () => {
      if (released) return;
      released = true;
      tracker.release();
      if (this.globalActive > 0) this.globalActive--;
    };
  }

  /**
   * Guard: acquire or throw CORTEX_CONCURRENCY_LIMIT.
   */
  guardTool(toolId: string): () => void {
    const release = this.acquireTool(toolId);
    if (!release) throw new Error(`CORTEX_CONCURRENCY_LIMIT:${toolId}`);
    return release;
  }

  /**
   * Guard: acquire workflow or throw CORTEX_WORKFLOW_CONCURRENCY_LIMIT.
   */
  guardWorkflow(workflowId: string): () => void {
    const release = this.acquireWorkflow(workflowId);
    if (!release) throw new Error(`CORTEX_WORKFLOW_CONCURRENCY_LIMIT:${workflowId}`);
    return release;
  }

  /**
   * Get snapshot of all tool slots.
   */
  getToolSnapshots(): ConcurrencySnapshot[] {
    return Array.from(this.tools.values()).map((t) => t.snapshot());
  }

  /**
   * Get snapshot of all workflow slots.
   */
  getWorkflowSnapshots(): ConcurrencySnapshot[] {
    return Array.from(this.workflows.values()).map((t) => t.snapshot());
  }

  /**
   * Get global stats.
   */
  getGlobalStats(): { active: number; limit: number; total_acquired: number; total_rejected: number } {
    return {
      active: this.globalActive,
      limit: this.cfg.globalLimit,
      total_acquired: this.globalTotalAcquired,
      total_rejected: this.globalTotalRejected,
    };
  }
}
