/**
 * Data Lake Analytics Routes
 *
 * Provides analytics endpoints powered by DuckDB queries over JSONL event files.
 * These routes serve the Control Center analytics dashboards.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import type { DataLakeQuery } from '../services/dataLakeQuery.js';
import type { DataLakeWriter } from '../services/dataLakeWriter.js';
import { sendOk } from '../utils/response.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';

// ============================================================================
// Routes
// ============================================================================

const dataLakeAnalyticsRoutes: FastifyPluginAsync = async (fastify) => {
  const lakeQuery = (fastify as any).dataLakeQuery as DataLakeQuery;
  const lakeWriter = (fastify as any).dataLakeWriter as DataLakeWriter;

  /**
   * GET /analytics/lake/user-growth
   * Get user growth metrics by day
   */
  fastify.get(
    '/analytics/lake/user-growth',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const metrics = await lakeQuery.getUserGrowthMetrics({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 30,
      });

      sendOk(reply, metrics);
    }
  );

  /**
   * GET /analytics/lake/revenue
   * Get revenue metrics by day
   */
  fastify.get(
    '/analytics/lake/revenue',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const metrics = await lakeQuery.getRevenueMetrics({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 30,
      });

      sendOk(reply, metrics);
    }
  );

  /**
   * GET /analytics/lake/artworks
   * Get artwork metrics by day
   */
  fastify.get(
    '/analytics/lake/artworks',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const metrics = await lakeQuery.getArtworkMetrics({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 30,
      });

      sendOk(reply, metrics);
    }
  );

  /**
   * GET /analytics/lake/nfts
   * Get NFT minting metrics by day
   */
  fastify.get(
    '/analytics/lake/nfts',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const metrics = await lakeQuery.getNftMetrics({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 30,
      });

      sendOk(reply, metrics);
    }
  );

  /**
   * GET /analytics/lake/top-artists
   * Get top artists by revenue
   */
  fastify.get(
    '/analytics/lake/top-artists',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const topArtists = await lakeQuery.getTopArtists({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 10,
      });

      sendOk(reply, topArtists);
    }
  );

  /**
   * GET /analytics/lake/top-buyers
   * Get top buyers by spend
   */
  fastify.get(
    '/analytics/lake/top-buyers',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate, limit } = request.query as {
        startDate?: string;
        endDate?: string;
        limit?: string;
      };

      const topBuyers = await lakeQuery.getTopBuyers({
        startDate,
        endDate,
        limit: limit ? parseInt(limit, 10) : 10,
      });

      sendOk(reply, topBuyers);
    }
  );

  /**
   * GET /analytics/lake/stats
   * Get data lake statistics (file count, size, categories)
   */
  fastify.get(
    '/analytics/lake/stats',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const stats = await lakeQuery.getDataLakeStats();
      sendOk(reply, stats);
    }
  );

  /**
   * GET /analytics/lake/writer-stats
   * Get data lake writer statistics (events written, buffer status)
   */
  fastify.get(
    '/analytics/lake/writer-stats',
    {
      preHandler: [requireCapability(CAPABILITIES.ANALYTICS_READ)],
    },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const stats = lakeWriter.getStats();
      sendOk(reply, stats);
    }
  );
};

export default dataLakeAnalyticsRoutes;
