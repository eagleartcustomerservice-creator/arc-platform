import { EDGES } from './TesseractGeometry';
import { SUBSYSTEMS, type ProjectedVertex, type AmbientParticle, type BurstParticle } from './types';

const G  = [214, 177, 94] as const;
const G2 = [227, 199, 122] as const;
const G_HOT = [255, 245, 220] as const;

function lerpColor(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export interface RenderState {
  projected: ProjectedVertex[];
  intensities: Float32Array;
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
  glowPhase?: number;
  colorTemp?: number;
}

export function drawTesseract(ctx: CanvasRenderingContext2D, w: number, h: number, state: RenderState): void {
  const { projected, intensities, ambientParticles, burstParticles, hoveredVertex, active } = state;
  const glow = state.glowPhase ?? 0.5;
  const temp = state.colorTemp ?? 0;
  const baseColor = lerpColor(G, G_HOT, temp);
  const vertColor = lerpColor(G2, G_HOT, temp);
  if (projected.length === 0) return;

  // 1. Draw edges (depth-sorted by average depth, back to front)
  const edgeData = EDGES.map(([i, j]) => {
    const a = projected[i], b = projected[j];
    const avgD = (a.depth + b.depth) / 2;
    return { a, b, avgD };
  }).sort((a, b) => a.avgD - b.avgD);

  for (const { a, b, avgD } of edgeData) {
    const alpha = Math.max(0.15, Math.min(1, avgD * 0.55)) * (active ? 0.85 : 0.6) * (0.85 + 0.3 * glow);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(${baseColor[0]|0},${baseColor[1]|0},${baseColor[2]|0},${alpha})`;
    ctx.lineWidth = active ? 1.8 + avgD * 0.4 : 1.2 + avgD * 0.3;
    ctx.stroke();
  }

  // 2. Draw ambient particles
  for (const p of ambientParticles) {
    const [i, j] = EDGES[p.edgeIdx];
    const a = projected[i], b = projected[j];
    const px = a.x + (b.x - a.x) * p.t;
    const py = a.y + (b.y - a.y) * p.t;
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${p.opacity})`;
    ctx.fill();
  }

  // 3. Draw burst particles with trails
  for (const bp of burstParticles) {
    for (const tp of bp.trail) {
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},${tp.a})`;
      ctx.fill();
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

  // 4. Draw vertices with intensity-based glow
  const sortedVerts = [...projected].sort((a, b) => a.depth - b.depth);
  for (const p of sortedVerts) {
    const intensity = intensities[p.index] ?? 0;
    const baseAlpha = Math.max(0.35, Math.min(1, p.depth * 0.65));
    const alpha = baseAlpha * (0.4 + intensity * 0.6);
    const r = 3.5 + intensity * 5.5;

    if (intensity > 0.2) {
      const glowR = r * 3 * (0.8 + 0.4 * glow);
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${baseColor[0]|0},${baseColor[1]|0},${baseColor[2]|0},${0.06 + intensity * 0.14})`;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${vertColor[0]|0},${vertColor[1]|0},${vertColor[2]|0},${alpha})`;
    ctx.fill();
  }

  // 5. Hover label
  if (hoveredVertex !== null) {
    const p = projected[hoveredVertex];
    if (p) {
      const sub = SUBSYSTEMS[hoveredVertex];
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${G2[0]},${G2[1]},${G2[2]},0.9)`;
      ctx.fillText(sub.name, p.x, p.y - 14);
      ctx.textAlign = 'start';
    }
  }
}
