/**
 * EFOS Canonical JSON — Deterministic Serialization + Hashing
 *
 * Thin wrappers over efosUtil for clarity and single-purpose imports.
 * Used by Render Snapshot v2 for deterministic hash computation.
 */

import { stableStringify, sha256Hex } from './efosUtil.js';

/**
 * Canonical JSON serialization with recursively sorted keys.
 * Same logical object always produces the same string.
 */
export function canonicalStringify(obj: unknown): string {
  return stableStringify(obj);
}

/**
 * SHA-256 hex digest of a UTF-8 string.
 */
export function sha256HexUtf8(s: string): string {
  return sha256Hex(s);
}

/**
 * Deterministic hash of any JSON-serializable object.
 * canonicalStringify → SHA-256 hex.
 */
export function canonicalHash(obj: unknown): string {
  return sha256HexUtf8(canonicalStringify(obj));
}
