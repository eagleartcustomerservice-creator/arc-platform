/**
 * EFOS Chain/Network Registry Routes
 *
 * Public:
 *   GET /efos/chain-networks                        — enabled chains grouped by chain (for UI dropdowns)
 *
 * Admin CRUD:
 *   GET    /admin/efos/chain-networks               — all rows (admin)
 *   POST   /admin/efos/chain-networks               — create entry
 *   PATCH  /admin/efos/chain-networks/:chain/:network — update entry
 *   DELETE /admin/efos/chain-networks/:chain/:network — delete entry (blocked if referenced)
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound, sendConflict, sendBadRequest } from '@arc/shared/utils/response';
import { nowIso, newId } from '../services/efosUtil.js';
import { validateExplorerTemplate } from '../lib/explorer.js';
import {
  getChainNetworksResponseSchema,
  adminCreateChainNetworkBodySchema,
  adminPatchChainNetworkParamsSchema,
  adminPatchChainNetworkBodySchema,
  adminDeleteChainNetworkParamsSchema,
} from '../schemas/efosChainRegistry.js';

import type { Database } from 'better-sqlite3';

// ── SQL ─────────────────────────────────────────────────────────────────

const SQL_LIST_ENABLED = `
  SELECT chain, network, tx_hash_kind, explorer_tx_url_template
  FROM efos_chain_network_registry
  WHERE is_enabled = 1
  ORDER BY chain ASC, network ASC
`;

const SQL_LIST_ALL = `
  SELECT id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, version, created_at, updated_at
  FROM efos_chain_network_registry
  ORDER BY chain ASC, network ASC
`;

const SQL_GET_ONE = `
  SELECT id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, version, created_at, updated_at
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ?
`;

const SQL_INSERT = `
  INSERT INTO efos_chain_network_registry
  (id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_UPDATE = `
  UPDATE efos_chain_network_registry
  SET tx_hash_kind = ?, is_enabled = ?, explorer_tx_url_template = ?,
      version = COALESCE(version, 1) + 1, updated_at = ?
  WHERE chain = ? AND network = ?
`;

const SQL_DELETE = `
  DELETE FROM efos_chain_network_registry WHERE chain = ? AND network = ?
`;

const SQL_COUNT_ATTESTATION_REFS = `
  SELECT COUNT(*) as n
  FROM efos_anchor_attestations
  WHERE chain = ? AND chain_network = ?
`;

// ── Helpers ─────────────────────────────────────────────────────────────

function norm(s: string): string {
  return s.trim().toLowerCase();
}

// ── Plugin ──────────────────────────────────────────────────────────────

export default async function efosChainRegistryRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/chain-networks (public, enabled only, grouped by chain) ──
  fastify.get(
    '/efos/chain-networks',
    { schema: { response: { 200: getChainNetworksResponseSchema } } },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const rows = db.prepare(SQL_LIST_ENABLED).all() as {
        chain: string;
        network: string;
        tx_hash_kind: string;
        explorer_tx_url_template: string | null;
      }[];

      // Group by chain for UI convenience
      const byChain: Record<string, { chain: string; networks: { network: string; tx_hash_kind: string; explorer_tx_url_template: string | null }[] }> = {};

      for (const r of rows) {
        if (!byChain[r.chain]) {
          byChain[r.chain] = { chain: r.chain, networks: [] };
        }
        byChain[r.chain].networks.push({
          network: r.network,
          tx_hash_kind: r.tx_hash_kind,
          explorer_tx_url_template: r.explorer_tx_url_template ?? null,
        });
      }

      return reply.code(200).send({
        ok: true,
        chains: Object.values(byChain),
      });
    },
  );

  // ── GET /admin/efos/chain-networks (admin, all rows) ──
  fastify.get(
    '/admin/efos/chain-networks',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const rows = db.prepare(SQL_LIST_ALL).all();
      return reply.code(200).send({ ok: true, rows });
    },
  );

  // ── POST /admin/efos/chain-networks (create) ──
  fastify.post(
    '/admin/efos/chain-networks',
    { schema: { body: adminCreateChainNetworkBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as {
        chain: string;
        network: string;
        tx_hash_kind: string;
        is_enabled?: number;
        explorer_tx_url_template?: string | null;
      };

      const chain = norm(body.chain);
      const network = norm(body.network);

      // Check uniqueness
      const existing = db.prepare(SQL_GET_ONE).get(chain, network);
      if (existing) {
        return sendConflict(reply, `Chain/network already exists: ${chain}/${network}`);
      }

      // Validate explorer URL template if provided
      if (body.explorer_tx_url_template) {
        const templateErr = validateExplorerTemplate(body.explorer_tx_url_template);
        if (templateErr) {
          return sendBadRequest(reply, templateErr);
        }
      }

      const now = nowIso();
      const id = `cn_${newId().slice(0, 16)}`;

      const row = {
        id,
        chain,
        network,
        tx_hash_kind: body.tx_hash_kind,
        is_enabled: typeof body.is_enabled === 'number' ? body.is_enabled : 1,
        explorer_tx_url_template: body.explorer_tx_url_template ?? null,
        created_at: now,
        updated_at: now,
      };

      db.prepare(SQL_INSERT).run(
        row.id, row.chain, row.network, row.tx_hash_kind,
        row.is_enabled, row.explorer_tx_url_template,
        row.created_at, row.updated_at,
      );

      return reply.code(200).send({ ok: true, row });
    },
  );

  // ── PATCH /admin/efos/chain-networks/:chain/:network (update) ──
  fastify.patch(
    '/admin/efos/chain-networks/:chain/:network',
    { schema: { params: adminPatchChainNetworkParamsSchema, body: adminPatchChainNetworkBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = request.params as { chain: string; network: string };
      const body = request.body as {
        tx_hash_kind?: string;
        is_enabled?: number;
        explorer_tx_url_template?: string | null;
      };

      const chain = norm(params.chain);
      const network = norm(params.network);

      const current = db.prepare(SQL_GET_ONE).get(chain, network) as {
        tx_hash_kind: string;
        is_enabled: number;
        explorer_tx_url_template: string | null;
      } | undefined;

      if (!current) {
        return sendNotFound(reply, `Chain/network not found: ${chain}/${network}`);
      }

      // Validate explorer URL template if provided
      if (body.explorer_tx_url_template) {
        const templateErr = validateExplorerTemplate(body.explorer_tx_url_template);
        if (templateErr) {
          return sendBadRequest(reply, templateErr);
        }
      }

      const now = nowIso();

      db.prepare(SQL_UPDATE).run(
        body.tx_hash_kind ?? current.tx_hash_kind,
        typeof body.is_enabled === 'number' ? body.is_enabled : current.is_enabled,
        body.explorer_tx_url_template !== undefined ? body.explorer_tx_url_template : current.explorer_tx_url_template,
        now,
        chain,
        network,
      );

      // Re-read for response
      const row = db.prepare(SQL_GET_ONE).get(chain, network);
      return reply.code(200).send({ ok: true, row });
    },
  );

  // ── DELETE /admin/efos/chain-networks/:chain/:network ──
  fastify.delete(
    '/admin/efos/chain-networks/:chain/:network',
    { schema: { params: adminDeleteChainNetworkParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = request.params as { chain: string; network: string };
      const chain = norm(params.chain);
      const network = norm(params.network);

      // Check existence
      const existing = db.prepare(SQL_GET_ONE).get(chain, network);
      if (!existing) {
        return sendNotFound(reply, `Chain/network not found: ${chain}/${network}`);
      }

      // Block delete if attestations reference this chain/network
      const { n } = db.prepare(SQL_COUNT_ATTESTATION_REFS).get(chain, network) as { n: number };
      if (n > 0) {
        return sendConflict(
          reply,
          `Chain/network is referenced by ${n} attestation(s); disable it instead of deleting.`,
        );
      }

      db.prepare(SQL_DELETE).run(chain, network);
      return reply.code(200).send({ ok: true, deleted: true, chain, network });
    },
  );
}
