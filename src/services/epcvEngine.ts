import { createHash, randomUUID } from 'crypto';
import { computeLocalFrequency } from '../cms/kernel/multiResolutionRaster.js';

/**
 * EPCV metadata input for watermark generation.
 */
export interface EPCVMetadata {
  artworkId: string;
  editionNumber: number;
  ownerId?: string;
  ripVersion: string;
}

/**
 * Verification result from extracting and comparing a watermark.
 */
export interface VerificationResult {
  valid: boolean;
  extractedHash: string;
  expectedHash?: string;
  matchRate: number;
}

/**
 * EPCV Watermark Engine — cryptographic watermark embedding, extraction,
 * and ARC registration for sublimation prints.
 *
 * Constructor pattern: (db, logger?) matching existing services.
 */
export class EPCVEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Generate a 256-bit SHA-256 hash from artwork metadata fields.
   * Deterministic: same input always produces same hash.
   */
  generateWatermark(metadata: EPCVMetadata): string {
    const payload = [
      metadata.artworkId,
      String(metadata.editionNumber),
      metadata.ownerId ?? '',
      metadata.ripVersion,
    ].join('|');

    return createHash('sha256').update(payload).digest('hex');
  }

  /**
   * Embed a watermark hash into an 8-bit RGB buffer using LSB modulation.
   *
   * Algorithm:
   *   1. Compute local frequency per pixel (Laplacian)
   *   2. Collect positions where frequency > threshold (high-detail zones)
   *   3. For each bit of the 256-bit SHA-256 hash, modify LSB of R channel
   *      at the next high-frequency position
   *
   * Imperceptible: only 1 bit change per pixel, only in already-noisy regions.
   * Returns a new buffer (input is not modified).
   */
  embedWatermark(
    buffer: Buffer,
    width: number,
    height: number,
    watermarkHash: string,
    frequencyThreshold: number = 20,
  ): Buffer {
    const out = Buffer.from(buffer);
    const channels = 3;
    const hashBits = this.hexToBits(watermarkHash);

    // Collect high-frequency positions
    const positions = this.getHighFrequencyPositions(buffer, width, height, frequencyThreshold);

    // Embed each bit of the hash into LSB of R channel at high-frequency positions
    const bitsToEmbed = Math.min(hashBits.length, positions.length);
    for (let i = 0; i < bitsToEmbed; i++) {
      const { x, y } = positions[i];
      const idx = (y * width + x) * channels; // R channel
      // Clear LSB and set to hash bit
      out[idx] = (out[idx] & 0xFE) | hashBits[i];
    }

    return out;
  }

  /**
   * Extract a watermark hash from an 8-bit RGB buffer.
   * Reverses the embedding by reading LSB of R channel at high-frequency positions.
   * Returns the extracted hex hash string.
   */
  extractWatermark(
    buffer: Buffer,
    width: number,
    height: number,
    frequencyThreshold: number = 20,
  ): string {
    const channels = 3;
    const positions = this.getHighFrequencyPositions(buffer, width, height, frequencyThreshold);

    // Extract 256 bits (64 hex chars = SHA-256)
    const bitsNeeded = 256;
    const bits: number[] = [];

    for (let i = 0; i < Math.min(bitsNeeded, positions.length); i++) {
      const { x, y } = positions[i];
      const idx = (y * width + x) * channels; // R channel
      bits.push(buffer[idx] & 1);
    }

    // Pad with zeros if not enough high-frequency positions
    while (bits.length < bitsNeeded) {
      bits.push(0);
    }

    return this.bitsToHex(bits);
  }

  /**
   * Register a print watermark in the database.
   */
  registerPrint(
    sublimationJobId: string,
    watermarkHash: string,
    metadata: EPCVMetadata,
  ): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_print_watermarks (
        watermark_id, sublimation_job_id, watermark_hash,
        artwork_id, edition_number, owner_id, rip_version,
        embedded_at, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'embedded', ?)
    `).run(
      id, sublimationJobId, watermarkHash,
      metadata.artworkId, metadata.editionNumber,
      metadata.ownerId ?? null, metadata.ripVersion,
      now, now,
    );

    this.logger.info?.({
      watermark_id: id,
      sublimation_job_id: sublimationJobId,
      artwork_id: metadata.artworkId,
    }, 'EPCV watermark registered');

    return this.db.prepare(
      'SELECT * FROM efos_print_watermarks WHERE watermark_id = ?',
    ).get(id);
  }

  /**
   * Verify a print by extracting the watermark and comparing to the expected hash.
   * If no expectedHash provided, looks up from DB by sublimationJobId.
   */
  verifyPrint(
    buffer: Buffer,
    width: number,
    height: number,
    expectedHash?: string,
    frequencyThreshold: number = 20,
  ): VerificationResult {
    const extractedHash = this.extractWatermark(buffer, width, height, frequencyThreshold);

    if (!expectedHash) {
      return {
        valid: false,
        extractedHash,
        matchRate: 0,
      };
    }

    // Compare bit-by-bit for match rate
    const extractedBits = this.hexToBits(extractedHash);
    const expectedBits = this.hexToBits(expectedHash);
    let matches = 0;
    const total = Math.min(extractedBits.length, expectedBits.length);

    for (let i = 0; i < total; i++) {
      if (extractedBits[i] === expectedBits[i]) matches++;
    }

    const matchRate = total > 0 ? matches / total : 0;

    return {
      valid: extractedHash === expectedHash,
      extractedHash,
      expectedHash,
      matchRate,
    };
  }

  /* ── Private Helpers ────────────────────────────────────────────────────── */

  private getHighFrequencyPositions(
    buffer: Buffer,
    width: number,
    height: number,
    threshold: number,
  ): { x: number; y: number }[] {
    const positions: { x: number; y: number }[] = [];

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const freq = computeLocalFrequency(buffer, width, x, y);
        if (freq > threshold) {
          positions.push({ x, y });
        }
      }
    }

    return positions;
  }

  private hexToBits(hex: string): number[] {
    const bits: number[] = [];
    for (const ch of hex) {
      const nibble = parseInt(ch, 16);
      bits.push((nibble >> 3) & 1);
      bits.push((nibble >> 2) & 1);
      bits.push((nibble >> 1) & 1);
      bits.push(nibble & 1);
    }
    return bits;
  }

  private bitsToHex(bits: number[]): string {
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) {
      const nibble =
        ((bits[i] ?? 0) << 3) |
        ((bits[i + 1] ?? 0) << 2) |
        ((bits[i + 2] ?? 0) << 1) |
        (bits[i + 3] ?? 0);
      hex += nibble.toString(16);
    }
    return hex;
  }
}
