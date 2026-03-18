import { EDGES } from './DodecahedronGeometry';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS, PORTAL_NODES } from './topologyConfig';
import { SUBSYSTEMS, type AmbientParticle, type BurstParticle } from './types';
import type { ProjectedVertex } from './DodecahedronGeometry';

function lerpColor(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export interface SubsystemPosition {
  index: number;
  x: number;
  y: number;
}

export interface BrainRenderState {
  projected: ProjectedVertex[];
  intensities: Float32Array;
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
  glowPhase?: number;
  colorTemp?: number;
  subsystemPositions?: SubsystemPosition[];
  hoveredSubsystem?: number | null;
  portalPositions?: Array<{ id: string; x: number; y: number; status: 'online' | 'offline' | 'unknown' }>;
  hoveredPortal?: string | null;
}

export function drawBrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BrainRenderState,
): void {
  const {
    projected,
    intensities,
    ambientParticles,
    burstParticles,
    hoveredVertex,
    active,
  } = state;
  const glow = state.glowPhase ?? 0.5;
  const hoveredSubsystem = state.hoveredSubsystem ?? null;

  if (projected.length === 0) return;

  // Helper: domain color for a vertex index (module lookup by subsystem membership)
  function domainColorFor(vertexIdx: number): [number, number, number] {
    for (const m of MODULE_NEURONS) {
      if (m.subsystems.includes(vertexIdx)) {
        return MODULE_DOMAIN_COLORS[m.domain];
      }
    }
    // Default gold-ish if no module maps to this vertex
    return [214, 177, 94];
  }

  // 1. Draw edges (depth-sorted back-to-front, domain-colored)
  const edgeData = EDGES.map(([i, j]) => {
    const a = projected[i], b = projected[j];
    if (!a || !b) return null;
    const avgD = (a.depth + b.depth) / 2;
    // Use color of vertex with higher intensity, or first vertex domain color
    const intensA = intensities[i] ?? 0;
    const intensB = intensities[j] ?? 0;
    const dominantIdx = intensA >= intensB ? i : j;
    const domainColor = domainColorFor(dominantIdx);
    const activityIntens = Math.max(intensA, intensB);
    return { a, b, avgD, domainColor, activityIntens };
  }).filter(Boolean).sort((a, b) => a!.avgD - b!.avgD);

  for (const ed of edgeData) {
    if (!ed) continue;
    const { a, b, avgD, domainColor, activityIntens } = ed;
    const baseAlpha = 0.35 + activityIntens * 0.5; // 0.35 base → 0.85 max
    const alpha = Math.min(0.85, baseAlpha * (0.85 + 0.3 * glow)) * (active ? 1.0 : 0.7);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(${domainColor[0] | 0},${domainColor[1] | 0},${domainColor[2] | 0},${alpha})`;
    ctx.lineWidth = active ? 1.5 + avgD * 0.35 : 1.0 + avgD * 0.25;
    ctx.stroke();
  }

  // 2. Draw ambient particles on edges
  for (const p of ambientParticles) {
    const edge = EDGES[p.edgeIdx];
    if (!edge) continue;
    const [ei, ej] = edge;
    const a = projected[ei], b = projected[ej];
    if (!a || !b) continue;
    const px = a.x + (b.x - a.x) * p.t;
    const py = a.y + (b.y - a.y) * p.t;
    const edgeColor = domainColorFor(ei);
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${edgeColor[0]},${edgeColor[1]},${edgeColor[2]},${p.opacity})`;
    ctx.fill();
  }

  // 3. Draw burst particles with trails
  // Trail entries store parametric (pathIdx, t) — resolve to screen coords here
  // so they always track the brain under parallax/morph.
  for (const bp of burstParticles) {
    for (const tp of bp.trail) {
      const segIdx = Math.floor(tp.x);
      const segT = tp.y;
      if (segIdx >= 0 && segIdx < bp.path.length - 1) {
        const fv = projected[bp.path[segIdx]];
        const tv = projected[bp.path[segIdx + 1]];
        if (fv && tv) {
          const rx = fv.x + (tv.x - fv.x) * segT;
          const ry = fv.y + (tv.y - fv.y) * segT;
          ctx.beginPath();
          ctx.arc(rx, ry, 2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},${tp.a})`;
          ctx.fill();
        }
      }
    }
    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      if (fromV && toV) {
        const px = fromV.x + (toV.x - fromV.x) * bp.t;
        const py = fromV.y + (toV.y - fromV.y) * bp.t;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.15)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.9)`;
        ctx.fill();
      }
    }
  }

  // 4. Draw subsystem neurons (inner layer — gold 3px dots at 0.5 opacity)
  const GOLD: [number, number, number] = [214, 177, 94];
  const subsystemPositions = state.subsystemPositions ?? [];
  for (const sp of subsystemPositions) {
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${GOLD[0]},${GOLD[1]},${GOLD[2]},0.5)`;
    ctx.fill();
  }

  // 5. Draw module vertices (domain-colored, intensity-based glow + labels)
  const sortedVerts = [...projected].sort((a, b) => a.depth - b.depth);
  for (const p of sortedVerts) {
    const intensity = intensities[p.index] ?? 0;
    const baseAlpha = Math.max(0.35, Math.min(1, p.depth * 0.65));
    const alpha = baseAlpha * (0.4 + intensity * 0.6);
    const r = 3.5 + intensity * 5.5;
    const vertColor = domainColorFor(p.index);

    // Intensity-based glow halo
    if (intensity > 0.2) {
      const glowR = r * 3 * (0.8 + 0.4 * glow);
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${0.06 + intensity * 0.14})`;
      ctx.fill();
    }

    // Vertex dot
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${alpha})`;
    ctx.fill();

    // Vertex label when active and intensity above threshold
    if (active && intensity > 0.5 && p.index < MODULE_NEURONS.length) {
      const mod = MODULE_NEURONS[p.index];
      if (mod) {
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},0.85)`;
        ctx.fillText(mod.shortName, p.x, p.y - (r + 4));
        ctx.textAlign = 'start';
      }
    }
  }

  // 6. Hover labels
  // 6a. Module vertex hover label
  if (hoveredVertex !== null) {
    const p = projected[hoveredVertex];
    if (p) {
      const mod = MODULE_NEURONS[hoveredVertex];
      const vc = domainColorFor(hoveredVertex);
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${vc[0]},${vc[1]},${vc[2]},0.9)`;
      ctx.fillText(mod ? mod.shortName : `V${hoveredVertex}`, p.x, p.y - 14);
      ctx.textAlign = 'start';
    }
  }

  // 6b. Subsystem hover label
  if (hoveredSubsystem !== null) {
    const sp = subsystemPositions.find(s => s.index === hoveredSubsystem);
    const sub = SUBSYSTEMS[hoveredSubsystem];
    if (sp && sub) {
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${GOLD[0]},${GOLD[1]},${GOLD[2]},0.9)`;
      ctx.fillText(sub.name, sp.x, sp.y - 14);
      ctx.textAlign = 'start';
    }
  }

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
      // Place label on the outside — left-half portals get left labels, right-half get right
      if (pp.x < w / 2) {
        ctx.textAlign = 'right';
        ctx.fillText(portal.shortName, pp.x - dotR - 8, pp.y + 3);
      } else {
        const labelX = pp.x + dotR + 8;
        ctx.textAlign = 'left';
        ctx.fillText(portal.shortName, labelX, pp.y + 3);
      }
      ctx.textAlign = 'left';
    }
  }

  // 7b. Portal hover label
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
}
