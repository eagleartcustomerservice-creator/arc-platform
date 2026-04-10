// src/routes/chromaMasterArtistBrushPresets.ts
import type { FastifyInstance } from 'fastify';
import type { CmaBrushPresetService, BrushCategory } from '../services/cmaBrushPresetService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaBrushPresetService: CmaBrushPresetService;
  }
}

const VALID_CATEGORIES: BrushCategory[] = ['pencils', 'inking', 'painting', 'airbrushing', 'textures'];

export async function chromaMasterArtistBrushPresetRoutes(fastify: FastifyInstance) {
  // GET /chroma-artist/brush-presets[?category=painting]
  fastify.get('/chroma-artist/brush-presets', async (req, reply) => {
    const { category } = req.query as { category?: string };
    if (category !== undefined && !VALID_CATEGORIES.includes(category as BrushCategory)) {
      return reply.status(400).send({
        ok: false,
        error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}`,
      });
    }
    const presets = fastify.cmaBrushPresetService.listPresets(
      category ? { category: category as BrushCategory } : {}
    );
    return reply.send({ ok: true, data: presets });
  });

  // GET /chroma-artist/brush-presets/:presetId
  fastify.get('/chroma-artist/brush-presets/:presetId', async (req, reply) => {
    const { presetId } = req.params as { presetId: string };
    const preset = fastify.cmaBrushPresetService.getPreset(presetId);
    if (!preset) return reply.status(404).send({ ok: false, error: 'Preset not found' });
    return reply.send({ ok: true, data: preset });
  });

  // POST /chroma-artist/brush-presets
  fastify.post('/chroma-artist/brush-presets', async (req, reply) => {
    const body = req.body as {
      name?: string;
      category?: string;
      tip_shape?: string;
      params?: Record<string, unknown>;
      grain_asset_id?: string;
    };
    if (!body?.name || !body?.category || !body?.tip_shape || !VALID_CATEGORIES.includes(body.category as BrushCategory)) {
      return reply.status(400).send({
        ok: false,
        error: 'Missing or invalid fields: name, category (pencils/inking/painting/airbrushing/textures), tip_shape required',
      });
    }
    const preset = fastify.cmaBrushPresetService.createPreset({
      name: body.name,
      category: body.category as BrushCategory,
      tip_shape: body.tip_shape,
      params: body.params ?? {},
      grain_asset_id: body.grain_asset_id ?? null,
    });
    return reply.status(201).send({ ok: true, data: preset });
  });

  // DELETE /chroma-artist/brush-presets/:presetId
  fastify.delete('/chroma-artist/brush-presets/:presetId', async (req, reply) => {
    const { presetId } = req.params as { presetId: string };
    const deleted = fastify.cmaBrushPresetService.deletePreset(presetId);
    if (!deleted) return reply.status(404).send({ ok: false, error: 'Preset not found or is builtin' });
    return reply.status(204).send();
  });
}
