# Portal Nodes Layer Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 18 portal nodes orbiting outside the dodecahedron brain with health status dots, labels, parallax movement, and click-to-open info panels.

**Architecture:** Populate `PORTAL_NODES` in topologyConfig with 18 entries (angle + radius for outer orbit). Add `usePortalHealth` hook polling portal URLs. Extend `BrainRenderer` with `drawPortalNodes()`. Extend `InteractiveBrain` with portal position computation, hit-testing, and panel rendering. Extend `EntityPanel` to handle portal type.

**Tech Stack:** React 19, TypeScript, HTML5 Canvas, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-cortex-platform-topology-design.md`

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

### Task 1: Populate PORTAL_NODES in topologyConfig

**Files:**
- Modify: `web/cortex/lib/tesseract/topologyConfig.ts`

- [ ] **Step 1: Populate the PORTAL_NODES array**

Replace `export const PORTAL_NODES: PortalNode[] = [];` with:

```typescript
export const PORTAL_NODES: PortalNode[] = [
  { id: 'marketplace',     name: 'Marketplace',       shortName: 'Market',    description: 'Discover, collect, and trade verified artwork',        port: 3100, angle: 0.0,   radius: 220, subsystems: [3, 4, 5] },
  { id: 'artist-portal',   name: 'Artist Portal',     shortName: 'Artist',    description: 'Creator dashboard — earnings, production, analytics',  port: 3200, angle: 0.35,  radius: 210, subsystems: [3, 1, 4, 12] },
  { id: 'arc-portal',      name: 'ARC Portal',        shortName: 'ARC Ops',   description: 'Platform operations — verification, licensing, admin', port: 3300, angle: 0.70,  radius: 225, subsystems: [11, 12, 3, 14] },
  { id: 'public-portal',   name: 'Public Portal',     shortName: 'Public',    description: 'Public-facing information and trust center',           port: 3400, angle: 1.05,  radius: 215, subsystems: [4, 12] },
  { id: 'chroma-portal',   name: 'Chroma Studio',     shortName: 'Studio',    description: 'Museum-grade digital capture and color management',    port: 3500, angle: 1.40,  radius: 220, subsystems: [14, 4, 3] },
  { id: 'admin',           name: 'Admin',             shortName: 'Admin',     description: 'System administration and EFOS operations',            port: 3600, angle: 1.75,  radius: 210, subsystems: [11, 12, 15, 14] },
  { id: 'eagle-portal',    name: 'Eagle Production',  shortName: 'Eagle',     description: 'Print production management and fulfillment',          port: 3700, angle: 2.10,  radius: 225, subsystems: [3, 8, 15, 14] },
  { id: 'eagle-customer',  name: 'Eagle Customer',    shortName: 'Print',     description: 'Print job submission and tracking',                    port: 3800, angle: 2.45,  radius: 215, subsystems: [3, 7] },
  { id: 'chroma-public',   name: 'Chroma Public',     shortName: 'Capture',   description: 'Public capture booking and intake',                    port: 3900, angle: 2.80,  radius: 220, subsystems: [3, 7] },
  { id: 'cortex-dashboard', name: 'Cortex Dashboard', shortName: 'Cortex',    description: 'Cognitive core control and observability',              port: 3950, angle: 3.15,  radius: 210, subsystems: [0, 1, 2, 3, 4, 6] },
  { id: 'cortex',          name: 'Cortex AI',         shortName: 'Chat',      description: 'Cortex AI conversational interface',                   port: 3960, angle: 3.50,  radius: 225, subsystems: [0, 1, 2, 3, 7, 8] },
  { id: 'cortex-lab',      name: 'Cortex Lab',        shortName: 'Lab',       description: 'AI experimentation environment',                       port: 3965, angle: 3.85,  radius: 215, subsystems: [13, 6, 4] },
  { id: 'eagle-public',    name: 'Eagle Public',      shortName: 'Print Shop', description: 'Public print ordering storefront',                    port: 4000, angle: 4.20,  radius: 220, subsystems: [7, 4] },
  { id: 'developer-portal', name: 'Developer Portal', shortName: 'Dev',       description: 'API documentation and developer console',              port: 4100, angle: 4.55,  radius: 210, subsystems: [14, 4, 15] },
  { id: 'licensing-portal', name: 'Licensing Portal', shortName: 'Licensing', description: 'Enterprise licensing deals and contracts',              port: 4200, angle: 4.90,  radius: 225, subsystems: [11, 5, 4] },
  { id: 'gallery-exchange', name: 'Gallery Exchange', shortName: 'Gallery',   description: 'Fractional art trading platform',                      port: 4300, angle: 5.25,  radius: 215, subsystems: [5, 11, 3] },
  { id: 'arc-exchange',    name: 'ARC Exchange',      shortName: 'Exchange',  description: 'ARC token marketplace and trading',                    port: 4400, angle: 5.60,  radius: 220, subsystems: [5, 3, 11] },
  { id: 'arc-community',   name: 'ARC Community',     shortName: 'Community', description: 'Community forums, workspaces, and reputation',         port: 4500, angle: 5.95,  radius: 210, subsystems: [4, 1, 6] },
];
```

- [ ] **Step 2: Update topologyConfig tests**

Add to `web/cortex/tests/tesseract/topologyConfig.test.ts`:

```typescript
describe('PORTAL_NODES', () => {
  it('defines 18 portal nodes', () => {
    expect(PORTAL_NODES).toHaveLength(18);
  });

  it('all ports are unique', () => {
    const ports = new Set(PORTAL_NODES.map(p => p.port));
    expect(ports.size).toBe(18);
  });

  it('all angles are unique (minimum 0.2 rad separation)', () => {
    const angles = PORTAL_NODES.map(p => p.angle);
    for (let i = 0; i < angles.length; i++) {
      for (let j = i + 1; j < angles.length; j++) {
        const diff = Math.abs(angles[i] - angles[j]);
        const wrapped = Math.min(diff, Math.PI * 2 - diff);
        expect(wrapped).toBeGreaterThan(0.2);
      }
    }
  });

  it('all radii are in outer orbit range (200-230)', () => {
    for (const p of PORTAL_NODES) {
      expect(p.radius).toBeGreaterThanOrEqual(200);
      expect(p.radius).toBeLessThanOrEqual(230);
    }
  });

  it('all subsystem indices are 0-15', () => {
    for (const p of PORTAL_NODES) {
      for (const idx of p.subsystems) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThanOrEqual(15);
      }
    }
  });
});
```

Update the import at the top of the test file to include `PORTAL_NODES`.

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/topologyConfig.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/topologyConfig.ts web/cortex/tests/tesseract/topologyConfig.test.ts
git commit -m "feat(cortex): populate 18 portal nodes in topologyConfig"
```

---

### Task 2: Create usePortalHealth hook

**Files:**
- Create: `web/cortex/hooks/usePortalHealth.ts`

- [ ] **Step 1: Create the hook**

Create `web/cortex/hooks/usePortalHealth.ts`:

```typescript
'use client';

import { useRef, useEffect } from 'react';
import { PORTAL_NODES } from '../lib/tesseract/topologyConfig';

export type PortalHealthStatus = 'online' | 'offline' | 'unknown';

export interface PortalHealthMap {
  [portalId: string]: PortalHealthStatus;
}

function portalUrl(port: number): string {
  if (typeof window === 'undefined') return `http://localhost:${port}`;
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:${port}`;
}

export function usePortalHealth(): React.MutableRefObject<PortalHealthMap> {
  const ref = useRef<PortalHealthMap>({});

  useEffect(() => {
    let cancelled = false;

    async function checkAll() {
      const results: PortalHealthMap = {};
      await Promise.all(
        PORTAL_NODES.map(async (p) => {
          try {
            await fetch(portalUrl(p.port), { mode: 'no-cors', signal: AbortSignal.timeout(3000) });
            results[p.id] = 'online';
          } catch {
            results[p.id] = 'offline';
          }
        }),
      );
      if (!cancelled) ref.current = results;
    }

    checkAll();
    const id = setInterval(checkAll, 60_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  return ref;
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/hooks/usePortalHealth.ts
git commit -m "feat(cortex): usePortalHealth hook — polls portal URLs every 60s"
```

---

### Task 3: Extend BrainRenderer with portal node drawing

**Files:**
- Modify: `web/cortex/lib/tesseract/BrainRenderer.ts`

- [ ] **Step 1: Add portal types to BrainRenderState**

Add to the `BrainRenderState` interface:

```typescript
  portalPositions?: Array<{ id: string; x: number; y: number; status: PortalHealthStatus }>;
  hoveredPortal?: string | null;
```

Add import at top of file:

```typescript
import { PORTAL_NODES } from './topologyConfig';
import type { PortalHealthStatus } from '../../hooks/usePortalHealth';
```

- [ ] **Step 2: Add portal drawing section**

At the end of the `drawBrain` function (after the subsystem hover label section, before the closing `}`), add:

```typescript
  // 7. Draw portal nodes (outer orbit — cyan dots with health status)
  const CYAN: [number, number, number] = [103, 232, 249];
  const portalPositions = state.portalPositions ?? [];
  for (const pp of portalPositions) {
    const isHovered = state.hoveredPortal === pp.id;
    const dotR = isHovered ? 7 : 5;

    // Glow halo
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, dotR * 2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.08)`;
    ctx.fill();

    // Core dot
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, dotR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.8)`;
    ctx.fill();

    // Health status inner dot
    const healthColor = pp.status === 'online' ? '#4ade80'
      : pp.status === 'offline' ? '#ef4444'
      : '#888';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, isHovered ? 3 : 2, 0, Math.PI * 2);
    ctx.fillStyle = healthColor;
    ctx.fill();

    // Label
    const portal = PORTAL_NODES.find(p => p.id === pp.id);
    if (portal) {
      const labelAlpha = isHovered ? 0.9 : 0.6;
      ctx.font = `${isHovered ? 'bold ' : ''}10px 'JetBrains Mono', monospace`;
      ctx.fillStyle = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},${labelAlpha})`;
      const labelX = pp.x + dotR + 8;
      if (labelX + 70 > w) {
        ctx.textAlign = 'right';
        ctx.fillText(portal.shortName, pp.x - dotR - 8, pp.y + 3);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(portal.shortName, labelX, pp.y + 3);
      }
      ctx.textAlign = 'left';
    }
  }

  // 7b. Portal hover label (full name + port)
  if (state.hoveredPortal) {
    const pp = portalPositions.find(p => p.id === state.hoveredPortal);
    const portal = PORTAL_NODES.find(p => p.id === state.hoveredPortal);
    if (pp && portal) {
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.95)`;
      ctx.fillText(`${portal.name} :${portal.port}`, pp.x, pp.y - 16);
      ctx.textAlign = 'left';
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add web/cortex/lib/tesseract/BrainRenderer.ts
git commit -m "feat(cortex): BrainRenderer portal nodes — cyan dots with health status"
```

---

### Task 4: Extend EntityPanel to support portal type

**Files:**
- Modify: `web/cortex/components/tesseract/EntityPanel.tsx`

- [ ] **Step 1: Update props and add portal rendering**

Read the current `EntityPanel.tsx` first. Update the `EntityPanelProps` interface:

```typescript
interface EntityPanelProps {
  entityType: 'module' | 'portal';
  entityId: string;
  anchorX: number;
  anchorY: number;
  containerRect: DOMRect;
  moduleStats: Record<string, ModuleStatsData>;
  portalHealth?: Record<string, 'online' | 'offline' | 'unknown'>;
  onClose: () => void;
}
```

Add a portal rendering branch. Import `PORTAL_NODES` from topologyConfig. When `entityType === 'portal'`:
- Look up the portal by `entityId` from `PORTAL_NODES`
- Show: name, description, port, health status dot (green/red/gray)
- Show "Open Portal" link button that opens `protocol://hostname:port` in new tab

The portal panel should be simpler than the module panel — no stats grid, just:
- Header: cyan dot + portal name + close button
- Description
- Port number
- Status: online/offline/unknown with colored dot
- "Open Portal →" link button

- [ ] **Step 2: Commit**

```bash
git add web/cortex/components/tesseract/EntityPanel.tsx
git commit -m "feat(cortex): EntityPanel portal mode — health status + open portal link"
```

---

### Task 5: Wire portal nodes into InteractiveBrain

**Files:**
- Modify: `web/cortex/components/tesseract/InteractiveBrain.tsx`
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Add portalHealthRef prop to InteractiveBrain**

Add to `InteractiveBrainProps`:
```typescript
  portalHealthRef?: React.RefObject<Record<string, 'online' | 'offline' | 'unknown'>>;
```

Update the function signature to destructure it.

- [ ] **Step 2: Add portal position computation to animation loop**

Import `PORTAL_NODES` from topologyConfig (if not already imported).

In the animation loop, after subsystem positions computation, add:

```typescript
      // Compute portal node screen positions (outer orbit + parallax)
      const portalPositions = PORTAL_NODES.map(p => {
        const px = cx + Math.cos(p.angle) * (p.radius * scale / 131) + Math.sin(angles.y) * 8;
        const py = cy + Math.sin(p.angle) * (p.radius * scale / 131) + Math.cos(angles.x) * 8;
        const health = portalHealthRef?.current?.[p.id] ?? 'unknown';
        return { id: p.id, x: px, y: py, status: health as 'online' | 'offline' | 'unknown' };
      });
      portalPositionsRef.current = portalPositions;
```

Add `portalPositionsRef` to the refs:
```typescript
  const portalPositionsRef = useRef<Array<{ id: string; x: number; y: number; status: 'online' | 'offline' | 'unknown' }>>([]);
  const hoveredPortalRef = useRef<string | null>(null);
```

Pass portal positions and hover state in `BrainRenderState`:
```typescript
        portalPositions: portalPositionsRef.current,
        hoveredPortal: hoveredPortalRef.current,
```

- [ ] **Step 3: Add portal hit-testing to pointer handlers**

In `onPointerMove`, add portal hit-testing BEFORE module vertex hit-test (portals are frontmost):

```typescript
      // Hit-test portals first (outer orbit, frontmost layer)
      let portalHit: string | null = null;
      for (const pp of portalPositionsRef.current) {
        const d = Math.sqrt((x - pp.x) ** 2 + (y - pp.y) ** 2);
        if (d < 12) { portalHit = pp.id; break; }
      }
      hoveredPortalRef.current = portalHit;
      if (portalHit) {
        hoveredRef.current = null;
        hoveredSubsystemRef.current = null;
      } else {
        // existing module vertex + subsystem hit-test
      }
```

In `onPointerUp` click handler, add portal click BEFORE module vertex click:

```typescript
      // Check portals first
      for (const pp of portalPositionsRef.current) {
        const d = Math.sqrt((x - pp.x) ** 2 + (y - pp.y) ** 2);
        if (d < 12) {
          if (openEntity?.id === pp.id) {
            closeEntity();
          } else {
            closePanel();
            setOpenEntity({ type: 'portal', id: pp.id, x, y });
          }
          return;
        }
      }
```

- [ ] **Step 4: Update EntityPanel props in JSX**

Pass `portalHealth` to `EntityPanel`:
```tsx
          portalHealth={portalHealthRef?.current ?? {}}
```

Update `openEntity` state type to include portal:
```typescript
  const [openEntity, setOpenEntity] = useState<{ type: 'module' | 'portal'; id: string; x: number; y: number } | null>(null);
```

- [ ] **Step 5: Wire usePortalHealth in CortexBrainViz**

In `web/cortex/components/CortexBrainViz.tsx`:

Add import:
```typescript
import { usePortalHealth } from '../hooks/usePortalHealth';
```

In `CortexBrainVizInner`, after `moduleStatsRef`:
```typescript
  const portalHealthRef = usePortalHealth();
```

Pass to `InteractiveBrain`:
```tsx
            portalHealthRef={portalHealthRef}
```

- [ ] **Step 6: Run all tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveBrain.tsx web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): wire portal nodes into brain — positions, hit-testing, panels"
```

---

### Task 6: Final verification

- [ ] **Step 1: Run all tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 2: Visual smoke test**

Open Cortex portal:
1. Verify 18 cyan dots orbiting outside the dodecahedron
2. Verify each dot has a health status inner dot (green/red/gray)
3. Verify labels beside each portal node
4. Hover a portal — verify dot enlarges, full name + port shown
5. Click a portal — verify EntityPanel opens with name, description, status, "Open Portal" link
6. Click "Open Portal" — verify it opens in new tab
7. Verify module vertices and subsystem neurons still work
8. Verify the parallax shifts portal nodes slightly as brain rotates
