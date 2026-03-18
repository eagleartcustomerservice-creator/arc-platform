# EFOS Remaining Pipeline Stages — Dot Diffusion, MRRE, Halftone, PSSE, EPCV Design

**Date:** 2026-03-14
**Scope:** Backend only
**Depends on:** Phases 1-5 (migrations 400-404, 152 tests)

## Objective

Complete the 13-stage EFOS sublimation pipeline by adding the 5 missing raster processing stages: Floyd-Steinberg dot diffusion, multi-resolution adaptive smoothing, substrate-aware adaptive halftone, predictive sublimation simulation (ink spread), and cryptographic watermark embedding (EPCV).

## Context

Phases 1-5 built the sublimation device layer, STCC thermal compensation, SIDC ink density control, FSMA manufacturing automation, PM-CTC predictive maintenance, and GSO-IO global orchestration. The pipeline currently runs 3 stages in `processSublimationBuffer()`: STCC → SIDC → mirror. This build completes the full 8-stage pipeline.

### Architecture Decision

The 4 pure raster processors (dot diffusion, MRRE, halftone, PSSE) are **kernel modules** in `src/cms/kernel/` — pure functions operating on pixel buffers with no DB or state, matching `colorScience.ts`. EPCV is a **service** because it needs DB for watermark metadata and ARC registration.

### Full Pipeline Order After This Build

```
1. STCC thermal compensation (existing)
2. SIDC ink density control (existing)
3. Dot diffusion — Floyd-Steinberg error diffusion (NEW)
4. MRRE — adaptive multi-resolution smoothing (NEW)
5. Adaptive halftone — substrate-aware tone adjustment (NEW)
6. PSSE — predictive ink spread simulation (NEW)
7. Mirror transform (existing)
8. EPCV watermark embedding (NEW — optional, requires metadata)
```

## Module 1 — Dot Diffusion Engine

**New file: `src/cms/kernel/dotDiffusion.ts`**

Floyd-Steinberg error diffusion for sublimation density quantization.

### Functions

| Function | Signature | Purpose |
|----------|-----------|---------|
| `applyFloydSteinbergDiffusion` | `(buffer, width, height) → Buffer` | Full-image error diffusion with standard 7/16, 3/16, 5/16, 1/16 weights |
| `quantizeChannel` | `(value, levels?) → number` | Quantize to N discrete levels (default 256) |

### Algorithm

For each pixel left-to-right, top-to-bottom:
1. Read current RGB values
2. Quantize each channel to nearest level
3. Compute error = original - quantized
4. Distribute error to 4 neighbors: right (7/16), bottom-left (3/16), bottom (5/16), bottom-right (1/16)
5. Clamp all values to [0, 255]

Processes in-place on a working copy, returns new buffer.

## Module 2 — Multi-Resolution Raster Engine

**New file: `src/cms/kernel/multiResolutionRaster.ts`**

Smooths low-frequency areas to reduce banding while preserving edges.

### Functions

| Function | Signature | Purpose |
|----------|-----------|---------|
| `applyAdaptiveSmoothing` | `(buffer, width, height, threshold?, blendFactor?) → Buffer` | Only smooths pixels with local frequency below threshold. Default threshold 30, blend 0.3. |
| `applyMultiResolutionSmoothing` | `(buffer, width, height, blendFactor?) → Buffer` | Unconditional 4-neighbor smoothing. Default blend 0.3 (70% original, 30% averaged). |
| `computeLocalFrequency` | `(buffer, width, x, y) → number` | Laplacian edge detection: `|4*center - left - right - up - down|` |

### Key Design

`applyAdaptiveSmoothing` is the production function — checks local frequency per pixel, only blends where frequency is below threshold. Edge pixels (border) pass through unchanged.

## Module 3 — Adaptive Halftone Engine

**New file: `src/cms/kernel/adaptiveHalftone.ts`**

Substrate-aware tone adjustment compensating for sublimation dot expansion.

### Functions

| Function | Signature | Purpose |
|----------|-----------|---------|
| `applyAdaptiveHalftone` | `(buffer, width, height, profile?) → Buffer` | Tone classification + substrate-adjusted power-curve thresholding |
| `classifyTone` | `(luminance) → 0\|1\|2` | Shadow (< 0.25), midtone (< 0.75), highlight |
| `computeLuminance` | `(r, g, b) → number` | BT.709: `0.2126*r + 0.7152*g + 0.0722*b` |
| `getThreshold` | `(tone, profile) → number` | Returns shadowBias, midtoneBias, or highlightBias |

### HalftoneProfile Type

```typescript
interface HalftoneProfile {
  shadowBias: number;         // default 0.95
  midtoneBias: number;        // default 1.02
  highlightBias: number;      // default 1.08
  dotExpansionFactor: number; // default 1.3 for ChromaLuxe
}
```

Default ChromaLuxe profile exported as `CHROMALUXE_HALFTONE_PROFILE`.

### Algorithm

Per pixel: compute luminance → classify tone → get threshold → apply `channel = channel^(threshold * dotExpansionFactor)`. Shadows compressed (bias < 1 prevents blocking), highlights expanded (bias > 1 preserves detail).

## Module 4 — Predictive Sublimation Simulation Engine

**New file: `src/cms/kernel/psseEngine.ts`**

Forward simulation of ink spread during heat transfer using Gaussian diffusion + substrate absorption.

### Functions

| Function | Signature | Purpose |
|----------|-----------|---------|
| `applyPredictiveDiffusion` | `(buffer, width, height, profile?) → Buffer` | Full PSSE: kernel generation → convolution → absorption |
| `generateGaussianKernel` | `(radius, sigma?) → number[]` | Normalized 1D-flat 2D Gaussian. Default sigma = radius/2. |
| `applyDiffusionConvolution` | `(buffer, width, height, kernel, radius, rate?) → Buffer` | Weighted neighbor blend at `rate` strength (default 0.6). |
| `applySubstrateAbsorption` | `(buffer, width, height, gamma?) → Buffer` | Power curve: `channel^gamma`. Default 1.35. |

### DiffusionProfile Type

```typescript
interface DiffusionProfile {
  baseDotRadius: number;       // default 1.0
  thermalExpansion: number;    // default 1.35
  substrateAbsorption: number; // default 0.82
  diffusionRate: number;       // default 0.6
  absorptionGamma: number;     // default 1.35
}
```

Default ChromaLuxe profile exported as `CHROMALUXE_DIFFUSION_PROFILE`.

### Kernel Radius Computation

`radius = Math.round(baseDotRadius * thermalExpansion * substrateAbsorption)` — typically 1 for ChromaLuxe (tight diffusion on metal).

## Module 5 — EPCV Watermark Engine

**New file: `src/services/epcvEngine.ts`**

Cryptographic watermark embedding + ARC registration. Requires DB access.

### Methods

| Method | Purpose |
|--------|---------|
| `generateWatermark(metadata)` | SHA-256 hash of artwork metadata fields |
| `embedWatermark(buffer, width, height, watermark)` | LSB modulation in high-frequency zones |
| `extractWatermark(buffer, width, height)` | Reverse LSB extraction from high-frequency zones |
| `registerPrint(sublimationJobId, watermarkHash, metadata)` | Store watermark record in DB |
| `verifyPrint(buffer, width, height, expectedHash?)` | Extract → compare → return verification result |

### Embedding Algorithm

1. Compute local frequency per pixel (Laplacian)
2. Collect positions where frequency > threshold (high-detail zones)
3. For each bit of the 256-bit SHA-256 hash, modify LSB of R channel at the next high-frequency position
4. Imperceptible: only 1 bit change per pixel, only in already-noisy regions

### Verification

1. Extract LSB bits from same high-frequency positions
2. Reconstruct 256-bit hash
3. Compare to expected or lookup `efos_print_watermarks.watermark_hash`

## Data Model

### New Table (migration `405_efos_epcv.sql`)

#### `efos_print_watermarks`

| Column | Type | Notes |
|--------|------|-------|
| `watermark_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `sublimation_job_id` | TEXT NOT NULL | FK → `efos_sublimation_jobs(sublimation_job_id)` |
| `watermark_hash` | TEXT NOT NULL | SHA-256 of metadata |
| `artwork_id` | TEXT NOT NULL | |
| `edition_number` | INTEGER NOT NULL | |
| `owner_id` | TEXT | |
| `rip_version` | TEXT NOT NULL | |
| `embedded_at` | TEXT NOT NULL | |
| `verified_at` | TEXT | Last verification |
| `verification_count` | INTEGER DEFAULT 0 | |
| `status` | TEXT NOT NULL DEFAULT 'embedded' CHECK IN `('embedded','verified','tampered','revoked')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_watermarks_job(sublimation_job_id)`, `idx_efos_watermarks_hash(watermark_hash)`, `idx_efos_watermarks_artwork(artwork_id)`

## Pipeline Integration

**Modified file: `src/services/sublimationPipelineService.ts`**

`processSublimationBuffer()` gains 5 new stages with enable flags:

```typescript
processSublimationBuffer(buffer, width, height, pressProfile, inkProfile, options?: {
  halftoneProfile?: HalftoneProfile,
  diffusionProfile?: DiffusionProfile,
  enableDotDiffusion?: boolean,    // default true
  enableMRRE?: boolean,            // default true
  enableHalftone?: boolean,        // default true
  enablePSSE?: boolean,            // default true
  epcvMetadata?: { artworkId, editionNumber, ownerId?, ripVersion },
})
```

Full order:
1. STCC thermal compensation (existing)
2. SIDC ink density control (existing)
3. Dot diffusion (NEW — if enableDotDiffusion)
4. MRRE adaptive smoothing (NEW — if enableMRRE)
5. Adaptive halftone (NEW — if enableHalftone)
6. PSSE predictive diffusion (NEW — if enablePSSE)
7. Mirror transform (existing)
8. EPCV watermark (NEW — if epcvMetadata provided)

## Testing Strategy

**`tests/cms/kernel/dotDiffusion.test.ts`** (~5 tests):
1. Error diffusion modifies buffer
2. Output values in valid 0-255 range
3. Energy conservation (total brightness roughly preserved)
4. Small 3×3 buffer produces expected pattern
5. Single-pixel buffer passes through

**`tests/cms/kernel/multiResolutionRaster.test.ts`** (~5 tests):
1. Smoothing reduces noise
2. Edge pixels unchanged
3. Adaptive smoothing preserves high-frequency
4. Adaptive smoothing blends low-frequency
5. Blend factor 0 = no change

**`tests/cms/kernel/adaptiveHalftone.test.ts`** (~5 tests):
1. Tone classification correct
2. Luminance matches BT.709
3. Default ChromaLuxe profile applies
4. Shadow bias compresses dark tones
5. Highlight bias expands bright tones

**`tests/cms/kernel/psseEngine.test.ts`** (~5 tests):
1. Gaussian kernel normalized
2. Diffusion convolution blurs
3. Substrate absorption darkens
4. Full PSSE modifies buffer
5. Zero diffusion rate = no change

**`tests/services/epcvEngine.test.ts`** (~7 tests):
1. Watermark SHA-256 consistent for same input
2. Embed modifies buffer
3. Extract recovers hash
4. Embed → extract roundtrip
5. Register creates DB record
6. Verify returns true for valid
7. Watermark table exists

**`tests/services/sublimationPipelineComplete.test.ts`** (~4 tests):
1. Full 8-stage pipeline executes
2. All stages disabled = only mirror
3. EPCV metadata triggers embedding
4. Output buffer length matches input

**Total: ~31 new tests**

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/405_efos_epcv.sql` | Watermark table |
| `src/cms/kernel/dotDiffusion.ts` | Floyd-Steinberg error diffusion |
| `src/cms/kernel/multiResolutionRaster.ts` | Adaptive smoothing |
| `src/cms/kernel/adaptiveHalftone.ts` | Substrate-aware halftoning |
| `src/cms/kernel/psseEngine.ts` | Predictive diffusion simulation |
| `src/services/epcvEngine.ts` | Watermark embedding + ARC registration |
| `tests/cms/kernel/dotDiffusion.test.ts` | 5 tests |
| `tests/cms/kernel/multiResolutionRaster.test.ts` | 5 tests |
| `tests/cms/kernel/adaptiveHalftone.test.ts` | 5 tests |
| `tests/cms/kernel/psseEngine.test.ts` | 5 tests |
| `tests/services/epcvEngine.test.ts` | 7 tests |
| `tests/services/sublimationPipelineComplete.test.ts` | 4 tests |

## Files Modified

| File | Change |
|------|--------|
| `src/services/sublimationPipelineService.ts` | Add 5 new stages to `processSublimationBuffer()` with enable flags + EPCV integration |
