import type { FastifyPluginAsync } from 'fastify';
import { registerRawAssetRoutes } from '../chroma/routes/rawAssets.js';
import { registerEditRecipeRoutes } from '../chroma/routes/editRecipes.js';
import { registerRenderRoutes } from '../chroma/routes/renders.js';

const chromaDevelopRoutes: FastifyPluginAsync = async (fastify) => {
  await registerRawAssetRoutes(fastify);
  await registerEditRecipeRoutes(fastify);
  await registerRenderRoutes(fastify);
};

export default chromaDevelopRoutes;

