'use client';

import React, { useRef, useEffect, useState, useCallback, memo } from 'react';
import { VERTICES, EDGES, rotate4D, project4Dto2D, hitTestVertex, findEdgePath } from '../../lib/tesseract/TesseractGeometry';
import { TesseractTrackball } from '../../lib/tesseract/TesseractTrackball';
import { TesseractEventBridge } from '../../lib/tesseract/TesseractEventBridge';
import { drawTesseract, type RenderState } from '../../lib/tesseract/TesseractRenderer';
import type { ProjectedVertex, AmbientParticle, BurstParticle, BreathingHandle } from '../../lib/tesseract/types';
import { SubsystemPanel } from './SubsystemPanel';
import { computeAllNeuronPositions, drawNeurons, hitTestNeurons, type NeuronScreenPos, type NeuronRenderState } from '../../lib/tesseract/TopologyRenderer';
import { EntityPanel } from './EntityPanel';
import type { ModuleStatsData } from '../../hooks/useModuleStatsCortex';

interface InteractiveTesseractProps {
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
}

function InteractiveTesseractInner({ active, intensity, showCube, eventStream, breathingRef, intensitiesRef, moduleStatsRef }: InteractiveTesseractProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackballRef = useRef(new TesseractTrackball());
  const bridgeRef = useRef(new TesseractEventBridge());
  const ambientRef = useRef<AmbientParticle[]>([]);
  const burstsRef = useRef<BurstParticle[]>([]);
  const projectedRef = useRef<ProjectedVertex[]>([]);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const hoveredRef = useRef<number | null>(null);
  const processedEventsRef = useRef(new Set<string>());
  const neuronPositionsRef = useRef<NeuronScreenPos[]>([]);
  const hoveredNeuronRef = useRef<string | null>(null);
  const dimFactorsRef = useRef(new Map<string, number>());

  const [openPanel, setOpenPanel] = useState<{ vertexIndex: number; x: number; y: number } | null>(null);
  const [openEntity, setOpenEntity] = useState<{ type: 'module'; id: string; x: number; y: number } | null>(null);
  const closeEntity = useCallback(() => setOpenEntity(null), []);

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
  }, [eventStream?.latest]);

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

  // Pointer handlers
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    trackballRef.current.pointerDown(x, y);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (trackballRef.current.state === 'dragging') {
      trackballRef.current.pointerMove(x, y);
      if (openPanel) closePanel();
    } else {
      const neuronHit = hitTestNeurons(x, y, neuronPositionsRef.current, 10);
      hoveredNeuronRef.current = neuronHit;
      if (!neuronHit) {
        hoveredRef.current = hitTestVertex(x, y, projectedRef.current, 16);
      } else {
        hoveredRef.current = null;
      }
    }
  }, [openPanel, closePanel]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const wasClick = trackballRef.current.pointerUp();
    if (wasClick) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const neuronHit = hitTestNeurons(x, y, neuronPositionsRef.current, 10);
      if (neuronHit) {
        if (openEntity?.id === neuronHit) {
          closeEntity();
        } else {
          closePanel();
          setOpenEntity({ type: 'module', id: neuronHit, x, y });
        }
        return;
      }

      const hit = hitTestVertex(x, y, projectedRef.current, 16);
      if (hit !== null) {
        closeEntity();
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
  }, [openPanel, openEntity, closePanel, closeEntity]);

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

      // Demo pulses — fire every 2–5s when no real SSE events are coming in
      demoTimerRef.current -= dt;
      if (demoTimerRef.current <= 0) {
        const evt = DEMO_EVENTS[Math.floor(Math.random() * DEMO_EVENTS.length)];
        bridgeRef.current.handleEvent({ ...evt, timestamp: String(now) });
        demoTimerRef.current = 2 + Math.random() * 3;
      }

      const angles = trackballRef.current.getCombinedAngles();

      const scale = 70 + intensity * 15;
      const cx = w / 2, cy = h * 0.42;
      const bs = breathingRef?.current?.state.breathScale ?? 1.0;
      projectedRef.current = VERTICES.map((v, idx) => {
        const rotated = rotate4D(v, angles);
        const p = project4Dto2D(rotated, 4, 5, bs);
        return { x: cx + p.x * scale, y: cy + p.y * scale, depth: p.depth, index: idx };
      });

      const intensities = bridgeRef.current.getIntensities();
      const merged = new Float32Array(16);
      for (let i = 0; i < 16; i++) {
        merged[i] = Math.min(1, Math.max(intensities[i], 0.15));
      }
      if (intensitiesRef) intensitiesRef.current = merged;

      tickAmbient(ambientRef.current, dt, active, merged);
      tickBursts(burstsRef.current, dt, projectedRef.current);

      const renderState: RenderState = {
        projected: projectedRef.current,
        intensities: merged,
        ambientParticles: ambientRef.current,
        burstParticles: burstsRef.current,
        hoveredVertex: hoveredRef.current,
        active,
        glowPhase: breathingRef?.current?.state.glowPhase,
        colorTemp: breathingRef?.current?.state.colorTemp,
      };
      ctx.clearRect(0, 0, w, h);
      drawTesseract(ctx, w, h, renderState);

      // Draw module neurons
      const neuronState: NeuronRenderState = {
        cx, cy, angles,
        moduleStats: moduleStatsRef?.current ?? {},
        hoveredNeuronId: hoveredNeuronRef.current,
        dimFactors: dimFactorsRef.current,
      };
      neuronPositionsRef.current = computeAllNeuronPositions(neuronState);
      drawNeurons(ctx, neuronPositionsRef.current, neuronState);

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [active, intensity]);

  const containerRect = containerRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 800, 600);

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
      />
      {openPanel && showCube && (
        <SubsystemPanel
          vertexIndex={openPanel.vertexIndex}
          anchorX={openPanel.x}
          anchorY={openPanel.y}
          containerRect={containerRect}
          onClose={closePanel}
        />
      )}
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
    </div>
  );
}

/* ── Particle tick helpers ── */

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

function tickBursts(particles: BurstParticle[], dt: number, projected: ProjectedVertex[]): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const bp = particles[i];
    bp.t += bp.speed * dt;

    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      if (fromV && toV) {
        const px = fromV.x + (toV.x - fromV.x) * bp.t;
        const py = fromV.y + (toV.y - fromV.y) * bp.t;
        bp.trail.push({ x: px, y: py, a: 0.6 });
      }
    }

    for (let t = bp.trail.length - 1; t >= 0; t--) {
      bp.trail[t].a -= dt * 2;
      if (bp.trail[t].a <= 0) bp.trail.splice(t, 1);
    }
    if (bp.trail.length > 8) bp.trail.splice(0, bp.trail.length - 8);

    if (bp.t >= 1) {
      bp.pathIdx++;
      bp.t = 0;
      if (bp.pathIdx >= bp.path.length - 1) {
        particles.splice(i, 1);
      }
    }
  }
}

export const InteractiveTesseract = memo(InteractiveTesseractInner);
