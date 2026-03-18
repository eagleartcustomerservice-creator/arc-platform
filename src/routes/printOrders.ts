import { FastifyPluginAsync } from 'fastify';
import { randomUUID, createHmac } from 'crypto';
import { executeMutation, executeBatchMutation, getMutationContext } from '../services/mutationGate.js';
import { createPrintOrderSchema } from '../schemas/index.js';
import { insertPrintStatusEvent, insertPrintJobEvent, PrintOrderStatus } from '../services/printWorkflow.js';
import { PrintOrderStateMachine } from '../services/printOrderStateMachine.js';

const printOrdersRoutes: FastifyPluginAsync = async (fastify) => {
  const hubEvents = (fastify as any).hubEvents;

  // POST /ops/print-orders - Create a new print order
  fastify.post('/ops/print-orders', { schema: { body: createPrintOrderSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    return executeMutation(
      ctx,
      {
        requiredScopes: ['print:create', 'admin'],
        schema: createPrintOrderSchema,
        objectType: 'print_order',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Validate that either token_id or master_id is provided
        if (!validatedData.token_id && !validatedData.master_id) {
          throw new Error('Either token_id or master_id must be provided');
        }

        // Verify token or master asset exists
        if (validatedData.token_id) {
          const token = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(validatedData.token_id);

          if (!token) {
            throw new Error(`Token '${validatedData.token_id}' not found`);
          }

          // Allow print orders for minted, reserved, or sold tokens
          const validStatuses = ['sold', 'minted', 'reserved'];
          if (!validStatuses.includes(token.status)) {
            throw new Error(
              `Token must be minted, reserved, or sold to create print order (current status: ${token.status})`,
            );
          }
        }

        if (validatedData.master_id) {
          const asset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(validatedData.master_id);

          if (!asset) {
            throw new Error(`Master asset '${validatedData.master_id}' not found`);
          }

          if (!asset.is_certified) {
            throw new Error('Master asset must be certified to create print order');
          }
        }

        // Verify requester exists
        const requester = db.prepare('SELECT * FROM people WHERE person_id = ?').get(validatedData.requester_person_id);

        if (!requester) {
          throw new Error(`Person '${validatedData.requester_person_id}' not found`);
        }

        // Calculate simulated costs (foundation only - real pricing comes later)
        const cost = calculatePrintCost(validatedData.print_size, validatedData.paper_type, validatedData.quantity);

        const orderData = {
          order_id: validatedData.order_id,
          marketplace_order_id: validatedData.marketplace_order_id || null,
          token_id: validatedData.token_id || null,
          master_id: validatedData.master_id || null,
          requester_person_id: validatedData.requester_person_id,
          quantity: validatedData.quantity || 1,
          print_size: validatedData.print_size,
          paper_type: validatedData.paper_type,
          finish: validatedData.finish || 'matte',
          status: 'print_intent_created',
          cost_usd: cost.total,
          margin_usd: cost.margin,
          fulfillment_node: null,
          fulfillment_order_id: null,
          active_queue_id: null,
          created_at: now,
          updated_at: now,
        };

        // Insert print order
        const stmt = db.prepare(`
          INSERT INTO print_orders (
            order_id, marketplace_order_id, token_id, master_id, requester_person_id, quantity,
            print_size, paper_type, finish, status, cost_usd, margin_usd,
            fulfillment_node, fulfillment_order_id, active_queue_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        stmt.run(
          orderData.order_id,
          orderData.marketplace_order_id,
          orderData.token_id,
          orderData.master_id,
          orderData.requester_person_id,
          orderData.quantity,
          orderData.print_size,
          orderData.paper_type,
          orderData.finish,
          orderData.status,
          orderData.cost_usd,
          orderData.margin_usd,
          orderData.fulfillment_node,
          orderData.fulfillment_order_id,
          orderData.active_queue_id,
          orderData.created_at,
          orderData.updated_at,
        );

        insertStatusEvent(db, {
          orderId: orderData.order_id,
          fromStatus: null,
          toStatus: 'print_intent_created',
          source: 'system',
          actorPersonId: ctx.actor.actor_person_id,
          reasonCode: 'print_intent_created',
          payload: { created_at: now },
        });

        const submission = await submitInternalOrder(db, {
          orderData,
          now,
          logger: ctx.logger,
          actorPersonId: ctx.actor.actor_person_id,
        });

        const responseSnapshot = submission.updatedOrder ?? orderData;

        ctx.logger.info(
          {
            order_id: orderData.order_id,
            requester: orderData.requester_person_id,
            print_size: orderData.print_size,
            quantity: orderData.quantity,
          },
          'Print order created',
        );

        if (hubEvents) {
          hubEvents.emitPrintOrderCreated({
            orderId: orderData.order_id, masterId: orderData.master_id ?? orderData.token_id ?? '',
            submittedBy: ctx.actor.actor_person_id, quantity: orderData.quantity,
          }).catch(() => {});
        }

        return {
          objectId: orderData.order_id,
          action: 'create',
          afterSnapshot: responseSnapshot,
          statusCode: 201,
        };
      },
    );
  });

  // POST /ops/print-orders/:order_id/assign-partner - Assign a fulfillment partner (manual routing)
  fastify.post('/ops/print-orders/:order_id/assign-partner', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { order_id } = request.params as { order_id: string };
    const body = (request.body || {}) as { partner_id?: string; reason?: string; override?: boolean };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['print:update', 'admin'],
        objectType: 'print_order',
      },
      async () => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const partnerId = String(body.partner_id || '').trim();
        if (!partnerId) {
          throw new Error('partner_id is required');
        }

        const before: any = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);
        if (!before) {
          throw new Error(`Print order '${order_id}' not found`);
        }

        const partner: any = db.prepare('SELECT * FROM print_partners WHERE partner_id = ?').get(partnerId);
        if (!partner) {
          throw new Error(`Print partner '${partnerId}' not found`);
        }

        if (!partner.is_active) {
          throw new Error(`Print partner '${partnerId}' is not active`);
        }
        if (!partner.is_accepting_orders) {
          throw new Error(`Print partner '${partnerId}' is not accepting orders`);
        }
        if (partner.maintenance_mode) {
          throw new Error(`Print partner '${partnerId}' is in maintenance mode`);
        }

        const alreadyAssigned = before.partner_id && String(before.partner_id).length > 0;
        const assignmentChanged = alreadyAssigned && String(before.partner_id) !== partnerId;
        if (assignmentChanged && !body.override) {
          throw new Error('Print order already has a partner assigned; set override=true to reassign');
        }

        const decision = {
          strategy: 'manual',
          partner_id: partnerId,
          previous_partner_id: before.partner_id ?? null,
          override: Boolean(body.override),
          reason: body.reason ? String(body.reason) : null,
          actor_person_id: ctx.actor.actor_person_id,
          decided_at: now,
          snapshot: {
            order_id,
            print_size: before.print_size,
            paper_type: before.paper_type,
            finish: before.finish ?? null,
            quantity: before.quantity,
            status: before.status,
          },
        };

        db.prepare(
          `
            UPDATE print_orders
            SET partner_id = ?,
                routing_decision_json = ?,
                updated_at = ?
            WHERE order_id = ?
          `,
        ).run(partnerId, JSON.stringify(decision), now, order_id);

        const after: any = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);

        return {
          objectId: order_id,
          action: 'update',
          beforeSnapshot: before,
          afterSnapshot: after,
        };
      },
    );
  });

  // POST /ops/print-orders/:order_id/issue-job - Issue (or re-issue) a shop-floor job into the local queue
  fastify.post('/ops/print-orders/:order_id/issue-job', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { order_id } = request.params as { order_id: string };
    const body = (request.body || {}) as { priority?: number; note?: string; reason?: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['print:create', 'admin'],
        objectType: 'print_order',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const order = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);
        if (!order) {
          throw new Error(`Print order '${order_id}' not found`);
        }

        if (order.status === 'completed') {
          throw new Error(`Print order '${order_id}' is completed (immutable)`);
        }

        if (order.status === 'cancelled') {
          throw new Error(`Print order '${order_id}' is cancelled`);
        }

        const activeStates = [
          'print_job_issued',
          'claimed',
          'printing',
          'printed_qc_pending',
          'qc_passed',
          'packed',
          'shipment_created',
          'shipped',
        ];

        const activeJob = db
          .prepare(
            `
        SELECT * FROM print_queue
        WHERE order_id = ?
          AND state IN (${activeStates.map(() => '?').join(',')})
        LIMIT 1
      `,
          )
          .get(order_id, ...activeStates);

        // Idempotent: already issued and waiting to be claimed.
        if (order.status === 'print_job_issued' && order.active_queue_id) {
          const existing = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(order.active_queue_id);
          if (existing?.state === 'print_job_issued') {
            return {
              objectId: order_id,
              action: 'issue',
              afterSnapshot: { ...order, idempotent: true },
            };
          }
        }

        if (activeJob) {
          throw new Error(`Active job already exists: ${activeJob.queue_id} (${activeJob.state})`);
        }

        // Guard allowed "issue/re-issue" sources.
        const allowedOrderStates = new Set(['print_intent_created', 'qc_failed', 'failed', 'print_job_issued']);
        if (!allowedOrderStates.has(order.status)) {
          throw new Error(`Cannot issue job from order status '${order.status}'`);
        }

        const queueId = randomUUID();
        const priority = Number.isFinite(Number(body.priority)) ? Number(body.priority) : 0;

        const txn = db.transaction(() => {
          db.prepare(
            `
          INSERT INTO print_queue (
            queue_id, order_id, priority, assigned_to, state, attempts, last_error, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(queueId, order_id, priority, null, 'print_job_issued', 0, null, now, now);

          db.prepare(
            `
          UPDATE print_orders
          SET active_queue_id = ?, status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run(queueId, 'print_job_issued', now, order_id);

          insertStatusEvent(db, {
            orderId: order_id,
            queueId,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'print_job_issued',
            source: 'operator',
            reasonCode: 'issue_job',
            note: body.note || null,
            payload: { queue_id: queueId, priority, reason: body.reason },
          });
        });

        txn();

        const updatedOrder = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);
        return {
          objectId: order_id,
          action: 'issue',
          afterSnapshot: { ...updatedOrder, issued_queue_id: queueId },
        };
      },
    );
  });

  // ============================================================
  // STATE MACHINE ENDPOINTS
  // ============================================================

  // POST /ops/print-orders/:order_id/transition - Execute a state transition
  fastify.post('/ops/print-orders/:order_id/transition', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { order_id } = request.params as { order_id: string };
    const body = (request.body || {}) as {
      to_status?: string;
      reason_code?: string;
      note?: string;
      assigned_to?: string;
      shipment_id?: string;
      tracking_number?: string;
      payload?: Record<string, any>;
    };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['print:update', 'admin'],
        objectType: 'print_order',
      },
      async () => {
        const db = ctx.db;
        const toStatus = body.to_status;

        if (!toStatus) {
          throw new Error('to_status is required');
        }

        const validStatuses: PrintOrderStatus[] = [
          'print_intent_created',
          'print_job_issued',
          'claimed',
          'printing',
          'printed_qc_pending',
          'qc_passed',
          'qc_failed',
          'packed',
          'shipment_created',
          'shipped',
          'completed',
          'failed',
          'cancelled',
        ];

        if (!validStatuses.includes(toStatus as PrintOrderStatus)) {
          throw new Error(`Invalid to_status: '${toStatus}'. Valid: ${validStatuses.join(', ')}`);
        }

        const stateMachine = new PrintOrderStateMachine(db, ctx.logger);
        const before: any = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);

        const result = stateMachine.transition({
          orderId: order_id,
          toStatus: toStatus as PrintOrderStatus,
          source: 'operator',
          actorPersonId: ctx.actor.actor_person_id,
          reasonCode: body.reason_code ?? null,
          note: body.note ?? null,
          assignedTo: body.assigned_to ?? null,
          shipmentId: body.shipment_id ?? null,
          trackingNumber: body.tracking_number ?? null,
          payload: body.payload,
        });

        if (!result.success) {
          throw new Error(result.error);
        }

        const after: any = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(order_id);

        return {
          objectId: order_id,
          action: 'transition',
          beforeSnapshot: before,
          afterSnapshot: after,
          statusCode: 200,
        };
      },
    );
  });

  // GET /ops/print-orders/:order_id/transitions - Get valid next transitions
  fastify.get('/ops/print-orders/:order_id/transitions', async (request, reply) => {
    const { order_id } = request.params as { order_id: string };
    const db = (fastify as any).db;

    const order: any = db.prepare(`SELECT order_id, status FROM print_orders WHERE order_id = ?`).get(order_id);

    if (!order) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Print order '${order_id}' not found`,
      });
    }

    const stateMachine = new PrintOrderStateMachine(db);
    const validTransitions = stateMachine.getValidTransitions(order.status as PrintOrderStatus);

    return reply.send({
      ok: true,
      data: {
        order_id,
        current_status: order.status,
        valid_transitions: validTransitions,
      },
    });
  });

  // GET /ops/print-orders/:order_id/history - Get full transition history
  fastify.get('/ops/print-orders/:order_id/history', async (request, reply) => {
    const { order_id } = request.params as { order_id: string };
    const db = (fastify as any).db;

    const order: any = db.prepare(`SELECT order_id FROM print_orders WHERE order_id = ?`).get(order_id);

    if (!order) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Print order '${order_id}' not found`,
      });
    }

    const stateMachine = new PrintOrderStateMachine(db);
    const history = stateMachine.getHistory(order_id);

    return reply.send({
      ok: true,
      data: history,
    });
  });

  // GET /ops/print-orders/:order_id - Get a single print order
  fastify.get('/ops/print-orders/:order_id', async (request, reply) => {
    const { order_id } = request.params as { order_id: string };
    const db = (fastify as any).db;

    const order = db
      .prepare(
        `
      SELECT 
        po.*,
        req.full_name as requester_name,
        t.edition_type,
        t.edition_number,
        ma.title as asset_title
      FROM print_orders po
      LEFT JOIN people req ON po.requester_person_id = req.person_id
      LEFT JOIN tokens t ON po.token_id = t.token_id
      LEFT JOIN master_assets ma ON COALESCE(t.master_id, po.master_id) = ma.master_id
      WHERE po.order_id = ?
    `,
      )
      .get(order_id);

    if (!order) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Print order '${order_id}' not found`,
      });
    }

    return reply.send({
      ok: true,
      data: order,
    });
  });

  // GET /ops/print-orders/:order_id/events - Get append-only shop-floor status events
  fastify.get('/ops/print-orders/:order_id/events', async (request, reply) => {
    const { order_id } = request.params as { order_id: string };
    const db = (fastify as any).db;

    const events = db
      .prepare(
        `
      SELECT *
      FROM print_status_events
      WHERE order_id = ?
      ORDER BY timestamp ASC
    `,
      )
      .all(order_id);

    return reply.send({ ok: true, data: events });
  });

  // GET /ops/print-orders - List print orders with pagination
  fastify.get('/ops/print-orders', async (request, reply) => {
    const query = request.query as any;
    const db = (fastify as any).db;

    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;
    const requester_person_id = query.requester_person_id;
    const status = query.status;

    let sql = `
      SELECT 
        po.*,
        req.full_name as requester_name,
        ma.title as asset_title
      FROM print_orders po
      LEFT JOIN people req ON po.requester_person_id = req.person_id
      LEFT JOIN tokens t ON po.token_id = t.token_id
      LEFT JOIN master_assets ma ON COALESCE(t.master_id, po.master_id) = ma.master_id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (requester_person_id) {
      sql += ' AND po.requester_person_id = ?';
      params.push(requester_person_id);
    }

    if (status) {
      sql += ' AND po.status = ?';
      params.push(status);
    }

    // Get total count
    const countResult = db.prepare(`SELECT COUNT(*) as total FROM (${sql}) AS sub`).get(...params);
    const total = countResult.total;

    // Add pagination
    sql += ' ORDER BY po.created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const orders = db.prepare(sql).all(...params);

    return reply.send({
      ok: true,
      data: orders,
      pagination: {
        total,
        limit,
        offset,
        has_more: offset + orders.length < total,
      },
    });
  });

  // POST /ops/print-orders/batch - Create multiple print orders at once
  fastify.post('/ops/print-orders/batch', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const body = request.body as { orders: any[] };

    if (!body.orders || !Array.isArray(body.orders)) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'Request body must contain "orders" array',
      });
    }

    return executeBatchMutation(
      ctx,
      {
        requiredScopes: ['print:create', 'admin'],
        schema: createPrintOrderSchema,
        objectType: 'print_order',
      },
      body.orders,
      (validatedData: any, index: number) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        if (!validatedData.token_id && !validatedData.master_id) {
          throw new Error(`Order ${index}: Either token_id or master_id must be provided`);
        }

        // Verify token or master asset
        if (validatedData.token_id) {
          const token = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(validatedData.token_id);
          if (!token) {
            throw new Error(`Order ${index}: Token '${validatedData.token_id}' not found`);
          }
          if (token.status !== 'sold' && token.status !== 'minted') {
            throw new Error(`Order ${index}: Invalid token status ${token.status}`);
          }
        }

        if (validatedData.master_id) {
          const asset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(validatedData.master_id);
          if (!asset) {
            throw new Error(`Order ${index}: Master asset '${validatedData.master_id}' not found`);
          }
          if (!asset.is_certified) {
            throw new Error(`Order ${index}: Asset must be certified`);
          }
        }

        // Verify requester
        const requester = db.prepare('SELECT * FROM people WHERE person_id = ?').get(validatedData.requester_person_id);
        if (!requester) {
          throw new Error(`Order ${index}: Person '${validatedData.requester_person_id}' not found`);
        }

        // Calculate costs
        const cost = calculatePrintCost(validatedData.print_size, validatedData.paper_type, validatedData.quantity);

        const orderData = {
          order_id: validatedData.order_id,
          marketplace_order_id: validatedData.marketplace_order_id || null,
          token_id: validatedData.token_id || null,
          master_id: validatedData.master_id || null,
          requester_person_id: validatedData.requester_person_id,
          quantity: validatedData.quantity || 1,
          print_size: validatedData.print_size,
          paper_type: validatedData.paper_type,
          finish: validatedData.finish || 'matte',
          status: 'print_intent_created',
          cost_usd: cost.total,
          margin_usd: cost.margin,
          fulfillment_node: null,
          fulfillment_order_id: null,
          active_queue_id: null,
          created_at: now,
          updated_at: now,
        };

        // Insert order
        db.prepare(
          `
          INSERT INTO print_orders (
            order_id, marketplace_order_id, token_id, master_id, requester_person_id, quantity,
            print_size, paper_type, finish, status, cost_usd, margin_usd,
            fulfillment_node, fulfillment_order_id, active_queue_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          orderData.order_id,
          orderData.marketplace_order_id,
          orderData.token_id,
          orderData.master_id,
          orderData.requester_person_id,
          orderData.quantity,
          orderData.print_size,
          orderData.paper_type,
          orderData.finish,
          orderData.status,
          orderData.cost_usd,
          orderData.margin_usd,
          orderData.fulfillment_node,
          orderData.fulfillment_order_id,
          orderData.active_queue_id,
          orderData.created_at,
          orderData.updated_at,
        );

        insertStatusEvent(db, {
          orderId: orderData.order_id,
          fromStatus: null,
          toStatus: 'print_intent_created',
          source: 'system',
          actorPersonId: ctx.actor.actor_person_id,
          reasonCode: 'print_intent_created',
          payload: { created_at: now },
        });

        return {
          objectId: orderData.order_id,
          action: 'create',
          afterSnapshot: orderData,
        };
      },
    );
  });
};

/**
 * Calculate print costs — stub after commerce removal.
 * Returns null values; production workflow works without cost data.
 */
function calculatePrintCost(_printSize: string, _paperType: string, _quantity: number): { total: number | null; margin: number | null } {
  return { total: null, margin: null };
}

function insertStatusEvent(
  db: any,
  params: {
    orderId: string;
    fromStatus: string | null;
    toStatus: string;
    source: 'system' | 'operator' | 'internal_print_api' | 'webhook';
    queueId?: string | null;
    actorPersonId?: string | null;
    reasonCode?: string | null;
    note?: string | null;
    payload?: any;
  },
) {
  insertPrintStatusEvent(db, {
    orderId: params.orderId,
    queueId: params.queueId,
    actorPersonId: params.actorPersonId,
    fromStatus: params.fromStatus,
    toStatus: params.toStatus,
    source: params.source,
    reasonCode: params.reasonCode,
    note: params.note,
    payload: params.payload,
  });
}

async function submitInternalOrder(
  db: any,
  args: {
    orderData: any;
    now: string;
    logger: any;
    actorPersonId?: string | null;
  },
): Promise<{
  updatedOrder?: any;
}> {
  const provider = process.env.PRINT_PROVIDER || 'internal';
  if (provider !== 'internal') {
    return {};
  }

  const marketplaceOrderId = args.orderData.marketplace_order_id;
  if (!marketplaceOrderId) {
    // Print intent exists, but manufacturing issuance is only allowed when anchored to a settled marketplace order.
    return { updatedOrder: { ...args.orderData, warning: 'MARKETPLACE_ORDER_REQUIRED_FOR_ISSUE' } };
  }

  const order = db
    .prepare("SELECT * FROM marketplace_orders WHERE order_id = ? AND status = 'confirmed'")
    .get(marketplaceOrderId);

  if (!order) {
    throw new Error('MARKETPLACE_ORDER_NOT_SETTLED');
  }

  const submitMode = process.env.PRINT_SUBMIT_MODE || 'queue';
  const failOpen = (process.env.PRINT_FAIL_OPEN || 'true').toLowerCase() !== 'false';
  const apiUrl = process.env.INTERNAL_PRINT_API_URL;
  const apiKey = process.env.INTERNAL_PRINT_API_KEY;

  if (submitMode === 'api') {
    if (!apiUrl) {
      args.logger.warn('Internal print API URL not configured; keeping order in print_intent_created');
      if (!failOpen) {
        throw new Error('Internal print API URL not configured');
      }
      return { updatedOrder: { ...args.orderData, warning: 'INTERNAL_PRINT_API_UNAVAILABLE' } };
    }

    try {
      const body = {
        order_id: args.orderData.order_id,
        token_id: args.orderData.token_id,
        master_id: args.orderData.master_id,
        requester_person_id: args.orderData.requester_person_id,
        quantity: args.orderData.quantity,
        print_size: args.orderData.print_size,
        paper_type: args.orderData.paper_type,
        finish: args.orderData.finish,
      };

      const timestamp = Math.floor(Date.now() / 1000).toString();
      const bodyJson = JSON.stringify(body);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (apiKey) {
        const signature = createHmac('sha256', apiKey).update(bodyJson).digest('hex');
        headers['X-ARC-Signature'] = `sha256=${signature}`;
        headers['X-ARC-Timestamp'] = timestamp;
      }

      const fetchFn = (globalThis as any).fetch as any;
      const res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/internal-print/orders`, {
        method: 'POST',
        headers,
        body: bodyJson,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Internal print API error ${res.status}: ${text}`);
      }

      const payload = await res.json();
      const fulfillmentOrderId = payload.fulfillment_order_id || `LAB-${args.orderData.order_id}`;

      db.prepare(
        `
        UPDATE print_orders
        SET fulfillment_node = ?, fulfillment_order_id = ?, status = ?, updated_at = ?
        WHERE order_id = ?
      `,
      ).run('internal', fulfillmentOrderId, 'print_job_issued', args.now, args.orderData.order_id);

      const jobId = randomUUID();
      db.prepare(
        `
        INSERT INTO print_jobs (
          job_id, marketplace_order_id, print_order_id, queue_id,
          status, assigned_to, attempts, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(
        jobId,
        marketplaceOrderId,
        args.orderData.order_id,
        null,
        'print_job_issued',
        null,
        0,
        null,
        args.now,
        args.now,
      );

      insertStatusEvent(db, {
        orderId: args.orderData.order_id,
        fromStatus: 'print_intent_created',
        toStatus: 'print_job_issued',
        source: 'internal_print_api',
        actorPersonId: args.actorPersonId ?? null,
        reasonCode: 'print_job_issued',
        payload: payload,
      });

      insertPrintJobEvent(db, {
        jobId,
        marketplaceOrderId,
        fromStatus: null,
        toStatus: 'print_job_issued',
        source: 'internal_print_api',
        actorPersonId: args.actorPersonId ?? null,
        reasonCode: 'print_job_issued',
        payload,
      });

      const updatedOrder = {
        ...args.orderData,
        fulfillment_node: 'internal',
        fulfillment_order_id: fulfillmentOrderId,
        status: 'print_job_issued',
        updated_at: args.now,
      };

      return { updatedOrder };
    } catch (error: any) {
      args.logger.error({ error: error?.message }, 'Internal print API submission failed');
      if (!failOpen) {
        throw error;
      }
      return { updatedOrder: { ...args.orderData, warning: 'INTERNAL_PRINT_API_FAILED' } };
    }
  }

  const fulfillmentOrderId = `LAB-${args.orderData.order_id}`;
  const queueId = randomUUID();
  const jobId = randomUUID();

  const txn = db.transaction(() => {
    db.prepare(
      `
      UPDATE print_orders
      SET fulfillment_node = ?, fulfillment_order_id = ?, active_queue_id = ?, status = ?, updated_at = ?
      WHERE order_id = ?
    `,
    ).run('internal', fulfillmentOrderId, queueId, 'print_job_issued', args.now, args.orderData.order_id);

    db.prepare(
      `
      INSERT INTO print_queue (
        queue_id, order_id, priority, assigned_to, state, attempts, last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(queueId, args.orderData.order_id, 0, null, 'print_job_issued', 0, null, args.now, args.now);

    db.prepare(
      `
      INSERT INTO print_jobs (
        job_id, marketplace_order_id, print_order_id, queue_id,
        status, assigned_to, attempts, last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      jobId,
      marketplaceOrderId,
      args.orderData.order_id,
      queueId,
      'print_job_issued',
      null,
      0,
      null,
      args.now,
      args.now,
    );

    insertStatusEvent(db, {
      orderId: args.orderData.order_id,
      fromStatus: 'print_intent_created',
      toStatus: 'print_job_issued',
      source: 'system',
      queueId,
      actorPersonId: args.actorPersonId ?? null,
      reasonCode: 'print_job_issued',
      payload: { queue_id: queueId },
    });

    insertPrintJobEvent(db, {
      jobId,
      marketplaceOrderId,
      fromStatus: null,
      toStatus: 'print_job_issued',
      source: 'system',
      actorPersonId: args.actorPersonId ?? null,
      reasonCode: 'print_job_issued',
      payload: { queue_id: queueId },
    });
  });

  txn();

  return {
    updatedOrder: {
      ...args.orderData,
      fulfillment_node: 'internal',
      fulfillment_order_id: fulfillmentOrderId,
      active_queue_id: queueId,
      status: 'print_job_issued',
      updated_at: args.now,
    },
  };
}

export default printOrdersRoutes;
