# EFOS Substrate Profile Resolver + Dynamic Learning Design

**Date:** 2026-03-14
**Scope:** Backend only
**Depends on:** All previous phases (migrations 400-406, 203 tests)

## Objective

Add a unified substrate profile resolver (single lookup for all pipeline params) and a dynamic substrate learning service (auto-generates profiles for unknown substrates from a scanned test raster).

## Module 1 — SubstrateProfile Type

**New file: `src/types/substrateProfile.ts`**

Bundles all per-substrate pipeline parameters into one interface.

## Module 2 — SubstrateProfileResolver

**New file: `src/services/substrateProfileResolver.ts`**

Single lookup across `efos_sublimation_materials`, `efos_sublimation_press_profiles`, `efos_ink_density_profiles`, `efos_aipo_parameters`.

| Method | Purpose |
|--------|---------|
| `resolveFullProfile(materialId, deviceProfileId?)` | Returns complete SubstrateProfile or null |
| `isSubstrateKnown(materialId)` | True if material exists with all required profiles |

## Module 3 — SubstrateLearningService

**New file: `src/services/substrateLearningService.ts`**

Auto-generates all profiles for unknown substrates.

| Method | Purpose |
|--------|---------|
| `learnFromSample(substrateName, sampleBuffer, width, height)` | Full workflow: analyze → generate all profiles → return materialId |
| `analyzeSpectralResponse(buffer, width, height)` | Compute avg RGB → LAB → derive parameters |
| `generatePressProfile(materialId, spectralData)` | Insert press profile with thermal shifts |
| `generateInkDensityProfile(materialId, spectralData)` | Insert ink density profile |
| `generateAIPOParams(materialId, spectralData)` | Insert AIPO parameters |

### Spectral Analysis Algorithm

1. Compute average R, G, B across all pixels
2. Convert to LAB via `rgbToLab()`
3. Derive thermal shifts: deviation from neutral (L*=50, a*=0, b*=0) scaled by 0.1
4. Derive ink limits: base limits adjusted by luminance (brighter substrates need lower limits)
5. Derive diffusion: higher absorption substrates get lower diffusion sigma
6. Derive halftone: contrast bias from chromatic deviation

No new migration — all INSERTs into existing tables.

## Testing

**`tests/services/substrateProfileResolver.test.ts`** (~5 tests)
**`tests/services/substrateLearningService.test.ts`** (~7 tests)

**Total: ~12 new tests → 215 total**

## Files Created

| File | Purpose |
|------|---------|
| `src/types/substrateProfile.ts` | Unified profile bundle type |
| `src/services/substrateProfileResolver.ts` | Single-query profile resolver |
| `src/services/substrateLearningService.ts` | Auto-profile generation from test raster |
| `tests/services/substrateProfileResolver.test.ts` | 5 tests |
| `tests/services/substrateLearningService.test.ts` | 7 tests |
