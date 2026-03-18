/**
 * Canonical JSON — Deterministic serialisation helpers.
 *
 * Used by the Change Request system to produce stable hashes for:
 *   - proposed_change_json / proposed_change_hash
 *   - policy bundle hashes
 *
 * canonicalStringify(): top-level key-sorted JSON.stringify (v1).
 * sha256Hex():          SHA-256 hex digest of a UTF-8 string.
 */

import { createHash } from 'node:crypto';

/**
 * Return the SHA-256 hex digest of the given string (UTF-8 encoded).
 */
export function sha256Hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

/**
 * v1 canonical JSON: stable top-level key ordering, no extra whitespace.
 *
 * Sufficient for change-request payload hashing where the top-level keys
 * are schema-controlled. Use deepCanonicalStringify when nested object
 * key stability is required (e.g. CMM transform spec hashing).
 */
export function canonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return JSON.stringify(obj);
  }
  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const ordered: Record<string, unknown> = {};
  for (const k of keys) ordered[k] = record[k];
  return JSON.stringify(ordered);
}

/**
 * Deep canonical JSON: recursively sorts all object keys at every nesting
 * level, then serialises without whitespace.
 *
 * Use this wherever the hash input contains nested objects whose key
 * ordering cannot be guaranteed by construction alone — e.g. the
 * color_transform_inputs snapshot stored in efos_print_jobs.
 *
 * Arrays are preserved in original order (positional semantics).
 * null and primitives are serialised by JSON.stringify.
 */
export function deepCanonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(deepCanonicalStringify).join(',') + ']';
  }
  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const parts = keys.map(k => JSON.stringify(k) + ':' + deepCanonicalStringify(record[k]));
  return '{' + parts.join(',') + '}';
}
