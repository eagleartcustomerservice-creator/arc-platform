// src/routes/chromaMasterArtistPalettes.ts
import type { FastifyInstance } from 'fastify';
import type { CmaPaletteService } from '../services/cmaPaletteService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaPaletteService: CmaPaletteService;
  }
}

export async function chromaMasterArtistPaletteRoutes(fastify: FastifyInstance) {
  // GET /chroma-artist/palette-groups?owner=person_001
  fastify.get('/chroma-artist/palette-groups', async (req, reply) => {
    const { owner } = req.query as { owner?: string };
    if (!owner) return reply.status(400).send({ ok: false, error: 'owner query param required' });
    const groups = fastify.cmaPaletteService.listGroups(owner);
    return reply.send({ ok: true, data: groups });
  });

  // POST /chroma-artist/palette-groups
  fastify.post('/chroma-artist/palette-groups', async (req, reply) => {
    const body = req.body as { name?: string; owner_person_id?: string; sort_order?: number };
    if (!body?.name || !body?.owner_person_id) {
      return reply.status(400).send({ ok: false, error: 'Missing required fields: name, owner_person_id' });
    }
    const group = fastify.cmaPaletteService.createGroup({
      name: body.name,
      owner_person_id: body.owner_person_id,
      sort_order: body.sort_order,
    });
    return reply.status(201).send({ ok: true, data: group });
  });

  // PATCH /chroma-artist/palette-groups/:groupId
  fastify.patch('/chroma-artist/palette-groups/:groupId', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const body = req.body as { name?: string; sort_order?: number };
    const group = fastify.cmaPaletteService.updateGroup(groupId, body ?? {});
    if (!group) return reply.status(404).send({ ok: false, error: 'Palette group not found' });
    return reply.send({ ok: true, data: group });
  });

  // DELETE /chroma-artist/palette-groups/:groupId
  fastify.delete('/chroma-artist/palette-groups/:groupId', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const deleted = fastify.cmaPaletteService.deleteGroup(groupId);
    if (!deleted) return reply.status(404).send({ ok: false, error: 'Palette group not found' });
    return reply.status(204).send();
  });

  // GET /chroma-artist/palette-groups/:groupId/swatches
  fastify.get('/chroma-artist/palette-groups/:groupId/swatches', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const swatches = fastify.cmaPaletteService.listSwatches(groupId);
    return reply.send({ ok: true, data: swatches });
  });

  // POST /chroma-artist/palette-groups/:groupId/swatches
  fastify.post('/chroma-artist/palette-groups/:groupId/swatches', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const body = req.body as { hex?: string; name?: string; sort_order?: number };
    if (!body?.hex || !/^#[0-9a-fA-F]{6}$/.test(body.hex)) {
      return reply.status(400).send({ ok: false, error: 'Missing or invalid hex color (format: #rrggbb)' });
    }
    const swatch = fastify.cmaPaletteService.addSwatch({
      group_id: groupId,
      hex: body.hex.toLowerCase(),
      name: body.name,
      sort_order: body.sort_order,
    });
    return reply.status(201).send({ ok: true, data: swatch });
  });

  // DELETE /chroma-artist/palette-groups/:groupId/swatches/:swatchId
  fastify.delete('/chroma-artist/palette-groups/:groupId/swatches/:swatchId', async (req, reply) => {
    const { swatchId } = req.params as { groupId: string; swatchId: string };
    const removed = fastify.cmaPaletteService.removeSwatch(swatchId);
    if (!removed) return reply.status(404).send({ ok: false, error: 'Swatch not found' });
    return reply.status(204).send();
  });
}
