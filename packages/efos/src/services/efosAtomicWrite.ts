/**
 * EFOS Atomic File Write
 *
 * Write data to a temp file, then rename to final path.
 * Guarantees that the final path either contains complete data or does not exist.
 * Prevents partial-write corruption on crash/kill.
 *
 * Properties:
 * - Temp file is in the same directory (required for atomic rename on same filesystem)
 * - fsyncSync before rename ensures data is durable
 * - If process crashes between write and rename, only .tmp file remains (harmless)
 */

import fs from 'node:fs';
import path from 'node:path';
import { newId } from './efosUtil.js';

/**
 * Atomically write data to outPath.
 *
 * 1. Ensure parent directory exists
 * 2. Write to outPath + '.tmp.<random>' in the same directory
 * 3. fsync the file descriptor
 * 4. rename tmp → outPath (atomic on POSIX)
 */
export function atomicWriteFile(outPath: string, data: Uint8Array): void {
  const dir = path.dirname(outPath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = path.join(dir, `.tmp.${newId()}`);

  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  fs.renameSync(tmpPath, outPath);
}
