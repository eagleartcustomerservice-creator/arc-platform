/**
 * LutBakeManager — Unified bake lifecycle for all LUT-dependent ops.
 *
 * Responsibilities:
 *  - One in-flight registry (per layer+op+quality)
 *  - One debounce scheduler
 *  - One error map
 *  - Pluggable bakers (curves / HSL, extensible)
 *  - bakeNow / scheduleBake / cancelPending / bakeAllMissing
 *
 * Status computation and commit gating live in computeLayerLutStatuses.ts
 * (standalone pure function that queries this manager via the ManagerPresence interface).
 */

import type { LayerStatus, LutBakeStatus } from './computeLayerLutStatuses';
import { runPool } from './pool';

/* ── Public types ───────────────────────────────────────── */

export type OpType = 'curves_v2' | 'hsl';
export type Quality = 'draft' | 'final';

/** Lifecycle event emitted by LutBakeManager at each bake phase transition. */
export interface BakeLifecycleEvent {
  layerId: string;
  opType: OpType;
  quality: Quality;
  phase: 'start' | 'done' | 'error';
  error?: string;
}

/* ── Pluggable function signatures ──────────────────────── */

export interface BakeFns {
  bakeCurves: (
    layerId: string,
    opIndex: number,
    points: unknown,
    sourceHash: string,
  ) => Promise<void>;

  bakeHsl: (
    layerId: string,
    opIndex: number,
    params: unknown,
    size: number,
    sourceHash: string,
  ) => Promise<void>;
}

export interface HashFns {
  hashCurves: (points: unknown) => string;
  hashHsl: (params: unknown) => string;
}

/* ── Size constants ─────────────────────────────────────── */

export const HSL_DRAFT_SIZE = 17;
export const HSL_FINAL_SIZE = 33;

/* ── Manager class ──────────────────────────────────────── */

export class LutBakeManager {
  private inflight = new Map<string, { startedAt: number }>();
  private errors = new Map<string, string>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** Callback invoked at each bake phase transition (start/done/error) for synchronous status updates. */
  onChange: ((event: BakeLifecycleEvent) => void) | null = null;

  constructor(
    private bakeFns: BakeFns,
    private hashFns: HashFns,
  ) {}

  /* ── Key helpers ──────────────────────────────────────── */

  private inflightKey(layerId: string, opType: OpType, quality: Quality) {
    return `${layerId}:${opType}:${quality}`;
  }
  private errorKey(layerId: string, opType: OpType) {
    return `${layerId}:${opType}`;
  }

  /* ── Query (used by computeLayerLutStatuses via ManagerPresence) ── */

  /** Check if a specific quality level is baking. */
  isBaking(layerId: string, opType: string, quality: Quality): boolean {
    return this.inflight.has(this.inflightKey(layerId, opType as OpType, quality));
  }

  /** Check if any quality level is baking for the given op. */
  isBakingAny(layerId: string, opType: OpType): boolean {
    return (
      this.inflight.has(this.inflightKey(layerId, opType, 'draft')) ||
      this.inflight.has(this.inflightKey(layerId, opType, 'final'))
    );
  }

  getError(layerId: string, opType: string): string | undefined {
    return this.errors.get(this.errorKey(layerId, opType as OpType));
  }

  /* ── Scheduling ───────────────────────────────────────── */

  scheduleBake(
    layerId: string,
    opType: OpType,
    opIndex: number,
    rawParams: unknown,
    quality: Quality = 'final',
    delayMs = 180,
  ): void {
    const key = this.inflightKey(layerId, opType, quality);
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        void this.bakeNow(layerId, opType, opIndex, rawParams, quality);
      }, delayMs),
    );
  }

  cancelPending(layerId: string, opType: OpType, quality: Quality): void {
    const key = this.inflightKey(layerId, opType, quality);
    const t = this.timers.get(key);
    if (t) {
      clearTimeout(t);
      this.timers.delete(key);
    }
  }

  async bakeNow(
    layerId: string,
    opType: OpType,
    opIndex: number,
    rawParams: unknown,
    quality: Quality = 'final',
  ): Promise<void> {
    const iKey = this.inflightKey(layerId, opType, quality);
    const eKey = this.errorKey(layerId, opType);

    if (this.inflight.has(iKey)) return;

    this.errors.delete(eKey);
    this.inflight.set(iKey, { startedAt: Date.now() });
    this.onChange?.({ layerId, opType, quality, phase: 'start' });

    try {
      if (opType === 'curves_v2') {
        const sourceHash = this.hashFns.hashCurves(rawParams);
        await this.bakeFns.bakeCurves(layerId, opIndex, rawParams, sourceHash);
      } else {
        const sourceHash = this.hashFns.hashHsl(rawParams);
        const size = quality === 'draft' ? HSL_DRAFT_SIZE : HSL_FINAL_SIZE;
        await this.bakeFns.bakeHsl(layerId, opIndex, rawParams, size, sourceHash);
      }
    } catch (e: any) {
      const errMsg = String(e?.message ?? e);
      this.errors.set(eKey, errMsg);
      this.inflight.delete(iKey);
      this.onChange?.({ layerId, opType, quality, phase: 'error', error: errMsg });
      return;
    }

    this.inflight.delete(iKey);
    this.onChange?.({ layerId, opType, quality, phase: 'done' });
  }

  /* ── Batch operations ─────────────────────────────────── */

  /** Result of a bake-all run. */
  // (exported via class — consumers access LutBakeManager.BakeAllResult)

  /**
   * Bake all missing / stale / errored ops across the provided layers.
   * Uses the canonical LayerStatus (with hsl17/hsl33 split).
   *
   * @returns { total, failures } — failures count for summary toast.
   */
  async bakeAllMissing(
    layers: Array<{
      id: string;
      visible: boolean;
      ops: Array<{ op: string; params?: Record<string, unknown> }>;
    }>,
    statuses: Record<string, LayerStatus>,
    concurrency = 2,
    onProgress?: (done: number, total: number) => void,
  ): Promise<{ total: number; failures: number }> {
    const needsBake: Set<LutBakeStatus> = new Set(['missing', 'error', 'stale']);
    const tasks: Array<() => Promise<void>> = [];

    for (const layer of layers) {
      if (!layer.visible) continue;
      const st = statuses[layer.id];
      if (!st) continue;

      if (st.curves && needsBake.has(st.curves.status)) {
        const opIdx = layer.ops.findIndex((o) => o.op === 'curves_v2');
        if (opIdx >= 0) {
          const params = layer.ops[opIdx].params;
          tasks.push(() => this.bakeNow(layer.id, 'curves_v2', opIdx, params, 'final'));
        }
      }

      // HSL: bake final (33) if missing/stale/error
      if (st.hsl33 && needsBake.has(st.hsl33.status)) {
        const opIdx = layer.ops.findIndex((o) => o.op === 'hsl');
        if (opIdx >= 0) {
          const params = layer.ops[opIdx].params;
          tasks.push(() => this.bakeNow(layer.id, 'hsl', opIdx, params, 'final'));
        }
      }
    }

    if (tasks.length === 0) return { total: 0, failures: 0 };

    const results = await runPool(tasks, concurrency, onProgress);
    const failures = results.filter((r) => r.status === 'rejected').length;
    return { total: tasks.length, failures };
  }

  /* ── Cleanup ──────────────────────────────────────────── */

  destroy(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.onChange = null;
  }
}
