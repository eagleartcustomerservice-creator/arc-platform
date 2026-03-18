# CMS Dust & Scratches Removal Tool — Design Spec

## Goal

Add a Dust & Scratches removal filter to Chroma Master Studio that automatically detects and removes dust specks, scratches, and sensor spots using a median filter approach with user-controllable threshold and radius.

## Approach

Single-pass WebGL median filter shader, registered as a non-tonal op (`dust_scratches`). Identical algorithm to Photoshop's Dust & Scratches filter: compute the median of a square pixel neighborhood, compare each pixel's luminance to the median, and replace only if the difference exceeds the threshold.

## Parameters

| Parameter | Range | Default | Description |
|-----------|-------|---------|-------------|
| Radius | 1–10 px | 1 | Neighborhood size for median computation. Larger = catches bigger defects but risks softening detail. |
| Threshold | 0–255 | 0 | Minimum luminance difference from median before pixel is replaced. Higher = more selective, preserves more detail. |

## Shader Design

- **Luminance-based comparison**: Median is computed on luminance (0.299R + 0.587G + 0.114B) to avoid color fringing. When a pixel is replaced, the full RGB median-filtered color is used.
- **Small radius (1–3)**: Sorting network on all samples in the (2r+1)x(2r+1) neighborhood. For radius 1 (9 samples), this is a fixed 9-element sorting network. For radius 2 (25 samples) and 3 (49 samples), partial sort to find the median element.
- **Large radius (4+)**: Histogram-based median approximation — bucket luminance into 256 bins, scan to find the median bin, use the color of the closest sample to that luminance.
- **Selection mask support**: Standard `u_hasSelectionMask` + `u_selectionMask` pattern. Result is blended with `mix(original, filtered, maskValue)`.

## Files

| File | Action | Description |
|------|--------|-------------|
| `web/shared/lib/types.ts` | Modify | Add `'dust_scratches'` to `CmsEditOpName` union |
| `web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts` | Create | Median filter GLSL shader |
| `web/chroma-portal/lib/webgl/shaders/index.ts` | Modify | Export `DUST_SCRATCHES_FRAG` |
| `web/chroma-portal/lib/webgl/ShaderPipeline.ts` | Modify | Add to `OP_SHADER_MAP`, add `setUniformsForOp` case |
| `web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx` | Create | Panel with Radius and Threshold sliders |
| `web/chroma-portal/components/studio/EditSidebar.tsx` | Modify | Add DustScratchesPanel in the detail/correction section |

## Op Registration

- Op name: `dust_scratches`
- Category: non-tonal (individual shader pass)
- Not added to `BACKEND_SAFE_EDIT_OPS` initially (browser-only until server shader support is added)

## Uniform Mapping

```
params.radius (1–10) → u_radius (int, passed as-is)
params.threshold (0–255) → u_threshold (float, divided by 255 → 0.0–1.0)
```

## Future Considerations

- Frequency separation approach for advanced retouching workflow (separate feature)
- Radius range expansion beyond 10px if needed
- Backend shader support for server-side rendering
