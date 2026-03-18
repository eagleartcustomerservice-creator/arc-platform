/**
 * MockCmmAdapter — Pure-JS CmmAdapter for testing + development
 *
 * Implements the same interface as LcmsNativeAdapter without requiring the
 * native addon build.  Uses the deterministic CMY(K) placeholder formula
 * (same as separation_stub_placeholder.ts) so output checksums are stable
 * and testable across machines.
 *
 * NOT for production use.  Swap to LcmsNativeAdapter for real ICC transforms.
 *
 * Separation formula (deterministic, 0..1 float):
 *   C  = clamp(1 - R)
 *   M  = clamp(1 - G)
 *   Y  = clamp(1 - B)
 *   K  = clamp(min(C,M,Y))   — basic UCR
 *   PK = K,  MK = K
 *   LC = C*0.5,  LM = M*0.5
 *   GY = K*0.8,  LGY = K*0.5
 *   O/G/V/custom = 0
 */

import { randomUUID } from 'node:crypto';
import type {
  CmmAdapter,
  CmmTransformSpec,
  CmmTransformSession,
  CmmConvertStripArgs,
} from './cmm_adapter.js';
import { CmmError } from './cmm_adapter.js';
import type { ChannelKey } from '../rip/channelset_types.js';

// ── Pixel formula ─────────────────────────────────────────────────────────────

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function separatePixel(
  r: number, g: number, b: number,
  key: ChannelKey,
): number {
  const C = clamp01(1 - r);
  const M = clamp01(1 - g);
  const Y = clamp01(1 - b);
  const K = clamp01(Math.min(C, M, Y));

  switch (key) {
    case 'C':   return C;
    case 'M':   return M;
    case 'Y':   return Y;
    case 'K':   return K;
    case 'PK':  return K;
    case 'MK':  return K;
    case 'LC':  return C * 0.5;
    case 'LM':  return M * 0.5;
    case 'GY':  return K * 0.8;
    case 'LGY': return K * 0.5;
    default:    return 0;   // O, G, V, custom → zero placeholder
  }
}

// ── MockCmmAdapter ────────────────────────────────────────────────────────────

export class MockCmmAdapter implements CmmAdapter {
  /** Tracks "live" sessions so freeTransform can validate handles */
  private readonly _sessions = new Set<string>();

  // ── createTransform ───────────────────────────────────────────────────────

  createTransform(spec: CmmTransformSpec): CmmTransformSession {
    const channelKeys = spec.channelset.ordered_channels;

    const session_id: string = randomUUID();
    this._sessions.add(session_id);

    return {
      session_id,
      transform_sha256: '',   // filled in by CmmTransformRegistry.getOrCreate
      channel_keys:     channelKeys,
      out_channels:     channelKeys.length,
    };
  }

  // ── convertStrip ──────────────────────────────────────────────────────────

  convertStrip(args: CmmConvertStripArgs): void {
    const { session, w, hPx, rgbF32, outPlanesF32 } = args;

    if (!this._sessions.has(session.session_id)) {
      throw new CmmError(
        'cmm.handle_invalid',
        `MockCmmAdapter: unknown session_id="${session.session_id}"`,
      );
    }

    const N      = session.out_channels;
    const pixels = w * hPx;

    if (outPlanesF32.length !== N) {
      throw new CmmError(
        'cmm.channel_count_mismatch',
        `MockCmmAdapter: outPlanesF32.length=${outPlanesF32.length} expected ${N}`,
      );
    }

    if (rgbF32.length < pixels * 3) {
      throw new CmmError(
        'cmm.buffer_size_mismatch',
        `MockCmmAdapter: rgbF32.length=${rgbF32.length} < w*hPx*3=${pixels * 3}`,
      );
    }

    const keys = session.channel_keys;

    for (let i = 0; i < pixels; i++) {
      const r = clamp01(rgbF32[i * 3 + 0]!);
      const g = clamp01(rgbF32[i * 3 + 1]!);
      const b = clamp01(rgbF32[i * 3 + 2]!);

      for (let c = 0; c < N; c++) {
        outPlanesF32[c]![i] = separatePixel(r, g, b, keys[c]!);
      }
    }
  }

  // ── freeTransform ─────────────────────────────────────────────────────────

  freeTransform(session: CmmTransformSession): void {
    this._sessions.delete(session.session_id);
  }

  // ── Diagnostics ───────────────────────────────────────────────────────────

  get activeSessionCount(): number {
    return this._sessions.size;
  }
}
