/**
 * EFOS Print Jobs Counts Route
 *
 * GET /efos/print/jobs/counts
 *   Aggregates total, anchored, and unanchored counts
 *   from efos_print_jobs LEFT JOIN efos_anchor_attestations,
 *   plus per-chain breakdown and enabled chains from registry.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk } from '@arc/shared/utils/response';
import { jobsCountsResponseSchema } from '../schemas/efosJobsCounts.js';

export default async function efosJobsCountsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  fastify.get(
    '/efos/print/jobs/counts',
    {
      schema: {
        response: { 200: jobsCountsResponseSchema },
      },
    },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      // Overall counts (jobs without attestation fall into "unanchored")
      const overall = db.prepare(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN a.chain_tx_hash IS NOT NULL THEN 1 ELSE 0 END) AS anchored,
          SUM(CASE WHEN a.chain_tx_hash IS NULL THEN 1 ELSE 0 END) AS unanchored
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a
          ON a.attestation_id = j.attestation_id
      `).get() as { total: number; anchored: number; unanchored: number } | undefined;

      // Per-chain breakdown (only jobs with a chain set on attestation)
      const byChain = db.prepare(`
        SELECT
          COALESCE(a.chain, 'unknown') AS chain,
          COUNT(*) AS total,
          SUM(CASE WHEN a.chain_tx_hash IS NOT NULL THEN 1 ELSE 0 END) AS anchored,
          SUM(CASE WHEN a.chain_tx_hash IS NULL THEN 1 ELSE 0 END) AS unanchored
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a
          ON a.attestation_id = j.attestation_id
        WHERE a.chain IS NOT NULL
        GROUP BY a.chain
        ORDER BY a.chain ASC
      `).all() as { chain: string; total: number; anchored: number; unanchored: number }[];

      // Enabled chains from registry (for chip ordering / visibility)
      const registry = db.prepare(`
        SELECT chain, COUNT(*) AS networks_enabled
        FROM efos_chain_network_registry
        WHERE is_enabled = 1
        GROUP BY chain
        ORDER BY chain ASC
      `).all() as { chain: string; networks_enabled: number }[];

      // Unanchored age buckets — how long has each job existed without a chain anchor?
      const unanchoredAge = db.prepare(`
        SELECT
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND (julianday('now') - julianday(j.created_at)) * 24.0 < 1
              THEN 1 ELSE 0 END) AS lt_1h,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND (julianday('now') - julianday(j.created_at)) * 24.0 >= 1
                    AND (julianday('now') - julianday(j.created_at)) * 24.0 < 24
              THEN 1 ELSE 0 END) AS h1_24,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND (julianday('now') - julianday(j.created_at)) >= 1
                    AND (julianday('now') - julianday(j.created_at)) < 7
              THEN 1 ELSE 0 END) AS d1_7,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND (julianday('now') - julianday(j.created_at)) >= 7
              THEN 1 ELSE 0 END) AS gt_7d
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a
          ON a.attestation_id = j.attestation_id
      `).get() as { lt_1h: number; h1_24: number; d1_7: number; gt_7d: number } | undefined;

      // Ready-to-anchor age buckets — how long has it been ready (manifest finalized) but still unanchored?
      const readyAge = db.prepare(`
        SELECT
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND m.finalized_at IS NOT NULL
                    AND (julianday('now') - julianday(m.finalized_at)) * 24.0 < 1
              THEN 1 ELSE 0 END) AS lt_1h,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND m.finalized_at IS NOT NULL
                    AND (julianday('now') - julianday(m.finalized_at)) * 24.0 >= 1
                    AND (julianday('now') - julianday(m.finalized_at)) * 24.0 < 24
              THEN 1 ELSE 0 END) AS h1_24,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND m.finalized_at IS NOT NULL
                    AND (julianday('now') - julianday(m.finalized_at)) >= 1
                    AND (julianday('now') - julianday(m.finalized_at)) < 7
              THEN 1 ELSE 0 END) AS d1_7,
          SUM(CASE WHEN a.chain_tx_hash IS NULL
                    AND m.finalized_at IS NOT NULL
                    AND (julianday('now') - julianday(m.finalized_at)) >= 7
              THEN 1 ELSE 0 END) AS gt_7d,
          COUNT(*) AS ready_total
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a
          ON a.attestation_id = j.attestation_id
        LEFT JOIN efos_print_manifests m
          ON m.manifest_id = j.manifest_id
        WHERE m.finalized_at IS NOT NULL
      `).get() as { ready_total: number; lt_1h: number; h1_24: number; d1_7: number; gt_7d: number } | undefined;

      return sendOk(reply, {
        overall: {
          total: overall?.total ?? 0,
          anchored: overall?.anchored ?? 0,
          unanchored: overall?.unanchored ?? 0,
        },
        by_chain: byChain.map((r) => ({
          chain: r.chain,
          total: r.total ?? 0,
          anchored: r.anchored ?? 0,
          unanchored: r.unanchored ?? 0,
        })),
        registry_chains: registry.map((r) => ({
          chain: r.chain,
          networks_enabled: r.networks_enabled ?? 0,
        })),
        unanchored_age: {
          lt_1h: unanchoredAge?.lt_1h ?? 0,
          h1_24: unanchoredAge?.h1_24 ?? 0,
          d1_7: unanchoredAge?.d1_7 ?? 0,
          gt_7d: unanchoredAge?.gt_7d ?? 0,
        },
        ready_unanchored_age: {
          ready_total: readyAge?.ready_total ?? 0,
          lt_1h: readyAge?.lt_1h ?? 0,
          h1_24: readyAge?.h1_24 ?? 0,
          d1_7: readyAge?.d1_7 ?? 0,
          gt_7d: readyAge?.gt_7d ?? 0,
        },
      });
    },
  );
}
