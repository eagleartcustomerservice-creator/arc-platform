/**
 * EFOS FX Rates Routes
 *
 * Routes:
 *   GET  /efos/fx-rates/latest         — latest stored rate (optional ?source=)
 *   POST /efos/fx-rates/ingest         — on-demand fetch from a specific provider
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound, sendBadRequest } from '@arc/shared/utils/response';
import { fxRatesLatestQuerySchema, fxRatesIngestBodySchema } from '../schemas/efosFxRates.js';
import { writeFxQuote } from '../efos/fx/writeFxQuote.js';
import { CoinGeckoProvider } from '../efos/fx/providers/CoinGeckoProvider.js';
import { CoinbaseProvider }  from '../efos/fx/providers/CoinbaseProvider.js';
import type { FxProvider }   from '../efos/fx/FxProvider.js';
import type { Database }     from 'better-sqlite3';

const PROVIDERS: Record<string, FxProvider> = {
  coingecko: new CoinGeckoProvider(),
  coinbase:  new CoinbaseProvider(),
};

export default async function efosFxRatesRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/fx-rates/latest ────────────────────────────────────────────
  fastify.get(
    '/efos/fx-rates/latest',
    { schema: { querystring: fxRatesLatestQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query  = request.query as { source?: string };
      const source = query.source ?? null;

      const sourceClause = source ? 'AND source = ?' : '';
      const params: unknown[] = source ? [source] : [];

      const row = db.prepare(`
        SELECT id, base_asset, quote_asset, source,
               price_usd_e8, observed_at, fetched_at, evidence_json
        FROM efos_fx_rates
        WHERE base_asset = 'ETH' AND quote_asset = 'USD'
          ${sourceClause}
        ORDER BY observed_at DESC
        LIMIT 1
      `).get(...params) as {
        id: string; base_asset: string; quote_asset: string; source: string;
        price_usd_e8: string; observed_at: string; fetched_at: string;
        evidence_json: string;
      } | undefined;

      if (!row) {
        return sendNotFound(reply, 'No FX rate found for ETH/USD');
      }

      return sendOk(reply, {
        id:           row.id,
        base_asset:   row.base_asset,
        quote_asset:  row.quote_asset,
        source:       row.source,
        price_usd_e8: row.price_usd_e8,
        observed_at:  row.observed_at,
        fetched_at:   row.fetched_at,
        evidence:     JSON.parse(row.evidence_json),
      });
    },
  );

  // ── POST /efos/fx-rates/ingest ───────────────────────────────────────────
  fastify.post(
    '/efos/fx-rates/ingest',
    { schema: { body: fxRatesIngestBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body   = request.body as { source: string };
      const provider = PROVIDERS[body.source];

      if (!provider) {
        return sendBadRequest(reply, `Unknown provider: ${body.source}`);
      }

      let quote;
      try {
        quote = await provider.fetchEthUsd();
      } catch (err: any) {
        fastify.log.warn({ provider: body.source, error: err.message }, 'efos.fx: on-demand fetch failed');
        return sendBadRequest(reply, `Provider fetch failed: ${err.message}`);
      }

      const result = writeFxQuote(db, quote);

      return sendOk(reply, {
        id:           result.id,
        inserted:     result.inserted,
        source:       quote.source,
        price_usd_e8: quote.price_usd_e8,
        observed_at:  quote.observed_at,
      });
    },
  );
}
