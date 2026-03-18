/**
 * EFOS FX Health Routes
 *
 * Routes:
 *   GET  /efos/fx/health/latest   — latest FX health snapshot (confidence, spread, status)
 *   GET  /efos/fx/health          — health history (paginated)
 *   GET  /efos/fx/choose          — source recommendation for a given time
 *   POST /efos/fx/ingest-now      — force dual-source ingest cycle
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound } from '@arc/shared/utils/response';
import {
  fxHealthHistoryQuerySchema,
  fxHealthChooseQuerySchema,
} from '../schemas/efosFxHealth.js';
import { usdE8ToUsdString } from '../efos/analytics/usd.js';
import { bi } from '../efos/analytics/bigint.js';
import {
  DEFAULT_FX_POLICY,
  confidenceRank,
} from '../efos/fx/healthEvaluator.js';
import { lookupFxAtOrBefore } from '../efos/fx/lookup.js';
import type { Database } from 'better-sqlite3';

// ── SQL ──────────────────────────────────────────────────────────────────

const SQL_LATEST_HEALTH = `
  SELECT id, base_asset, quote_asset,
         primary_source, secondary_source,
         primary_fx_rate_id, secondary_fx_rate_id,
         primary_price_usd_e8, secondary_price_usd_e8,
         spread_bps, confidence, status,
         notes_json, evaluated_at
  FROM efos_fx_health
  WHERE base_asset = 'ETH' AND quote_asset = 'USD'
  ORDER BY evaluated_at DESC
  LIMIT 1
`;

const SQL_HEALTH_HISTORY = `
  SELECT id, primary_source, secondary_source,
         primary_price_usd_e8, secondary_price_usd_e8,
         spread_bps, confidence, status, evaluated_at
  FROM efos_fx_health
  WHERE base_asset = 'ETH' AND quote_asset = 'USD'
  ORDER BY evaluated_at DESC
  LIMIT ?
`;

// ── Helpers ──────────────────────────────────────────────────────────────

interface HealthRow {
  id: string; base_asset: string; quote_asset: string;
  primary_source: string; secondary_source: string;
  primary_fx_rate_id: string | null; secondary_fx_rate_id: string | null;
  primary_price_usd_e8: string | null; secondary_price_usd_e8: string | null;
  spread_bps: number | null; confidence: string; status: string;
  notes_json: string; evaluated_at: string;
}

function formatPriceField(usdE8: string | null): { e8: string; usd: string } | null {
  if (!usdE8) return null;
  return { e8: usdE8, usd: usdE8ToUsdString(bi(usdE8)) };
}

// ── Plugin ───────────────────────────────────────────────────────────────

export default async function efosFxHealthRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/fx/health/latest ──
  fastify.get(
    '/efos/fx/health/latest',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const row = db.prepare(SQL_LATEST_HEALTH).get() as HealthRow | undefined;

      if (!row) return sendNotFound(reply, 'No FX health snapshot available');

      return sendOk(reply, {
        id: row.id,
        pair: `${row.base_asset}/${row.quote_asset}`,
        primary_source: row.primary_source,
        secondary_source: row.secondary_source,
        primary_price: formatPriceField(row.primary_price_usd_e8),
        secondary_price: formatPriceField(row.secondary_price_usd_e8),
        spread_bps: row.spread_bps,
        confidence: row.confidence,
        status: row.status,
        notes: JSON.parse(row.notes_json),
        evaluated_at: row.evaluated_at,
      });
    },
  );

  // ── GET /efos/fx/health — history ──
  fastify.get(
    '/efos/fx/health',
    { schema: { querystring: fxHealthHistoryQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { limit?: number };
      const limit = query.limit ?? 50;

      const rows = db.prepare(SQL_HEALTH_HISTORY).all(limit) as {
        id: string; primary_source: string; secondary_source: string;
        primary_price_usd_e8: string | null; secondary_price_usd_e8: string | null;
        spread_bps: number | null; confidence: string; status: string;
        evaluated_at: string;
      }[];

      return sendOk(reply, {
        snapshots: rows.map((r) => ({
          id: r.id,
          primary_source: r.primary_source,
          secondary_source: r.secondary_source,
          primary_price: formatPriceField(r.primary_price_usd_e8),
          secondary_price: formatPriceField(r.secondary_price_usd_e8),
          spread_bps: r.spread_bps,
          confidence: r.confidence,
          status: r.status,
          evaluated_at: r.evaluated_at,
        })),
      });
    },
  );

  // ── GET /efos/fx/choose — source recommendation ──
  fastify.get(
    '/efos/fx/choose',
    { schema: { querystring: fxHealthChooseQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { at?: string };
      const at = query.at ?? new Date().toISOString();

      const policy = DEFAULT_FX_POLICY;

      // Load latest health snapshot
      const health = db.prepare(SQL_LATEST_HEALTH).get() as HealthRow | undefined;

      const minRank = confidenceRank(policy.min_confidence_for_pricing);
      const currentRank = health ? confidenceRank(health.confidence) : 0;

      // Try primary
      const primaryFx = lookupFxAtOrBefore(db, {
        eventTimeIso: at,
        source: policy.primary_source,
      });

      // Try secondary
      const secondaryFx = lookupFxAtOrBefore(db, {
        eventTimeIso: at,
        source: policy.secondary_source,
      });

      let chosenSource: string | null = null;
      let chosenFxId: string | null = null;
      let reason: string;

      if (currentRank >= minRank && primaryFx) {
        chosenSource = policy.primary_source;
        chosenFxId = primaryFx.id;
        reason = `primary (confidence ${health?.confidence ?? '?'} >= ${policy.min_confidence_for_pricing})`;
      } else if (secondaryFx) {
        chosenSource = policy.secondary_source;
        chosenFxId = secondaryFx.id;
        reason = currentRank < minRank
          ? `fallback to secondary (confidence ${health?.confidence ?? '?'} < ${policy.min_confidence_for_pricing})`
          : `fallback to secondary (primary unavailable at ${at})`;
      } else {
        reason = 'no FX source available — pricing blocked';
      }

      return sendOk(reply, {
        at,
        chosen_source: chosenSource,
        chosen_fx_rate_id: chosenFxId,
        reason,
        confidence: health?.confidence ?? null,
        status: health?.status ?? null,
        policy: {
          primary_source: policy.primary_source,
          secondary_source: policy.secondary_source,
          min_confidence_for_pricing: policy.min_confidence_for_pricing,
        },
      });
    },
  );
}
