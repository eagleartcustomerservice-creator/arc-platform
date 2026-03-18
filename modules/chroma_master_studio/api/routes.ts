import type { FastifyInstance } from 'fastify';
import chromaMasterStudioRoutes from '../../../src/routes/chromaMasterStudio.js';

/**
 * CMS API registration shim.
 * Keeps `modules/chroma_master_studio/api` as the canonical module surface
 * while runtime routes continue to be implemented in `src/routes`.
 */
export async function registerCmsRoutes(app: FastifyInstance): Promise<void> {
  await app.register(chromaMasterStudioRoutes);
}

export default registerCmsRoutes;
