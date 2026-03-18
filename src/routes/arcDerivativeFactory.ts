/**
 * ARC Derivative Factory — Route Plugin
 *
 * Endpoints:
 *   POST /recipes                    — create recipe
 *   POST /recipes/:recipe_id/approve — approve recipe
 *   POST /derivatives/generate       — generate derivative
 *   GET  /derivative-assets/:derivative_id — get derivative with entitlements
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import {
  createRecipeBody,
  approveRecipeBody,
  generateDerivativeBody,
} from '../schemas/trustGate.js';
import type {
  CreateRecipeInput,
  GenerateDerivativeInput,
} from '../types/trustGate.js';

const arcDerivativeFactoryRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).arcDerivativeFactory;

  // ── POST /recipes ────────────────────────────────────────────
  fastify.post('/recipes', {
    schema: { body: createRecipeBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateRecipeInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const recipe = svc().createRecipe(body, actor);
      return sendOk(reply, { recipe }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /recipes/:recipe_id/approve ─────────────────────────
  fastify.post('/recipes/:recipe_id/approve', {
    schema: { body: approveRecipeBody },
  }, async (request, reply) => {
    try {
      const { recipe_id } = request.params as { recipe_id: string };
      const actor = (request as any).actor?.sub ?? 'system';
      const recipe = svc().approveRecipe(recipe_id, actor);
      return sendOk(reply, { recipe });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /derivatives/generate ───────────────────────────────
  fastify.post('/derivatives/generate', {
    schema: { body: generateDerivativeBody },
  }, async (request, reply) => {
    try {
      const body = request.body as GenerateDerivativeInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const result = svc().generate(body, actor);
      return sendOk(reply, result, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /derivative-assets/:derivative_id ────────────────────
  // NOTE: this must not collide with Chroma intake GET /arc/derivatives/:specId.
  fastify.get('/derivative-assets/:derivative_id', async (request, reply) => {
    try {
      const { derivative_id } = request.params as { derivative_id: string };
      const result = svc().getDerivative(derivative_id);
      if (!result) {
        return sendError(reply, 404, 'NOT_FOUND', `Derivative not found: ${derivative_id}`);
      }
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcDerivativeFactoryRoutes;
