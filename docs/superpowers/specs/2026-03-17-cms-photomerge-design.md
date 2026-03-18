# CMS Photomerge Tool — Design Spec

**Date:** 2026-03-17
**Scope:** Backend kernel + frontend merge panel
**Depends on:** CMS proof render kernel (`src/cms/kernel/`), Sharp, studio shell
**No new dependencies** — NCC alignment in pure TypeScript

## Objective

Add a pairwise image stitching tool to Chroma Master Studio for merging multi-capture fine art photographs into single composite images. Designed for copy-stand captures with parallel camera positioning, consistent exposure, and 20-30% overlap between adjacent frames. Handles 2-5GB 16-bit TIFF files.

## Context

Large or elongated artworks (murals, oversized canvases) cannot be captured in a single frame. The photographer captures overlapping sections and merges them. The industry-standard approach (Photoshop Photomerge) often fails or distorts when merging 4+ images simultaneously. This tool enforces pairwise merging by design — merge two at a time, then merge the result with the next capture.

### Capture Conditions (Hard Constraints)

- Camera on copy stand or tripod, parallel to artwork surface
- Lateral repositioning between captures (no perspective shift)
- Consistent exposure and white balance across all captures
- 20-30% overlap between adjacent frames
- Images are 16-bit RGB TIFF, 2-5GB per file
- Layout is either linear strips (left-right or top-bottom) or grid (2x2, 2x3)

These constraints mean alignment is **translation + minor rotation only** — no perspective/homographic correction needed. Consistent exposure means no exposure compensation or multi-band blending at seams.

## Backend Kernel — `src/cms/kernel/photoMerge.ts`

Pure function, no DB, no state. Same pattern as `proofRender.ts`.

### Function Signature

```typescript
export interface PhotoMergeRequest {
  positionHint: 'left-right' | 'top-bottom' | 'auto';
  overlapPct: number;  // expected overlap percentage (default 25)
}

export interface PhotoMergeResult {
  buffer: Buffer;       // merged 16-bit RGB TIFF
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;  // SHA-256
  alignmentInfo: {
    offsetX: number;    // pixel offset of image B relative to A
    offsetY: number;
    rotation: number;   // degrees (expected to be near 0)
    confidence: number; // NCC peak correlation (0-1)
  };
}

export async function mergeImagePair(
  bufferA: Buffer,
  bufferB: Buffer,
  req: PhotoMergeRequest,
): Promise<PhotoMergeResult>;
```

### Pipeline Stages

1. **Decode** — Sharp reads both TIFFs. Full image metadata extracted (width, height, channels, bit depth). Raw pixel data accessed via strip-by-strip processing where possible.

2. **Downsample for alignment** — 4x downsample of both images using Sharp `.resize()` with Lanczos. Alignment runs on proxies (~6-8% of original memory). Full-resolution images are not loaded entirely into memory for this step.

3. **Extract overlap strips** — Based on `positionHint`, extract the relevant edge regions from the downsampled proxies:
   - `left-right`: right strip of A, left strip of B (width = `overlapPct` of image width)
   - `top-bottom`: bottom strip of A, top strip of B (height = `overlapPct` of image height)
   - `auto`: try both orientations, pick the one with higher NCC correlation

4. **NCC alignment** — Normalized cross-correlation on the overlap strips to find the translation offset. Process:
   - Convert strips to grayscale (luminance) for correlation
   - Slide image B's strip across image A's strip, computing NCC at each offset
   - Peak NCC value gives the translation (dx, dy)
   - Rotation estimation: run NCC at 3 rotation angles (-0.5, 0, +0.5 degrees), refine around the best angle in 0.1-degree steps. Copy-stand captures typically have <0.3 degrees rotation.
   - Confidence = peak NCC value (>0.85 = good match, <0.7 = warn user)

5. **Full-resolution blend** — Process in horizontal strips (e.g., 512 rows at a time) to limit memory:
   - Compute output canvas dimensions from alignment offset
   - For each strip row: read the corresponding rows from both source images
   - In the overlap zone: linear gradient blend (image A weight fades from 1→0, image B from 0→1) across the overlap width
   - Non-overlap zones: copy directly from the respective source
   - Write each output strip to the result buffer

6. **Encode** — Sharp encodes the merged buffer as 16-bit RGB TIFF with LZW compression. SHA-256 fingerprint computed.

### Memory Strategy

For 2-5GB TIFFs, peak memory must be controlled:
- **Alignment phase:** operates on 4x downsampled proxies (250-300MB each instead of 2-5GB)
- **Blend phase:** processes in 512-row strips. At any point, only ~3 strips are in memory (A strip + B strip + output strip). For a 16-bit RGB image at 20000px wide, one 512-row strip = 20000 * 512 * 6 bytes = ~60MB. Three strips = ~180MB.
- **Peak memory estimate:** ~800MB (two downsampled proxies + three blend strips + Sharp overhead)

### Error Handling

- NCC confidence < 0.7: return result with warning flag, let user decide
- Images have different bit depth: convert both to 16-bit before merging
- Images have different color space: reject with error (must match)
- One image is too small for the overlap region: reject with error

## API Endpoint

**Route:** `POST /v1/cms/merge`

**Request:** Multipart upload — two TIFF files (`imageA`, `imageB`) + JSON fields:
```
position_hint: "left-right" | "top-bottom" | "auto"
overlap_pct: number (default 25)
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "merge_id": "merge_<random>",
    "file_name": "Merge-001.tif",
    "width": 18000,
    "height": 9000,
    "bytes": 972000000,
    "fingerprint": "sha256:...",
    "download_url": "/v1/cms/merge/merge_<id>/download",
    "alignment": {
      "offset_x": 4200,
      "offset_y": -3,
      "rotation_deg": 0.1,
      "confidence": 0.94
    }
  }
}
```

**Download:** `GET /v1/cms/merge/:merge_id/download` — streams the merged TIFF.

**Storage:** Merged files written to `var/efos/merge/<merge_id>.tif`. Cleaned up after 24 hours by a periodic sweep (or on explicit delete).

**Auth:** Requires `cms:proof_render` capability (same as proof rendering — merge is a production image operation).

**No database table** — merge is stateless. The output file is the artifact. User saves it as a CMS session via the existing flow if they want to keep it.

## Frontend — Merge Panel

### Access

New toolbar button "Photomerge" in the studio toolbar (alongside existing tools). Opens a merge workspace that overlays the studio canvas area.

### Workspace Layout

- **Thumbnail staging area** — horizontal strip at the top showing loaded captures as draggable thumbnails. User loads files via drag-and-drop or file picker (same upload flow as studio file loader).
- **Spatial arrangement** — thumbnails can be reordered by dragging to indicate their spatial relationship (left-to-right or top-to-bottom).
- **Pair selection** — user clicks two adjacent thumbnails to select a merge pair. Selected pair is highlighted.
- **Merge button** — "Merge Pair" button, active only when exactly two thumbnails are selected.
- **Result insertion** — merged result appears as a new thumbnail in the staging area (inserted between or replacing the pair). Also opens as a new studio file named `Merge-001`, `Merge-002`, etc.

### Pairwise Enforcement

The UI only allows selecting exactly two images per merge. No "merge all" button. This enforces the pairwise strategy:
1. Load 4 captures: [A] [B] [C] [D]
2. Select A+B → merge → [AB] [C] [D]
3. Select AB+C → merge → [ABC] [D]
4. Select ABC+D → merge → [ABCD] (done)

### Progress Feedback

Merge of 2-5GB images will take 30-120 seconds. Progress bar with stage labels:
- Decoding images...
- Detecting alignment...
- Blending (strip N of M)...
- Encoding result...

### Position Hint

Before merging, a simple toggle: **Left-Right** | **Top-Bottom** | **Auto**. Defaults to Auto (tries both, picks best NCC).

### Low-Confidence Warning

If NCC confidence < 0.7, show a warning: "Alignment confidence is low (67%). The images may not overlap enough or may be from different captures. Merge anyway?" with Proceed / Cancel options.

## File Manifest

| Action | File | Purpose |
|--------|------|---------|
| NEW | `src/cms/kernel/photoMerge.ts` | Merge kernel — NCC alignment + strip-based blend |
| NEW | `src/cms/kernel/nccAlign.ts` | NCC correlation + rotation refinement (pure math) |
| NEW | `src/routes/cmsMerge.ts` | POST /v1/cms/merge + GET download endpoint |
| NEW | `web/chroma-portal/components/studio/PhotomergePanel.tsx` | Merge workspace UI |
| MODIFY | `web/chroma-portal/components/studio/StudioToolbar.tsx` | Add Photomerge button |
| MODIFY | `src/routes/routeMap.ts` | Register merge route |
| MODIFY | `src/server.ts` | Register merge route plugin |
| NEW | `tests/cms/photoMerge.test.ts` | Kernel unit tests |
| NEW | `tests/routes/cmsMerge.test.ts` | API endpoint tests |

## Testing Strategy

### Unit Tests (`tests/cms/photoMerge.test.ts`)

- NCC on identical strips returns offset (0,0) with confidence ~1.0
- NCC on horizontally shifted strips returns correct dx
- NCC on strips with small rotation returns correct angle
- Linear blend produces correct gradient in overlap zone
- Output dimensions match expected canvas size for given alignment
- Auto position hint correctly detects left-right vs top-bottom
- Low-overlap images produce low confidence score
- 16-bit pixel values preserved through merge (no precision loss)

### API Tests (`tests/routes/cmsMerge.test.ts`)

- Multipart upload with two TIFFs returns merged result
- Missing imageA or imageB returns 400
- Invalid position_hint returns 400
- Response includes alignment info
- Download endpoint streams the merged TIFF
- Merge ID not found returns 404
