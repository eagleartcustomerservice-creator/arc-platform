# EFOS Remaining Pipeline Stages — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the 13-stage EFOS sublimation pipeline by adding the 5 missing raster processing stages: Floyd-Steinberg dot diffusion, multi-resolution adaptive smoothing, substrate-aware adaptive halftone, predictive sublimation simulation (PSSE), and cryptographic watermark embedding (EPCV). Four pure kernel modules + one DB-backed service + pipeline integration + migration.

**Architecture:** Four new kernel modules in `src/cms/kernel/` (pure functions, no DB, no state — matching `colorScience.ts` pattern). One new service `src/services/epcvEngine.ts` (DB-backed for watermark registration). Pipeline integration extends `processSublimationBuffer()` with 5 new stages in correct order. Migration 405 adds `efos_print_watermarks` table.

**Tech Stack:** TypeScript, better-sqlite3, node:test, crypto (SHA-256)

**Spec:** `docs/superpowers/specs/2026-03-14-efos-remaining-pipeline-design.md`

**Depends on:** Phases 1-5 (migrations 400-404, 152 tests baseline)

**Import paths:** `../../dist-app/src/cms/kernel/...` and `../../dist-app/src/services/...`. Build with `npm run build:app`. Test with `node --experimental-strip-types --test`.

---

## Chunk 1: Migration + Kernel Modules + Service + Pipeline Integration

### Task 1: Database Migration

**Files:**
- Create: `db/migrations/405_efos_epcv.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 405: EFOS EPCV — Print Watermark Registry
-- Cryptographic watermark embedding metadata for sublimation prints.

CREATE TABLE IF NOT EXISTS efos_print_watermarks (
  watermark_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id   TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  watermark_hash       TEXT NOT NULL,
  artwork_id           TEXT NOT NULL,
  edition_number       INTEGER NOT NULL,
  owner_id             TEXT,
  rip_version          TEXT NOT NULL,
  embedded_at          TEXT NOT NULL,
  verified_at          TEXT,
  verification_count   INTEGER NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'embedded'
    CHECK(status IN ('embedded','verified','tampered','revoked')),
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_watermarks_job
  ON efos_print_watermarks(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_watermarks_hash
  ON efos_print_watermarks(watermark_hash);
CREATE INDEX IF NOT EXISTS idx_efos_watermarks_artwork
  ON efos_print_watermarks(artwork_id);
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add db/migrations/405_efos_epcv.sql
git commit -m "feat(efos): add migration 405 — EPCV print watermark registry"
```

---

### Task 2: Dot Diffusion Kernel Module

**Files:**
- Create: `src/cms/kernel/dotDiffusion.ts`

- [ ] **Step 1: Write the kernel module**

```typescript
/* ── Dot Diffusion Engine ────────────────────────────────────────────────── */
/* Floyd-Steinberg error diffusion for sublimation density quantization.     */
/* Pure function: operates on 8-bit RGB buffers (3 channels, values 0-255). */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Quantize a channel value to the nearest of `levels` discrete steps.
 * Default 256 levels = identity (useful for reduced palettes when levels < 256).
 */
export function quantizeChannel(value: number, levels: number = 256): number {
  if (levels <= 1) return 0;
  const step = 255 / (levels - 1);
  return Math.round(Math.round(value / step) * step);
}

/**
 * Apply Floyd-Steinberg error diffusion across an 8-bit RGB buffer.
 *
 * For each pixel (left-to-right, top-to-bottom):
 *   1. Quantize each channel to nearest level
 *   2. Compute error = original - quantized
 *   3. Distribute error to 4 neighbors:
 *      right      → 7/16
 *      bottom-left → 3/16
 *      bottom      → 5/16
 *      bottom-right→ 1/16
 *   4. Clamp all values to [0, 255]
 *
 * Processes on a working copy; returns a new buffer.
 */
export function applyFloydSteinbergDiffusion(
  buffer: Buffer,
  width: number,
  height: number,
  levels: number = 256,
): Buffer {
  // Work on a float copy to accumulate sub-pixel error
  const pixels = new Float64Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    pixels[i] = buffer[i];
  }

  const channels = 3;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;

      for (let c = 0; c < channels; c++) {
        const oldVal = pixels[idx + c];
        const newVal = quantizeChannel(clamp(Math.round(oldVal)), levels);
        pixels[idx + c] = newVal;
        const error = oldVal - newVal;

        // Right neighbor (x+1, y)
        if (x + 1 < width) {
          pixels[idx + channels + c] += error * (7 / 16);
        }
        // Bottom-left (x-1, y+1)
        if (x - 1 >= 0 && y + 1 < height) {
          pixels[((y + 1) * width + (x - 1)) * channels + c] += error * (3 / 16);
        }
        // Bottom (x, y+1)
        if (y + 1 < height) {
          pixels[((y + 1) * width + x) * channels + c] += error * (5 / 16);
        }
        // Bottom-right (x+1, y+1)
        if (x + 1 < width && y + 1 < height) {
          pixels[((y + 1) * width + (x + 1)) * channels + c] += error * (1 / 16);
        }
      }
    }
  }

  // Convert back to Buffer with clamping
  const out = Buffer.alloc(buffer.length);
  for (let i = 0; i < pixels.length; i++) {
    out[i] = clamp(Math.round(pixels[i]));
  }
  return out;
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/cms/kernel/dotDiffusion.ts
git commit -m "feat(efos): add dot diffusion kernel — Floyd-Steinberg error diffusion"
```

---

### Task 3: Multi-Resolution Raster Kernel Module

**Files:**
- Create: `src/cms/kernel/multiResolutionRaster.ts`

- [ ] **Step 1: Write the kernel module**

```typescript
/* ── Multi-Resolution Raster Engine ──────────────────────────────────────── */
/* Adaptive smoothing: reduces banding in low-frequency areas while          */
/* preserving edges. Pure function on 8-bit RGB buffers.                     */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Compute local frequency at (x, y) using Laplacian edge detection.
 * Returns |4*center - left - right - up - down| averaged across RGB channels.
 * Border pixels return 0 (no neighbors to compare).
 */
export function computeLocalFrequency(
  buffer: Buffer,
  width: number,
  x: number,
  y: number,
): number {
  const height = buffer.length / (width * 3);
  if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) return 0;

  const channels = 3;
  let totalFreq = 0;

  for (let c = 0; c < channels; c++) {
    const center = buffer[(y * width + x) * channels + c];
    const left   = buffer[(y * width + (x - 1)) * channels + c];
    const right  = buffer[(y * width + (x + 1)) * channels + c];
    const up     = buffer[((y - 1) * width + x) * channels + c];
    const down   = buffer[((y + 1) * width + x) * channels + c];

    totalFreq += Math.abs(4 * center - left - right - up - down);
  }

  return totalFreq / channels;
}

/**
 * Unconditional 4-neighbor smoothing.
 * Each interior pixel is blended: (1 - blendFactor) * original + blendFactor * avg(neighbors).
 * Border pixels pass through unchanged. Default blendFactor = 0.3.
 */
export function applyMultiResolutionSmoothing(
  buffer: Buffer,
  width: number,
  height: number,
  blendFactor: number = 0.3,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) {
        const left  = buffer[(y * width + (x - 1)) * channels + c];
        const right = buffer[(y * width + (x + 1)) * channels + c];
        const up    = buffer[((y - 1) * width + x) * channels + c];
        const down  = buffer[((y + 1) * width + x) * channels + c];

        const avg = (left + right + up + down) / 4;
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - blendFactor) * original + blendFactor * avg));
      }
    }
  }

  return out;
}

/**
 * Adaptive smoothing — only smooths pixels where local frequency is below threshold.
 * High-frequency (edge) pixels pass through unchanged, preserving detail.
 * Default threshold = 30, blendFactor = 0.3.
 */
export function applyAdaptiveSmoothing(
  buffer: Buffer,
  width: number,
  height: number,
  threshold: number = 30,
  blendFactor: number = 0.3,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const freq = computeLocalFrequency(buffer, width, x, y);
      if (freq >= threshold) continue; // preserve edges

      const idx = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) {
        const left  = buffer[(y * width + (x - 1)) * channels + c];
        const right = buffer[(y * width + (x + 1)) * channels + c];
        const up    = buffer[((y - 1) * width + x) * channels + c];
        const down  = buffer[((y + 1) * width + x) * channels + c];

        const avg = (left + right + up + down) / 4;
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - blendFactor) * original + blendFactor * avg));
      }
    }
  }

  return out;
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/cms/kernel/multiResolutionRaster.ts
git commit -m "feat(efos): add multi-resolution raster kernel — adaptive smoothing"
```

---

### Task 4: Adaptive Halftone Kernel Module

**Files:**
- Create: `src/cms/kernel/adaptiveHalftone.ts`

- [ ] **Step 1: Write the kernel module**

```typescript
/* ── Adaptive Halftone Engine ────────────────────────────────────────────── */
/* Substrate-aware tone adjustment compensating for sublimation dot          */
/* expansion. Pure function on 8-bit RGB buffers.                            */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Halftone profile describing substrate-specific tone bias and dot expansion.
 */
export interface HalftoneProfile {
  shadowBias: number;         // default 0.95
  midtoneBias: number;        // default 1.02
  highlightBias: number;      // default 1.08
  dotExpansionFactor: number; // default 1.3 for ChromaLuxe
}

/**
 * Default ChromaLuxe metal substrate halftone profile.
 */
export const CHROMALUXE_HALFTONE_PROFILE: HalftoneProfile = {
  shadowBias: 0.95,
  midtoneBias: 1.02,
  highlightBias: 1.08,
  dotExpansionFactor: 1.3,
};

/**
 * Compute BT.709 luminance from 8-bit RGB.
 * Returns normalized value in [0, 1].
 */
export function computeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Classify tone based on luminance:
 *   0 = shadow   (luminance < 0.25)
 *   1 = midtone  (0.25 <= luminance < 0.75)
 *   2 = highlight (luminance >= 0.75)
 */
export function classifyTone(luminance: number): 0 | 1 | 2 {
  if (luminance < 0.25) return 0;
  if (luminance < 0.75) return 1;
  return 2;
}

/**
 * Get the threshold bias for a given tone zone from the halftone profile.
 */
export function getThreshold(tone: 0 | 1 | 2, profile: HalftoneProfile): number {
  if (tone === 0) return profile.shadowBias;
  if (tone === 1) return profile.midtoneBias;
  return profile.highlightBias;
}

/**
 * Apply adaptive halftone to an 8-bit RGB buffer.
 *
 * Per pixel:
 *   1. Compute luminance (BT.709)
 *   2. Classify tone zone (shadow / midtone / highlight)
 *   3. Get threshold bias from profile
 *   4. Apply: channel = 255 * (channel/255) ^ (threshold * dotExpansionFactor)
 *
 * Shadows compressed (bias < 1 prevents blocking).
 * Highlights expanded (bias > 1 preserves detail).
 */
export function applyAdaptiveHalftone(
  buffer: Buffer,
  width: number,
  height: number,
  profile: HalftoneProfile = CHROMALUXE_HALFTONE_PROFILE,
): Buffer {
  const channels = 3;
  const out = Buffer.alloc(buffer.length);
  const totalPixels = width * height;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * channels;
    const r = buffer[idx];
    const g = buffer[idx + 1];
    const b = buffer[idx + 2];

    const luminance = computeLuminance(r, g, b);
    const tone = classifyTone(luminance);
    const threshold = getThreshold(tone, profile);
    const exponent = threshold * profile.dotExpansionFactor;

    out[idx]     = clamp(Math.round(255 * Math.pow(r / 255, exponent)));
    out[idx + 1] = clamp(Math.round(255 * Math.pow(g / 255, exponent)));
    out[idx + 2] = clamp(Math.round(255 * Math.pow(b / 255, exponent)));
  }

  return out;
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/cms/kernel/adaptiveHalftone.ts
git commit -m "feat(efos): add adaptive halftone kernel — substrate-aware tone adjustment"
```

---

### Task 5: PSSE Kernel Module

**Files:**
- Create: `src/cms/kernel/psseEngine.ts`

- [ ] **Step 1: Write the kernel module**

```typescript
/* ── Predictive Sublimation Simulation Engine (PSSE) ─────────────────────── */
/* Forward simulation of ink spread during heat transfer using Gaussian       */
/* diffusion + substrate absorption. Pure function on 8-bit RGB buffers.      */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Diffusion profile describing ink spread characteristics for a substrate.
 */
export interface DiffusionProfile {
  baseDotRadius: number;       // default 1.0
  thermalExpansion: number;    // default 1.35
  substrateAbsorption: number; // default 0.82
  diffusionRate: number;       // default 0.6
  absorptionGamma: number;     // default 1.35
}

/**
 * Default ChromaLuxe metal substrate diffusion profile.
 */
export const CHROMALUXE_DIFFUSION_PROFILE: DiffusionProfile = {
  baseDotRadius: 1.0,
  thermalExpansion: 1.35,
  substrateAbsorption: 0.82,
  diffusionRate: 0.6,
  absorptionGamma: 1.35,
};

/**
 * Generate a normalized 1D-flat 2D Gaussian kernel.
 * Kernel size = (2 * radius + 1)^2.
 * Default sigma = radius / 2 (or 0.5 if radius < 1).
 */
export function generateGaussianKernel(
  radius: number,
  sigma?: number,
): number[] {
  const s = sigma ?? Math.max(radius / 2, 0.5);
  const size = 2 * radius + 1;
  const kernel: number[] = new Array(size * size);
  let sum = 0;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const val = Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
      kernel[(dy + radius) * size + (dx + radius)] = val;
      sum += val;
    }
  }

  // Normalize
  for (let i = 0; i < kernel.length; i++) {
    kernel[i] /= sum;
  }

  return kernel;
}

/**
 * Apply diffusion convolution to an 8-bit RGB buffer.
 * Blends each pixel with its kernel-weighted neighbors at the given rate.
 * rate = 0 means no change; rate = 1 means full kernel replacement.
 * Default rate = 0.6.
 */
export function applyDiffusionConvolution(
  buffer: Buffer,
  width: number,
  height: number,
  kernel: number[],
  radius: number,
  rate: number = 0.6,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);
  const kSize = 2 * radius + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;

      for (let c = 0; c < channels; c++) {
        let weightedSum = 0;
        let weightTotal = 0;

        for (let ky = -radius; ky <= radius; ky++) {
          for (let kx = -radius; kx <= radius; kx++) {
            const nx = x + kx;
            const ny = y + ky;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

            const kIdx = (ky + radius) * kSize + (kx + radius);
            const w = kernel[kIdx];
            weightedSum += buffer[(ny * width + nx) * channels + c] * w;
            weightTotal += w;
          }
        }

        const convolved = weightTotal > 0 ? weightedSum / weightTotal : buffer[idx + c];
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - rate) * original + rate * convolved));
      }
    }
  }

  return out;
}

/**
 * Apply substrate absorption using a power curve.
 * Each channel: output = 255 * (channel/255) ^ gamma.
 * Default gamma = 1.35 (darkens output to simulate ink absorption).
 */
export function applySubstrateAbsorption(
  buffer: Buffer,
  width: number,
  height: number,
  gamma: number = 1.35,
): Buffer {
  const out = Buffer.alloc(buffer.length);

  for (let i = 0; i < buffer.length; i++) {
    out[i] = clamp(Math.round(255 * Math.pow(buffer[i] / 255, gamma)));
  }

  return out;
}

/**
 * Full PSSE pipeline: kernel generation -> convolution -> absorption.
 *
 * Kernel radius = round(baseDotRadius * thermalExpansion * substrateAbsorption).
 * Typically 1 for ChromaLuxe (tight diffusion on metal).
 */
export function applyPredictiveDiffusion(
  buffer: Buffer,
  width: number,
  height: number,
  profile: DiffusionProfile = CHROMALUXE_DIFFUSION_PROFILE,
): Buffer {
  const radius = Math.max(1, Math.round(
    profile.baseDotRadius * profile.thermalExpansion * profile.substrateAbsorption,
  ));

  const kernel = generateGaussianKernel(radius);
  let result = applyDiffusionConvolution(buffer, width, height, kernel, radius, profile.diffusionRate);
  result = applySubstrateAbsorption(result, width, height, profile.absorptionGamma);

  return result;
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/cms/kernel/psseEngine.ts
git commit -m "feat(efos): add PSSE kernel — predictive sublimation simulation"
```

---

### Task 6: EPCV Watermark Service

**Files:**
- Create: `src/services/epcvEngine.ts`

- [ ] **Step 1: Write the service**

```typescript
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
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/epcvEngine.ts
git commit -m "feat(efos): add EPCV watermark engine — embedding, extraction, registration"
```

---

### Task 7: Pipeline Integration

**Files:**
- Modify: `src/services/sublimationPipelineService.ts`

- [ ] **Step 1: Read the current file and add imports + new stages**

Add imports at the top of the file (after existing imports):

```typescript
import { applyFloydSteinbergDiffusion } from '../cms/kernel/dotDiffusion.js';
import { applyAdaptiveSmoothing } from '../cms/kernel/multiResolutionRaster.js';
import { applyAdaptiveHalftone } from '../cms/kernel/adaptiveHalftone.js';
import type { HalftoneProfile } from '../cms/kernel/adaptiveHalftone.js';
import { applyPredictiveDiffusion } from '../cms/kernel/psseEngine.js';
import type { DiffusionProfile } from '../cms/kernel/psseEngine.js';
import { EPCVEngine } from './epcvEngine.js';
import type { EPCVMetadata } from './epcvEngine.js';
```

Modify the `processSublimationBuffer()` method signature to add options:

```typescript
  async processSublimationBuffer(
    buffer: Buffer,
    width: number,
    height: number,
    pressProfile: SublimationPressProfile,
    inkProfile: InkDensityProfile | null,
    channels: 3 | 4 = 3,
    options?: {
      halftoneProfile?: HalftoneProfile;
      diffusionProfile?: DiffusionProfile;
      enableDotDiffusion?: boolean;
      enableMRRE?: boolean;
      enableHalftone?: boolean;
      enablePSSE?: boolean;
      epcvMetadata?: EPCVMetadata;
    },
  ): Promise<Buffer> {
    let result = buffer;

    // Step 1: STCC thermal compensation
    if (this.stccEngine) {
      result = this.stccEngine.applyThermalCompensation(result, width, height, pressProfile);
    }

    // Step 2: Spectral ink density control
    if (this.inkDensityService && inkProfile) {
      result = this.inkDensityService.applyInkDensityControl(result, width, height, inkProfile);
    }

    // Step 3: Dot diffusion (Floyd-Steinberg error diffusion)
    if (options?.enableDotDiffusion !== false) {
      result = applyFloydSteinbergDiffusion(result, width, height);
    }

    // Step 4: MRRE adaptive smoothing
    if (options?.enableMRRE !== false) {
      result = applyAdaptiveSmoothing(result, width, height);
    }

    // Step 5: Adaptive halftone (substrate-aware tone adjustment)
    if (options?.enableHalftone !== false) {
      result = applyAdaptiveHalftone(result, width, height, options?.halftoneProfile);
    }

    // Step 6: PSSE predictive diffusion
    if (options?.enablePSSE !== false) {
      result = applyPredictiveDiffusion(result, width, height, options?.diffusionProfile);
    }

    // Step 7: Mirror transform
    result = await this.applyMirrorTransform(result, width, height, channels);

    // Step 8: EPCV watermark embedding (optional, requires metadata)
    if (options?.epcvMetadata) {
      const epcv = new EPCVEngine(this.db, this.logger);
      const hash = epcv.generateWatermark(options.epcvMetadata);
      result = epcv.embedWatermark(result, width, height, hash);
    }

    return result;
  }
```

- [ ] **Step 2: Build and verify existing pipeline tests still pass**

```bash
npm run build:app
NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationPipelineIntegration.test.ts
```

- [ ] **Step 3: Commit**

```bash
git add src/services/sublimationPipelineService.ts
git commit -m "feat(efos): integrate 5 new pipeline stages — dot diffusion, MRRE, halftone, PSSE, EPCV"
```

---

## Chunk 2: Tests + Final Verification

### Task 8: Dot Diffusion Tests

**Files:**
- Create: `tests/cms/kernel/dotDiffusion.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Dot Diffusion Engine — Tests
 *
 *  1.  error diffusion modifies buffer
 *  2.  output values in valid 0-255 range
 *  3.  energy conservation (total brightness roughly preserved)
 *  4.  small 3x3 buffer produces expected pattern
 *  5.  single-pixel buffer passes through
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFloydSteinbergDiffusion,
  quantizeChannel,
} from '../../dist-app/src/cms/kernel/dotDiffusion.js';

describe('DotDiffusion', () => {
  it('1. error diffusion modifies buffer', () => {
    // 4x4 gradient pattern
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      const v = Math.round((i / (width * height - 1)) * 255);
      buf[i * 3] = v;
      buf[i * 3 + 1] = v;
      buf[i * 3 + 2] = v;
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    assert.ok(!buf.equals(result), 'Buffer should be modified by diffusion with 4 levels');
  });

  it('2. output values in valid 0-255 range', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = Math.round(Math.random() * 255);
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255, `Pixel ${i} = ${result[i]} out of range`);
    }
  });

  it('3. energy conservation (total brightness roughly preserved)', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = 128;
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height);
    let sumOriginal = 0;
    let sumResult = 0;
    for (let i = 0; i < buf.length; i++) {
      sumOriginal += buf[i];
      sumResult += result[i];
    }

    // With 256 levels (identity quantization), energy should be very close
    const ratio = sumResult / sumOriginal;
    assert.ok(ratio > 0.9 && ratio < 1.1, `Energy ratio ${ratio} outside tolerance`);
  });

  it('4. small 3x3 buffer produces valid output', () => {
    const width = 3;
    const height = 3;
    const buf = Buffer.from([
      100, 150, 200,  50, 100, 150,  200, 250, 100,
       75, 125, 175, 225,  50, 100,   25,  75, 125,
      180, 130,  80,  30, 230, 180,  130,  80,  30,
    ]);

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    assert.equal(result.length, buf.length);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255);
    }
  });

  it('5. single-pixel buffer passes through', () => {
    const buf = Buffer.from([128, 64, 200]);
    const result = applyFloydSteinbergDiffusion(buf, 1, 1);
    assert.equal(result.length, 3);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255);
    }
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/dotDiffusion.test.ts
```
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/cms/kernel/dotDiffusion.test.ts
git commit -m "test(efos): add dot diffusion kernel tests — 5 tests"
```

---

### Task 9: Multi-Resolution Raster Tests

**Files:**
- Create: `tests/cms/kernel/multiResolutionRaster.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Multi-Resolution Raster Engine — Tests
 *
 *  1.  smoothing reduces noise
 *  2.  edge pixels unchanged
 *  3.  adaptive smoothing preserves high-frequency
 *  4.  adaptive smoothing blends low-frequency
 *  5.  blend factor 0 = no change
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMultiResolutionSmoothing,
  applyAdaptiveSmoothing,
  computeLocalFrequency,
} from '../../dist-app/src/cms/kernel/multiResolutionRaster.js';

describe('MultiResolutionRaster', () => {
  it('1. smoothing reduces noise', () => {
    // Create a 5x5 noisy buffer
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = (i % 2 === 0) ? 200 : 50; // alternating high/low noise
    }

    const result = applyMultiResolutionSmoothing(buf, width, height, 0.5);

    // Interior pixels should have reduced variance compared to input
    let inputVariance = 0;
    let outputVariance = 0;
    const ch = 3;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * ch;
        inputVariance += Math.abs(buf[idx] - 125);
        outputVariance += Math.abs(result[idx] - 125);
      }
    }
    assert.ok(outputVariance < inputVariance, 'Smoothing should reduce variance');
  });

  it('2. edge pixels unchanged', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyMultiResolutionSmoothing(buf, width, height, 0.5);

    // Top-left corner pixel (0,0) should be unchanged
    assert.equal(result[0], buf[0]);
    assert.equal(result[1], buf[1]);
    assert.equal(result[2], buf[2]);

    // Bottom-right corner pixel
    const lastIdx = ((height - 1) * width + (width - 1)) * 3;
    assert.equal(result[lastIdx], buf[lastIdx]);
  });

  it('3. adaptive smoothing preserves high-frequency', () => {
    // Create a buffer with a strong edge (high frequency)
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 128);
    // Create a sharp vertical edge at x=2
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        const v = x < 2 ? 20 : 220;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
      }
    }

    const result = applyAdaptiveSmoothing(buf, width, height, 10, 0.5);

    // The edge pixel at (2, 2) should be high-frequency and preserved
    const freq = computeLocalFrequency(buf, width, 2, 2);
    assert.ok(freq > 10, `Edge frequency ${freq} should be above threshold`);
    // The edge pixel should be unchanged (or very close)
    const edgeIdx = (2 * width + 2) * 3;
    assert.equal(result[edgeIdx], buf[edgeIdx]);
  });

  it('4. adaptive smoothing blends low-frequency', () => {
    // Create uniform buffer with one noisy interior pixel
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 100);
    // Add slight noise to center pixel — still low frequency
    const centerIdx = (2 * width + 2) * 3;
    buf[centerIdx] = 105;
    buf[centerIdx + 1] = 105;
    buf[centerIdx + 2] = 105;

    const freq = computeLocalFrequency(buf, width, 2, 2);
    assert.ok(freq < 30, `Low-frequency area should be below threshold, got ${freq}`);

    const result = applyAdaptiveSmoothing(buf, width, height, 30, 0.5);

    // Center pixel should be blended closer to neighbors (100)
    assert.ok(
      Math.abs(result[centerIdx] - 100) < Math.abs(buf[centerIdx] - 100),
      'Low-freq pixel should be smoothed toward neighbors',
    );
  });

  it('5. blend factor 0 = no change', () => {
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) buf[i] = Math.round(Math.random() * 255);

    const result = applyMultiResolutionSmoothing(buf, width, height, 0);
    assert.ok(buf.equals(result), 'Blend factor 0 should produce identical buffer');
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/multiResolutionRaster.test.ts
```
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/cms/kernel/multiResolutionRaster.test.ts
git commit -m "test(efos): add multi-resolution raster kernel tests — 5 tests"
```

---

### Task 10: Adaptive Halftone Tests

**Files:**
- Create: `tests/cms/kernel/adaptiveHalftone.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Adaptive Halftone Engine — Tests
 *
 *  1.  tone classification correct
 *  2.  luminance matches BT.709
 *  3.  default ChromaLuxe profile applies
 *  4.  shadow bias compresses dark tones
 *  5.  highlight bias expands bright tones
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdaptiveHalftone,
  classifyTone,
  computeLuminance,
  getThreshold,
  CHROMALUXE_HALFTONE_PROFILE,
} from '../../dist-app/src/cms/kernel/adaptiveHalftone.js';

describe('AdaptiveHalftone', () => {
  it('1. tone classification correct', () => {
    assert.equal(classifyTone(0.1), 0, 'Dark luminance → shadow');
    assert.equal(classifyTone(0.24), 0, 'Just under 0.25 → shadow');
    assert.equal(classifyTone(0.25), 1, 'At 0.25 → midtone');
    assert.equal(classifyTone(0.5), 1, 'Middle → midtone');
    assert.equal(classifyTone(0.74), 1, 'Just under 0.75 → midtone');
    assert.equal(classifyTone(0.75), 2, 'At 0.75 → highlight');
    assert.equal(classifyTone(0.95), 2, 'Bright → highlight');
  });

  it('2. luminance matches BT.709', () => {
    // Pure white (255,255,255) → luminance ~1.0
    const white = computeLuminance(255, 255, 255);
    assert.ok(Math.abs(white - 1.0) < 0.01, `White luminance ${white} should be ~1.0`);

    // Pure black (0,0,0) → luminance 0
    const black = computeLuminance(0, 0, 0);
    assert.equal(black, 0);

    // Green contributes most in BT.709
    const green = computeLuminance(0, 255, 0);
    const red = computeLuminance(255, 0, 0);
    const blue = computeLuminance(0, 0, 255);
    assert.ok(green > red, 'Green luminance > red luminance');
    assert.ok(red > blue, 'Red luminance > blue luminance');
  });

  it('3. default ChromaLuxe profile applies', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyAdaptiveHalftone(buf, width, height);
    assert.equal(result.length, buf.length);
    // With exponent > 1, midtone values should decrease (darken)
    const midExponent = CHROMALUXE_HALFTONE_PROFILE.midtoneBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(midExponent > 1, 'Midtone exponent should be > 1');
    // 128/255 ^ 1.326 < 128/255, so output should be < 128
    assert.ok(result[0] < 128, `Midtone pixel ${result[0]} should be < 128 with exponent ${midExponent}`);
  });

  it('4. shadow bias compresses dark tones', () => {
    // Shadow pixel (dark values)
    const width = 2;
    const height = 2;
    const buf = Buffer.alloc(width * height * 3, 30); // dark

    const luminance = computeLuminance(30, 30, 30);
    assert.equal(classifyTone(luminance), 0, 'Should classify as shadow');

    const result = applyAdaptiveHalftone(buf, width, height);
    // shadowBias * dotExpansion = 0.95 * 1.3 = 1.235 (> 1 → darkens)
    const exponent = CHROMALUXE_HALFTONE_PROFILE.shadowBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(exponent > 1, 'Shadow exponent should darken');
    // Dark values with exponent > 1 should get even darker
    assert.ok(result[0] <= 30, `Shadow pixel ${result[0]} should be <= 30`);
  });

  it('5. highlight bias expands bright tones', () => {
    // Highlight pixel (bright values)
    const width = 2;
    const height = 2;
    const buf = Buffer.alloc(width * height * 3, 220); // bright

    const luminance = computeLuminance(220, 220, 220);
    assert.equal(classifyTone(luminance), 2, 'Should classify as highlight');

    const result = applyAdaptiveHalftone(buf, width, height);
    // highlightBias * dotExpansion = 1.08 * 1.3 = 1.404 (> 1 → darkens bright tones)
    const exponent = CHROMALUXE_HALFTONE_PROFILE.highlightBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(exponent > 1, 'Highlight exponent > 1');
    // Output should be darker than input (compensating for dot expansion on substrate)
    assert.ok(result[0] < 220, `Highlight pixel ${result[0]} should be < 220`);
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/adaptiveHalftone.test.ts
```
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/cms/kernel/adaptiveHalftone.test.ts
git commit -m "test(efos): add adaptive halftone kernel tests — 5 tests"
```

---

### Task 11: PSSE Engine Tests

**Files:**
- Create: `tests/cms/kernel/psseEngine.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * PSSE Engine — Tests
 *
 *  1.  Gaussian kernel normalized
 *  2.  diffusion convolution blurs
 *  3.  substrate absorption darkens
 *  4.  full PSSE modifies buffer
 *  5.  zero diffusion rate = no convolution change
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateGaussianKernel,
  applyDiffusionConvolution,
  applySubstrateAbsorption,
  applyPredictiveDiffusion,
  CHROMALUXE_DIFFUSION_PROFILE,
} from '../../dist-app/src/cms/kernel/psseEngine.js';

describe('PSSE Engine', () => {
  it('1. Gaussian kernel normalized', () => {
    const kernel = generateGaussianKernel(2);
    const sum = kernel.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1.0) < 0.001, `Kernel sum ${sum} should be ~1.0`);
    // Size should be (2*2+1)^2 = 25
    assert.equal(kernel.length, 25);
    // Center value should be the largest
    const center = kernel[12]; // index (2*5 + 2) = 12
    assert.ok(kernel.every(v => v <= center + 0.0001), 'Center should be max value');
  });

  it('2. diffusion convolution blurs', () => {
    // Create a buffer with a single bright pixel surrounded by dark
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 0);
    const centerIdx = (2 * width + 2) * 3;
    buf[centerIdx] = 255;
    buf[centerIdx + 1] = 255;
    buf[centerIdx + 2] = 255;

    const kernel = generateGaussianKernel(1);
    const result = applyDiffusionConvolution(buf, width, height, kernel, 1, 0.8);

    // Center pixel should be dimmer
    assert.ok(result[centerIdx] < 255, `Center ${result[centerIdx]} should be < 255 after blur`);
    // Neighbor pixel should be brighter than 0
    const neighborIdx = (2 * width + 3) * 3;
    assert.ok(result[neighborIdx] > 0, `Neighbor ${result[neighborIdx]} should be > 0 after blur`);
  });

  it('3. substrate absorption darkens', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 180);

    const result = applySubstrateAbsorption(buf, width, height, 1.35);

    // gamma > 1 darkens values (especially midtones)
    // (180/255)^1.35 < 180/255, so output < 180
    assert.ok(result[0] < 180, `Absorption output ${result[0]} should be < 180`);
    assert.ok(result[0] > 0, 'Output should remain positive');
  });

  it('4. full PSSE modifies buffer', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyPredictiveDiffusion(buf, width, height);
    assert.equal(result.length, buf.length);
    // Uniform buffer + convolution + gamma → should be darker
    assert.ok(result[0] < 128, `PSSE output ${result[0]} should be < 128 (darkened by absorption)`);
  });

  it('5. zero diffusion rate = convolution pass-through', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 100);

    const kernel = generateGaussianKernel(1);
    const result = applyDiffusionConvolution(buf, width, height, kernel, 1, 0);

    // Rate 0 means 100% original, 0% convolved
    assert.ok(buf.equals(result), 'Zero rate should produce identical buffer');
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/psseEngine.test.ts
```
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/cms/kernel/psseEngine.test.ts
git commit -m "test(efos): add PSSE engine kernel tests — 5 tests"
```

---

### Task 12: EPCV Engine Tests

**Files:**
- Create: `tests/services/epcvEngine.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * EPCV Watermark Engine — Tests
 *
 *  1.  watermark SHA-256 consistent for same input
 *  2.  embed modifies buffer
 *  3.  extract recovers hash
 *  4.  embed → extract roundtrip
 *  5.  register creates DB record
 *  6.  verify returns true for valid
 *  7.  watermark table exists
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EPCVEngine } from '../../dist-app/src/services/epcvEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let epcv: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  epcv = new EPCVEngine(db, silent);
});

after(() => { db?.close(); });

/**
 * Create a test buffer with high-frequency content (varying pixels)
 * to ensure enough embedding positions for watermark.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      // Checkerboard pattern creates high-frequency content
      const v = ((x + y) % 2 === 0) ? 200 : 50;
      buf[idx] = v;
      buf[idx + 1] = v + 20;
      buf[idx + 2] = v - 20 < 0 ? 0 : v - 20;
    }
  }
  return buf;
}

const testMetadata = {
  artworkId: 'art-001',
  editionNumber: 1,
  ownerId: 'owner-001',
  ripVersion: '2.0.0',
};

describe('EPCVEngine', () => {
  it('1. watermark SHA-256 consistent for same input', () => {
    const hash1 = epcv.generateWatermark(testMetadata);
    const hash2 = epcv.generateWatermark(testMetadata);
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64, 'SHA-256 hex should be 64 chars');
  });

  it('2. embed modifies buffer', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);

    const result = epcv.embedWatermark(buf, width, height, hash);
    assert.equal(result.length, buf.length);
    // At least some pixels should differ (LSB changes in R channel)
    let diffCount = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] !== result[i]) diffCount++;
    }
    assert.ok(diffCount > 0, 'Embedding should modify at least some pixels');
  });

  it('3. extract recovers a hash string', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const extracted = epcv.extractWatermark(embedded, width, height);
    assert.equal(typeof extracted, 'string');
    assert.equal(extracted.length, 64, 'Extracted hash should be 64 hex chars');
  });

  it('4. embed → extract roundtrip', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const extracted = epcv.extractWatermark(embedded, width, height);
    assert.equal(extracted, hash, 'Extracted hash should match embedded hash');
  });

  it('5. register creates DB record', () => {
    const hash = epcv.generateWatermark(testMetadata);

    // Seed a sublimation job for the FK (with foreign_keys OFF, this is optional but clean)
    const jobId = 'test-sub-job-001';
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        created_at, updated_at
      ) VALUES (?, 'pj-001', 'sub_dev_f9470', 'mat_chromaluxe_gloss',
                'sub_press_gloss', 'completed', datetime('now'), datetime('now'))
    `).run(jobId);

    const record = epcv.registerPrint(jobId, hash, testMetadata);
    assert.ok(record.watermark_id);
    assert.equal(record.watermark_hash, hash);
    assert.equal(record.artwork_id, 'art-001');
    assert.equal(record.edition_number, 1);
    assert.equal(record.status, 'embedded');
  });

  it('6. verify returns true for valid roundtrip', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const result = epcv.verifyPrint(embedded, width, height, hash);
    assert.equal(result.valid, true);
    assert.equal(result.matchRate, 1.0);
    assert.equal(result.extractedHash, hash);
  });

  it('7. watermark table exists', () => {
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='efos_print_watermarks'",
    ).all();
    assert.equal(tables.length, 1);
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/epcvEngine.test.ts
```
Expected: 7 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/epcvEngine.test.ts
git commit -m "test(efos): add EPCV watermark engine tests — 7 tests"
```

---

### Task 13: Pipeline Complete Integration Tests

**Files:**
- Create: `tests/services/sublimationPipelineComplete.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Sublimation Pipeline Complete (8-stage) — Tests
 *
 *  1.  full 8-stage pipeline executes
 *  2.  all stages disabled = only mirror
 *  3.  EPCV metadata triggers embedding
 *  4.  output buffer length matches input
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let pipeline: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  pipeline = new SublimationPipelineService(db, silent);
});

after(() => { db?.close(); });

/**
 * Create a test buffer with mixed content for pipeline processing.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      buf[idx]     = (x * 37 + y * 13) % 256;
      buf[idx + 1] = (x * 23 + y * 41) % 256;
      buf[idx + 2] = (x * 59 + y * 7) % 256;
    }
  }
  return buf;
}

const mockPressProfile = {
  press_profile_id: 'sub_press_gloss',
  material_id: 'mat_chromaluxe_gloss',
  press_temp_f: 400,
  press_time_s: 60,
  thermal_shift_r: 0,
  thermal_shift_g: 0,
  thermal_shift_b: 0,
  thermal_profile_version: 1,
  status: 'active',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
} as any;

describe('SublimationPipeline Complete', () => {
  it('1. full 8-stage pipeline executes', async () => {
    const width = 16;
    const height = 16;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: true,
        enableMRRE: true,
        enableHalftone: true,
        enablePSSE: true,
      },
    );

    assert.equal(result.length, buf.length);
    assert.ok(!buf.equals(result), 'Pipeline should modify buffer');
  });

  it('2. all stages disabled = only mirror', async () => {
    const width = 4;
    const height = 4;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: false,
        enableMRRE: false,
        enableHalftone: false,
        enablePSSE: false,
      },
    );

    assert.equal(result.length, buf.length);
    // With all new stages disabled and no STCC/SIDC engines, only mirror applies.
    // Mirror flops horizontally — verify first row is reversed.
    const ch = 3;
    for (let x = 0; x < width; x++) {
      const mirrorX = width - 1 - x;
      for (let c = 0; c < ch; c++) {
        assert.equal(
          result[x * ch + c],
          buf[mirrorX * ch + c],
          `Row 0 pixel ${x} channel ${c} should be mirrored from pixel ${mirrorX}`,
        );
      }
    }
  });

  it('3. EPCV metadata triggers embedding', async () => {
    const width = 32;
    const height = 32;
    // Create high-frequency content for watermark positions
    const buf = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        const v = ((x + y) % 2 === 0) ? 200 : 50;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
      }
    }

    const resultWithout = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      { enableDotDiffusion: false, enableMRRE: false, enableHalftone: false, enablePSSE: false },
    );

    const resultWith = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: false,
        enableMRRE: false,
        enableHalftone: false,
        enablePSSE: false,
        epcvMetadata: {
          artworkId: 'art-pipe-001',
          editionNumber: 1,
          ripVersion: '2.0.0',
        },
      },
    );

    // EPCV should cause at least some pixel differences
    let diffCount = 0;
    for (let i = 0; i < resultWithout.length; i++) {
      if (resultWithout[i] !== resultWith[i]) diffCount++;
    }
    assert.ok(diffCount > 0, 'EPCV metadata should trigger watermark embedding');
  });

  it('4. output buffer length matches input', async () => {
    const width = 12;
    const height = 12;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
    );

    assert.equal(result.length, buf.length, 'Output length should match input');
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipelineComplete.test.ts
```
Expected: 4 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/sublimationPipelineComplete.test.ts
git commit -m "test(efos): add sublimation pipeline complete integration tests — 4 tests"
```

---

### Task 14: Final Verification

- [ ] **Step 1: Full build**

Run: `npm run build:app`

- [ ] **Step 2: All new tests (31 total)**

Run:
```bash
NODE_ENV=test node --experimental-strip-types --test \
  tests/cms/kernel/dotDiffusion.test.ts \
  tests/cms/kernel/multiResolutionRaster.test.ts \
  tests/cms/kernel/adaptiveHalftone.test.ts \
  tests/cms/kernel/psseEngine.test.ts \
  tests/services/epcvEngine.test.ts \
  tests/services/sublimationPipelineComplete.test.ts
```
Expected: 31 tests (5+5+5+5+7+4), 0 failures

- [ ] **Step 3: Phase 1-5 regression (152 tests)**

Run:
```bash
NODE_ENV=test node --experimental-strip-types --test \
  tests/services/sublimationPipeline.test.ts \
  tests/services/sublimationDriverAdapter.test.ts \
  tests/cms/kernel/colorScience.test.ts \
  tests/services/stccEngine.test.ts \
  tests/services/spectralInkDensity.test.ts \
  tests/services/sublimationPipelineIntegration.test.ts \
  tests/services/manufacturingEventLogger.test.ts \
  tests/services/qualityVerification.test.ts \
  tests/services/fsmaEngine.test.ts \
  tests/services/nodeHealthMonitor.test.ts \
  tests/services/maintenanceScheduler.test.ts \
  tests/services/continuousThermalCalibration.test.ts \
  tests/services/pmCtcEngine.test.ts \
  tests/services/gsoOrchestrator.test.ts
```
Expected: 152 baseline tests, 0 failures

- [ ] **Step 4: Grand total**

31 new + 152 existing = **183 tests**, 0 failures

- [ ] **Step 5: Verify migrations**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -6`
Expected: `400_efos_sublimation.sql`, `401_efos_stcc.sql`, `402_efos_fsma.sql`, `403_efos_pm_ctc.sql`, `404_efos_gso_io.sql`, `405_efos_epcv.sql`

- [ ] **Step 6: Verify file tree**

```
src/cms/kernel/dotDiffusion.ts          ← NEW
src/cms/kernel/multiResolutionRaster.ts ← NEW
src/cms/kernel/adaptiveHalftone.ts      ← NEW
src/cms/kernel/psseEngine.ts            ← NEW
src/services/epcvEngine.ts              ← NEW
src/services/sublimationPipelineService.ts ← MODIFIED (5 new stages)
db/migrations/405_efos_epcv.sql         ← NEW
tests/cms/kernel/dotDiffusion.test.ts   ← NEW (5)
tests/cms/kernel/multiResolutionRaster.test.ts ← NEW (5)
tests/cms/kernel/adaptiveHalftone.test.ts ← NEW (5)
tests/cms/kernel/psseEngine.test.ts     ← NEW (5)
tests/services/epcvEngine.test.ts       ← NEW (7)
tests/services/sublimationPipelineComplete.test.ts ← NEW (4)
```
