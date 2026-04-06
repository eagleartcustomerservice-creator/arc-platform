'use client';

import React, { useRef, useEffect, useState, useCallback, memo, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { VERTICES, EDGES, VERTEX_COUNT, rotate3D, project3Dto2D, hitTestVertex, findEdgePath } from '../../lib/tesseract/DodecahedronGeometry';
import { BrainTrackball } from '../../lib/tesseract/BrainTrackball';
import { BrainEventBridge } from '../../lib/tesseract/BrainEventBridge';
import { drawBrain, type BrainRenderState, type SubsystemPosition } from '../../lib/tesseract/BrainRenderer';
import type { AmbientParticle, BurstParticle, BreathingHandle } from '../../lib/tesseract/types';
import type { ProjectedVertex } from '../../lib/tesseract/DodecahedronGeometry';
import { SUBSYSTEM_NEURONS, MODULE_NEURONS, PORTAL_NODES, PORTAL_CLUSTER_COLORS, PORTAL_CLUSTER_LABELS, type PortalCluster } from '../../lib/tesseract/topologyConfig';
import { SubsystemPanel } from './SubsystemPanel';
import { EntityPanel } from './EntityPanel';
import type { ModuleStatsData } from '../../hooks/useModuleStatsCortex';
import { useGestures } from '../../lib/tesseract/useGestures';
import { useParallax } from '../../lib/tesseract/useParallax';
import { useSoundscape } from '../../lib/tesseract/useSoundscape';
import { useMorphState } from '../../lib/tesseract/useMorphState';
import { MusicPlayerPopup } from '../MusicPlayerPopup';

interface InteractiveBrainProps {
  active: boolean;
  intensity: number;
  showCube: boolean;
  eventStream?: {
    events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
    latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
  };
  breathingRef?: React.RefObject<BreathingHandle | null>;
  intensitiesRef?: React.MutableRefObject<Float32Array>;
  moduleStatsRef?: React.RefObject<Record<string, ModuleStatsData>>;
  portalHealthRef?: React.RefObject<Record<string, 'online' | 'offline' | 'unknown'>>;
  /** Parallax layer offsets (from parent CortexBrainViz) */
  parallaxBrain?: React.RefObject<{ x: number; y: number }>;
  /** Whether the chat bar is visible — controls shift up to avoid overlap */
  chatBarVisible?: boolean;
  /** External overlay canvas for portal nodes (renders above sidebar/rail) */
  portalCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

function InteractiveBrainInner({ active, intensity, showCube, eventStream, breathingRef, intensitiesRef, moduleStatsRef, portalHealthRef, chatBarVisible = false, portalCanvasRef }: InteractiveBrainProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackballRef = useRef(new BrainTrackball());
  const bridgeRef = useRef(new BrainEventBridge());
  const ambientRef = useRef<AmbientParticle[]>([]);
  const burstsRef = useRef<BurstParticle[]>([]);
  const projectedRef = useRef<ProjectedVertex[]>([]);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const hoveredRef = useRef<number | null>(null);
  const processedEventsRef = useRef(new Set<string>());
  const subsystemPositionsRef = useRef<SubsystemPosition[]>([]);
  const hoveredSubsystemRef = useRef<number | null>(null);
  const portalPositionsRef = useRef<Array<{ id: string; x: number; y: number; status: 'online' | 'offline' | 'unknown'; cluster: PortalCluster; shortName: string }>>([]);
  const hoveredPortalRef = useRef<string | null>(null);
  // Custom portal positions (drag-and-drop) — stored as % of viewport
  const customPortalPositions = useRef<Record<string, { xPct: number; yPct: number }>>({});
  if (Object.keys(customPortalPositions.current).length === 0) {
    try { Object.assign(customPortalPositions.current, JSON.parse(localStorage.getItem('cortex-portal-positions') || '{}')); } catch {}
  }
  const draggingPortalRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  const [openPanel, setOpenPanel] = useState<{ vertexIndex: number; x: number; y: number } | null>(null);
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
        const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
        return ws.map(w => w.id === id ? { ...w, z: maxZ + 1 } : w);
      }
      if (ws.length >= 4) return ws;
      const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
      return [...ws, { type, id, x, y, z: maxZ + 1 }];
    });
  }, []);

  // ── Immersive features ──
  const soundscape = useSoundscape();
  const morph = useMorphState();
  const parallax = useParallax(600, 600);
  const canvasSize = useRef({ w: 600, h: 600 });

  // Stable viewport rect — allocated once so EntityPanel prop diffing works correctly
  const viewportRect = useMemo(() => new DOMRect(0, 0, window.innerWidth, window.innerHeight), []);

  // Gesture actions — self-contained (open chat, show tasks, etc.)
  const [gestureOverlay, setGestureOverlay] = useState<'command' | 'tasks' | 'ask' | null>(null);
  const gestures = useGestures(
    canvasSize.current.w / 2,
    canvasSize.current.h / 2,
    {
      onCircle: () => setGestureOverlay('command'),
      onSwipeUp: () => setGestureOverlay('tasks'),
      onDoubleTap: () => setGestureOverlay('ask'),
    },
  );

  // Wire bridge pulse handler
  useEffect(() => {
    bridgeRef.current.onPulse = (cmd) => {
      const path = findEdgePath(cmd.fromVertex, cmd.toVertex);
      burstsRef.current.push({
        path,
        pathIdx: 0,
        t: 0,
        speed: 1 / cmd.speed,
        color: cmd.color,
        trail: [],
      });
    };
  }, []);

  // Feed SSE events to bridge
  useEffect(() => {
    if (!eventStream?.latest) return;
    const key = `${eventStream.latest.type}-${eventStream.latest.timestamp}`;
    if (processedEventsRef.current.has(key)) return;
    processedEventsRef.current.add(key);
    if (processedEventsRef.current.size > 200) {
      const arr = [...processedEventsRef.current];
      processedEventsRef.current = new Set(arr.slice(-100));
    }
    bridgeRef.current.handleEvent(eventStream.latest);

    // Sound effects for events
    const t = eventStream.latest.type;
    if (t.includes('completed') || t.includes('approved')) soundscape.playEvent('task-complete');
    else if (t.includes('failed') || t.includes('blocked')) soundscape.playEvent('task-fail');
    else if (t.includes('goal') && t.includes('completed')) soundscape.playEvent('goal-complete');
    else if (t.includes('dispatched') || t.includes('agent')) soundscape.playEvent('agent-dispatch');
    else soundscape.playEvent('pulse');

    // Expand on activity — any real event means Cortex is active
    morph.setState('active');
    idleTimerRef.current = 0; // reset 30s idle countdown
  }, [eventStream?.latest, soundscape, morph]);

  // Morph idle timer — counts seconds since last real SSE event
  const idleTimerRef = useRef(0);
  const ringWavePhaseRef = useRef(0);

  // Demo pulse simulator — fires synthetic pulses when no real SSE data is flowing
  const demoTimerRef = useRef(0);
  const DEMO_EVENTS = [
    { type: 'agent:dispatched', timestamp: '', data: {} },
    { type: 'task:completed', timestamp: '', data: {} },
    { type: 'goal:progress', timestamp: '', data: {} },
    { type: 'goal:completed', timestamp: '', data: {} },
    { type: 'learning:experience', timestamp: '', data: {} },
    { type: 'task:failed', timestamp: '', data: {} },
  ] as const;

  const closePanel = useCallback(() => setOpenPanel(null), []);

  // Pointer handlers (trackball + gesture detection + parallax)
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    trackballRef.current.pointerDown(x, y);
    gestures.onPointerDown(x, y);
    // Toggle brain: click to expand when idle, click to contract when active
    if (morph.getState() === 'idle' && morph.progress() >= 1) {
      morph.setState('active');
      idleTimerRef.current = 0;
    } else if (morph.getState() === 'active' && morph.progress() >= 1) {
      morph.setState('idle');
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [gestures, morph]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Always feed parallax from mouse position
    parallax.onMouseMove(e.clientX, e.clientY, rect);

    if (trackballRef.current.state === 'dragging') {
      trackballRef.current.pointerMove(x, y);
      if (openPanel) closePanel();
      // Don't feed gestures during trackball drag
    } else {
      // Feed gestures only when NOT rotating
      gestures.onPointerMove(x, y);
      // Hit-test portals first (frontmost layer)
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
        // Hit-test subsystem neurons (10px radius)
        let subsystemHit: number | null = null;
        for (const sp of subsystemPositionsRef.current) {
          const d = Math.sqrt((x - sp.x) ** 2 + (y - sp.y) ** 2);
          if (d < 10) {
            subsystemHit = sp.index;
            break;
          }
        }
        hoveredSubsystemRef.current = subsystemHit;

        if (subsystemHit === null) {
          hoveredRef.current = hitTestVertex(x, y, projectedRef.current, 16);
        } else {
          hoveredRef.current = null;
        }
      }
    }
  }, [openPanel, closePanel]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    gestures.onPointerUp();
    idleTimerRef.current = 0; // reset idle countdown on interaction
    const wasClick = trackballRef.current.pointerUp();
    if (wasClick) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Check portals first
      for (const pp of portalPositionsRef.current) {
        const d = Math.sqrt((x - pp.x) ** 2 + (y - pp.y) ** 2);
        if (d < 12) {
          if (openWindows.some(w => w.id === pp.id)) {
            closeWindow(pp.id);
          } else {
            closePanel();
            openWindow('portal', pp.id, x, y);
          }
          return;
        }
      }

      // Hit-test subsystem neurons (10px radius)
      let subsystemHit: number | null = null;
      for (const sp of subsystemPositionsRef.current) {
        const d = Math.sqrt((x - sp.x) ** 2 + (y - sp.y) ** 2);
        if (d < 10) {
          subsystemHit = sp.index;
          break;
        }
      }

      if (subsystemHit !== null) {
        if (openPanel?.vertexIndex === subsystemHit) {
          closePanel();
        } else {
          setOpenPanel({ vertexIndex: subsystemHit, x, y });
        }
        return;
      }

      // Hit-test module vertices
      const hit = hitTestVertex(x, y, projectedRef.current, 16);
      if (hit !== null) {
        closePanel();
        // Find module id by vertex index
        const mod = MODULE_NEURONS.find(m => m.vertexIndex === hit);
        if (mod) {
          if (openWindows.some(w => w.id === mod.id)) {
            closeWindow(mod.id);
          } else {
            openWindow('module', mod.id, x, y);
          }
        }
      } else {
        closePanel();
      }
    }
  }, [openPanel, openWindows, closePanel, closeWindow, openWindow]);

  // Portal node drag + click handling
  const dragMovedRef = useRef(false);
  const dragStartPosRef = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const DRAG_THRESHOLD = 5; // pixels before drag starts
    const onDown = (e: PointerEvent) => {
      const pCvs = portalCanvasRef?.current;
      if (!pCvs) return;
      const rect = pCvs.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      for (const pp of portalPositionsRef.current) {
        if (Math.hypot(pp.x - mx, pp.y - my) < 14) {
          e.preventDefault();
          e.stopPropagation();
          draggingPortalRef.current = { id: pp.id, offsetX: pp.x - mx, offsetY: pp.y - my };
          dragMovedRef.current = false;
          dragStartPosRef.current = { x: e.clientX, y: e.clientY };
          pCvs.style.pointerEvents = 'auto';
          pCvs.setPointerCapture(e.pointerId);
          return;
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      const drag = draggingPortalRef.current;
      const pCvs = portalCanvasRef?.current;
      if (!drag || !pCvs) return;
      const dist = Math.hypot(e.clientX - dragStartPosRef.current.x, e.clientY - dragStartPosRef.current.y);
      if (dist < DRAG_THRESHOLD) return; // not a drag yet
      dragMovedRef.current = true;
      pCvs.style.cursor = 'grabbing';
      const rect = pCvs.getBoundingClientRect();
      const mx = e.clientX - rect.left + drag.offsetX;
      const my = e.clientY - rect.top + drag.offsetY;
      customPortalPositions.current[drag.id] = { xPct: mx / rect.width, yPct: my / rect.height };
    };
    const onUp = (e: PointerEvent) => {
      const pCvs = portalCanvasRef?.current;
      const drag = draggingPortalRef.current;
      if (drag && pCvs) {
        pCvs.style.pointerEvents = 'none';
        pCvs.style.cursor = '';
        pCvs.releasePointerCapture(e.pointerId);
        if (dragMovedRef.current) {
          // Was a drag — save position
          try { localStorage.setItem('cortex-portal-positions', JSON.stringify(customPortalPositions.current)); } catch {}
        } else {
          // Was a click — open entity panel
          const pp = portalPositionsRef.current.find(p => p.id === drag.id);
          if (pp) {
            if (openWindows.some(w => w.id === drag.id)) {
              closeWindow(drag.id);
            } else {
              setOpenPanel(null);
              openWindow('portal', drag.id, pp.x, pp.y);
            }
          }
        }
        draggingPortalRef.current = null;
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
    };
  }, [openWindows, closeWindow, openWindow]);

  // Animation loop
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    lastTimeRef.current = performance.now() / 1000;

    const loop = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - lastTimeRef.current, 0.1);
      lastTimeRef.current = now;

      trackballRef.current.update(dt);
      bridgeRef.current.tick(dt);

      // Breathing tick
      if (breathingRef?.current) {
        breathingRef.current.tick(dt);
      }

      // Demo pulses — fire every 2-5s when no real SSE events are coming in
      demoTimerRef.current -= dt;
      if (demoTimerRef.current <= 0) {
        const evt = DEMO_EVENTS[Math.floor(Math.random() * DEMO_EVENTS.length)];
        bridgeRef.current.handleEvent({ ...evt, timestamp: String(now) });
        demoTimerRef.current = 2 + Math.random() * 3;

        // Play sound on demo pulses too
        if (evt.type.includes('completed')) soundscape.playEvent('task-complete');
        else if (evt.type.includes('dispatched')) soundscape.playEvent('agent-dispatch');
        else soundscape.playEvent('pulse');
      }

      const angles = trackballRef.current.getCombinedAngles();

      // Tick morph + gestures
      morph.tick(dt);
      gestures.tickTrail(dt);

      // Contract back to idle after 30s of no real SSE events
      if (morph.getState() === 'active' && morph.progress() >= 1) {
        idleTimerRef.current += dt;
        if (idleTimerRef.current >= 30) {
          morph.setState('idle');
        }
      }

      // Update soundscape cognitive load from burst particle count
      const taskRatio = Math.min(1, burstsRef.current.length / 10);
      soundscape.setCognitiveLoad(taskRatio);

      // Tick parallax smoothing
      parallax.tick();
      // Advance ring wave phase (~1 full cycle every 3.5 seconds)
      ringWavePhaseRef.current = (ringWavePhaseRef.current + dt * 1.8) % (Math.PI * 2);

      const scale = 131 + intensity * 28;
      // Apply parallax offset to brain center (holographic depth effect)
      const pxOff = parallax.layers.current.brain;
      const cx = w / 2 + pxOff.x, cy = h * 0.46 + pxOff.y;
      canvasSize.current = { w, h };
      const bs = breathingRef?.current?.state.breathScale ?? 1.0;

      // Use morphed vertices instead of static VERTICES
      const morphedVerts = morph.getVertices();
      projectedRef.current = morphedVerts.map((v, idx) => {
        const rotated = rotate3D(v, angles);
        const p = project3Dto2D(rotated, 5, bs);
        return { x: cx + p.x * scale, y: cy + p.y * scale, depth: p.depth, index: idx };
      });

      const intensities = bridgeRef.current.getIntensities();
      const merged = new Float32Array(VERTEX_COUNT);
      for (let i = 0; i < VERTEX_COUNT; i++) {
        merged[i] = Math.min(1, Math.max(intensities[i] ?? 0, 0.15));
      }
      if (intensitiesRef) intensitiesRef.current = merged;

      // Compute subsystem neuron screen positions (circular inner ring)
      const subsystemPositions: SubsystemPosition[] = SUBSYSTEM_NEURONS.map(n => ({
        x: cx + Math.cos(n.angle) * n.radius + Math.sin(angles.y) * 3,
        y: cy + Math.sin(n.angle) * n.radius + Math.cos(angles.x) * 3,
        index: n.index,
      }));
      subsystemPositionsRef.current = subsystemPositions;

      const portalPositions = PORTAL_NODES.map(p => {
        const custom = customPortalPositions.current[p.id];
        let px: number, py: number;
        if (custom) {
          // Use saved custom position (percentage of viewport)
          px = custom.xPct * w;
          py = custom.yPct * h;
        } else {
          const pScale = scale / 131;
          px = cx + Math.cos(p.angle) * p.radius * pScale + Math.sin(angles.y) * 8;
          py = cy + Math.sin(p.angle) * p.radius * pScale + Math.cos(angles.x) * 8;
        }
        const health = portalHealthRef?.current?.[p.id] ?? 'unknown';
        return { id: p.id, x: px, y: py, status: health as 'online' | 'offline' | 'unknown', cluster: p.cluster, shortName: p.shortName };
      });
      portalPositionsRef.current = portalPositions;

      tickAmbient(ambientRef.current, dt, active, merged);
      tickBursts(burstsRef.current, dt, projectedRef.current);

      const renderState: BrainRenderState = {
        projected: projectedRef.current,
        intensities: merged,
        ambientParticles: ambientRef.current,
        burstParticles: burstsRef.current,
        hoveredVertex: hoveredRef.current,
        active,
        glowPhase: breathingRef?.current?.state.glowPhase,
        colorTemp: breathingRef?.current?.state.colorTemp,
        subsystemPositions,
        hoveredSubsystem: hoveredSubsystemRef.current,
        portalPositions: portalPositionsRef.current,
        hoveredPortal: hoveredPortalRef.current,
        brainCenter: { x: cx, y: cy },
        brainScale: scale,
        moduleStats: moduleStatsRef?.current ?? {},
        ringWavePhase: ringWavePhaseRef.current,
      };
      ctx.clearRect(0, 0, w, h);
      drawBrain(ctx, w, h, renderState);
      // Draw gesture trail overlay (circle/swipe visual feedback)
      gestures.drawTrail(ctx);

      // Draw portal nodes on the overlay canvas (above sidebar/rail panels)
      const pCvs = portalCanvasRef?.current;
      if (pCvs) {
        const pCtx = pCvs.getContext('2d');
        if (pCtx) {
          const dpr2 = window.devicePixelRatio || 1;
          const pRect = pCvs.getBoundingClientRect();
          if (pCvs.width !== Math.round(pRect.width * dpr2) || pCvs.height !== Math.round(pRect.height * dpr2)) {
            pCvs.width = pRect.width * dpr2;
            pCvs.height = pRect.height * dpr2;
            pCtx.setTransform(dpr2, 0, 0, dpr2, 0, 0);
          }
          pCtx.clearRect(0, 0, pRect.width, pRect.height);

          // ── Constellation cluster lines ────────────────────────────────
          const clusterGroups: Record<PortalCluster, Array<{ x: number; y: number }>> = { community: [], production: [], creative: [], governance: [], cortex: [] };
          for (const pp of portalPositionsRef.current) {
            clusterGroups[pp.cluster].push({ x: pp.x, y: pp.y });
          }
          for (const [ck, pts] of Object.entries(clusterGroups) as [PortalCluster, Array<{x:number;y:number}>][]) {
            if (pts.length < 2) continue;
            const [cr, cg, cb] = PORTAL_CLUSTER_COLORS[ck];
            pCtx.beginPath();
            pCtx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) pCtx.lineTo(pts[i].x, pts[i].y);
            pCtx.strokeStyle = `rgba(${cr},${cg},${cb},0.55)`;
            pCtx.lineWidth = 1.5;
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
            pCtx.font = '8px "JetBrains Mono", monospace';
            pCtx.textAlign = 'center';
            pCtx.fillStyle = `rgba(${cr},${cg},${cb},0.72)`;
            pCtx.fillText(PORTAL_CLUSTER_LABELS[ck], bcX + (centX - bcX) * labelScale, bcY + (centY - bcY) * labelScale);
            pCtx.textAlign = 'left';
          }

          pCtx.lineWidth = 1; // reset after constellation lines

          // ── Portal node dots (cluster-colored) ────────────────────────
          for (const pp of portalPositionsRef.current) {
            const isH = hoveredPortalRef.current === pp.id;
            const dr = isH ? 7 : 5;
            const [nr, ng, nb] = PORTAL_CLUSTER_COLORS[pp.cluster];
            // Outer glow halo
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, dr * 2, 0, Math.PI * 2);
            pCtx.fillStyle = `rgba(${nr},${ng},${nb},0.18)`; pCtx.fill();
            // Core dot
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, dr, 0, Math.PI * 2);
            pCtx.fillStyle = `rgba(${nr},${ng},${nb},1.0)`; pCtx.fill();
            // Health status dot
            const hc = pp.status === 'online' ? '#4ade80' : pp.status === 'offline' ? '#ef4444' : '#888';
            pCtx.beginPath(); pCtx.arc(pp.x, pp.y, isH ? 3 : 2, 0, Math.PI * 2);
            pCtx.fillStyle = hc; pCtx.fill();
            // Short name label
            pCtx.font = `${isH ? 'bold ' : ''}10px 'JetBrains Mono', monospace`;
            pCtx.fillStyle = `rgba(${nr},${ng},${nb},${isH ? 1.0 : 0.9})`;
            if (pp.x < pRect.width / 2) {
              pCtx.textAlign = 'right';
              pCtx.fillText(pp.shortName, pp.x - dr - 8, pp.y + 3);
            } else {
              pCtx.textAlign = 'left';
              pCtx.fillText(pp.shortName, pp.x + dr + 8, pp.y + 3);
            }
            pCtx.textAlign = 'left';
          }
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [active, intensity]);

  const containerRect = containerRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 800, 600);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const resetCanvas = useCallback(() => {
    setOpenWindows([]);
    customPortalPositions.current = {};
    try { localStorage.removeItem('cortex-portal-positions'); } catch {}
    setContextMenu(null);
  }, []);

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [musicPopupOpen, setMusicPopupOpen] = useState(false);
  const musicBtnRef = useRef<HTMLButtonElement>(null);
  const toggleSound = useCallback(() => {
    const enabled = soundscape.toggle();
    setSoundEnabled(enabled);
  }, [soundscape]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{
          opacity: showCube ? 1 : 0,
          transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1)',
          cursor: trackballRef.current.state === 'dragging' ? 'grabbing' : 'grab',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={onContextMenu}
      />
      {/* Controls overlay — shifts up when chat bar appears */}
      {showCube && (
        <div
          className="absolute z-30 flex items-center gap-2 transition-all duration-500 ease-in-out"
          style={{ bottom: '16px', left: '50%', transform: 'translateX(calc(-50% + 20px))' }}
        >
          {/* Music control */}
          <button
            ref={musicBtnRef}
            onClick={() => setMusicPopupOpen(p => !p)}
            className="w-9 h-9 rounded-lg border border-arc-gold-border/25 bg-[rgba(12,12,12,0.85)] flex items-center justify-center text-sm hover:border-arc-gold-border/50 transition-all hover:scale-105"
            title="Music controls"
          >
            <svg className="w-4 h-4 text-cyan-400" fill="currentColor" viewBox="0 0 24 24"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55C7.79 13 6 14.79 6 17s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>
          </button>
          {/* Ambient sound toggle */}
          <button
            onClick={toggleSound}
            className="w-9 h-9 rounded-lg border border-arc-gold-border/25 bg-[rgba(12,12,12,0.85)] flex items-center justify-center text-sm hover:border-arc-gold-border/50 transition-all hover:scale-105"
            title={soundEnabled ? 'Mute ambient audio' : 'Enable ambient audio'}
          >
            {soundEnabled ? (
              <svg className="w-4 h-4 text-arc-gold-1" fill="currentColor" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
            ) : (
              <svg className="w-4 h-4 text-arc-text-3/60" fill="currentColor" viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0021 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 003.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>
            )}
          </button>
          {/* Activity indicator */}
          {morph.getState() === 'active' && (
            <div className="h-9 px-3 rounded-lg border border-arc-gold-border/15 bg-[rgba(12,12,12,0.85)] flex items-center gap-2 text-[10px] text-arc-gold-2/70 uppercase tracking-wider">
              <div className="w-1.5 h-1.5 rounded-full bg-arc-gold-1 animate-pulse" />
              active
            </div>
          )}
        </div>
      )}
      {/* Gesture overlay panels */}
      {gestureOverlay && showCube && (
        <div className="absolute inset-0 z-40 flex items-center justify-center" onClick={() => setGestureOverlay(null)}>
          <div className="rounded-xl border border-arc-gold-border/30 bg-[rgba(8,8,8,0.95)] shadow-2xl p-6 max-w-sm" onClick={e => e.stopPropagation()}>
            {gestureOverlay === 'command' && (
              <>
                <h3 className="text-sm font-semibold text-arc-gold-2 mb-3">Command Palette</h3>
                <p className="text-[11px] text-arc-text-3 mb-2">Draw a circle on the brain to open this.</p>
                <div className="space-y-1.5 text-[11px] text-arc-text-2">
                  <div className="px-3 py-1.5 rounded bg-arc-gold-dim/[0.06] cursor-pointer hover:bg-arc-gold-dim/10" onClick={() => { toggleSound(); setGestureOverlay(null); }}>{soundEnabled ? 'Mute Sound' : 'Enable Sound'}</div>
                  <div className="px-3 py-1.5 rounded bg-arc-gold-dim/[0.06] cursor-pointer hover:bg-arc-gold-dim/10" onClick={() => { morph.setState(morph.getState() === 'active' ? 'idle' : 'active'); setGestureOverlay(null); }}>{morph.getState() === 'active' ? 'Condense Brain' : 'Expand Brain'}</div>
                </div>
              </>
            )}
            {gestureOverlay === 'tasks' && (
              <>
                <h3 className="text-sm font-semibold text-arc-gold-2 mb-3">Recent Activity</h3>
                <p className="text-[11px] text-arc-text-3 mb-2">Swipe up on the brain to see this.</p>
                <div className="space-y-1 text-[11px] text-arc-text-2 max-h-48 overflow-y-auto">
                  {(eventStream?.events ?? []).slice(0, 10).map((e, i) => (
                    <div key={i} className="px-3 py-1.5 rounded bg-arc-gold-dim/[0.04] flex justify-between">
                      <span className="text-arc-gold-1/80">{e.type}</span>
                      <span className="text-arc-text-3">{new Date(e.timestamp).toLocaleTimeString()}</span>
                    </div>
                  ))}
                  {(!eventStream?.events?.length) && <div className="text-arc-text-3 text-center py-4">No recent events</div>}
                </div>
              </>
            )}
            {gestureOverlay === 'ask' && (
              <>
                <h3 className="text-sm font-semibold text-arc-gold-2 mb-3">Ask Cortex</h3>
                <p className="text-[11px] text-arc-text-3 mb-2">Double-tap the brain core to ask a question.</p>
                <p className="text-[11px] text-arc-text-3">Use the chat panel on the right to interact with Cortex.</p>
              </>
            )}
            <button onClick={() => setGestureOverlay(null)} className="mt-4 w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors">Close</button>
          </div>
        </div>
      )}
      {openPanel && showCube && (
        <SubsystemPanel
          vertexIndex={openPanel.vertexIndex}
          anchorX={openPanel.x}
          anchorY={openPanel.y}
          containerRect={containerRect}
          onClose={closePanel}
        />
      )}
      {showCube && openWindows.map(win => createPortal(
        <EntityPanel
          key={win.id}
          entityType={win.type}
          entityId={win.id}
          anchorX={win.x}
          anchorY={win.y}
          containerRect={viewportRect}
          moduleStats={moduleStatsRef?.current ?? {}}
          portalHealth={portalHealthRef?.current ?? {}}
          onClose={() => closeWindow(win.id)}
          onFocus={() => focusWindow(win.id)}
          zIndex={50 + win.z}
        />,
        document.body,
        win.id,
      ))}
      {/* Right-click context menu */}
      {contextMenu && (
        <div
          className="fixed inset-0 z-[90]"
          onPointerDown={() => setContextMenu(null)}
        >
          <div
            className="absolute rounded-lg border border-white/10 bg-[rgba(8,8,12,0.97)] shadow-2xl py-1 min-w-[180px] backdrop-blur-xl"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 196),
              top: Math.min(contextMenu.y, window.innerHeight - 60),
            }}
            onPointerDown={e => e.stopPropagation()}
          >
            <button
              onClick={resetCanvas}
              className="w-full text-left px-4 py-2 text-[12px] text-arc-text-2 hover:bg-white/[0.06] hover:text-arc-text-1 transition-colors flex items-center gap-2"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="text-arc-text-3 shrink-0">
                <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
              </svg>
              Reset panel positions
            </button>
          </div>
        </div>
      )}
      {musicPopupOpen && musicBtnRef.current && (() => {
        const r = musicBtnRef.current!.getBoundingClientRect();
        return (
          <MusicPlayerPopup
            anchorX={r.left + r.width / 2}
            anchorY={r.top}
            onClose={() => setMusicPopupOpen(false)}
          />
        );
      })()}
    </div>
  );
}

/* -- Particle tick helpers -- */

function tickAmbient(particles: AmbientParticle[], dt: number, active: boolean, intensities: Float32Array): void {
  const targetCount = active ? 6 : 3;
  while (particles.length < targetCount) {
    let edgeIdx = Math.floor(Math.random() * EDGES.length);
    const [i, j] = EDGES[edgeIdx];
    const maxIntensity = Math.max(intensities[i], intensities[j]);
    if (maxIntensity < 0.2 && Math.random() < 0.6) {
      edgeIdx = Math.floor(Math.random() * EDGES.length);
    }
    particles.push({
      edgeIdx,
      t: 0,
      speed: 1 / (2.5 + Math.random()),
      opacity: 0.12 + Math.random() * 0.13,
    });
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].t += particles[i].speed * dt;
    if (particles[i].t > 1) {
      particles.splice(i, 1);
    }
  }
}

function tickBursts(particles: BurstParticle[], dt: number, _projected: ProjectedVertex[]): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const bp = particles[i];
    bp.t += bp.speed * dt;

    // Trail entries now store parametric references (pathIdx + t fraction)
    // instead of baked pixel coords — resolved at draw time in BrainRenderer
    // so they move with the brain under parallax/morph.
    if (bp.pathIdx < bp.path.length - 1) {
      bp.trail.push({ x: bp.pathIdx, y: bp.t, a: 0.6 });
    }

    for (let t = bp.trail.length - 1; t >= 0; t--) {
      bp.trail[t].a -= dt * 3;
      if (bp.trail[t].a <= 0) bp.trail.splice(t, 1);
    }
    if (bp.trail.length > 5) bp.trail.splice(0, bp.trail.length - 5);

    if (bp.t >= 1) {
      bp.pathIdx++;
      bp.t = 0;
      if (bp.pathIdx >= bp.path.length - 1) {
        particles.splice(i, 1);
      }
    }
  }
}

export const InteractiveBrain = memo(InteractiveBrainInner);
