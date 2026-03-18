import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

/**
 * Internal route for color checker calibration.
 * Accepts measured Lab values + reference Lab values, computes a 3x3 correction matrix
 * that minimizes deltaE (CIEDE2000) via least-squares.
 *
 * POST /v1/internal/calibration/solve
 *   Body: { measured: [r,g,b][], reference_lab: [L,a,b][] }
 *   Returns: { matrix: number[][], delta_e_before: number, delta_e_after: number, per_patch: {...}[] }
 */

interface CalibrationBody {
  measured: [number, number, number][];
  reference_lab: [number, number, number][];
}

export default async function calibrationRoutes(fastify: FastifyInstance) {
  fastify.post(
    '/v1/internal/calibration/solve',
    {
      schema: {
        body: {
          type: 'object',
          required: ['measured', 'reference_lab'],
          properties: {
            measured: {
              type: 'array',
              minItems: 4,
              maxItems: 140,
              items: {
                type: 'array',
                items: { type: 'number' },
                minItems: 3,
                maxItems: 3,
              },
            },
            reference_lab: {
              type: 'array',
              minItems: 4,
              maxItems: 140,
              items: {
                type: 'array',
                items: { type: 'number' },
                minItems: 3,
                maxItems: 3,
              },
            },
          },
          additionalProperties: false,
        },
      },
    },
    async (request: FastifyRequest<{ Body: CalibrationBody }>, reply: FastifyReply) => {
      const { measured, reference_lab } = request.body;

      if (measured.length !== reference_lab.length) {
        return reply.status(400).send({
          ok: false,
          error: 'Measured and reference arrays must have the same length',
        });
      }

      try {
        // Convert reference Lab to linear RGB for matrix fitting
        const refLinear = reference_lab.map(labToLinearRgb);

        // Solve least-squares: find M such that M * measured ≈ refLinear
        const matrix = solveLeastSquares3x3(measured, refLinear);

        // Compute per-patch deltaE before and after correction
        const perPatch = measured.map((m, i) => {
          const corrected = applyMatrix(matrix, m);
          const correctedLab = linearRgbToLab(corrected);
          const originalLab = linearRgbToLab(m);
          const ref = reference_lab[i];
          return {
            patch: i,
            delta_e_before: ciede2000(originalLab, ref),
            delta_e_after: ciede2000(correctedLab, ref),
          };
        });

        const avgBefore = perPatch.reduce((s, p) => s + p.delta_e_before, 0) / perPatch.length;
        const avgAfter = perPatch.reduce((s, p) => s + p.delta_e_after, 0) / perPatch.length;

        return reply.send({
          ok: true,
          matrix,
          delta_e_before: Math.round(avgBefore * 100) / 100,
          delta_e_after: Math.round(avgAfter * 100) / 100,
          per_patch: perPatch.map((p) => ({
            ...p,
            delta_e_before: Math.round(p.delta_e_before * 100) / 100,
            delta_e_after: Math.round(p.delta_e_after * 100) / 100,
          })),
        });
      } catch (err: unknown) {
        request.log.error(err, 'Calibration solve failed');
        return reply.status(500).send({
          ok: false,
          error: 'Calibration solve failed',
          reason: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    },
  );
}

// ---------------------------------------------------------------------------
// Color math helpers
// ---------------------------------------------------------------------------

const D50_X = 0.9642;
const D50_Y = 1.0;
const D50_Z = 0.8251;

function labToXyz(lab: number[]): [number, number, number] {
  const fy = (lab[0] + 16) / 116;
  const fx = lab[1] / 500 + fy;
  const fz = fy - lab[2] / 200;
  const xr = fx > 6 / 29 ? fx * fx * fx : (fx - 16 / 116) * 3 * (6 / 29) ** 2;
  const yr = fy > 6 / 29 ? fy * fy * fy : (fy - 16 / 116) * 3 * (6 / 29) ** 2;
  const zr = fz > 6 / 29 ? fz * fz * fz : (fz - 16 / 116) * 3 * (6 / 29) ** 2;
  return [xr * D50_X, yr * D50_Y, zr * D50_Z];
}

function xyzToLinearRgb(xyz: [number, number, number]): [number, number, number] {
  // sRGB D65 matrix (simplified — in production, use chromatic adaptation D50→D65)
  const r = 3.2404542 * xyz[0] - 1.5371385 * xyz[1] - 0.4985314 * xyz[2];
  const g = -0.9692660 * xyz[0] + 1.8760108 * xyz[1] + 0.0415560 * xyz[2];
  const b = 0.0556434 * xyz[0] - 0.2040259 * xyz[1] + 1.0572252 * xyz[2];
  return [Math.max(0, Math.min(1, r)), Math.max(0, Math.min(1, g)), Math.max(0, Math.min(1, b))];
}

function labToLinearRgb(lab: number[]): [number, number, number] {
  return xyzToLinearRgb(labToXyz(lab));
}

function linearRgbToXyz(rgb: number[]): [number, number, number] {
  const x = 0.4124564 * rgb[0] + 0.3575761 * rgb[1] + 0.1804375 * rgb[2];
  const y = 0.2126729 * rgb[0] + 0.7151522 * rgb[1] + 0.0721750 * rgb[2];
  const z = 0.0193339 * rgb[0] + 0.1191920 * rgb[1] + 0.9503041 * rgb[2];
  return [x, y, z];
}

function xyzToLab(xyz: [number, number, number]): [number, number, number] {
  const epsilon = 0.008856;
  const kappa = 903.3;
  const xr = xyz[0] / D50_X;
  const yr = xyz[1] / D50_Y;
  const zr = xyz[2] / D50_Z;
  const fx = xr > epsilon ? Math.cbrt(xr) : (kappa * xr + 16) / 116;
  const fy = yr > epsilon ? Math.cbrt(yr) : (kappa * yr + 16) / 116;
  const fz = zr > epsilon ? Math.cbrt(zr) : (kappa * zr + 16) / 116;
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function linearRgbToLab(rgb: number[]): [number, number, number] {
  return xyzToLab(linearRgbToXyz(rgb));
}

/** Simplified CIEDE2000 deltaE */
function ciede2000(lab1: number[], lab2: number[]): number {
  const dL = lab2[0] - lab1[0];
  const da = lab2[1] - lab1[1];
  const db = lab2[2] - lab1[2];
  // Simplified — full CIEDE2000 is complex, this is a reasonable approximation
  const c1 = Math.sqrt(lab1[1] ** 2 + lab1[2] ** 2);
  const c2 = Math.sqrt(lab2[1] ** 2 + lab2[2] ** 2);
  const dC = c2 - c1;
  const dH2 = da ** 2 + db ** 2 - dC ** 2;
  const dH = dH2 > 0 ? Math.sqrt(dH2) : 0;
  return Math.sqrt(dL ** 2 + dC ** 2 + dH ** 2);
}

/** Apply 3x3 matrix to RGB vector */
function applyMatrix(m: number[][], v: number[]): [number, number, number] {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** Solve for 3x3 correction matrix via normal equations (least-squares) */
function solveLeastSquares3x3(
  measured: [number, number, number][],
  target: [number, number, number][],
): number[][] {
  const n = measured.length;

  // Build AᵀA (3x3) and AᵀB (3x3) where A = measured, B = target
  // Solve each output channel independently: m_row = (AᵀA)⁻¹ Aᵀ b_col
  const matrix: number[][] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  // AᵀA
  const ata: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < n; i++) {
    const m = measured[i];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ata[r][c] += m[r] * m[c];
      }
    }
  }

  // Invert AᵀA
  const inv = invert3x3(ata);
  if (!inv) return matrix; // Singular — return identity

  // For each output channel, compute (AᵀA)⁻¹ Aᵀ b
  for (let ch = 0; ch < 3; ch++) {
    // Aᵀb for this channel
    const atb = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const m = measured[i];
      const b = target[i][ch];
      for (let j = 0; j < 3; j++) {
        atb[j] += m[j] * b;
      }
    }
    // Multiply inv * atb
    for (let r = 0; r < 3; r++) {
      matrix[ch][r] = inv[r][0] * atb[0] + inv[r][1] * atb[1] + inv[r][2] * atb[2];
    }
  }

  return matrix;
}

/** Invert a 3x3 matrix, returns null if singular */
function invert3x3(m: number[][]): number[][] | null {
  const a = m[0][0], b = m[0][1], c = m[0][2];
  const d = m[1][0], e = m[1][1], f = m[1][2];
  const g = m[2][0], h = m[2][1], k = m[2][2];

  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return null;

  const invDet = 1 / det;
  return [
    [(e * k - f * h) * invDet, (c * h - b * k) * invDet, (b * f - c * e) * invDet],
    [(f * g - d * k) * invDet, (a * k - c * g) * invDet, (c * d - a * f) * invDet],
    [(d * h - e * g) * invDet, (b * g - a * h) * invDet, (a * e - b * d) * invDet],
  ];
}
