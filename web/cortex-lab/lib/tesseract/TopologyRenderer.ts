import type { RotationAngles } from './types';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS, type ModuleNeuron } from './topologyConfig';
import { VERTICES, rotate3D, project3Dto2D } from './DodecahedronGeometry';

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
  dimFactors: Map<string, number>;
}

/**
 * Compute screen position for a module neuron using the 3D icosidodecahedron
 * vertex projection. Falls back to circular layout if vertex index is out of range.
 */
export function computeNeuronPosition(
  vertexIndex: number,
  cx: number,
  cy: number,
  angles: RotationAngles,
  scale: number = 120,
): { x: number; y: number } {
  if (vertexIndex < VERTICES.length) {
    const v = VERTICES[vertexIndex];
    const rotated = rotate3D(v, { x: angles.xw, y: angles.yz, z: angles.xz });
    const projected = project3Dto2D(rotated, 5, 1.0);
    return {
      x: cx + projected.x * scale,
      y: cy + projected.y * scale,
    };
  }
  // Fallback: circular layout
  const angle = (vertexIndex / MODULE_NEURONS.length) * Math.PI * 2;
  return {
    x: cx + Math.cos(angle) * scale,
    y: cy + Math.sin(angle) * scale,
  };
}

export function hitTestNeurons(
  mx: number,
  my: number,
  positions: NeuronScreenPos[],
  hitRadius = 10,
): string | null {
  let bestId: string | null = null;
  let bestDist = hitRadius;
  for (const n of positions) {
    const d = Math.sqrt((mx - n.screenX) ** 2 + (my - n.screenY) ** 2);
    if (d < bestDist) {
      bestDist = d;
      bestId = n.id;
    }
  }
  return bestId;
}

export function computeAllNeuronPositions(state: NeuronRenderState): NeuronScreenPos[] {
  return MODULE_NEURONS.map(m => {
    const pos = computeNeuronPosition(m.vertexIndex, state.cx, state.cy, state.angles);
    return { id: m.id, screenX: pos.x, screenY: pos.y };
  });
}

export function drawNeurons(
  ctx: CanvasRenderingContext2D,
  positions: NeuronScreenPos[],
  state: NeuronRenderState,
): void {
  for (let i = 0; i < MODULE_NEURONS.length; i++) {
    const m: ModuleNeuron = MODULE_NEURONS[i];
    const pos = positions[i];
    if (!pos) continue;
    const color = MODULE_DOMAIN_COLORS[m.domain] ?? ([200, 200, 210] as [number, number, number]);
    const dim = state.dimFactors.get(m.id) ?? 0;
    const alpha = 1 - dim * 0.7;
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
    ctx.font = `${isHovered ? 'bold ' : ''}9px 'JetBrains Mono', monospace`;
    const labelAlpha = (isHovered ? 0.9 : 0.6) * alpha;
    ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${labelAlpha})`;
    const labelX = pos.screenX + dotR + 6;
    if (labelX + 60 > state.cx * 2) {
      ctx.textAlign = 'right';
      ctx.fillText(m.shortName, pos.screenX - dotR - 6, pos.screenY + 3);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(m.shortName, labelX, pos.screenY + 3);
    }
    ctx.textAlign = 'left';
  }
}
