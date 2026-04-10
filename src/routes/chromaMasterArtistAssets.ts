// src/routes/chromaMasterArtistAssets.ts
import type { FastifyInstance } from 'fastify';
import type { CmaAssetService, TextureCategory } from '../services/cmaAssetService.js';
import type { CmaDocumentService } from '../services/cmaDocumentService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaAssetService: CmaAssetService;
    cmaDocumentService: CmaDocumentService;
  }
}

export async function chromaMasterArtistAssetsRoutes(fastify: FastifyInstance) {
  const VALID_TEXTURE_CATEGORIES: TextureCategory[] = ['paper', 'canvas', 'fabric', 'aged', 'stone', 'grain'];

  // GET /chroma-artist/assets/textures[?category=paper]
  fastify.get('/chroma-artist/assets/textures', async (req, reply) => {
    const { category } = req.query as { category?: string };
    if (category !== undefined && !VALID_TEXTURE_CATEGORIES.includes(category as TextureCategory)) {
      return reply.status(400).send({ ok: false, error: `Invalid category. Must be one of: ${VALID_TEXTURE_CATEGORIES.join(', ')}` });
    }
    const assets = fastify.cmaAssetService.listTextureAssets(
      category ? { category: category as TextureCategory } : {}
    );
    return reply.send({ ok: true, data: assets });
  });

  // POST /chroma-artist/assets/textures
  fastify.post('/chroma-artist/assets/textures', async (req, reply) => {
    const body = req.body as {
      name: string;
      category: TextureCategory;
      file_path: string;
    };
    if (!body?.name || !body?.file_path || !body?.category || !VALID_TEXTURE_CATEGORIES.includes(body.category)) {
      return reply.status(400).send({ ok: false, error: 'Missing or invalid fields: name, category (paper/canvas/fabric/aged/stone/grain), file_path required' });
    }
    const asset = fastify.cmaAssetService.createTextureAsset({
      name: body.name,
      category: body.category,
      file_path: body.file_path,
      is_builtin: false,
    });
    return reply.status(201).send({ ok: true, data: asset });
  });

  // GET /chroma-artist/assets/icc-profiles
  fastify.get('/chroma-artist/assets/icc-profiles', async (_req, reply) => {
    const profiles = fastify.cmaAssetService.listIccProfiles();
    return reply.send({ ok: true, data: profiles });
  });

  // POST /chroma-artist/assets/icc-profiles
  fastify.post('/chroma-artist/assets/icc-profiles', async (req, reply) => {
    const body = req.body as { name: string; profile_key: string; file_path: string };
    if (!body?.name || !body?.profile_key || !body?.file_path) {
      return reply.status(400).send({ ok: false, error: 'Missing required fields: name, profile_key, file_path' });
    }
    const profile = fastify.cmaAssetService.createIccProfile({
      name: body.name,
      profile_key: body.profile_key,
      file_path: body.file_path,
      is_builtin: false,
    });
    return reply.status(201).send({ ok: true, data: profile });
  });

  // PATCH /chroma-artist/documents/:docId/color-profile
  fastify.patch('/chroma-artist/documents/:docId/color-profile', async (req, reply) => {
    const { docId } = req.params as { docId: string };
    const body = req.body as { color_profile: string; color_profile_icc_path?: string };
    const doc = fastify.cmaDocumentService.updateDocument(docId, {
      color_profile: body.color_profile,
      color_profile_icc_path: body.color_profile_icc_path ?? null,
    });
    if (!doc) return reply.status(404).send({ ok: false, error: 'Document not found' });
    return reply.send({ ok: true, data: doc });
  });
}
