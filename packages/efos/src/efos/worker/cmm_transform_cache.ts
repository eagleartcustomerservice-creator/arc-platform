/**
 * CMM Transform Cache — Worker-Side LRU + TTL Cache
 *
 * Caches compiled ICC transform handles keyed by `transform_spec_sha256`
 * (the server-computed hash of `color_transform_inputs_json`).
 *
 * Contract:
 *   • Cache key is ALWAYS the `transform_spec_sha256` from the job row —
 *     never computed by the cache itself (immutability gate upstream).
 *   • On a cache miss the caller-supplied `loadProfileBytes` is invoked
 *     to fetch ICC bytes from the content-addressed store, then
 *     `adapter.buildTransform()` compiles a native lcms2 transform.
 *   • Eviction: idle TTL (default 20 min) then LRU (default 64 entries).
 *   • On worker shutdown: call `freeAll()` to release all native handles.
 *
 * Adapter interface:
 *   The cache accepts any object satisfying `CmmBuildAdapter` — works
 *   with both `LcmsNativeCmmAdapter` (production) and stub adapters
 *   (tests) without importing the native package.
 */

import type { ColorTransformInputsV1 } from '../cmm/types.js';

// ── Adapter interface ────────────────────────────────────────────────────────

/**
 * Minimal session type — matches LcmsNativeCmmAdapter.CmmSession.
 * We define it structurally so the cache has no hard dependency on the
 * native package import.
 */
export interface CmmWorkerSession {
  session_id: string;
  engine: { name: string; version: string };
}

/**
 * Opaque transform handle — matches LcmsNativeCmmAdapter.TransformHandle.
 * The cache stores this and passes it back to the adapter for conversions.
 */
export interface CmmAdapterHandle {
  transform_id:    string;
  transform_sha256: string;
  channel_keys:    string[];
  _native:         { _id: number };
}

/**
 * The transform spec the adapter needs to build a transform.
 * Mirrors LcmsNativeCmmAdapter's IccTransformSpecV1.
 */
export interface AdapterTransformSpec {
  schema_version:              1;
  source:                      { profile_sha256: string };
  device:                      { profile_sha256: string };
  device_link_profile_sha256?: string | null;
  intent:                      string;
  black_point_compensation:    boolean;
  white_point_adaptation?:     string;
  channel_keys:                string[];
}

/**
 * Minimal interface the cache needs from any CMM adapter.
 * Both `LcmsNativeCmmAdapter` and test stubs satisfy this.
 */
export interface CmmBuildAdapter {
  buildTransform(args: {
    session:          CmmWorkerSession;
    spec:             AdapterTransformSpec;
    loadProfileBytes: (sha256: string) => Promise<Uint8Array>;
  }): Promise<CmmAdapterHandle>;

  freeTransform(handle: CmmAdapterHandle): void;
}

// ── Cache entry ──────────────────────────────────────────────────────────────

export interface CmmCacheEntry {
  transform_spec_sha256: string;
  handle:                CmmAdapterHandle;
  channel_keys:          string[];
  out_channels:          number;
  created_at:            number;   // Date.now()
  last_used_at:          number;   // Date.now()
  /** Monotonically increasing sequence — used for stable LRU sort. */
  access_seq:            number;
  use_count:             number;
}

// ── Cache ────────────────────────────────────────────────────────────────────

export class CmmTransformCache {
  private readonly _map = new Map<string, CmmCacheEntry>();
  private _lruSeq = 0;

  constructor(
    private readonly _adapter:    CmmBuildAdapter,
    private readonly _maxEntries: number = 64,
    private readonly _idleTtlMs:  number = 20 * 60 * 1000,
  ) {}

  // ── Public API ───────────────────────────────────────────────────────────

  /**
   * Return true if a live (non-evicted) entry exists for this sha256.
   * Call this before `getOrCreate` if you need to distinguish hit vs miss.
   */
  has(transform_spec_sha256: string): boolean {
    return this._map.has(transform_spec_sha256);
  }

  /**
   * Get a cached entry or build a new one.
   *
   * On a hit, `last_used_at` and `use_count` are updated in place.
   * On a miss, TTL + LRU eviction runs first, then the transform is built.
   *
   * @throws whatever `adapter.buildTransform()` or `loadProfileBytes()` throws
   */
  async getOrCreate(args: {
    session:               CmmWorkerSession;
    transform_spec_sha256: string;
    colorInputs:           ColorTransformInputsV1;
    loadProfileBytes:      (sha256: string) => Promise<Uint8Array>;
  }): Promise<CmmCacheEntry> {
    const now = Date.now();

    // ── Cache hit ──────────────────────────────────────────────────────────
    const hit = this._map.get(args.transform_spec_sha256);
    if (hit) {
      hit.last_used_at = now;
      hit.access_seq   = ++this._lruSeq;
      hit.use_count++;
      return hit;
    }

    // ── Eviction ───────────────────────────────────────────────────────────
    this._evict(now);

    // ── Build ──────────────────────────────────────────────────────────────
    const adapterSpec: AdapterTransformSpec = {
      schema_version:             1,
      source:                     { profile_sha256: args.colorInputs.source_profile_sha256 },
      device:                     { profile_sha256: args.colorInputs.device_profile_sha256 },
      device_link_profile_sha256: args.colorInputs.device_link_profile_sha256,
      intent:                     args.colorInputs.intent,
      black_point_compensation:   args.colorInputs.black_point_compensation,
      white_point_adaptation:     args.colorInputs.white_point_adaptation,
      channel_keys:               args.colorInputs.channel_keys,
    };

    const handle = await this._adapter.buildTransform({
      session:          args.session,
      spec:             adapterSpec,
      loadProfileBytes: args.loadProfileBytes,
    });

    const entry: CmmCacheEntry = {
      transform_spec_sha256: args.transform_spec_sha256,
      handle,
      channel_keys:  args.colorInputs.channel_keys,
      out_channels:  args.colorInputs.out_channels,
      created_at:    now,
      last_used_at:  now,
      access_seq:    ++this._lruSeq,
      use_count:     1,
    };

    this._map.set(args.transform_spec_sha256, entry);
    return entry;
  }

  /**
   * Free all cached transforms and clear the map.
   * Must be called on worker shutdown to avoid leaking native lcms2 handles.
   */
  freeAll(): void {
    for (const entry of this._map.values()) {
      try { this._adapter.freeTransform(entry.handle); } catch { /* best-effort */ }
    }
    this._map.clear();
  }

  /** Current number of cached entries. */
  get size(): number {
    return this._map.size;
  }

  /** All active transform sha256 keys — for diagnostics. */
  get activeShas(): string[] {
    return [...this._map.keys()];
  }

  // ── Eviction ─────────────────────────────────────────────────────────────

  private _evict(now: number): void {
    // ── TTL pass: free any idle-for-too-long entries ─────────────────────
    for (const [key, entry] of this._map) {
      if (now - entry.last_used_at > this._idleTtlMs) {
        try { this._adapter.freeTransform(entry.handle); } catch { /* best-effort */ }
        this._map.delete(key);
      }
    }

    // ── LRU pass: trim to maxEntries if still over limit ─────────────────
    if (this._map.size < this._maxEntries) return;

    const sorted = [...this._map.entries()]
      .sort((a, b) => a[1].access_seq - b[1].access_seq);

    while (this._map.size >= this._maxEntries && sorted.length > 0) {
      const [key, entry] = sorted.shift()!;
      try { this._adapter.freeTransform(entry.handle); } catch { /* best-effort */ }
      this._map.delete(key);
    }
  }
}
