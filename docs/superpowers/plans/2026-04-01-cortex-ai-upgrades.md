# Cortex AI Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four visual/interactive upgrades to Cortex AI — constellation cluster groupings for portal nodes, music panel with shuffle and queue/playlist, draggable floating sub-windows for node previews, and an animated color-wheel saturn ring.

**Architecture:** All changes are frontend-only in `web/cortex/`. BrainRenderer.ts is a pure Canvas 2D draw function receiving `BrainRenderState` — the color ring extends that interface. InteractiveBrain.tsx orchestrates animation refs, portal overlay canvas, entity panels, and the render loop. EntityPanel.tsx gets drag-to-move via pointer capture on its titlebar. MusicPlayerPopup.tsx gains shuffle state and a collapsible queue panel.

**Tech Stack:** React 19, Next.js 15, Canvas 2D, TypeScript, Tailwind CSS, HSL color model

---

### Task 1: Constellation Clusters — Group Portal Nodes by Category

**Files:**
- Modify: `web/cortex/lib/tesseract/topologyConfig.ts` lines 1–35
- Modify: `web/cortex/components/tesseract/InteractiveBrain.tsx` lines 494–518 (portal canvas section inside animation loop)

**Context:** `topologyConfig.ts` defines 12 `PortalNode` entries spread at evenly-spaced angles. `InteractiveBrain.tsx` renders them on a separate overlay canvas inside the `loop` function (lines 481–520). All portal dots currently use `const CN = [103, 232, 249]` (uniform cyan, line 494).

- [ ] **Step 1: Add cluster field to PortalNode interface, define cluster metadata, reorganize portal angles**

Replace the `PortalNode` interface and the entire `PORTAL_NODES` array in `topologyConfig.ts`:

```typescript
// web/cortex/lib/tesseract/topologyConfig.ts — replace lines 1–35

export type PortalCluster = 'market' | 'studio' | 'core';

export interface PortalNode {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  angle: number;
  radius: number;
  subsystems: number[];
  cluster: PortalCluster;
}

export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure' | 'governance';
  vertexIndex: number;
  subsystems: number[];
}

export const PORTAL_CLUSTER_COLORS: Record<PortalCluster, [number, number, number]> = {
  market: [251, 191,  36],  // amber  — commerce/trade
  studio: [244, 114, 182],  // pink   — creation/production
  core:   [103, 232, 249],  // cyan   — platform/community/AI
};

export const PORTAL_CLUSTER_LABELS: Record<PortalCluster, string> = {
  market: 'MARKET',
  studio: 'STUDIO',
  core:   'CORE',
};

// Portals regrouped into 3 arcs: MARKET (right, 0.2–1.4 rad),
// STUDIO (bottom, 1.9–3.1 rad), CORE (top-left, 3.6–5.0 rad)
// NOTE: custom drag-positions saved in localStorage ('cortex-portal-positions')
// from before this update will be stale — clear localStorage if positions look wrong.
export const PORTAL_NODES: PortalNode[] = [
  // ── MARKET cluster ────────────────────────────────────────────────────────
  { id: 'marketplace',      name: 'Marketplace',      shortName: 'Market',    description: 'Discover, collect, and trade verified artwork',       port: 3100, angle: 0.20, radius: 280, subsystems: [3, 4, 5],       cluster: 'market' },
  { id: 'arc-exchange',     name: 'ARC Exchange',      shortName: 'Exchange',  description: 'ARC token marketplace and trading',                   port: 4400, angle: 0.60, radius: 280, subsystems: [5, 3, 11],      cluster: 'market' },
  { id: 'gallery-exchange', name: 'Gallery Exchange',  shortName: 'Gallery',   description: 'Fractional art trading platform',                     port: 4300, angle: 1.00, radius: 280, subsystems: [5, 11, 3],      cluster: 'market' },
  { id: 'licensing-portal', name: 'Licensing Portal',  shortName: 'Licensing', description: 'Enterprise licensing deals and contracts',            port: 4200, angle: 1.40, radius: 280, subsystems: [11, 5, 4],      cluster: 'market' },
  // ── STUDIO cluster ────────────────────────────────────────────────────────
  { id: 'eagle-customer',   name: 'Eagle Customer',    shortName: 'Print',     description: 'Print job submission and tracking',                   port: 3800, angle: 1.90, radius: 280, subsystems: [3, 7],           cluster: 'studio' },
  { id: 'eagle-merch',      name: 'Eagle Merch',       shortName: 'Merch',     description: 'Custom merch design studio and shop',                 port: 3850, angle: 2.30, radius: 280, subsystems: [3, 7, 8, 14],   cluster: 'studio' },
  { id: 'chroma-public',    name: 'Chroma Public',     shortName: 'Chroma',    description: 'Public capture booking and intake',                   port: 3900, angle: 2.70, radius: 280, subsystems: [3, 7],           cluster: 'studio' },
  { id: 'artist-portal',    name: 'Artist Portal',     shortName: 'Artist',    description: 'Creator dashboard — earnings, production, analytics', port: 3200, angle: 3.10, radius: 280, subsystems: [3, 1, 4, 12],   cluster: 'studio' },
  // ── CORE cluster ──────────────────────────────────────────────────────────
  { id: 'arc-community',    name: 'ARC Community',     shortName: 'Community', description: 'Community forums, workspaces, and reputation',        port: 3055, angle: 3.60, radius: 280, subsystems: [4, 1, 6],       cluster: 'core'   },
  { id: 'developer-portal', name: 'Developer Portal',  shortName: 'Dev',       description: 'API documentation and developer console',             port: 4100, angle: 4.00, radius: 280, subsystems: [14, 4, 15],     cluster: 'core'   },
  { id: 'public-portal',    name: 'Trust Center',      shortName: 'Trust',     description: 'Public-facing information and trust center',          port: 3400, angle: 4.40, radius: 280, subsystems: [4, 12],          cluster: 'core'   },
  { id: 'cortex',           name: 'Cortex Lab',        shortName: 'Lab',       description: 'AI experimentation environment',                      port: 3960, angle: 5.00, radius: 280, subsystems: [13, 6, 4],      cluster: 'core'   },
];
```

- [ ] **Step 2: Run TypeScript check — only errors should be in InteractiveBrain/EntityPanel for now**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project cortex/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: any errors will reference InteractiveBrain.tsx (which still imports the old data shape) — that's fine. Zero errors from `topologyConfig.ts` itself.

- [ ] **Step 3: Update portal canvas rendering in InteractiveBrain.tsx — cluster-colored dots + constellation lines**

At the top of `InteractiveBrain.tsx`, add to the existing import from topologyConfig:

```typescript
import { SUBSYSTEM_NEURONS, MODULE_NEURONS, PORTAL_NODES, PORTAL_CLUSTER_COLORS, PORTAL_CLUSTER_LABELS, type PortalCluster } from '../../lib/tesseract/topologyConfig';
```

In the animation loop (around line 494), replace the portal canvas drawing block (lines 494–518) with:

```typescript
          const dpr2 = window.devicePixelRatio || 1;
          const pRect = pCvs.getBoundingClientRect();
          if (pCvs.width !== Math.round(pRect.width * dpr2) || pCvs.height !== Math.round(pRect.height * dpr2)) {
            pCvs.width = pRect.width * dpr2;
            pCvs.height = pRect.height * dpr2;
            pCtx.setTransform(dpr2, 0, 0, dpr2, 0, 0);
          }
          pCtx.clearRect(0, 0, pRect.width, pRect.height);

          // ── Constellation cluster lines ────────────────────────────────
          // Group portal screen positions by cluster, draw dashed connecting lines
          const clusterGroups: Record<PortalCluster, Array<{ x: number; y: number }>> = { market: [], studio: [], core: [] };
          for (const pp of portalPositionsRef.current) {
            const node = PORTAL_NODES.find(p => p.id === pp.id);
            if (node) clusterGroups[node.cluster].push({ x: pp.x, y: pp.y });
          }
          for (const [ck, pts] of Object.entries(clusterGroups) as [PortalCluster, Array<{x:number;y:number}>][]) {
            if (pts.length < 2) continue;
            const [cr, cg, cb] = PORTAL_CLUSTER_COLORS[ck];
            pCtx.beginPath();
            pCtx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) pCtx.lineTo(pts[i].x, pts[i].y);
            pCtx.strokeStyle = `rgba(${cr},${cg},${cb},0.18)`;
            pCtx.lineWidth = 0.8;
            pCtx.setLineDash([3, 6]);
            pCtx.stroke();
            pCtx.setLineDash([]);
            // Cluster label at centroid, pushed outward from brain center
            const centX = pts.reduce((s, p) => s + p.x, 0) / pts.length;
            const centY = pts.reduce((s, p) => s + p.y, 0) / pts.length;
            const bcX = pRect.width / 2;
            const bcY = pRect.height * 0.46;
            const dist = Math.hypot(centX - bcX, centY - bcY) || 1;
            const labelScale = (dist + 24) / dist;
            pCtx.font = '7px "JetBrains Mono", monospace';
            pCtx.textAlign = 'center';
            pCtx.fillStyle = `rgba(${cr},${cg},${cb},0.38)`;
            pCtx.fillText(PORTAL_CLUSTER_LABELS[ck], bcX + (centX - bcX) * labelScale, bcY + (centY - bcY) * labelScale);
            pCtx.textAlign = 'left';
          }

          // ── Portal node dots (cluster-colored) ────────────────────────
          for (const pp of portalPositionsRef.current) {
            const isH = hoveredPortalRef.current === pp.id;
            const dr = isH ? 7 : 5;
            const node = PORTAL_NODES.find(p => p.id === pp.id);
            const [nr, ng, nb] = node ? PORTAL_CLUSTER_COLORS[node.cluster] : [103, 232, 249] as [number, number, number];
            // Outer glow halo
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, dr * 2, 0, Math.PI * 2);
            pCtx.fillStyle = `rgba(${nr},${ng},${nb},0.08)`; pCtx.fill();
            // Core dot
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, dr, 0, Math.PI * 2);
            pCtx.fillStyle = `rgba(${nr},${ng},${nb},0.8)`; pCtx.fill();
            // Health status dot
            const hc = pp.status === 'online' ? '#4ade80' : pp.status === 'offline' ? '#ef4444' : '#888';
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, isH ? 3 : 2, 0, Math.PI * 2);
            pCtx.fillStyle = hc; pCtx.fill();
            // Short name label
            if (node) {
              pCtx.font = `${isH ? 'bold ' : ''}10px 'JetBrains Mono', monospace`;
              pCtx.fillStyle = `rgba(${nr},${ng},${nb},${isH ? 0.9 : 0.6})`;
              if (pp.x < pRect.width / 2) {
                pCtx.textAlign = 'right';
                pCtx.fillText(node.shortName, pp.x - dr - 8, pp.y + 3);
              } else {
                pCtx.textAlign = 'left';
                pCtx.fillText(node.shortName, pp.x + dr + 8, pp.y + 3);
              }
              pCtx.textAlign = 'left';
            }
          }
```

> Note: the `if (pCvs)` / `if (pCtx)` wrappers from the original (lines 483–485) are unchanged — paste this block *inside* those guards, replacing the original content of the inner `pCtx` block.

- [ ] **Step 4: TypeScript check — 0 errors**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project cortex/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: 0 errors.

- [ ] **Step 5: Verify visually**

Open Cortex (`http://localhost:3960`). Portal nodes should appear color-coded — amber for market cluster (right arc), pink for studio (bottom arc), cyan for core (top-left arc). Thin dashed lines should connect adjacent nodes within each cluster, with faint cluster labels at the centroid of each group.

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/lib/tesseract/topologyConfig.ts \
        web/cortex/components/tesseract/InteractiveBrain.tsx
git commit -m "feat(cortex): constellation clusters — portal nodes grouped into market/studio/core with colored dots, dashed constellation lines, and cluster labels"
```

---

### Task 2: Music Panel Upgrade — Shuffle Toggle + Queue/Playlist

**Files:**
- Modify: `web/cortex/components/MusicPlayerPopup.tsx` (full 163-line file)

**Context:** Current popup has: now-playing info, progress bar, prev/play/next controls, volume slider. The `route.ts` proxy already forwards any action string to the backend — no changes needed there. The backend music service should support `shuffle` (POST) and `queue` (GET) actions; if it doesn't, UI degrades gracefully.

- [ ] **Step 1: Extend types and add shuffle + queue state**

Near the top of `MusicPlayerPopup.tsx`, replace the `NowPlaying` interface and add the `QueueTrack` type:

```typescript
interface NowPlaying {
  state: string;
  name: string | null;
  artist: string | null;
  album: string | null;
  volume: number;
  position?: number;
  duration?: number;
  shuffle?: boolean;
}

interface QueueTrack {
  name: string;
  artist: string | null;
  isCurrent?: boolean;
}
```

Inside the `MusicPlayerPopup` component body, after the existing `const [vol, setVol]` line, add:

```typescript
  const [shuffle, setShuffle] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [queue, setQueue] = useState<QueueTrack[]>([]);
```

- [ ] **Step 2: Update fetchNowPlaying to sync shuffle, add toggleShuffle + fetchQueue**

Replace the existing `fetchNowPlaying` callback:

```typescript
  const fetchNowPlaying = useCallback(async () => {
    try {
      const res = await musicGet();
      if (res.ok && res.data) {
        setNp(res.data);
        setVol(res.data.volume ?? 50);
        if (res.data.shuffle !== undefined) setShuffle(Boolean(res.data.shuffle));
      }
    } catch { /* music app not running */ }
  }, []);
```

After the existing `const prevTrack = ...` line, add:

```typescript
  const toggleShuffle = async () => {
    const next = !shuffle;
    setShuffle(next); // optimistic
    try {
      const res = await musicPost('shuffle');
      if (res.ok && res.data?.shuffle !== undefined) setShuffle(Boolean(res.data.shuffle));
    } catch { /* ignore */ }
  };

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/music?action=queue');
      const data = await res.json();
      if (data.ok && Array.isArray(data.data?.tracks)) setQueue(data.data.tracks as QueueTrack[]);
    } catch { /* queue unavailable */ }
  }, []);
```

- [ ] **Step 3: Replace the transport controls block with shuffle + prev/play/next + queue toggle row**

Find and replace the existing transport controls `<div>` (the `flex items-center justify-center gap-6 py-3` div and its three buttons):

```tsx
          {/* Transport controls — shuffle | prev/play/next | queue */}
          <div className="flex items-center justify-between px-5 py-2">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              title={shuffle ? 'Shuffle: On' : 'Shuffle: Off'}
              className="transition-colors"
            >
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="currentColor"
                className={shuffle ? 'text-cyan-400' : 'text-arc-text-3 hover:text-arc-text-1 transition-colors'}
              >
                <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>
              </svg>
            </button>

            {/* Prev / Play-Pause / Next */}
            <div className="flex items-center gap-6">
              <button onClick={prevTrack} className="text-arc-text-3 hover:text-arc-text-1 transition-colors" title="Previous">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
              </button>
              <button
                onClick={togglePlay}
                className="w-10 h-10 rounded-full border border-arc-gold-border/30 bg-arc-gold-dim/10 flex items-center justify-center text-arc-gold-1 hover:bg-arc-gold-dim/20 transition-all hover:scale-105"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                )}
              </button>
              <button onClick={nextTrack} className="text-arc-text-3 hover:text-arc-text-1 transition-colors" title="Next">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
              </button>
            </div>

            {/* Queue toggle */}
            <button
              onClick={() => { setShowQueue(s => !s); if (!showQueue) fetchQueue(); }}
              title="Show queue"
              className="transition-colors"
            >
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="currentColor"
                className={showQueue ? 'text-cyan-400' : 'text-arc-text-3 hover:text-arc-text-1 transition-colors'}
              >
                <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>
              </svg>
            </button>
          </div>
```

- [ ] **Step 4: Add queue/playlist drawer — insert after the volume slider div, before the outer card div closes**

```tsx
          {/* Queue/playlist drawer */}
          {showQueue && (
            <div className="border-t border-white/10 max-h-48 overflow-y-auto">
              {queue.length === 0 ? (
                <p className="text-[11px] text-arc-text-3 text-center py-3">No queue data</p>
              ) : (
                <ul>
                  {queue.map((track, i) => (
                    <li
                      key={i}
                      className={`flex items-center gap-2 px-4 py-2 text-[11px] border-b border-white/5 last:border-0 ${track.isCurrent ? 'bg-cyan-400/10' : 'hover:bg-white/5'}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${track.isCurrent ? 'bg-cyan-400' : ''}`} />
                      <span className="truncate text-arc-text-1">{track.name}</span>
                      {track.artist && (
                        <span className="text-arc-text-3 shrink-0 ml-auto text-[10px]">{track.artist}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
```

- [ ] **Step 5: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project cortex/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/MusicPlayerPopup.tsx
git commit -m "feat(cortex): music panel — shuffle toggle, queue/playlist drawer"
```

---

### Task 3: Draggable Floating Sub-Windows for Node Previews

**Files:**
- Modify: `web/cortex/components/tesseract/EntityPanel.tsx` (lines 104–113, 124–171, position block, useEffect)
- Modify: `web/cortex/components/tesseract/InteractiveBrain.tsx` (lines 64–65, 206–268, 273–340, 641–656)

**Context:** EntityPanel currently renders as an `absolute` panel inside a `fixed inset-0` wrapper, closes on outside-click, and only one can be open at a time (`openEntity` is a single nullable value). The goal is: draggable titlebar, no outside-click-close, up to 4 windows open simultaneously with z-index stacking.

- [ ] **Step 1: Add drag state + pointer handlers + `onFocus`/`zIndex` props to EntityPanel**

Update the `EntityPanelProps` interface (around line 104):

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
  onFocus?: () => void;   // called when window is clicked (bring to front)
  zIndex?: number;        // controlled by parent for stacking order
}
```

At the top of the `EntityPanel` function body, replace the existing `useEffect` that closes on outside-click and the position variables with:

```typescript
  const isPortal = entityType === 'portal';
  const panelW = isPortal ? 320 : 260;
  const vw = containerRect.width;
  const vh = containerRect.height;
  const maxPanelH = Math.min(isPortal ? 380 : 340, vh - 16);

  // Compute initial position (prefer right-of-anchor, clamp to viewport)
  const initLeft = (() => {
    let l = anchorX + 20;
    if (l + panelW > vw - 8) l = anchorX - panelW - 20;
    if (l < 8) l = 8;
    if (l + panelW > vw - 8) l = vw - panelW - 8;
    return l;
  })();
  const initTop = (() => {
    let t = anchorY < maxPanelH / 2 + 8 ? anchorY + 20 : anchorY - maxPanelH / 2;
    if (t < 8) t = 8;
    if (t + maxPanelH > vh - 8) t = vh - maxPanelH - 8;
    return t;
  })();

  const [pos, setPos] = useState({ x: initLeft, y: initTop });
  const isDragging = useRef(false);
  const dragOrigin = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  const onTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    isDragging.current = true;
    dragOrigin.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocus?.();
  };

  const onTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current) return;
    const nx = dragOrigin.current.px + e.clientX - dragOrigin.current.mx;
    const ny = dragOrigin.current.py + e.clientY - dragOrigin.current.my;
    setPos({
      x: Math.max(0, Math.min(vw - panelW, nx)),
      y: Math.max(0, Math.min(vh - 40, ny)),
    });
  };

  const onTitlePointerUp = () => { isDragging.current = false; };
```

> Remove the old `useEffect` that adds/removes a `mousedown` handler for outside-click-close entirely.

- [ ] **Step 2: Update the outer wrapper div and titlebar in EntityPanel**

For the **portal panel** outer div (around line 192), change to:

```tsx
      <div
        ref={panelRef}
        className="fixed"
        style={{ left: pos.x, top: pos.y, width: panelW, zIndex: zIndex ?? 50, animation: 'fadeZoomIn 200ms ease-out' }}
        onPointerDown={() => onFocus?.()}
      >
```

For the **portal panel header** div (the `flex items-center justify-between px-4 py-3 border-b ...` div), add drag handlers:

```tsx
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-cyan-400/15"
            style={{ cursor: 'grab' }}
            onPointerDown={onTitlePointerDown}
            onPointerMove={onTitlePointerMove}
            onPointerUp={onTitlePointerUp}
          >
```

Apply the same changes to the **module panel** outer div (around line 303) and its header (around line 317):

```tsx
      // Module panel outer div:
      <div
        ref={panelRef}
        className="fixed"
        style={{ left: pos.x, top: pos.y, width: panelW, zIndex: zIndex ?? 50, animation: 'fadeZoomIn 200ms ease-out' }}
        onPointerDown={() => onFocus?.()}
      >
      // Module panel header:
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-arc-gold-border/15"
            style={{ cursor: 'grab' }}
            onPointerDown={onTitlePointerDown}
            onPointerMove={onTitlePointerMove}
            onPointerUp={onTitlePointerUp}
          >
```

- [ ] **Step 3: Change openEntity to openWindows array in InteractiveBrain.tsx**

Replace lines 64–65 (the `openEntity` state and `closeEntity` callback) with:

```typescript
  const [openWindows, setOpenWindows] = useState<Array<{ type: 'module' | 'portal'; id: string; x: number; y: number; z: number }>>([]);

  const closeWindow = useCallback((id: string) => {
    setOpenWindows(ws => ws.filter(w => w.id !== id));
  }, []);

  const focusWindow = useCallback((id: string) => {
    setOpenWindows(ws => {
      const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
      return ws.map(w => w.id === id ? { ...w, z: maxZ + 1 } : w);
    });
  }, []);

  const openWindow = useCallback((type: 'module' | 'portal', id: string, x: number, y: number) => {
    setOpenWindows(ws => {
      if (ws.some(w => w.id === id)) {
        // Bring existing window to front
        const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
        return ws.map(w => w.id === id ? { ...w, z: maxZ + 1 } : w);
      }
      if (ws.length >= 4) return ws; // max 4 windows
      const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
      return [...ws, { type, id, x, y, z: maxZ + 1 }];
    });
  }, []);
```

- [ ] **Step 4: Update click handlers in onPointerUp and portal drag handler**

In `onPointerUp` (lines 206–268), replace the portal and module click logic:

```typescript
      // Portal click — was: if (openEntity?.id === pp.id) { closeEntity() } else { setOpenEntity(...) }
      // Replace with:
      if (openWindows.some(w => w.id === pp.id)) {
        closeWindow(pp.id);
      } else {
        closePanel();
        openWindow('portal', pp.id, x, y);
      }

      // Module click — was: if (openEntity?.id === mod.id) { closeEntity() } else { setOpenEntity(...) }
      // Replace with:
      if (openWindows.some(w => w.id === mod.id)) {
        closeWindow(mod.id);
      } else {
        openWindow('module', mod.id, x, y);
      }

      // Click on empty canvas (line 264-266) — was: closePanel(); closeEntity();
      // Replace with:
      closePanel();
      // (don't close all windows on empty click — user explicitly closes via X)
```

In the portal drag handler `useEffect` (lines 273–340), replace lines 321–327:

```typescript
          // Was: if (openEntity?.id === drag.id) { closeEntity(); } else { ... setOpenEntity(...) }
          // Replace with:
          if (openWindows.some(w => w.id === drag.id)) {
            closeWindow(drag.id);
          } else {
            setOpenPanel(null);
            openWindow('portal', drag.id, pp.x, pp.y);
          }
```

Update the `useEffect` dependency arrays:
- `onPointerUp` useCallback deps (line 268): replace `[openPanel, openEntity, closePanel, closeEntity]` with `[openPanel, openWindows, closePanel, closeWindow, openWindow]`
- Portal drag `useEffect` deps (line 340): replace `[openEntity, closeEntity]` with `[openWindows, closeWindow, openWindow]`

- [ ] **Step 5: Update JSX render — replace single EntityPanel with map over openWindows**

Replace lines 641–656 (the `{openEntity && showCube && ...}` block) with:

```tsx
      {showCube && openWindows.map(win => (
        <EntityPanel
          key={win.id}
          entityType={win.type}
          entityId={win.id}
          anchorX={win.x}
          anchorY={win.y}
          containerRect={new DOMRect(0, 0, window.innerWidth, window.innerHeight)}
          moduleStats={moduleStatsRef?.current ?? {}}
          portalHealth={portalHealthRef?.current ?? {}}
          onClose={() => closeWindow(win.id)}
          onFocus={() => focusWindow(win.id)}
          zIndex={50 + win.z}
        />
      ))}
```

- [ ] **Step 6: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project cortex/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/tesseract/EntityPanel.tsx \
        web/cortex/components/tesseract/InteractiveBrain.tsx
git commit -m "feat(cortex): node previews become draggable floating sub-windows, up to 4 open simultaneously with z-stacking"
```

---

### Task 4: Saturn Ring — Color Wheel Pattern + Wave Motion

**Files:**
- Modify: `web/cortex/lib/tesseract/BrainRenderer.ts` lines 41–59 (BrainRenderState interface) and lines 340–422 (saturn ring draw section)
- Modify: `web/cortex/components/tesseract/InteractiveBrain.tsx` (add ringWavePhaseRef, advance in loop, pass to renderState)

**Context:** The saturn ring is drawn in `drawBrain()` at the `// 6c. Saturn ring` comment (line 340). The current implementation uses three fill/stroke passes all in solid cyan `rgba(103,232,249,...)`. Replace with: 180 color-wheel trapezoid segments (hue 0–360° cycling around the ellipse) whose band-width is modulated by a sine wave that rotates with `ringWavePhase`. Keep the Cassini band lines as silver-white strokes layered on top.

- [ ] **Step 1: Add `ringWavePhase` to BrainRenderState**

In `BrainRenderer.ts`, add one field to the `BrainRenderState` interface:

```typescript
  /** Advances each frame — drives sine wave that travels around the ring. */
  ringWavePhase?: number;
```

- [ ] **Step 2: Replace the saturn ring draw section (lines 340–422)**

Replace the entire `// 6c. Saturn ring` block (from `const bc = state.brainCenter;` at line 341 through `ctx.restore();` at line 421, inclusive) with:

```typescript
  // 6c. Saturn ring — color-wheel segments with wave-modulated band width
  const bc = state.brainCenter;
  const bs = state.brainScale ?? 131;
  if (bc) {
    const rcx = bc.x;
    const rcy = bc.y;
    const ringR    = bs * 2.172;
    const yScale   = 0.35;
    const shear    = 0.20;
    const outerR   = ringR * 1.15;
    const innerR   = ringR * 0.85;
    const midR     = (outerR + innerR) / 2;
    const halfBand = (outerR - innerR) / 2;
    // Tilt amplitude for depth normalization: max |yScale·sin − shear·cos|
    const TILT_AMP = Math.sqrt(yScale * yScale + shear * shear); // ≈ 0.403
    const CSEG     = 180;   // color segments
    const waveAmp  = halfBand * 0.40;  // ±40% band-width wave
    const waveFreq = 6;                 // 6 undulations per revolution
    const wavePhase = state.ringWavePhase ?? 0;

    ctx.save();
    ctx.translate(rcx, rcy);

    // ── Color-wheel trapezoid segments ────────────────────────────────────
    for (let i = 0; i < CSEG; i++) {
      const t1 = (i / CSEG) * Math.PI * 2;
      const t2 = ((i + 1) / CSEG) * Math.PI * 2;
      const hue = (i / CSEG) * 360; // 0° red → 360° red (full wheel)

      // Wave modulates band half-width independently at each angle
      const hw1 = halfBand + waveAmp * Math.sin(waveFreq * t1 + wavePhase);
      const hw2 = halfBand + waveAmp * Math.sin(waveFreq * t2 + wavePhase);

      // Ellipse transform: x(t,r) = r·cos(t),  y(t,r) = yScale·r·sin(t) − shear·r·cos(t)
      const ox1 = (midR + hw1) * Math.cos(t1);
      const oy1 = yScale * (midR + hw1) * Math.sin(t1) - shear * (midR + hw1) * Math.cos(t1);
      const ox2 = (midR + hw2) * Math.cos(t2);
      const oy2 = yScale * (midR + hw2) * Math.sin(t2) - shear * (midR + hw2) * Math.cos(t2);
      const ix1 = (midR - hw1) * Math.cos(t1);
      const iy1 = yScale * (midR - hw1) * Math.sin(t1) - shear * (midR - hw1) * Math.cos(t1);
      const ix2 = (midR - hw2) * Math.cos(t2);
      const iy2 = yScale * (midR - hw2) * Math.sin(t2) - shear * (midR - hw2) * Math.cos(t2);

      // Depth: yScale·sin(t) − shear·cos(t) ranges −TILT_AMP to +TILT_AMP
      // Positive y in canvas = bottom = ring front → brightest
      const ySinTilt = yScale * Math.sin(t1) - shear * Math.cos(t1);
      const depthFactor = (ySinTilt + TILT_AMP) / (2 * TILT_AMP); // 0=top → 1=bottom
      const alpha = 0.08 + 0.65 * depthFactor;

      ctx.beginPath();
      ctx.moveTo(ox1, oy1);
      ctx.lineTo(ox2, oy2);
      ctx.lineTo(ix2, iy2);
      ctx.lineTo(ix1, iy1);
      ctx.closePath();
      ctx.fillStyle = `hsla(${hue},85%,65%,${alpha})`;
      ctx.fill();
    }

    // ── Cassini-style band lines over the color wheel ─────────────────────
    const bandLines = [
      { r: ringR * 0.885, width: 0.8 },
      { r: ringR * 0.935, width: 1.2 },
      { r: ringR * 0.978, width: 0.6 },
      { r: ringR * 1.025, width: 1.0 },
      { r: ringR * 1.085, width: 0.7 },
    ];
    const STEPS = 128;
    for (const band of bandLines) {
      ctx.beginPath();
      for (let i = 0; i <= STEPS; i++) {
        const t = (i / STEPS) * Math.PI * 2;
        // Subtle wave on the bands (40% of fill wave amplitude)
        const rw = band.r + waveAmp * 0.4 * Math.sin(waveFreq * t + wavePhase);
        const x = rw * Math.cos(t);
        const y = yScale * rw * Math.sin(t) - shear * rw * Math.cos(t);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(255,255,255,0.20)`;
      ctx.lineWidth = band.width;
      ctx.stroke();
    }

    ctx.restore();
  }
```

- [ ] **Step 3: Add `ringWavePhaseRef` to InteractiveBrain and advance it in the loop**

In `InteractiveBrain.tsx`, near the other `useRef` declarations at the top of the component (around line 50–60), add:

```typescript
  const ringWavePhaseRef = useRef(0);
```

In the animation `loop` function, after `parallax.tick();` (around line 407), add:

```typescript
      // Advance ring wave phase (~1 full cycle every 3.5 seconds)
      ringWavePhaseRef.current = (ringWavePhaseRef.current + dt * 1.8) % (Math.PI * 2);
```

In the `renderState` object (lines 459–475), add:

```typescript
        ringWavePhase: ringWavePhaseRef.current,
```

- [ ] **Step 4: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project cortex/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: 0 errors.

- [ ] **Step 5: Visual verification**

Open Cortex (`http://localhost:3960`). The saturn ring should display a continuous color-wheel spectrum cycling red→orange→yellow→green→blue→purple→red around the ring's circumference. The band width should visibly undulate as a wave travels around the ring (6 peaks/troughs visible at once). The bottom arc of the ring should be brightest (most saturated). Silver Cassini-style band lines should be visible layered over the color.

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/lib/tesseract/BrainRenderer.ts \
        web/cortex/components/tesseract/InteractiveBrain.tsx
git commit -m "feat(cortex): saturn ring — animated color-wheel segments with wave-modulated band width"
```

---

## Self-Review

**Spec coverage:**
- "portal nodes become Constellation clusters by category" → Task 1 ✅ (3 clusters, cluster-colored dots, dashed constellation lines, cluster labels)
- "Music panel upgrade, shuffle, playlist etc." → Task 2 ✅ (shuffle toggle with icon, queue/playlist drawer)
- "Node Previews enlarge to interactive sub-windows like pop up windows within the canvas" → Task 3 ✅ (draggable via titlebar, fixed positioning, up to 4 open simultaneously, z-stacking)
- "Wave motion to saturn ring with color wheel type color pattern" → Task 4 ✅ (180-segment HSL color wheel, 6-cycle wave modulates band width, depth gradient preserved)

**Placeholder scan:** No TODOs, TBDs, or vague descriptions. All code blocks are complete.

**Type consistency:**
- `PortalCluster` type exported from topologyConfig.ts, imported in InteractiveBrain.tsx
- `onFocus?: () => void; zIndex?: number;` added to EntityPanelProps — both used correctly in InteractiveBrain map
- `openWindows` array type `Array<{type, id, x, y, z}>` — consistent across state declaration, openWindow callback, and JSX map
- `ringWavePhase?: number` added to BrainRenderState — correctly optional, defaults to `?? 0` in drawBrain
