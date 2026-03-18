/**
 * computeLayerLutStatuses — Canonical, pure status computation for all
 * LUT-dependent ops across all layers.
 *
 * One function drives both UI badges and commit gating.
 * No React dependency — can be called from any context.
 */

/* ── Public types ───────────────────────────────────────── */

export type LutBakeStatus = 'ready' | 'loading' | 'baking' | 'missing' | 'error' | 'stale';
export type Quality = 'draft' | 'final';

/** Canonical op-level status — every LUT slot is always in one of these states. */
export type NodeStatus = 'fresh' | 'stale' | 'missing' | 'baking';

/** Maps NodeStatus to LutBakeStatus equivalents. */
export const NODE_STATUS_MAP: Record<NodeStatus, LutBakeStatus> = {
  fresh: 'ready',
  stale: 'stale',
  missing: 'missing',
  baking: 'baking',
};

export interface OpStatus {
  status: LutBakeStatus;
  objectKey?: string;
  detail?: string;
  quality?: Quality;
}

export interface LayerStatus {
  layerId: string;
  curves?: OpStatus;
  hsl17?: OpStatus;   // draft (size=17)
  hsl33?: OpStatus;   // final (size=33)
}

/* ── Dependency interfaces (injected, not imported) ────── */

export interface EngineLutPresence {
  hasCurvesLut: (objectKey: string) => boolean;
  hasHslLut: (objectKey: string) => boolean;
}

export interface ManagerPresence {
  isBaking: (layerId: string, opType: string, quality: Quality) => boolean;
  getError: (layerId: string, opType: string) => string | undefined;
}

export interface HashFns {
  hashCurves: (points: unknown) => string;
  hashHsl: (params: unknown) => string;
}

/* ── Main function ──────────────────────────────────────── */

export function computeLayerLutStatuses(args: {
  layers: ReadonlyArray<{
    id: string;
    visible: boolean;
    ops: ReadonlyArray<{ op: string; params?: Record<string, unknown> }>;
  }>;
  meta: Record<string, Record<string, any>> | undefined;
  engine: EngineLutPresence | null;
  mgr: ManagerPresence;
  hash: HashFns;
}): Record<string, LayerStatus> {
  const { layers, meta, engine, mgr, hash } = args;
  const out: Record<string, LayerStatus> = {};

  for (const layer of layers) {
    if (!layer.visible) continue;

    const layerId = layer.id;
    const s: LayerStatus = { layerId };
    const layerMeta = meta?.[layerId];

    for (const op of layer.ops) {
      // ── Curves (final only) ──────────────────────────
      if (op.op === 'curves_v2') {
        const err = mgr.getError(layerId, 'curves_v2');
        const baking = mgr.isBaking(layerId, 'curves_v2', 'final');
        const objectKey = op.params?.lut_object_key ? String(op.params.lut_object_key) : '';
        const opMeta = layerMeta?.curves_v2;

        if (err) {
          s.curves = { status: 'error', detail: err };
        } else if (baking) {
          s.curves = { status: 'baking', detail: 'baking curves LUT' };
        } else if (!objectKey) {
          s.curves = { status: 'missing', detail: 'missing curves LUT key' };
        } else {
          const currentHash = hash.hashCurves(op.params?.points ?? []);
          const bakedHash = opMeta?.source_hash ? String(opMeta.source_hash) : null;
          const isStale = bakedHash != null && currentHash !== bakedHash;

          if (isStale) {
            s.curves = { status: 'stale', objectKey, detail: 'curve points changed since last bake' };
          } else {
            const loaded = engine?.hasCurvesLut(objectKey) ?? false;
            s.curves = { status: loaded ? 'ready' : 'loading', objectKey, quality: 'final' };
          }
        }
      }

      // ── HSL progressive: 17 draft + 33 final ────────
      if (op.op === 'hsl') {
        const err = mgr.getError(layerId, 'hsl');
        const baking17 = mgr.isBaking(layerId, 'hsl', 'draft');
        const baking33 = mgr.isBaking(layerId, 'hsl', 'final');
        const k17 = op.params?.lut_object_key_17 ? String(op.params.lut_object_key_17) : '';
        const k33 = op.params?.lut_object_key_33 ? String(op.params.lut_object_key_33) : '';
        const opMeta = layerMeta?.hsl;

        if (err) {
          s.hsl17 = { status: 'error', detail: err, quality: 'draft' };
          s.hsl33 = { status: 'error', detail: err, quality: 'final' };
        } else {
          // ── draft (17) ──
          if (baking17) {
            s.hsl17 = { status: 'baking', detail: 'baking 17\u00B3', quality: 'draft' };
          } else if (!k17) {
            s.hsl17 = { status: 'missing', detail: 'missing 17\u00B3 key', quality: 'draft' };
          } else {
            const loaded17 = engine?.hasHslLut(k17) ?? false;
            s.hsl17 = { status: loaded17 ? 'ready' : 'loading', objectKey: k17, quality: 'draft' };
          }

          // ── final (33) + stale detection ──
          const currentHash = hash.hashHsl(op.params);
          const bakedHash = opMeta?.source_hash ? String(opMeta.source_hash) : null;

          if (baking33) {
            s.hsl33 = { status: 'baking', detail: 'baking 33\u00B3', quality: 'final' };
          } else if (!k33) {
            s.hsl33 = { status: 'missing', detail: 'missing 33\u00B3 key', quality: 'final' };
          } else if (bakedHash != null && currentHash !== bakedHash) {
            s.hsl33 = { status: 'stale', objectKey: k33, detail: 'HSL params changed since last 33\u00B3 bake', quality: 'final' };
          } else {
            const loaded33 = engine?.hasHslLut(k33) ?? false;
            s.hsl33 = { status: loaded33 ? 'ready' : 'loading', objectKey: k33, quality: 'final' };
          }
        }
      }
    }

    if (s.curves || s.hsl17 || s.hsl33) {
      out[layerId] = s;
    }
  }

  return out;
}

/* ── Commit gating ──────────────────────────────────────── */

const BLOCKING: Set<LutBakeStatus> = new Set(['missing', 'error', 'baking', 'stale']);

/**
 * Returns true if any LUT-dependent op blocks commit.
 *   - Curves: require ready key
 *   - HSL: require hsl33 (final) ready — draft alone is insufficient
 */
export function isCommitBlocked(statuses: Record<string, LayerStatus>): boolean {
  for (const layerId in statuses) {
    const s = statuses[layerId];
    if (s.curves && BLOCKING.has(s.curves.status)) return true;
    if (s.hsl33 && BLOCKING.has(s.hsl33.status)) return true;
  }
  return false;
}

/**
 * Deterministic stale propagation — marks a specific op's LUT slots as stale.
 * Pure function: old statuses in, new statuses out, no mutation.
 *
 * In the flat layer stack, each layer's LUTs are independent — there is no
 * cross-layer invalidation. "Downstream" = the changed op's own LUT slots.
 *
 * Guards: only downgrades 'ready' or 'loading' to 'stale'.
 * Does not overwrite 'error' or 'baking' (those are higher-priority states).
 */
export function markOpStale(
  statuses: Record<string, LayerStatus>,
  layerId: string,
  opType: 'curves_v2' | 'hsl',
): Record<string, LayerStatus> {
  const existing = statuses[layerId];
  if (!existing) return statuses;

  const next = { ...statuses };
  const layerStatus = { ...existing };

  if (opType === 'curves_v2' && layerStatus.curves) {
    if (layerStatus.curves.status === 'ready' || layerStatus.curves.status === 'loading') {
      layerStatus.curves = { ...layerStatus.curves, status: 'stale', detail: 'params changed' };
    }
  }

  if (opType === 'hsl') {
    if (layerStatus.hsl17 && (layerStatus.hsl17.status === 'ready' || layerStatus.hsl17.status === 'loading')) {
      layerStatus.hsl17 = { ...layerStatus.hsl17, status: 'stale', detail: 'params changed' };
    }
    if (layerStatus.hsl33 && (layerStatus.hsl33.status === 'ready' || layerStatus.hsl33.status === 'loading')) {
      layerStatus.hsl33 = { ...layerStatus.hsl33, status: 'stale', detail: 'params changed' };
    }
  }

  next[layerId] = layerStatus;
  return next;
}

/**
 * Synchronous baking transition — marks a specific op's LUT slot as baking.
 * Pure function: old statuses in, new statuses out, no mutation.
 *
 * Guard: only promotes 'stale' → 'baking'. Does not overwrite 'error',
 * 'ready', or 'missing' (those require different triggers).
 */
export function markOpBaking(
  statuses: Record<string, LayerStatus>,
  layerId: string,
  opType: 'curves_v2' | 'hsl',
  quality?: Quality,
): Record<string, LayerStatus> {
  const existing = statuses[layerId];
  if (!existing) return statuses;

  const next = { ...statuses };
  const layerStatus = { ...existing };

  if (opType === 'curves_v2' && layerStatus.curves) {
    if (layerStatus.curves.status === 'stale') {
      layerStatus.curves = { ...layerStatus.curves, status: 'baking', detail: 'baking curves LUT' };
    }
  }

  if (opType === 'hsl') {
    if (quality === 'draft' && layerStatus.hsl17?.status === 'stale') {
      layerStatus.hsl17 = { ...layerStatus.hsl17, status: 'baking', detail: 'baking 17\u00B3' };
    }
    if (quality === 'final' && layerStatus.hsl33?.status === 'stale') {
      layerStatus.hsl33 = { ...layerStatus.hsl33, status: 'baking', detail: 'baking 33\u00B3' };
    }
  }

  next[layerId] = layerStatus;
  return next;
}

/**
 * Synchronous fresh transition — marks a specific op's LUT slot as ready
 * after a successful bake.
 * Pure function: old statuses in, new statuses out, no mutation.
 *
 * Guard: only promotes 'baking' → 'ready'. If the slot was re-marked stale
 * while the bake was in-flight (param changed during bake), this is a no-op
 * — the stale status is preserved and will trigger another bake cycle.
 */
export function markOpFresh(
  statuses: Record<string, LayerStatus>,
  layerId: string,
  opType: 'curves_v2' | 'hsl',
  quality?: Quality,
): Record<string, LayerStatus> {
  const existing = statuses[layerId];
  if (!existing) return statuses;

  const next = { ...statuses };
  const layerStatus = { ...existing };

  if (opType === 'curves_v2' && layerStatus.curves) {
    if (layerStatus.curves.status === 'baking') {
      layerStatus.curves = { ...layerStatus.curves, status: 'ready', detail: undefined, quality: 'final' };
    }
  }

  if (opType === 'hsl') {
    if (quality === 'draft' && layerStatus.hsl17?.status === 'baking') {
      layerStatus.hsl17 = { ...layerStatus.hsl17, status: 'ready', detail: undefined };
    }
    if (quality === 'final' && layerStatus.hsl33?.status === 'baking') {
      layerStatus.hsl33 = { ...layerStatus.hsl33, status: 'ready', detail: undefined };
    }
  }

  next[layerId] = layerStatus;
  return next;
}
