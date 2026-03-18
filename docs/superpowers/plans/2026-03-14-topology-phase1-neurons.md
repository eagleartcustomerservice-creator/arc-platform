# Platform Topology Phase 1: Neurons — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render 20 backend module neurons inside the tesseract with domain-colored dots, labels, parallax movement, and click-to-open info panels showing live stats.

**Architecture:** A topology config defines 20 modules with angular positions and subsystem mappings. A `TopologyRenderer` draws neurons on the existing canvas (after moving `clearRect` to the animation loop). A `useModuleStatsCortex` hook polls the existing `/v1/hub/modules/stats` endpoint. An `EntityPanel` component shows module details on click.

**Tech Stack:** React 19, TypeScript, HTML5 Canvas, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-cortex-platform-topology-design.md` (Phase 1 section)

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

## Chunk 1: Config, Renderer, and Integration

### Task 1: Create topology config with tests

**Files:**
- Create: `web/cortex/lib/tesseract/topologyConfig.ts`
- Create: `web/cortex/tests/tesseract/topologyConfig.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/topologyConfig.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { MODULE_NEURONS, PORTAL_NODES, MODULE_DOMAIN_COLORS } from '../../lib/tesseract/topologyConfig';

describe('topologyConfig', () => {
  it('defines 20 module neurons', () => {
    expect(MODULE_NEURONS).toHaveLength(20);
  });

  it('portal nodes array exists (empty in Phase 1)', () => {
    expect(Array.isArray(PORTAL_NODES)).toBe(true);
  });

  it('all module angles are unique (minimum 0.15 rad separation)', () => {
    const angles = MODULE_NEURONS.map(m => m.angle);
    for (let i = 0; i < angles.length; i++) {
      for (let j = i + 1; j < angles.length; j++) {
        const diff = Math.abs(angles[i] - angles[j]);
        const wrapped = Math.min(diff, Math.PI * 2 - diff);
        expect(wrapped).toBeGreaterThan(0.15);
      }
    }
  });

  it('all module radii are within 25-50px', () => {
    for (const m of MODULE_NEURONS) {
      expect(m.radius).toBeGreaterThanOrEqual(25);
      expect(m.radius).toBeLessThanOrEqual(50);
    }
  });

  it('all subsystem indices are 0-15', () => {
    for (const m of MODULE_NEURONS) {
      for (const idx of m.subsystems) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThanOrEqual(15);
      }
    }
  });

  it('all domains have a color defined', () => {
    const domains = new Set(MODULE_NEURONS.map(m => m.domain));
    for (const d of domains) {
      expect(MODULE_DOMAIN_COLORS[d]).toBeDefined();
      expect(MODULE_DOMAIN_COLORS[d]).toHaveLength(3);
    }
  });

  it('each module has at least one subsystem connection', () => {
    for (const m of MODULE_NEURONS) {
      expect(m.subsystems.length).toBeGreaterThanOrEqual(1);
    }
  });
});
```

- [ ] **Step 2: Create the config file**

Create `web/cortex/lib/tesseract/topologyConfig.ts`:

```typescript
export interface PortalNode {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  angle: number;
  radius: number;
  subsystems: number[];
}

export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  angle: number;
  radius: number;
  subsystems: number[];
}

/** Phase 1: empty — filled in Phase 2 */
export const PORTAL_NODES: PortalNode[] = [];

/** 20 backend module neurons positioned inside the tesseract */
export const MODULE_NEURONS: ModuleNeuron[] = [
  // Recognition & Analysis (angles ~0.0 - 1.2 rad)
  { id: 'vision-analysis',    name: 'Vision Analysis',      shortName: 'Vision',     description: 'OpenAI Vision for style, subject, and composition extraction',   domain: 'recognition',     angle: 0.0,  radius: 35, subsystems: [4, 14] },
  { id: 'defect-detection',   name: 'Defect Detection',     shortName: 'Defects',    description: 'ML banding, color shift, and nozzle clog classification',        domain: 'recognition',     angle: 0.32, radius: 40, subsystems: [14, 12] },
  { id: 'fingerprint-service', name: 'Fingerprint Service', shortName: 'Fingerprint', description: 'Perceptual hash duplicate detection and asset verification',     domain: 'recognition',     angle: 0.64, radius: 30, subsystems: [4, 12] },
  { id: 'metadata-extractor', name: 'Metadata Extractor',   shortName: 'Metadata',   description: 'Confidence-gated AI metadata population',                        domain: 'recognition',     angle: 0.96, radius: 38, subsystems: [4, 0] },
  { id: 'quality-scoring',    name: 'Quality Scoring',      shortName: 'Quality',    description: 'Composite scoring across 5 tiers (Museum to Basic)',              domain: 'recognition',     angle: 1.25, radius: 33, subsystems: [12, 14] },

  // Production & Rendering (angles ~1.5 - 3.0 rad)
  { id: 'derivative-factory', name: 'Derivative Factory',   shortName: 'Derivatives', description: 'Recipe-based derivative generation with trust gates',            domain: 'production',      angle: 1.55, radius: 42, subsystems: [3, 14, 11] },
  { id: 'print-state-machine', name: 'Print State Machine', shortName: 'Print FSM',  description: 'Legal state transitions with audit trail',                       domain: 'production',      angle: 1.85, radius: 36, subsystems: [3, 8, 15] },
  { id: 'stcc-engine',        name: 'STCC Engine',          shortName: 'STCC',       description: 'Spectral thermal color calibration',                             domain: 'production',      angle: 2.15, radius: 28, subsystems: [14, 15] },
  { id: 'sublimation-pipeline', name: 'Sublimation Pipeline', shortName: 'Sublimation', description: 'Ink-jet production pipeline state machine',                  domain: 'production',      angle: 2.45, radius: 44, subsystems: [8, 15, 14] },
  { id: 'deep-zoom-tiles',    name: 'Deep Zoom Tiles',      shortName: 'DeepZoom',   description: 'Gigapixel image pyramid generation',                             domain: 'production',      angle: 2.75, radius: 32, subsystems: [14] },
  { id: 'certificate-pdf',    name: 'Certificate PDF',      shortName: 'Certs',      description: 'RSA-2048 signed certificates with QR verification',              domain: 'production',      angle: 3.0,  radius: 39, subsystems: [12, 11] },

  // Commerce & Rights (angles ~3.3 - 4.5 rad)
  { id: 'fraud-detection',    name: 'Fraud Detection',      shortName: 'Fraud',      description: 'GAN detection, reverse image search, risk scoring',              domain: 'commerce',        angle: 3.3,  radius: 37, subsystems: [2, 4, 12] },
  { id: 'rights-engine',      name: 'Rights Engine',        shortName: 'Rights',     description: 'REL policy evaluator with deny-wins ABAC',                       domain: 'commerce',        angle: 3.6,  radius: 30, subsystems: [11, 5] },
  { id: 'order-matching',     name: 'Order Matching Engine', shortName: 'Matching',  description: 'Continuous double auction for fractional shares',                 domain: 'commerce',        angle: 3.9,  radius: 43, subsystems: [3, 5] },
  { id: 'recommendation-engine', name: 'Recommendation Engine', shortName: 'Recs',   description: 'Collaborative + content-based recommendations',                  domain: 'commerce',        angle: 4.2,  radius: 34, subsystems: [4, 6, 5] },
  { id: 'passport-service',   name: 'Passport Service',     shortName: 'Passport',   description: 'Asset passport issuance and confidence vectors',                 domain: 'commerce',        angle: 4.5,  radius: 40, subsystems: [12, 4, 11] },

  // Intelligence (angles ~4.8 - 5.5 rad)
  { id: 'cortex-ai-engine',   name: 'Cortex AI Engine',     shortName: 'Cortex',     description: 'Autonomous task engine, 6 agents, knowledge graph',              domain: 'intelligence',    angle: 4.8,  radius: 26, subsystems: [0, 1, 2, 3, 10, 6] },
  { id: 'turnaround-prediction', name: 'Turnaround Prediction', shortName: 'ETA',    description: 'ETA prediction using historical duration analysis',              domain: 'intelligence',    angle: 5.15, radius: 38, subsystems: [6, 13] },
  { id: 'hybrid-search',      name: 'Hybrid Search',        shortName: 'Search',     description: 'Lexical + vector similarity search',                             domain: 'intelligence',    angle: 5.5,  radius: 31, subsystems: [4, 0] },

  // Infrastructure (angle ~5.9 rad)
  { id: 'etl-orchestrator',   name: 'ETL Orchestrator',     shortName: 'ETL',        description: 'Job orchestration with retry and deadletter',                    domain: 'infrastructure',  angle: 5.9,  radius: 35, subsystems: [8, 15] },
];

/** Domain colors for module neurons */
export const MODULE_DOMAIN_COLORS: Record<string, [number, number, number]> = {
  recognition:    [147, 197, 253], // light blue
  production:     [253, 186, 116], // peach
  commerce:       [110, 231, 183], // mint
  intelligence:   [196, 181, 253], // lavender
  infrastructure: [200, 200, 210], // silver
};
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/topologyConfig.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/topologyConfig.ts web/cortex/tests/tesseract/topologyConfig.test.ts
git commit -m "feat(cortex): topology config with 20 module neurons"
```

---

### Task 2: Create TopologyRenderer with tests

**Files:**
- Create: `web/cortex/lib/tesseract/TopologyRenderer.ts`
- Create: `web/cortex/tests/tesseract/TopologyRenderer.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/TopologyRenderer.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { computeNeuronPosition, hitTestNeurons } from '../../lib/tesseract/TopologyRenderer';

describe('computeNeuronPosition', () => {
  it('computes screen position from angle + radius + parallax', () => {
    const pos = computeNeuronPosition(
      0, // angle = 0 → cos=1, sin=0
      40, // radius
      300, 250, // cx, cy
      { xw: 0, yz: 0, xz: 0, yw: 0 }, // no rotation → no parallax
    );
    expect(pos.x).toBeCloseTo(340); // 300 + cos(0)*40 + 0
    expect(pos.y).toBeCloseTo(250); // 250 + sin(0)*40 + 0
  });

  it('parallax shifts position based on rotation angles', () => {
    const noParallax = computeNeuronPosition(0, 40, 300, 250, { xw: 0, yz: 0, xz: 0, yw: 0 });
    const withParallax = computeNeuronPosition(0, 40, 300, 250, { xw: Math.PI / 2, yz: 0, xz: 0, yw: 0 });
    expect(withParallax.x).not.toBeCloseTo(noParallax.x);
  });
});

describe('hitTestNeurons', () => {
  const neurons = [
    { id: 'a', screenX: 100, screenY: 100 },
    { id: 'b', screenX: 200, screenY: 200 },
  ];

  it('returns neuron id when mouse is within radius', () => {
    const hit = hitTestNeurons(105, 98, neurons, 10);
    expect(hit).toBe('a');
  });

  it('returns null when mouse is outside all radii', () => {
    const hit = hitTestNeurons(150, 150, neurons, 10);
    expect(hit).toBeNull();
  });

  it('returns closest neuron when multiple are in range', () => {
    const close = [
      { id: 'a', screenX: 100, screenY: 100 },
      { id: 'b', screenX: 108, screenY: 100 },
    ];
    const hit = hitTestNeurons(106, 100, close, 10);
    expect(hit).toBe('b');
  });
});
```

- [ ] **Step 2: Create the renderer**

Create `web/cortex/lib/tesseract/TopologyRenderer.ts`:

```typescript
import type { RotationAngles } from './types';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS, type ModuleNeuron } from './topologyConfig';

export interface NeuronScreenPos {
  id: string;
  screenX: number;
  screenY: number;
}

export interface ModuleStatsData {
  requests: number;
  errors: number;
  avg_latency_ms: number;
  last_active: string | null;
}

export interface NeuronRenderState {
  cx: number;
  cy: number;
  angles: RotationAngles;
  moduleStats: Record<string, ModuleStatsData>;
  hoveredNeuronId: string | null;
  dimFactors: Map<string, number>; // 0 = full brightness, 1 = dimmed
}

/** Compute screen position for a neuron with parallax */
export function computeNeuronPosition(
  angle: number,
  radius: number,
  cx: number,
  cy: number,
  angles: RotationAngles,
): { x: number; y: number } {
  const strength = 4; // neurons use 4px parallax
  const px = (Math.sin(angles.xw) + Math.sin(angles.xz) * 0.5) * strength;
  const py = (Math.cos(angles.yz) + Math.cos(angles.yw) * 0.5) * strength;
  return {
    x: cx + Math.cos(angle) * radius + px,
    y: cy + Math.sin(angle) * radius + py,
  };
}

/** Hit-test neurons — returns module id or null */
export function hitTestNeurons(
  mx: number,
  my: number,
  positions: NeuronScreenPos[],
  hitRadius: number = 10,
): string | null {
  let bestId: string | null = null;
  let bestDist = hitRadius;
  for (const n of positions) {
    const dx = mx - n.screenX, dy = my - n.screenY;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      bestId = n.id;
    }
  }
  return bestId;
}

/** Compute all neuron screen positions for the current frame */
export function computeAllNeuronPositions(state: NeuronRenderState): NeuronScreenPos[] {
  return MODULE_NEURONS.map(m => {
    const pos = computeNeuronPosition(m.angle, m.radius, state.cx, state.cy, state.angles);
    return { id: m.id, screenX: pos.x, screenY: pos.y };
  });
}

/** Draw all module neurons on the canvas */
export function drawNeurons(
  ctx: CanvasRenderingContext2D,
  positions: NeuronScreenPos[],
  state: NeuronRenderState,
): void {
  for (let i = 0; i < MODULE_NEURONS.length; i++) {
    const m = MODULE_NEURONS[i];
    const pos = positions[i];
    const color = MODULE_DOMAIN_COLORS[m.domain] ?? [200, 200, 210];
    const dim = state.dimFactors.get(m.id) ?? 0;
    const alpha = 1 - dim * 0.7; // dimmed = 0.3 opacity
    const isHovered = state.hoveredNeuronId === m.id;
    const dotR = isHovered ? 6 : 4;

    // Glow halo
    ctx.beginPath();
    ctx.arc(pos.screenX, pos.screenY, dotR * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${0.08 * alpha})`;
    ctx.fill();

    // Core dot
    ctx.beginPath();
    ctx.arc(pos.screenX, pos.screenY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${0.9 * alpha})`;
    ctx.fill();

    // Label
    const labelAlpha = isHovered ? 0.9 : 0.6;
    ctx.font = `${isHovered ? 'bold ' : ''}9px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'left';
    ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${labelAlpha * alpha})`;

    // Position label: right side by default, left if near right edge
    const labelX = pos.screenX + dotR + 6;
    const labelSide = labelX + 60 > state.cx * 2 ? 'left' : 'right';
    if (labelSide === 'left') {
      ctx.textAlign = 'right';
      ctx.fillText(m.shortName, pos.screenX - dotR - 6, pos.screenY + 3);
    } else {
      ctx.fillText(m.shortName, labelX, pos.screenY + 3);
    }
    ctx.textAlign = 'left'; // reset
  }
}
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/TopologyRenderer.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/TopologyRenderer.ts web/cortex/tests/tesseract/TopologyRenderer.test.ts
git commit -m "feat(cortex): TopologyRenderer with neuron drawing + hit-testing"
```

---

### Task 3: Move clearRect out of drawTesseract

**Files:**
- Modify: `web/cortex/lib/tesseract/TesseractRenderer.ts`
- Modify: `web/cortex/components/tesseract/InteractiveTesseract.tsx`

- [ ] **Step 1: Remove clearRect from drawTesseract**

In `web/cortex/lib/tesseract/TesseractRenderer.ts`, remove line 33:

```typescript
  ctx.clearRect(0, 0, w, h);
```

The function should start with `if (projected.length === 0) return;` after destructuring.

- [ ] **Step 2: Add clearRect to the animation loop**

In `web/cortex/components/tesseract/InteractiveTesseract.tsx`, in the `loop` function, add `ctx.clearRect(0, 0, w, h);` right before the `drawTesseract()` call (before line 195). This becomes:

```typescript
      ctx.clearRect(0, 0, w, h);
      drawTesseract(ctx, w, h, renderState);
```

- [ ] **Step 3: Run tests to verify no regression**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS (renderer has no unit tests that depend on clearRect)

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractRenderer.ts web/cortex/components/tesseract/InteractiveTesseract.tsx
git commit -m "refactor(cortex): move clearRect from drawTesseract to animation loop"
```

---

### Task 4: Create useModuleStatsCortex hook

**Files:**
- Create: `web/cortex/hooks/useModuleStatsCortex.ts`

- [ ] **Step 1: Create the hook**

Create `web/cortex/hooks/useModuleStatsCortex.ts`:

```typescript
'use client';

import { useRef, useEffect } from 'react';

export interface ModuleStatsData {
  requests: number;
  errors: number;
  avg_latency_ms: number;
  last_active: string | null;
}

const EMPTY: Record<string, ModuleStatsData> = {};

export function useModuleStatsCortex(): React.MutableRefObject<Record<string, ModuleStatsData>> {
  const ref = useRef<Record<string, ModuleStatsData>>(EMPTY);

  useEffect(() => {
    let cancelled = false;

    async function fetchStats() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
        const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
        const res = await fetch(`${apiUrl}/v1/hub/modules/stats`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.ok) {
          ref.current = data.modules;
        }
      } catch {
        // Silent fail
      }
    }

    fetchStats();
    const id = setInterval(fetchStats, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  return ref;
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/hooks/useModuleStatsCortex.ts
git commit -m "feat(cortex): useModuleStatsCortex polling hook"
```

---

### Task 5: Create EntityPanel component

**Files:**
- Create: `web/cortex/components/tesseract/EntityPanel.tsx`

- [ ] **Step 1: Create the component**

Create `web/cortex/components/tesseract/EntityPanel.tsx`:

```typescript
'use client';

import { useRef, useEffect } from 'react';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS } from '../../lib/tesseract/topologyConfig';
import type { ModuleStatsData } from '../../hooks/useModuleStatsCortex';

interface EntityPanelProps {
  entityType: 'module';
  entityId: string;
  anchorX: number;
  anchorY: number;
  containerRect: DOMRect;
  moduleStats: Record<string, ModuleStatsData>;
  onClose: () => void;
}

function relativeTime(iso: string | null): string {
  if (!iso) return '\u2014';
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  return `${Math.round(diff / 3600)}h ago`;
}

export function EntityPanel({ entityType, entityId, anchorX, anchorY, containerRect, moduleStats, onClose }: EntityPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  if (entityType !== 'module') return null;

  const module = MODULE_NEURONS.find(m => m.id === entityId);
  if (!module) return null;

  const stats = moduleStats[entityId];
  const color = MODULE_DOMAIN_COLORS[module.domain] ?? [200, 200, 210];
  const isActive = (stats?.requests ?? 0) > 0;

  // Position: clamp to viewport
  const panelW = 280, panelH = 220;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const headerH = 56;
  const minTop = -containerRect.top + headerH + 8;
  const maxTop = -containerRect.top + viewportH - panelH - 8;
  let left = anchorX + 20;
  let top = anchorY - panelH / 2;
  if (left + panelW > containerRect.width) left = anchorX - panelW - 20;
  if (left < 8) left = 8;
  if (top < minTop) top = minTop;
  if (top > maxTop) top = maxTop;

  return (
    <div
      ref={panelRef}
      className="absolute z-50"
      style={{ left, top, width: panelW, animation: 'fadeZoomIn 200ms ease-out' }}
    >
      <style>{`
        @keyframes fadeZoomIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
      <div className="rounded-[10px] border border-arc-gold-border/25 bg-[rgba(12,12,12,0.97)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-gold-border/15">
          <div className="flex items-center gap-2">
            <div
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: `rgb(${color[0]},${color[1]},${color[2]})`,
                boxShadow: `0 0 8px rgba(${color[0]},${color[1]},${color[2]},0.4)`,
              }}
            />
            <span className="text-[13px] font-semibold text-arc-text-1">{module.name}</span>
            <span
              className="text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wide"
              style={{
                color: `rgb(${color[0]},${color[1]},${color[2]})`,
                backgroundColor: `rgba(${color[0]},${color[1]},${color[2]},0.1)`,
              }}
            >{module.domain}</span>
          </div>
          <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 text-sm px-1 transition-colors">&#x2715;</button>
        </div>

        {/* Description */}
        <div className="px-4 py-2 border-b border-arc-gold-border/10">
          <p className="text-[11px] text-arc-text-3 leading-relaxed">{module.description}</p>
        </div>

        {/* Stats */}
        <div className="px-4 py-3">
          <div className="flex items-center gap-2 mb-3">
            <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-arc-success' : 'bg-arc-text-3'}`} />
            <span className="text-[10px] text-arc-text-3">{isActive ? 'Active' : 'Idle'}</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <div>
              <div className="text-[10px] text-arc-text-3">Requests</div>
              <div className="text-sm font-mono text-arc-text-1">{stats?.requests ?? 0}</div>
            </div>
            <div>
              <div className="text-[10px] text-arc-text-3">Errors</div>
              <div className={`text-sm font-mono ${(stats?.errors ?? 0) > 0 ? 'text-red-400' : 'text-arc-text-1'}`}>{stats?.errors ?? 0}</div>
            </div>
            <div>
              <div className="text-[10px] text-arc-text-3">Latency</div>
              <div className="text-sm font-mono text-arc-text-1">{stats?.avg_latency_ms ?? 0}ms</div>
            </div>
            <div>
              <div className="text-[10px] text-arc-text-3">Last Active</div>
              <div className="text-sm font-mono text-arc-text-1">{relativeTime(stats?.last_active ?? null)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/components/tesseract/EntityPanel.tsx
git commit -m "feat(cortex): EntityPanel component for module info"
```

---

### Task 6: Integrate neurons into InteractiveTesseract

**Files:**
- Modify: `web/cortex/components/tesseract/InteractiveTesseract.tsx`

- [ ] **Step 1: Add imports**

Add at top:
```typescript
import { computeAllNeuronPositions, drawNeurons, hitTestNeurons, type NeuronScreenPos, type NeuronRenderState } from '../../lib/tesseract/TopologyRenderer';
import { EntityPanel } from './EntityPanel';
import type { ModuleStatsData } from '../../hooks/useModuleStatsCortex';
```

- [ ] **Step 2: Add props and refs**

Add to `InteractiveTesseractProps`:
```typescript
  moduleStatsRef?: React.RefObject<Record<string, ModuleStatsData>>;
```

Add refs inside the component (after `processedEventsRef`):
```typescript
  const neuronPositionsRef = useRef<NeuronScreenPos[]>([]);
  const hoveredNeuronRef = useRef<string | null>(null);
  const dimFactorsRef = useRef(new Map<string, number>());

  const [openEntity, setOpenEntity] = useState<{ type: 'module'; id: string; x: number; y: number } | null>(null);
  const closeEntity = useCallback(() => setOpenEntity(null), []);
```

Update function signature to destructure `moduleStatsRef`.

- [ ] **Step 3: Add neuron rendering to the animation loop**

In the `loop` function, after `drawTesseract(ctx, w, h, renderState);`, add:

```typescript
      // Draw module neurons
      const neuronState: NeuronRenderState = {
        cx, cy, angles,
        moduleStats: moduleStatsRef?.current ?? {},
        hoveredNeuronId: hoveredNeuronRef.current,
        dimFactors: dimFactorsRef.current,
      };
      neuronPositionsRef.current = computeAllNeuronPositions(neuronState);
      drawNeurons(ctx, neuronPositionsRef.current, neuronState);
```

- [ ] **Step 4: Add neuron hit-testing to pointer handlers**

In `onPointerMove`, in the `else` branch (not dragging), add neuron hit-test BEFORE the vertex hit-test:

```typescript
    } else {
      // Hit-test neurons first, then vertices
      const neuronHit = hitTestNeurons(x, y, neuronPositionsRef.current, 10);
      hoveredNeuronRef.current = neuronHit;
      if (!neuronHit) {
        hoveredRef.current = hitTestVertex(x, y, projectedRef.current, 16);
      } else {
        hoveredRef.current = null;
      }
    }
```

In `onPointerUp`, in the `wasClick` branch, add neuron click BEFORE the vertex click:

```typescript
    if (wasClick) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Check neurons first
      const neuronHit = hitTestNeurons(x, y, neuronPositionsRef.current, 10);
      if (neuronHit) {
        if (openEntity?.id === neuronHit) {
          closeEntity();
        } else {
          closePanel(); // close any subsystem panel
          setOpenEntity({ type: 'module', id: neuronHit, x, y });
        }
        return;
      }

      // Then check vertices (existing)
      const hit = hitTestVertex(x, y, projectedRef.current, 16);
      if (hit !== null) {
        closeEntity(); // close any entity panel
        if (openPanel?.vertexIndex === hit) {
          closePanel();
        } else {
          setOpenPanel({ vertexIndex: hit, x, y });
        }
      } else {
        closePanel();
        closeEntity();
      }
    }
```

- [ ] **Step 5: Render EntityPanel in JSX**

After the `SubsystemPanel` section in the JSX, add:

```tsx
      {openEntity && showCube && (
        <EntityPanel
          entityType={openEntity.type}
          entityId={openEntity.id}
          anchorX={openEntity.x}
          anchorY={openEntity.y}
          containerRect={containerRect}
          moduleStats={moduleStatsRef?.current ?? {}}
          onClose={closeEntity}
        />
      )}
```

- [ ] **Step 6: Run all tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveTesseract.tsx
git commit -m "feat(cortex): integrate neurons into tesseract — rendering, hit-testing, entity panel"
```

---

### Task 7: Wire moduleStatsRef from CortexBrainViz

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Import and initialize the hook**

Add import at top:
```typescript
import { useModuleStatsCortex } from '../hooks/useModuleStatsCortex';
```

In `CortexBrainVizInner`, after the `breathingRef` initialization, add:
```typescript
  const moduleStatsRef = useModuleStatsCortex();
```

- [ ] **Step 2: Pass ref to InteractiveTesseract**

Add to the `InteractiveTesseract` JSX props:
```tsx
            moduleStatsRef={moduleStatsRef}
```

- [ ] **Step 3: Run all tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): wire moduleStatsRef into visualization"
```

---

### Task 8: Final verification

- [ ] **Step 1: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 2: Visual smoke test**

Open Cortex portal in browser:
1. Verify 20 colored dots visible inside the tesseract
2. Verify dots shift subtly as tesseract rotates (parallax)
3. Verify labels appear beside each dot
4. Hover a neuron — verify dot enlarges and label brightens
5. Click a neuron — verify EntityPanel opens with module name, domain badge, and stats
6. Click a tesseract vertex — verify SubsystemPanel still works
7. Click empty space — verify all panels close
