# CMS Dust & Scratches Tool — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Dust & Scratches median-filter removal tool to Chroma Master Studio with radius/threshold controls and selection mask support.

**Architecture:** Single-pass WebGL median filter shader registered as a non-tonal op (`dust_scratches`). Small radii (1–3) use sorting networks; large radii (4+) use histogram-based median approximation. Panel follows the standard `PanelWrapper` + `RangeSlider` pattern.

**Tech Stack:** WebGL2 GLSL ES 3.0, React 19, TypeScript

**Spec:** `docs/superpowers/specs/2026-03-11-cms-dust-scratches-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `web/shared/lib/types.ts` | Modify | Add `'dust_scratches'` to `CmsEditOpName` union |
| `web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts` | Create | Median filter GLSL fragment shader |
| `web/chroma-portal/lib/webgl/shaders/index.ts` | Modify | Export `DUST_SCRATCHES_FRAG` |
| `web/chroma-portal/lib/webgl/ShaderPipeline.ts` | Modify | Add `dust_scratches` to `OP_SHADER_MAP` + `setUniformsForOp` case |
| `web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx` | Create | Panel with Radius and Threshold sliders |
| `web/chroma-portal/components/studio/EditSidebar.tsx` | Modify | Import + render `DustScratchesPanel` |

---

## Chunk 1: Type + Shader + Pipeline Registration

### Task 1: Add `dust_scratches` to CmsEditOpName

**Files:**
- Modify: `web/shared/lib/types.ts:2502` (add before `'scale'`)

- [ ] **Step 1: Add op name to union type**

In `web/shared/lib/types.ts`, add `| 'dust_scratches'` to the `CmsEditOpName` type union, after `'scale'`:

```typescript
  | 'scale'
  | 'dust_scratches';
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project chroma-portal/tsconfig.json 2>&1 | head -20`
Expected: No new errors related to `dust_scratches`.

- [ ] **Step 3: Commit**

```bash
git add web/shared/lib/types.ts
git commit -m "feat(cms): add dust_scratches to CmsEditOpName union"
```

---

### Task 2: Create the GLSL median filter shader

**Files:**
- Create: `web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts`

**Context:** The shader follows the same pattern as `noiseReduction.glsl.ts` — `#version 300 es`, `uniform sampler2D u_texture`, `uniform vec2 u_resolution`, `u_hasSelectionMask` / `u_selectionMask`. The algorithm: for each pixel, collect the (2r+1)x(2r+1) neighborhood, compute the median luminance, compare to the center pixel's luminance, and replace with the median-filtered color if the difference exceeds the threshold. Small radii use a sorting network; large radii use histogram binning.

- [ ] **Step 1: Create the shader file**

Create `web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts`:

```typescript
export const DUST_SCRATCHES_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform int u_radius;        // 1–10
uniform float u_threshold;   // 0.0–1.0 (param 0–255 divided by 255)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

float luma(vec3 c) {
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}

// ── Sorting-network median for small radii (up to 3 → 49 samples) ──

void sortPair(inout float a, inout float b, inout vec3 ca, inout vec3 cb) {
  if (a > b) {
    float t = a; a = b; b = t;
    vec3 tc = ca; ca = cb; cb = tc;
  }
}

vec4 medianSmall(vec2 uv, vec2 texel, int r) {
  // Collect samples into arrays
  const int MAX_SAMPLES = 49; // (2*3+1)^2
  float lums[49];
  vec3 cols[49];
  int count = 0;

  for (int dy = -r; dy <= r; dy++) {
    for (int dx = -r; dx <= r; dx++) {
      vec2 offset = vec2(float(dx), float(dy)) * texel;
      vec3 s = texture(u_texture, uv + offset).rgb;
      lums[count] = luma(s);
      cols[count] = s;
      count++;
    }
  }

  // Partial selection sort to find median
  int mid = count / 2;
  for (int i = 0; i <= mid; i++) {
    int minIdx = i;
    for (int j = i + 1; j < count; j++) {
      if (lums[j] < lums[minIdx]) minIdx = j;
    }
    if (minIdx != i) {
      float tl = lums[i]; lums[i] = lums[minIdx]; lums[minIdx] = tl;
      vec3 tc = cols[i]; cols[i] = cols[minIdx]; cols[minIdx] = tc;
    }
  }

  return vec4(cols[mid], lums[mid]);
}

// ── Histogram-based median for large radii (4+) ──

vec4 medianHistogram(vec2 uv, vec2 texel, int r) {
  const int BINS = 256;
  int hist[256];
  for (int i = 0; i < BINS; i++) hist[i] = 0;

  int total = 0;
  for (int dy = -r; dy <= r; dy++) {
    for (int dx = -r; dx <= r; dx++) {
      vec2 offset = vec2(float(dx), float(dy)) * texel;
      vec3 s = texture(u_texture, uv + offset).rgb;
      int bin = int(clamp(luma(s) * 255.0, 0.0, 255.0));
      hist[bin]++;
      total++;
    }
  }

  // Find median bin
  int target = total / 2;
  int cumulative = 0;
  int medianBin = 0;
  for (int i = 0; i < BINS; i++) {
    cumulative += hist[i];
    if (cumulative > target) {
      medianBin = i;
      break;
    }
  }

  float medianLuma = float(medianBin) / 255.0;

  // Find the sample closest to median luminance
  float bestDist = 999.0;
  vec3 bestColor = vec3(0.0);
  for (int dy = -r; dy <= r; dy++) {
    for (int dx = -r; dx <= r; dx++) {
      vec2 offset = vec2(float(dx), float(dy)) * texel;
      vec3 s = texture(u_texture, uv + offset).rgb;
      float d = abs(luma(s) - medianLuma);
      if (d < bestDist) {
        bestDist = d;
        bestColor = s;
      }
    }
  }

  return vec4(bestColor, medianLuma);
}

void main() {
  vec4 center = texture(u_texture, v_texCoord);
  vec2 texel = 1.0 / u_resolution;

  // Early out: radius 0 or threshold 1.0 means no effect
  if (u_radius < 1) {
    fragColor = center;
    return;
  }

  // Choose strategy based on radius
  vec4 median;
  if (u_radius <= 3) {
    median = medianSmall(v_texCoord, texel, u_radius);
  } else {
    median = medianHistogram(v_texCoord, texel, u_radius);
  }

  float centerLuma = luma(center.rgb);
  float diff = abs(centerLuma - median.a);

  // Replace pixel only if luminance difference exceeds threshold
  vec3 result = diff > u_threshold ? median.rgb : center.rgb;

  // Selection mask support
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(center.rgb, result, m);
  }

  fragColor = vec4(result, center.a);
}
`;
```

- [ ] **Step 2: Verify file created**

Run: `ls -la web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts`
Expected: File exists.

- [ ] **Step 3: Commit**

```bash
git add web/chroma-portal/lib/webgl/shaders/dustScratches.glsl.ts
git commit -m "feat(cms): add dust & scratches median filter GLSL shader"
```

---

### Task 3: Export shader and register in pipeline

**Files:**
- Modify: `web/chroma-portal/lib/webgl/shaders/index.ts:43` (add export)
- Modify: `web/chroma-portal/lib/webgl/ShaderPipeline.ts:105` (add to OP_SHADER_MAP)
- Modify: `web/chroma-portal/lib/webgl/ShaderPipeline.ts` (add setUniformsForOp case)

**Context:** `index.ts` exports all shader fragments. `OP_SHADER_MAP` at line 75 maps op names to shader source strings. `setUniformsForOp` (large switch statement) maps op params to WebGL uniforms.

- [ ] **Step 1: Add export to shaders/index.ts**

After line 43 (`export { MASK_COMPOSITE_FRAG } ...`), add:

```typescript
export { DUST_SCRATCHES_FRAG } from './dustScratches.glsl';
```

- [ ] **Step 2: Add to OP_SHADER_MAP**

After the `texture: ShaderSources.TEXTURE_FRAG,` line (105), add:

```typescript
  dust_scratches: ShaderSources.DUST_SCRATCHES_FRAG,
```

- [ ] **Step 3: Add setUniformsForOp case**

Add a new case in the `setUniformsForOp` switch statement, after the `dehaze` case (around line 2098):

```typescript
      case 'dust_scratches': {
        const rLoc = gl.getUniformLocation(program, 'u_radius');
        const tLoc = gl.getUniformLocation(program, 'u_threshold');
        if (rLoc) gl.uniform1i(rLoc, (p.radius as number) ?? 1);
        if (tLoc) gl.uniform1f(tLoc, ((p.threshold as number) ?? 0) / 255);
        break;
      }
```

Note: `u_radius` is `uniform1i` (integer), `u_threshold` is `uniform1f` (float, 0–255 → 0.0–1.0).

- [ ] **Step 4: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project chroma-portal/tsconfig.json 2>&1 | head -20`
Expected: No new errors.

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/lib/webgl/shaders/index.ts web/chroma-portal/lib/webgl/ShaderPipeline.ts
git commit -m "feat(cms): register dust_scratches shader in pipeline"
```

---

## Chunk 2: UI Panel + EditSidebar Integration

### Task 4: Create DustScratchesPanel component

**Files:**
- Create: `web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx`

**Context:** Follows the exact pattern of `NoiseReductionPanel.tsx` — `PanelWrapper` + `RangeSlider` from `@arc/shared/components/RangeSlider`. Two sliders: Radius (1–10, default 1, integer) and Threshold (0–255, default 0, integer).

- [ ] **Step 1: Create the panel component**

Create `web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx`:

```typescript
'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface DustScratchesPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function DustScratchesPanel({ params, onChange }: DustScratchesPanelProps) {
  const radius = (params?.radius as number) ?? 1;
  const threshold = (params?.threshold as number) ?? 0;

  return (
    <PanelWrapper title="Dust & Scratches" active={!!params}>
      <RangeSlider
        label="Radius"
        value={radius}
        min={1}
        max={10}
        step={1}
        defaultValue={1}
        onChange={(v) => onChange({ radius: v, threshold })}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Threshold"
        value={threshold}
        min={0}
        max={255}
        step={1}
        defaultValue={0}
        onChange={(v) => onChange({ radius, threshold: v })}
      />
    </PanelWrapper>
  );
}
```

- [ ] **Step 2: Verify file created**

Run: `ls -la web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx`
Expected: File exists.

- [ ] **Step 3: Commit**

```bash
git add web/chroma-portal/components/studio/panels/DustScratchesPanel.tsx
git commit -m "feat(cms): add Dust & Scratches panel component"
```

---

### Task 5: Add DustScratchesPanel to EditSidebar

**Files:**
- Modify: `web/chroma-portal/components/studio/EditSidebar.tsx:30` (add import)
- Modify: `web/chroma-portal/components/studio/EditSidebar.tsx:416` (add panel rendering)

**Context:** EditSidebar imports each panel and renders it gated by `supports(opName)`. The Dust & Scratches panel belongs in the detail/correction section, near noise_reduction (after line 416).

- [ ] **Step 1: Add import**

After the existing `import { TexturePanel }` line (30), add:

```typescript
import { DustScratchesPanel } from './panels/DustScratchesPanel';
```

- [ ] **Step 2: Add panel rendering**

After the `NoiseReductionPanel` block (line ~416), add:

```tsx
      {supports('dust_scratches') && (
        <DustScratchesPanel
          params={getOpParams(editGraph, 'dust_scratches')}
          onChange={(p) => onChange('dust_scratches', p)}
        />
      )}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project chroma-portal/tsconfig.json 2>&1 | head -20`
Expected: No new errors.

- [ ] **Step 4: Commit**

```bash
git add web/chroma-portal/components/studio/EditSidebar.tsx
git commit -m "feat(cms): wire DustScratchesPanel into EditSidebar"
```

---

### Task 6: Verify full build

- [ ] **Step 1: Run Next.js build**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx next build --filter chroma-portal 2>&1 | tail -20`

Or if that filter syntax isn't supported:
Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-portal && npx next build 2>&1 | tail -30`

Expected: Build succeeds with no errors related to dust_scratches.

- [ ] **Step 2: Manual smoke test**

Open Chroma Master Studio in the browser. The "Dust & Scratches" panel should appear in the Edit sidebar between Noise Reduction and Levels. Adjusting Radius and Threshold sliders should apply the median filter to the canvas in real-time. Selection mask (if active) should constrain the effect.
