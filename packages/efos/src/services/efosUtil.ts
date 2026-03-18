/**
 * EFOS Shared Utilities
 *
 * Pure utility functions for hashing, deterministic serialization,
 * ID generation, and timestamps. No DB dependency, no side effects.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';

// ── Deterministic JSON Serialization ──────────────────────────────

/**
 * JSON.stringify with recursively sorted keys — deterministic output.
 * Same logical object always produces the same string.
 */
export function stableStringify(obj: unknown): string {
  return JSON.stringify(sortDeep(obj));
}

function sortDeep(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value instanceof Buffer || value instanceof Uint8Array) return value;

  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>).sort();
  for (const key of keys) {
    sorted[key] = sortDeep((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

// ── Hashing ───────────────────────────────────────────────────────

/**
 * Compute SHA-256 hex digest of a string or Buffer.
 */
export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Streaming SHA-256 of a file. Binary-safe, bounded memory.
 * Returns lowercase 64-char hex string.
 */
export function sha256FileHex(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

// ── ID Generation ─────────────────────────────────────────────────

/**
 * Generate a 32-char lowercase hex ID (128 bits of randomness).
 * Matches the existing `lower(hex(randomblob(16)))` pattern in SQLite.
 */
export function newId(): string {
  return crypto.randomBytes(16).toString('hex');
}

// ── Timestamps ────────────────────────────────────────────────────

/**
 * Current time as ISO 8601 string with millisecond precision.
 */
export function nowIso(): string {
  return new Date().toISOString();
}
