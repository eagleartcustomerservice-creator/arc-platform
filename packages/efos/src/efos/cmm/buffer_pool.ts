/**
 * Strip Buffer Pool
 *
 * Manages reusable Float32Array buffers for strip conversion.
 * Eliminates hot-path allocations when processing many strips of the same
 * geometry (same w × h × N) — which is the common case in a RIP.
 *
 * Key:   `${w}x${hPx}x${channels}`
 * Value: stack of pre-allocated Float32Array[] sets (one set = N planes)
 *
 * Usage:
 *   const planes = pool.acquire(w, hPx, N);
 *   adapter.convertStrip({ ..., outPlanesF32: planes });
 *   pool.release(w, hPx, N, planes);
 */

export class StripBufferPool {
  /** Maximum sets to keep per geometry key (prevents unbounded growth) */
  private readonly maxPerKey: number;
  private readonly _pool = new Map<string, Float32Array[][]>();

  constructor(maxPerKey = 4) {
    this.maxPerKey = maxPerKey;
  }

  // ── Acquire ──────────────────────────────────────────────────────────────

  /**
   * Acquire a set of N Float32Array planes for a w×hPx strip.
   * Returns a pooled set if available; otherwise allocates fresh.
   */
  acquire(w: number, hPx: number, channels: number): Float32Array[] {
    const key   = `${w}x${hPx}x${channels}`;
    const stack = this._pool.get(key);

    if (stack && stack.length > 0) {
      return stack.pop()!;
    }

    // Allocate a new set
    return Array.from({ length: channels }, () => new Float32Array(w * hPx));
  }

  // ── Release ──────────────────────────────────────────────────────────────

  /**
   * Return a set of planes to the pool after use.
   * The planes are NOT zeroed — callers should overwrite them entirely before
   * passing to convertStrip (which fills them in-place anyway).
   */
  release(w: number, hPx: number, channels: number, planes: Float32Array[]): void {
    if (planes.length !== channels) return; // geometry mismatch — discard

    const key = `${w}x${hPx}x${channels}`;
    let stack = this._pool.get(key);

    if (!stack) {
      stack = [];
      this._pool.set(key, stack);
    }

    if (stack.length < this.maxPerKey) {
      stack.push(planes);
    }
    // If full, discard (let GC collect it)
  }

  // ── Diagnostics ──────────────────────────────────────────────────────────

  /** Number of distinct geometry keys currently pooled */
  get keyCount(): number {
    return this._pool.size;
  }

  /** Total number of pooled plane-sets across all keys */
  get totalPooled(): number {
    let n = 0;
    for (const stack of this._pool.values()) n += stack.length;
    return n;
  }

  /** Drain all pooled buffers (allow GC) */
  clear(): void {
    this._pool.clear();
  }
}

/** Module-level shared pool — use this for the production RIP hot path */
export const globalStripPool = new StripBufferPool(4);
