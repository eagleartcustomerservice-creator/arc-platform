/**
 * Payload Hash — Canonical hash of an action payload.
 *
 * Never sign raw JSON without canonicalization.
 * Used by the action challenge system to bind a challenge
 * to the exact request payload the admin approved.
 */

import { canonicalStringify, sha256Hex } from './canonical_json.js';

/**
 * Compute the SHA-256 hex digest of the canonical JSON of a payload.
 * Empty/null payloads hash to the hash of `{}`.
 */
export function payloadHash(payload: unknown): string {
  return sha256Hex(canonicalStringify(payload ?? {}));
}
