// fingerprintGenerator.ts
// Generates perceptual hashes (phash + dhash) from image data.
// Uses imghash for phash and Sharp for dhash computation.
// Connects the Cortex tool layer to the FingerprintService infrastructure.

import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export interface FingerprintResult {
  phash: string;
  phashBits: number;
  dhash: string | null;
  binaryHash: string;
}

/**
 * Generate a perceptual fingerprint from image data.
 * Returns phash (perceptual hash via imghash), dhash (difference hash via Sharp),
 * and binaryHash (SHA-256 of raw bytes).
 */
export async function generateFingerprint(data: Buffer | string): Promise<string> {
  const result = await generateFingerprintFull(data);
  return result.phash;
}

/**
 * Full fingerprint generation returning all hash types.
 */
export async function generateFingerprintFull(data: Buffer | string): Promise<FingerprintResult> {
  const buf = typeof data === 'string' ? Buffer.from(data) : data;

  // Binary hash — SHA-256 of raw bytes
  const binaryHash = createHash('sha256').update(buf).digest('hex');

  // Perceptual hash via imghash
  let phash = '';
  const phashBits = 64;
  try {
    const imghash = await import('imghash');
    // imghash.hash requires a file path — write to temp
    const tempPath = join(tmpdir(), `arc-fp-${randomUUID()}.bin`);
    await writeFile(tempPath, buf);
    try {
      phash = await imghash.hash(tempPath, 16);  // 16 = hash size in hex chars (64 bits)
    } finally {
      await unlink(tempPath).catch(() => {});
    }
  } catch {
    // Fallback: use first 16 hex chars of SHA-256 as pseudo-phash
    phash = binaryHash.slice(0, 16);
  }

  // Difference hash via Sharp (8x8 grayscale → horizontal gradient)
  let dhash: string | null = null;
  try {
    const sharp = (await import('sharp')).default;
    const pixels = await sharp(buf)
      .greyscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer();

    // Compare each pixel to its right neighbor → 64 bits
    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const idx = y * 9 + x;
        bits += pixels[idx] < pixels[idx + 1] ? '1' : '0';
      }
    }
    // Convert 64-bit binary string to 16-char hex
    dhash = BigInt('0b' + bits).toString(16).padStart(16, '0');
  } catch {
    // Sharp may not be available — dhash is optional
  }

  return { phash, phashBits, dhash, binaryHash };
}
