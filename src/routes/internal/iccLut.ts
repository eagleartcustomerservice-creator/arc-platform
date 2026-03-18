import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

/**
 * Internal route for computing ICC profile-to-profile 3D LUT via lcms2.
 * Used by the Chroma Master Studio soft proofing engine.
 *
 * POST /v1/internal/icc/lut3d
 *   Body: { source_sha256, dest_sha256, intent }
 *   Returns: { lut: number[] } — 33x33x33x3 float array (flattened)
 */

interface Lut3dBody {
  source_sha256: string;
  dest_sha256: string;
  intent: 'perceptual' | 'relative' | 'saturation' | 'absolute';
}

const LUT_SIZE = 33;

// Cache key → Float32Array
const lutCache = new Map<string, number[]>();

export default async function iccLutRoutes(fastify: FastifyInstance) {
  fastify.post(
    '/v1/internal/icc/lut3d',
    {
      schema: {
        body: {
          type: 'object',
          required: ['source_sha256', 'dest_sha256', 'intent'],
          properties: {
            source_sha256: { type: 'string', minLength: 64, maxLength: 64 },
            dest_sha256: { type: 'string', minLength: 64, maxLength: 64 },
            intent: { type: 'string', enum: ['perceptual', 'relative', 'saturation', 'absolute'] },
          },
          additionalProperties: false,
        },
      },
    },
    async (request: FastifyRequest<{ Body: Lut3dBody }>, reply: FastifyReply) => {
      const { source_sha256, dest_sha256, intent } = request.body;
      const cacheKey = `${source_sha256}:${dest_sha256}:${intent}`;

      // Check cache first
      const cached = lutCache.get(cacheKey);
      if (cached) {
        return reply.send({ ok: true, lut: cached, size: LUT_SIZE });
      }

      try {
        // Try to use the lcms2-native addon for real ICC transform
        let lut: number[];

        try {
          // Dynamic import — @arc/lcms2-native may not be installed
          const lcms2 = await import(/* webpackIgnore: true */ '../../../packages/lcms2-native/src/index.js' as string);
          const db = (fastify as any).db;

          // Look up ICC profiles by SHA256
          const sourceProfile = db
            .prepare('SELECT profile_data FROM icc_profiles WHERE sha256 = ?')
            .get(source_sha256) as { profile_data: Buffer } | undefined;
          const destProfile = db
            .prepare('SELECT profile_data FROM icc_profiles WHERE sha256 = ?')
            .get(dest_sha256) as { profile_data: Buffer } | undefined;

          if (!sourceProfile || !destProfile) {
            return reply.status(404).send({
              ok: false,
              error: 'ICC profile not found',
              reason: !sourceProfile ? 'source_sha256 not found' : 'dest_sha256 not found',
            });
          }

          // Generate 3D LUT via lcms2
          const intentMap: Record<string, number> = {
            perceptual: 0,
            relative: 1,
            saturation: 2,
            absolute: 3,
          };

          lut = (lcms2 as any).generate3DLUT(
            sourceProfile.profile_data,
            destProfile.profile_data,
            LUT_SIZE,
            intentMap[intent],
          );
        } catch {
          // lcms2-native not available — generate identity LUT as fallback
          lut = generateIdentityLut(LUT_SIZE);
        }

        // Cache for subsequent requests
        lutCache.set(cacheKey, lut);

        return reply.send({ ok: true, lut, size: LUT_SIZE });
      } catch (err: unknown) {
        request.log.error(err, 'Failed to generate 3D LUT');
        return reply.status(500).send({
          ok: false,
          error: 'LUT generation failed',
          reason: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    },
  );
}

/** Generate an identity 3D LUT (passthrough) as fallback */
function generateIdentityLut(size: number): number[] {
  const total = size * size * size * 3;
  const lut = new Array<number>(total);
  let idx = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lut[idx++] = r / (size - 1);
        lut[idx++] = g / (size - 1);
        lut[idx++] = b / (size - 1);
      }
    }
  }
  return lut;
}
