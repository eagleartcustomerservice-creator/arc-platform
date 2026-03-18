/**
 * EFOS Typed SHA-256 Helpers
 *
 * Thin typed wrappers around sha256Hex from efosUtil.ts.
 * Adds typed functions for bytes vs strings, plus the deterministic
 * tile idempotency key computation.
 *
 * Reuses existing sha256Hex — no duplication.
 */

import { sha256Hex } from './efosUtil.js';
import type { Sha256Hex } from '../types/efosRip.js';

/** SHA-256 of raw bytes (Uint8Array) */
export function sha256HexBytes(buf: Uint8Array): Sha256Hex {
  return sha256Hex(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
}

/** SHA-256 of a UTF-8 string */
export function sha256HexString(s: string): Sha256Hex {
  return sha256Hex(s);
}

/**
 * Compute the idempotency key for a tile.
 *
 * idem_key = sha256(input_sha256 + ":" + job_spec_hash + ":" + engine_build_id
 *                    + ":" + screening_version + ":" + tile_index)
 *
 * Deterministic: same job inputs + same tile index → same idem_key.
 * Different job versions → different idem keys (no cache poisoning).
 */
export function computeTileIdemKey(
  inputSha256: string,
  jobSpecHash: string,
  engineBuildId: string,
  screeningVersion: string,
  tileIndex: number,
): Sha256Hex {
  const canonical = `${inputSha256}:${jobSpecHash}:${engineBuildId}:${screeningVersion}:${tileIndex}`;
  return sha256HexString(canonical);
}
