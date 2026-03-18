/**
 * CMM Transform Registry
 *
 * Manages the lifecycle of CmmTransformSession instances:
 *   1. Computes a stable `transform_sha256` from spec parameters.
 *   2. Caches sessions by transform_sha256 (dedup: same spec → reuse).
 *   3. Tracks all active sessions for bulk cleanup.
 *
 * The transform_sha256 includes:
 *   src profile sha256, dst profile sha256, device-link sha256,
 *   intent, bpc, adaptation, channelset_sha256
 *
 * This means any change in profiles or parameters produces a new hash,
 * triggering the immutability gate in the job pipeline.
 */

import { randomUUID }              from 'node:crypto';
import { sha256Hex, canonicalStringify } from '../../lib/canonical_json.js';
import type {
  CmmAdapter,
  CmmTransformSpec,
  CmmTransformSession,
  CmmConvertStripArgs,
} from './cmm_adapter.js';
import { CmmError } from './cmm_adapter.js';

// ── Transform sha ─────────────────────────────────────────────────────────────

/**
 * Compute a stable SHA-256 that uniquely identifies a transform configuration.
 * Used as the immutability anchor stored in the job row.
 */
export function computeTransformSha256(spec: CmmTransformSpec): string {
  return sha256Hex(canonicalStringify({
    src_profile_sha256:  spec.srcProfileSha256,
    dst_profile_sha256:  spec.dstProfileSha256,
    device_link_sha256:  spec.deviceLinkSha256 ?? null,
    intent:              spec.intent,
    bpc:                 spec.blackPointCompensation,
    adaptation:          spec.adaptation,
    channelset_sha256:   spec.channelset_sha256,
  }));
}

// ── Registry ──────────────────────────────────────────────────────────────────

export class CmmTransformRegistry {
  private readonly _adapter:  CmmAdapter;
  private readonly _sessions = new Map<string, CmmTransformSession>(); // transform_sha → session
  private readonly _byId     = new Map<string, CmmTransformSession>(); // session_id   → session

  constructor(adapter: CmmAdapter) {
    this._adapter = adapter;
  }

  // ── Acquire ───────────────────────────────────────────────────────────────

  /**
   * Get or create a transform session for the given spec.
   *
   * If a session with the same transform_sha256 is already active, it is
   * returned immediately without rebuilding the transform.
   *
   * @throws CmmError on profile or build failure
   */
  getOrCreate(spec: CmmTransformSpec): CmmTransformSession {
    const transform_sha256 = computeTransformSha256(spec);

    // Cache hit
    const cached = this._sessions.get(transform_sha256);
    if (cached) return cached;

    // Build a new session
    const session = this._adapter.createTransform(spec);

    // Override session_id so we control it (adapters set their own uuid, which is fine)
    const registered: CmmTransformSession = {
      ...session,
      transform_sha256,  // enforce the canonical sha256 regardless of what adapter returned
    };

    this._sessions.set(transform_sha256, registered);
    this._byId.set(registered.session_id, registered);

    return registered;
  }

  // ── Convert strip ─────────────────────────────────────────────────────────

  /**
   * Convert a strip using the adapter.  Thin delegation with error wrapping.
   */
  convertStrip(args: CmmConvertStripArgs): void {
    try {
      this._adapter.convertStrip(args);
    } catch (e) {
      throw CmmError.fromNative(e);
    }
  }

  // ── Free ──────────────────────────────────────────────────────────────────

  /**
   * Free a specific session by transform_sha256.
   */
  freeByTransformSha(transform_sha256: string): void {
    const session = this._sessions.get(transform_sha256);
    if (!session) return;
    this._adapter.freeTransform(session);
    this._sessions.delete(transform_sha256);
    this._byId.delete(session.session_id);
  }

  /**
   * Free a session by its session_id.
   */
  freeById(session_id: string): void {
    const session = this._byId.get(session_id);
    if (!session) return;
    this._adapter.freeTransform(session);
    this._byId.delete(session_id);
    this._sessions.delete(session.transform_sha256);
  }

  /**
   * Free all active sessions.  Call at job completion or process shutdown.
   */
  freeAll(): void {
    for (const session of this._byId.values()) {
      try { this._adapter.freeTransform(session); } catch { /* best-effort */ }
    }
    this._sessions.clear();
    this._byId.clear();
  }

  // ── Diagnostics ───────────────────────────────────────────────────────────

  get activeCount(): number {
    return this._sessions.size;
  }

  get activeSha256s(): string[] {
    return [...this._sessions.keys()];
  }
}
