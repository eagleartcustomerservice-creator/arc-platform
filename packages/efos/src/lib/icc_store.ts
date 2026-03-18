/**
 * ICC Store — Content-addressed ICC profile storage.
 *
 * Stores ICC profile bytes on disk using SHA-256 as the filename.
 * Same profile never duplicates. Directory is configurable via
 * EFOS_ICC_DIR environment variable.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ICC_DIR = process.env.EFOS_ICC_DIR ?? './var/efos/icc';

function ensureDir(p: string): void {
  fs.mkdirSync(p, { recursive: true });
}

export interface StoreResult {
  icc_sha256: string;
  icc_size_bytes: number;
  file_path: string;
}

/**
 * Store ICC profile bytes to content-addressed storage.
 * Returns the SHA-256 hash, byte size, and absolute file path.
 * Idempotent: if the file already exists, it's not overwritten.
 */
export function storeIccBytes(buf: Buffer): StoreResult {
  ensureDir(ICC_DIR);
  const icc_sha256 = createHash('sha256').update(buf).digest('hex');
  const file_path = path.join(ICC_DIR, `${icc_sha256}.icc`);

  if (!fs.existsSync(file_path)) {
    fs.writeFileSync(file_path, buf);
  }

  return { icc_sha256, icc_size_bytes: buf.length, file_path };
}

/**
 * Read ICC profile bytes from content-addressed storage by SHA-256.
 * Returns null if the file doesn't exist.
 */
export function readIccBytes(sha256: string): Buffer | null {
  const file_path = path.join(ICC_DIR, `${sha256}.icc`);
  try {
    return fs.readFileSync(file_path);
  } catch {
    return null;
  }
}
