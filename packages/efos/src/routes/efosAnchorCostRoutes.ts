/**
 * EFOS Anchor Cost Analytics Routes — BigInt-safe
 *
 * Routes:
 *   GET /efos/anchor-jobs/:id/cost  — per-job cost breakdown with mined/wasted split
 *   GET /efos/anchors/cost/summary  — global cost KPIs (p50, p95, spend — all BigInt)
 *   GET /efos/anchors/cost/by-day   — daily cost series for charting
 *
 * All cost_wei values are returned as decimal strings (exact).
 * Derived _gwei fields are provided for display convenience.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound } from '@arc/shared/utils/response';
import {
  anchorCostJobParamsSchema,
  anchorCostSummaryQuerySchema,
  anchorCostByDayQuerySchema,
} from '../schemas/efosAnchorCost.js';
import {
  bi,
  toGweiString,
  quantileBigInt,
  sumBigInt,
  sortBigIntAsc,
} from '../efos/analytics/bigint.js';
import { usdE8ToUsdString } from '../efos/analytics/usd.js';

import type { Database } from 'better-sqlite3';

// ── SQL ──────────────────────────────────────────────────────────────────

const SQL_JOB_EXISTS = `SELECT id, chain_key, status FROM efos_anchor_jobs WHERE id = ?`;

const SQL_JOB_ATTEMPTS = `
  SELECT ta.id, ta.tx_hash, ta.nonce, ta.gas_limit,
         ta.max_fee_per_gas_wei, ta.max_priority_fee_per_gas_wei,
         ta.mined_status, ta.mined_block_number, ta.mined_at, ta.cost_wei,
         ta.cost_usd_e8, ta.fx_rate_id, ta.usd_price_source, ta.usd_priced_at,
         fx.price_usd_e8 AS eth_usd_e8, fx.observed_at AS fx_observed_at,
         ta.created_at
  FROM efos_tx_attempts ta
  LEFT JOIN efos_fx_rates fx ON fx.id = ta.fx_rate_id
  WHERE ta.anchor_job_id = ?
  ORDER BY ta.created_at ASC
`;

// ── Plugin ───────────────────────────────────────────────────────────────

export default async function efosAnchorCostRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/anchor-jobs/:id/cost — per-job cost breakdown ──
  fastify.get(
    '/efos/anchor-jobs/:id/cost',
    { schema: { params: anchorCostJobParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };

      const job = db.prepare(SQL_JOB_EXISTS).get(id) as {
        id: string; chain_key: string; status: string;
      } | undefined;

      if (!job) return sendNotFound(reply, 'Anchor job not found');

      const attempts = db.prepare(SQL_JOB_ATTEMPTS).all(id) as {
        id: string; tx_hash: string; nonce: number; gas_limit: number;
        max_fee_per_gas_wei: string; max_priority_fee_per_gas_wei: string;
        mined_status: number | null; mined_block_number: number | null;
        mined_at: string | null; cost_wei: string | null;
        cost_usd_e8: string | null; fx_rate_id: string | null;
        usd_price_source: string | null; usd_priced_at: string | null;
        eth_usd_e8: string | null; fx_observed_at: string | null;
        created_at: string;
      }[];

      // BigInt aggregation with mined/failed/wasted breakdown
      let totalCost = 0n;
      let minedCost = 0n;
      let failedCost = 0n;

      for (const a of attempts) {
        const c = bi(a.cost_wei);
        totalCost += c;
        if (a.mined_status === 1) minedCost += c;
        if (a.mined_status === 0) failedCost += c;
      }

      // wasted = total - mined (replacement attempts that didn't produce a receipt)
      const wastedCost = totalCost - minedCost;

      // USD aggregation (from stored cost_usd_e8 — immutable)
      let totalUsdE8 = 0n;
      let pricedAttemptCount = 0;
      for (const a of attempts) {
        if (a.cost_usd_e8) {
          totalUsdE8 += bi(a.cost_usd_e8);
          pricedAttemptCount++;
        }
      }

      const minedAttempts = attempts.filter((a) => a.mined_at);

      return sendOk(reply, {
        anchor_job_id: id,
        chain_key: job.chain_key,
        status: job.status,
        attempt_count: attempts.length,
        mined_attempt_count: minedAttempts.length,
        priced_attempt_count: pricedAttemptCount,

        // Exact wei strings
        total_cost_wei: totalCost.toString(),
        mined_cost_wei: minedCost.toString(),
        failed_cost_wei: failedCost.toString(),
        wasted_cost_wei: wastedCost.toString(),

        // Display gwei
        total_cost_gwei: toGweiString(totalCost),
        mined_cost_gwei: toGweiString(minedCost),
        failed_cost_gwei: toGweiString(failedCost),
        wasted_cost_gwei: toGweiString(wastedCost),

        // Persisted USD (accounting-grade, immutable)
        total_cost_usd_e8: totalUsdE8.toString(),
        total_cost_usd: totalUsdE8 > 0n ? usdE8ToUsdString(totalUsdE8) : null,

        attempts,
      });
    },
  );

  // ── GET /efos/anchors/cost/summary — global cost KPIs (BigInt) ──
  fastify.get(
    '/efos/anchors/cost/summary',
    { schema: { querystring: anchorCostSummaryQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string; days?: number };
      const days = Math.min(query.days ?? 30, 365);
      const chainKey = query.chain_key ?? null;

      const chainClause = chainKey ? 'AND aj.chain_key = ?' : '';
      const params: unknown[] = [`-${days} days`];
      if (chainKey) params.push(chainKey);

      // Fetch all attempt cost rows in window
      const rows = db.prepare(`
        SELECT aj.id AS anchor_job_id, aj.status,
               ta.cost_wei
        FROM efos_anchor_jobs aj
        LEFT JOIN efos_tx_attempts ta ON ta.anchor_job_id = aj.id
        WHERE aj.created_at >= datetime('now', ?)
          ${chainClause}
        ORDER BY aj.id
      `).all(...params) as { anchor_job_id: string; status: string; cost_wei: string | null }[];

      // Total spend across all attempts
      let totalSpend = 0n;
      for (const r of rows) totalSpend += bi(r.cost_wei);

      // Per-job cost totals for confirmed jobs
      const confirmedJobCosts: Map<string, bigint> = new Map();
      for (const r of rows) {
        if (r.status === 'confirmed' && r.cost_wei) {
          const current = confirmedJobCosts.get(r.anchor_job_id) ?? 0n;
          confirmedJobCosts.set(r.anchor_job_id, current + bi(r.cost_wei));
        }
      }

      const perJobCosts = Array.from(confirmedJobCosts.values()).filter((v) => v > 0n);
      const sorted = sortBigIntAsc(perJobCosts);

      const avgCost = perJobCosts.length > 0
        ? sumBigInt(perJobCosts) / BigInt(perJobCosts.length)
        : 0n;

      const p50Cost = quantileBigInt(sorted, 0.50);
      const p95Cost = quantileBigInt(sorted, 0.95);

      // Status counts (deduplicated by job)
      const statusCounts: Record<string, number> = {};
      const seenJobs = new Set<string>();
      for (const r of rows) {
        if (!seenJobs.has(r.anchor_job_id)) {
          seenJobs.add(r.anchor_job_id);
          statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
        }
      }

      return sendOk(reply, {
        chain_key: chainKey,
        window_days: days,

        // Exact wei strings
        total_spend_wei: totalSpend.toString(),
        avg_cost_per_confirmed_wei: avgCost.toString(),
        p50_cost_per_confirmed_wei: p50Cost.toString(),
        p95_cost_per_confirmed_wei: p95Cost.toString(),

        // Display gwei
        total_spend_gwei: toGweiString(totalSpend),
        avg_cost_per_confirmed_gwei: toGweiString(avgCost),
        p50_cost_per_confirmed_gwei: toGweiString(p50Cost),
        p95_cost_per_confirmed_gwei: toGweiString(p95Cost),

        confirmed_jobs: confirmedJobCosts.size,
        status_counts: statusCounts,
      });
    },
  );

  // ── GET /efos/anchors/cost/by-day — daily series for charting ──
  fastify.get(
    '/efos/anchors/cost/by-day',
    { schema: { querystring: anchorCostByDayQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string; days?: number };
      const days = Math.min(query.days ?? 30, 365);
      const chainKey = query.chain_key ?? null;

      const chainClause = chainKey ? 'AND aj.chain_key = ?' : '';
      const params: unknown[] = [`-${days} days`];
      if (chainKey) params.push(chainKey);

      // Pull all mined attempts with cost in the window
      const rows = db.prepare(`
        SELECT
          ta.cost_wei,
          ta.created_at,
          aj.id AS anchor_job_id,
          aj.chain_key,
          aj.status
        FROM efos_tx_attempts ta
        JOIN efos_anchor_jobs aj ON aj.id = ta.anchor_job_id
        WHERE ta.cost_wei IS NOT NULL
          AND ta.created_at >= datetime('now', ?)
          ${chainClause}
        ORDER BY ta.created_at ASC
      `).all(...params) as {
        cost_wei: string; created_at: string;
        anchor_job_id: string; chain_key: string; status: string;
      }[];

      // Bucket by UTC day
      const buckets = new Map<string, {
        spendWei: bigint;
        confirmedJobs: Set<string>;
        jobCostWei: Map<string, bigint>;
        attemptCount: number;
      }>();

      for (const r of rows) {
        const day = r.created_at.slice(0, 10); // "2026-02-23T..." → "2026-02-23"
        if (!buckets.has(day)) {
          buckets.set(day, {
            spendWei: 0n,
            confirmedJobs: new Set(),
            jobCostWei: new Map(),
            attemptCount: 0,
          });
        }
        const b = buckets.get(day)!;
        const cost = bi(r.cost_wei);
        b.spendWei += cost;
        b.attemptCount++;

        // Track per-job cost for confirmed jobs (for avg computation)
        if (r.status === 'confirmed') {
          b.confirmedJobs.add(r.anchor_job_id);
          const prev = b.jobCostWei.get(r.anchor_job_id) ?? 0n;
          b.jobCostWei.set(r.anchor_job_id, prev + cost);
        }
      }

      // Build series
      const series = Array.from(buckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, b]) => {
          const confirmedCount = b.confirmedJobs.size;
          let avgWei = 0n;
          if (confirmedCount > 0) {
            let sumJobCosts = 0n;
            for (const v of b.jobCostWei.values()) sumJobCosts += v;
            avgWei = sumJobCosts / BigInt(confirmedCount);
          }

          return {
            day,
            spend_wei: b.spendWei.toString(),
            spend_gwei: toGweiString(b.spendWei),
            confirmed_jobs: confirmedCount,
            attempt_count: b.attemptCount,
            avg_cost_wei: avgWei.toString(),
            avg_cost_gwei: toGweiString(avgWei),
          };
        });

      return sendOk(reply, { series, chain_key: chainKey, window_days: days });
    },
  );
}
