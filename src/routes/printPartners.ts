import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import {
  createPrintPartnerSchema,
  updatePrintPartnerSchema,
  partnerCapacityLogSchema,
} from '../schemas/printPartners.js';

function toJsonString(value: unknown, fieldName: string): string {
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value));
    } catch (err: any) {
      throw new Error(`${fieldName} must be valid JSON`);
    }
  }
  if (value === null || value === undefined) {
    return JSON.stringify({});
  }
  try {
    return JSON.stringify(value);
  } catch {
    throw new Error(`${fieldName} must be JSON-serializable`);
  }
}

const ALLOWED_PARTNER_TYPES = new Set(['master_lab', 'certified_partner', 'trial_partner']);
const ALLOWED_CERT_STATUSES = new Set(['pending', 'trial', 'certified', 'suspended', 'revoked']);

const printPartnersRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /ops/print-partners - List print partners with pagination
  fastify.get('/ops/print-partners', async (request, reply) => {
    const query = request.query as any;
    const db = (fastify as any).db;

    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;

    const certification_status = query.certification_status;
    const is_active = query.is_active;
    const is_accepting_orders = query.is_accepting_orders;
    const country = query.country;

    let sql = `
      SELECT *
      FROM print_partners
      WHERE 1=1
    `;
    const params: any[] = [];

    if (certification_status) {
      sql += ' AND certification_status = ?';
      params.push(certification_status);
    }
    if (country) {
      sql += ' AND country = ?';
      params.push(country);
    }
    if (is_active !== undefined) {
      sql += ' AND is_active = ?';
      params.push(is_active === '1' || is_active === 'true' ? 1 : 0);
    }
    if (is_accepting_orders !== undefined) {
      sql += ' AND is_accepting_orders = ?';
      params.push(is_accepting_orders === '1' || is_accepting_orders === 'true' ? 1 : 0);
    }

    const countResult = db.prepare(`SELECT COUNT(*) as total FROM (${sql}) AS sub`).get(...params);
    const total = Number(countResult?.total || 0);

    sql += ' ORDER BY updated_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const partners = db.prepare(sql).all(...params);

    return reply.send({
      ok: true,
      data: partners,
      pagination: {
        total,
        limit,
        offset,
        has_more: offset + partners.length < total,
      },
    });
  });

  // GET /ops/print-partners/:partner_id - Get a single partner
  fastify.get('/ops/print-partners/:partner_id', async (request, reply) => {
    const { partner_id } = request.params as { partner_id: string };
    const db = (fastify as any).db;

    const partner = db.prepare('SELECT * FROM print_partners WHERE partner_id = ?').get(partner_id);
    if (!partner) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `Partner '${partner_id}' not found` });
    }

    return reply.send({ ok: true, data: partner });
  });

  // POST /ops/print-partners - Create a print partner
  fastify.post('/ops/print-partners', { schema: { body: createPrintPartnerSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    return executeMutation(
      ctx,
      {
        schema: createPrintPartnerSchema,
        objectType: 'print_partner',
      },
      async (data: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const partnerId = String(data.partner_id || `partner_${randomUUID()}`);
        const partnerCode = String(data.partner_code || '').trim();
        const partnerName = String(data.partner_name || '').trim();
        const partnerType = String(data.partner_type || '').trim();
        const country = String(data.country || '').trim();
        const city = data.city !== null && data.city !== undefined ? String(data.city).trim() : null;
        const timezone = data.timezone !== null && data.timezone !== undefined ? String(data.timezone).trim() : 'UTC';
        const contactEmail = String(data.contact_email || '').trim();
        const contactPhone =
          data.contact_phone !== null && data.contact_phone !== undefined ? String(data.contact_phone).trim() : null;
        const primaryContactPerson =
          data.primary_contact_person !== null && data.primary_contact_person !== undefined
            ? String(data.primary_contact_person).trim()
            : null;

        if (!partnerCode) throw new Error('partner_code is required');
        if (!partnerName) throw new Error('partner_name is required');
        if (!ALLOWED_PARTNER_TYPES.has(partnerType)) {
          throw new Error(`partner_type must be one of: ${Array.from(ALLOWED_PARTNER_TYPES).join(', ')}`);
        }
        if (!country) throw new Error('country is required');
        if (!contactEmail) throw new Error('contact_email is required');

        const capabilitiesJson = toJsonString(data.capabilities_json ?? data.capabilities ?? {}, 'capabilities_json');

        const maxDailyCapacity =
          data.max_daily_capacity !== null && data.max_daily_capacity !== undefined
            ? Number(data.max_daily_capacity)
            : 50;
        const currentCapacity =
          data.current_capacity !== null && data.current_capacity !== undefined
            ? Number(data.current_capacity)
            : maxDailyCapacity;
        const supportsRushOrders = data.supports_rush_orders ? 1 : 0;
        const supportsCustomSizes = data.supports_custom_sizes ? 1 : 0;

        db.prepare(
          `
            INSERT INTO print_partners (
              partner_id, partner_code, partner_name, partner_type,
              country, city, timezone,
              capabilities_json, max_daily_capacity, current_capacity,
              supports_rush_orders, supports_custom_sizes,
              contact_email, contact_phone, primary_contact_person,
              created_at, updated_at, created_by_person_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
        ).run(
          partnerId,
          partnerCode,
          partnerName,
          partnerType,
          country,
          city,
          timezone,
          capabilitiesJson,
          maxDailyCapacity,
          currentCapacity,
          supportsRushOrders,
          supportsCustomSizes,
          contactEmail,
          contactPhone,
          primaryContactPerson,
          now,
          now,
          ctx.actor.actor_person_id,
        );

        const partner = db.prepare('SELECT * FROM print_partners WHERE partner_id = ?').get(partnerId);

        return {
          objectId: partnerId,
          action: 'create',
          afterSnapshot: partner,
        };
      },
    );
  });

  // PATCH /ops/print-partners/:partner_id - Update a partner (toggles + capability/pricing metadata)
  fastify.patch(
    '/ops/print-partners/:partner_id',
    { schema: { body: updatePrintPartnerSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const { partner_id } = request.params as { partner_id: string };

      return executeMutation(
        ctx,
        {
          schema: updatePrintPartnerSchema,
          objectType: 'print_partner',
        },
        async (data: any) => {
          const db = ctx.db;
          const now = new Date().toISOString();

          const existing: any = db.prepare('SELECT * FROM print_partners WHERE partner_id = ?').get(partner_id);
          if (!existing) {
            throw new Error(`Partner '${partner_id}' not found`);
          }

          const updates: string[] = [];
          const params: any[] = [];

          const maybeSet = (field: string, column: string) => {
            if (data[field] === undefined) return;
            updates.push(`${column} = ?`);
            params.push(data[field]);
          };

          if (data.partner_name !== undefined) {
            const name = String(data.partner_name || '').trim();
            if (!name) throw new Error('partner_name cannot be empty');
            updates.push('partner_name = ?');
            params.push(name);
          }

          if (data.certification_status !== undefined) {
            const status = String(data.certification_status || '').trim();
            if (!ALLOWED_CERT_STATUSES.has(status)) {
              throw new Error(`certification_status must be one of: ${Array.from(ALLOWED_CERT_STATUSES).join(', ')}`);
            }
            updates.push('certification_status = ?');
            params.push(status);
          }

          if (data.capabilities_json !== undefined || data.capabilities !== undefined) {
            updates.push('capabilities_json = ?');
            params.push(toJsonString(data.capabilities_json ?? data.capabilities ?? {}, 'capabilities_json'));
          }

          if (data.max_daily_capacity !== undefined) {
            const cap = Number(data.max_daily_capacity);
            if (!Number.isFinite(cap) || cap <= 0) throw new Error('max_daily_capacity must be a positive number');
            updates.push('max_daily_capacity = ?');
            params.push(Math.floor(cap));
          }

          if (data.current_capacity !== undefined) {
            const cap = Number(data.current_capacity);
            if (!Number.isFinite(cap) || cap < 0) throw new Error('current_capacity must be a non-negative number');
            updates.push('current_capacity = ?');
            params.push(Math.floor(cap));
          }

          if (data.is_active !== undefined) {
            updates.push('is_active = ?');
            params.push(data.is_active ? 1 : 0);
          }

          if (data.is_accepting_orders !== undefined) {
            updates.push('is_accepting_orders = ?');
            params.push(data.is_accepting_orders ? 1 : 0);
          }

          if (data.maintenance_mode !== undefined) {
            updates.push('maintenance_mode = ?');
            params.push(data.maintenance_mode ? 1 : 0);
          }

          maybeSet('country', 'country');
          maybeSet('city', 'city');
          maybeSet('timezone', 'timezone');
          maybeSet('api_endpoint', 'api_endpoint');
          maybeSet('webhook_url', 'webhook_url');
          maybeSet('contact_email', 'contact_email');
          maybeSet('contact_phone', 'contact_phone');
          maybeSet('primary_contact_person', 'primary_contact_person');

          if (updates.length === 0) {
            throw new Error('No updatable fields provided');
          }

          updates.push('updated_at = ?');
          params.push(now);
          params.push(partner_id);

          db.prepare(`UPDATE print_partners SET ${updates.join(', ')} WHERE partner_id = ?`).run(...params);

          const partner = db.prepare('SELECT * FROM print_partners WHERE partner_id = ?').get(partner_id);

          return {
            objectId: partner_id,
            action: 'update',
            beforeSnapshot: existing,
            afterSnapshot: partner,
          };
        },
      );
    },
  );

  // POST /ops/print-partners/:partner_id/capacity - Append a capacity snapshot (append-only log)
  fastify.post(
    '/ops/print-partners/:partner_id/capacity',
    { schema: { body: partnerCapacityLogSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const { partner_id } = request.params as { partner_id: string };

      return executeMutation(
        ctx,
        {
          schema: partnerCapacityLogSchema,
          objectType: 'partner_capacity_log',
        },
        async (data: any) => {
          const db = ctx.db;

          const partner = db.prepare('SELECT partner_id FROM print_partners WHERE partner_id = ?').get(partner_id);
          if (!partner) {
            throw new Error(`Partner '${partner_id}' not found`);
          }

          const maxCapacity = Number(data.max_capacity);
          const currentCapacity = Number(data.current_capacity);
          const ordersInQueue = Number(data.orders_in_queue);
          const ordersInProduction = Number(data.orders_in_production);

          if (!Number.isFinite(maxCapacity) || maxCapacity < 0) throw new Error('max_capacity must be a number >= 0');
          if (!Number.isFinite(currentCapacity) || currentCapacity < 0)
            throw new Error('current_capacity must be a number >= 0');
          if (!Number.isFinite(ordersInQueue) || ordersInQueue < 0)
            throw new Error('orders_in_queue must be a number >= 0');
          if (!Number.isFinite(ordersInProduction) || ordersInProduction < 0) {
            throw new Error('orders_in_production must be a number >= 0');
          }

          const logId = String(data.log_id || randomUUID());

          db.prepare(
            `
            INSERT INTO partner_capacity_log (
              log_id, partner_id,
              max_capacity, current_capacity, orders_in_queue, orders_in_production,
              snapshot_at
            ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
          `,
          ).run(
            logId,
            partner_id,
            Math.floor(maxCapacity),
            Math.floor(currentCapacity),
            Math.floor(ordersInQueue),
            Math.floor(ordersInProduction),
          );

          const row = db.prepare('SELECT * FROM partner_capacity_log WHERE log_id = ?').get(logId);

          return {
            objectId: logId,
            action: 'create',
            afterSnapshot: row,
          };
        },
      );
    },
  );

  // GET /ops/print-partners/:partner_id/capacity - List capacity snapshots
  fastify.get('/ops/print-partners/:partner_id/capacity', async (request, reply) => {
    const { partner_id } = request.params as { partner_id: string };
    const query = request.query as any;
    const db = (fastify as any).db;

    const limit = Math.min(parseInt(query.limit) || 50, 200);
    const offset = parseInt(query.offset) || 0;

    const partner = db.prepare('SELECT partner_id FROM print_partners WHERE partner_id = ?').get(partner_id);
    if (!partner) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `Partner '${partner_id}' not found` });
    }

    const countResult: any = db
      .prepare('SELECT COUNT(*) as total FROM partner_capacity_log WHERE partner_id = ?')
      .get(partner_id);
    const total = Number(countResult?.total || 0);

    const rows = db
      .prepare(
        `
          SELECT *
          FROM partner_capacity_log
          WHERE partner_id = ?
          ORDER BY snapshot_at DESC
          LIMIT ? OFFSET ?
        `,
      )
      .all(partner_id, limit, offset);

    return reply.send({
      ok: true,
      data: rows,
      pagination: {
        total,
        limit,
        offset,
        has_more: offset + rows.length < total,
      },
    });
  });
};

export default printPartnersRoutes;
