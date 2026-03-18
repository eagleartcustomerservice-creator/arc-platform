import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import { insertPrintStatusEvent } from '../services/printWorkflow.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import {
  labQcBodySchema,
  labCreateShipmentSchema,
  labReprintSchema,
  labFailSchema,
  labCancelIntentSchema,
} from '../schemas/lab.js';

/**
 * Emit a domain event for a lab transition (non-fatal / fire-and-forget).
 */
function emitLabEvent(
  db: any,
  logger: any,
  eventType: string,
  orderId: string,
  data: Record<string, any>,
  actorPersonId?: string | null,
): void {
  try {
    const emitter = new EventEmitter(db, logger);
    emitter
      .emit(eventType, 'print_order', orderId, data, {
        actorId: actorPersonId ?? undefined,
        actorType: actorPersonId ? 'person' : 'system',
      })
      .catch(() => {});
  } catch {
    /* non-fatal */
  }
}

type CreateShipmentBody = {
  carrier: string;
  tracking_number: string;
  label_ref?: string;
  metadata?: any;
};

type QcBody = {
  defect_codes?: any;
  notes?: string;
};

type ReprintBody = {
  priority?: number;
  reason?: string;
  note?: string;
};

const LEGACY_STATE_ALIASES: Record<string, string> = {
  queued: 'print_job_issued',
  processing: 'claimed',
  printed: 'printed_qc_pending',
  delivered: 'completed',
};

function normalizeQueueStateFilter(state?: string): string | undefined {
  if (!state) return undefined;
  return LEGACY_STATE_ALIASES[state] ?? state;
}

function loadQueueAndOrder(db: any, queueId: string) {
  const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId);
  if (!queue) {
    throw new Error(`Queue '${queueId}' not found`);
  }

  const order = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(queue.order_id);
  if (!order) {
    throw new Error(`Print order '${queue.order_id}' not found`);
  }

  return { queue, order };
}

const labRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /lab/queue?state=print_job_issued
  fastify.get('/lab/queue', async (request, reply) => {
    const db = (fastify as any).db;
    const query = request.query as any;
    const state = normalizeQueueStateFilter(query?.state);

    let sql = `
      SELECT
        pq.*,
        po.status as order_status,
        po.active_queue_id,
        po.fulfillment_order_id,
        po.requester_person_id,
        po.token_id,
        po.master_id,
        po.print_size,
        po.paper_type,
        po.quantity,
        ma.title as title,
        requester.full_name as customer_name,
        ps.carrier,
        ps.tracking_number,
        ps.metadata_json as shipment_metadata_json
      FROM print_queue pq
      JOIN print_orders po ON pq.order_id = po.order_id
      LEFT JOIN master_assets ma ON po.master_id = ma.master_id
      LEFT JOIN people requester ON po.requester_person_id = requester.person_id
      LEFT JOIN print_shipments ps ON pq.queue_id = ps.queue_id
      WHERE 1=1
    `;

    const params: any[] = [];
    if (state) {
      sql += ' AND pq.state = ?';
      params.push(state);
    }

    sql += ' ORDER BY pq.created_at ASC';

    const rows = db.prepare(sql).all(...params);
    return reply.send({ ok: true, data: rows });
  });

  // GET /lab/fulfillment-queue?state=queued
  fastify.get('/lab/fulfillment-queue', async (request, reply) => {
    const db = (fastify as any).db;
    const query = request.query as any;
    const state = query?.state;

    let sql = `
      SELECT
        pfq.*,
        mo.status as marketplace_order_status,
        mo.order_number,
        mo.buyer_person_id
      FROM print_fulfillment_queue pfq
      JOIN marketplace_orders mo ON pfq.marketplace_order_id = mo.order_id
      WHERE 1=1
    `;

    const params: any[] = [];
    if (state) {
      sql += ' AND pfq.state = ?';
      params.push(state);
    }

    sql += ' ORDER BY pfq.created_at ASC';

    const rows = db.prepare(sql).all(...params);
    return reply.send({ ok: true, data: rows });
  });

  // POST /lab/fulfillment-queue/:intent_id/issue
  fastify.post('/lab/fulfillment-queue/:intent_id/issue', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { intent_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_fulfillment_queue',
      },
      async () => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const intent = db.prepare('SELECT * FROM print_fulfillment_queue WHERE intent_id = ?').get(params.intent_id);
        if (!intent) {
          throw new Error(`Intent '${params.intent_id}' not found`);
        }

        if (intent.state === 'issued') {
          return { objectId: params.intent_id, action: 'transition', afterSnapshot: { ...intent, idempotent: true } };
        }

        if (intent.state !== 'queued') {
          throw new Error(`Cannot issue intent from state '${intent.state}'`);
        }

        const mo = db
          .prepare("SELECT * FROM marketplace_orders WHERE order_id = ? AND status = 'confirmed'")
          .get(intent.marketplace_order_id);
        if (!mo) {
          throw new Error('MARKETPLACE_ORDER_NOT_SETTLED');
        }

        let printConfig: any = null;
        if (intent.print_config_json) {
          try {
            printConfig = JSON.parse(intent.print_config_json);
          } catch {
            throw new Error('INVALID_PRINT_CONFIG_JSON');
          }
        }

        const printSize = printConfig?.size || printConfig?.print_size;
        const paperType = printConfig?.paper || printConfig?.paper_type;
        const finish = printConfig?.finish || 'matte';

        if (!printSize || !paperType) {
          throw new Error('PRINT_CONFIG_REQUIRED');
        }

        if (!intent.token_id) {
          throw new Error('TOKEN_ID_REQUIRED_FOR_PRINT');
        }

        const token = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(intent.token_id);
        if (!token) {
          throw new Error(`Token '${intent.token_id}' not found`);
        }
        const validTokenStatuses = ['sold', 'minted', 'reserved'];
        if (!validTokenStatuses.includes(token.status)) {
          throw new Error(`Token must be sold/minted/reserved to issue print job (current status: ${token.status})`);
        }

        const printOrderId = randomUUID();
        const queueId = randomUUID();
        const fulfillmentOrderId = `LAB-${printOrderId}`;

        const txn = db.transaction(() => {
          // Issue intent (immutable after issuance)
          db.prepare(
            `
          UPDATE print_fulfillment_queue
          SET state = 'issued', issued_at = ?, issued_by_person_id = ?, updated_at = ?
          WHERE intent_id = ?
        `,
          ).run(now, ctx.actor.actor_person_id, now, params.intent_id);

          // Create manufacturing order + job
          db.prepare(
            `
          INSERT INTO print_orders (
            order_id, marketplace_order_id, token_id, master_id, requester_person_id, quantity,
            print_size, paper_type, finish, status, cost_usd, margin_usd,
            fulfillment_node, fulfillment_order_id, active_queue_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            printOrderId,
            intent.marketplace_order_id,
            intent.token_id,
            token.master_id || null,
            mo.buyer_person_id,
            Number(intent.quantity || 1),
            String(printSize),
            String(paperType),
            String(finish),
            'print_job_issued',
            null,
            null,
            'internal',
            fulfillmentOrderId,
            queueId,
            now,
            now,
          );

          db.prepare(
            `
          INSERT INTO print_queue (
            queue_id, order_id, priority, assigned_to, state, attempts, last_error,
            claimed_at, printing_started_at, printed_at, qc_completed_at, packed_at,
            shipment_id, shipped_at, completed_at, cancelled_at, failed_at,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            queueId,
            printOrderId,
            0,
            null,
            'print_job_issued',
            0,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            now,
            now,
          );

          insertPrintStatusEvent(db, {
            orderId: printOrderId,
            queueId,
            actorPersonId: ctx.actor.actor_person_id,
            fromStatus: null,
            toStatus: 'print_job_issued',
            source: 'operator',
            reasonCode: 'issue_job',
            payload: { intent_id: params.intent_id, marketplace_order_id: intent.marketplace_order_id },
          });
        });

        txn();

        const updated = db.prepare('SELECT * FROM print_fulfillment_queue WHERE intent_id = ?').get(params.intent_id);
        return {
          objectId: params.intent_id,
          action: 'transition',
          afterSnapshot: { ...updated, issued_print_order_id: printOrderId, issued_queue_id: queueId },
        };
      },
    );
  });

  // POST /lab/fulfillment-queue/:intent_id/cancel
  fastify.post(
    '/lab/fulfillment-queue/:intent_id/cancel',
    { schema: { body: labCancelIntentSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const params = request.params as { intent_id: string };
      const body = (request.body || {}) as { reason?: string };

      return executeMutation(
        ctx,
        {
          requiredScopes: ['lab:write', 'admin'],
          objectType: 'print_fulfillment_queue',
        },
        async () => {
          const db = ctx.db;
          const now = new Date().toISOString();

          const intent = db.prepare('SELECT * FROM print_fulfillment_queue WHERE intent_id = ?').get(params.intent_id);
          if (!intent) {
            throw new Error(`Intent '${params.intent_id}' not found`);
          }

          if (intent.state === 'cancelled') {
            return { objectId: params.intent_id, action: 'transition', afterSnapshot: { ...intent, idempotent: true } };
          }

          if (intent.state !== 'queued') {
            throw new Error(`Cannot cancel intent from state '${intent.state}'`);
          }

          const txn = db.transaction(() => {
            db.prepare(
              `
          UPDATE print_fulfillment_queue
          SET state = 'cancelled',
              cancelled_at = ?,
              cancelled_by_person_id = ?,
              cancel_reason = ?,
              updated_at = ?
          WHERE intent_id = ?
        `,
            ).run(now, ctx.actor.actor_person_id, body.reason || null, now, params.intent_id);
          });

          txn();

          const updated = db.prepare('SELECT * FROM print_fulfillment_queue WHERE intent_id = ?').get(params.intent_id);
          return { objectId: params.intent_id, action: 'transition', afterSnapshot: updated };
        },
      );
    },
  );

  // POST /lab/queue/:queue_id/claim
  fastify.post('/lab/queue/:queue_id/claim', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        // Idempotent retry: already claimed by same tech.
        if (queue.state === 'claimed' && queue.assigned_to === actor.actor_person_id) {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: {
              ...queue,
              order_status: order.status,
              idempotent: true,
            },
          };
        }

        if (queue.state !== 'print_job_issued') {
          throw new Error(`Cannot claim job from state '${queue.state}'`);
        }

        const txn = db.transaction(() => {
          const claimRes = db
            .prepare(
              `
          UPDATE print_queue
          SET assigned_to = ?, state = ?, claimed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'print_job_issued'
            AND assigned_to IS NULL
        `,
            )
            .run(actor.actor_person_id, 'claimed', now, now, params.queue_id);

          if (claimRes.changes !== 1) {
            const current = db
              .prepare('SELECT state, assigned_to FROM print_queue WHERE queue_id = ?')
              .get(params.queue_id);
            throw new Error(`CLAIM_CONFLICT: state=${current?.state} assigned_to=${current?.assigned_to}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('claimed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'claimed',
            source: 'operator',
            reasonCode: 'claim',
            payload: { queue_id: params.queue_id, assigned_to: actor.actor_person_id },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_JOB_CLAIMED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            assigned_to: actor.actor_person_id,
            from_status: order.status,
            to_status: 'claimed',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);

        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: {
            ...updated,
            order_status: 'claimed',
          },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/start-printing
  fastify.post('/lab/queue/:queue_id/start-printing', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'printing' && queue.assigned_to === actor.actor_person_id) {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'claimed') {
          throw new Error(`Cannot start printing from state '${queue.state}'`);
        }

        if (queue.assigned_to !== actor.actor_person_id) {
          throw new Error('Only the assigned technician can start printing');
        }

        const txn = db.transaction(() => {
          const startRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, printing_started_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'claimed'
            AND assigned_to = ?
        `,
            )
            .run('printing', now, now, params.queue_id, actor.actor_person_id);

          if (startRes.changes !== 1) {
            const current = db
              .prepare('SELECT state, assigned_to FROM print_queue WHERE queue_id = ?')
              .get(params.queue_id);
            throw new Error(`START_PRINTING_CONFLICT: state=${current?.state} assigned_to=${current?.assigned_to}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('printing', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'printing',
            source: 'operator',
            reasonCode: 'start_printing',
            payload: { queue_id: params.queue_id },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_PRINTING_STARTED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            from_status: order.status,
            to_status: 'printing',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: { ...updated, order_status: 'printing' },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/mark-printed
  fastify.post('/lab/queue/:queue_id/mark-printed', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'printed_qc_pending') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'printing') {
          throw new Error(`Cannot mark printed from state '${queue.state}'`);
        }

        if (queue.assigned_to !== actor.actor_person_id) {
          throw new Error('Only the assigned technician can mark printed');
        }

        const txn = db.transaction(() => {
          const printedRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, printed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'printing'
            AND assigned_to = ?
        `,
            )
            .run('printed_qc_pending', now, now, params.queue_id, actor.actor_person_id);

          if (printedRes.changes !== 1) {
            const current = db
              .prepare('SELECT state, assigned_to FROM print_queue WHERE queue_id = ?')
              .get(params.queue_id);
            throw new Error(`MARK_PRINTED_CONFLICT: state=${current?.state} assigned_to=${current?.assigned_to}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('printed_qc_pending', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'printed_qc_pending',
            source: 'operator',
            reasonCode: 'printed_qc_pending',
            payload: { queue_id: params.queue_id },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_PRINT_COMPLETED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            from_status: order.status,
            to_status: 'printed_qc_pending',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: {
            ...updated,
            order_status: 'printed_qc_pending',
          },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/qc-pass
  fastify.post('/lab/queue/:queue_id/qc-pass', { schema: { body: labQcBodySchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };
    const body = (request.body || {}) as QcBody;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'qc_passed') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'printed_qc_pending') {
          throw new Error(`Cannot QC-pass from state '${queue.state}'`);
        }

        const existingQc = db.prepare('SELECT * FROM print_qc_reports WHERE queue_id = ?').get(params.queue_id);
        if (existingQc) {
          if (existingQc.passed) {
            return {
              objectId: params.queue_id,
              action: 'transition',
              afterSnapshot: { ...queue, order_status: order.status, idempotent: true, qc_id: existingQc.qc_id },
            };
          }
          throw new Error('QC already recorded as failed for this job');
        }

        const qcId = randomUUID();

        const txn = db.transaction(() => {
          db.prepare(
            `
          INSERT INTO print_qc_reports (
            qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            qcId,
            params.queue_id,
            queue.order_id,
            actor.actor_person_id,
            1,
            body.defect_codes ? JSON.stringify(body.defect_codes) : null,
            body.notes || null,
            now,
          );

          const qcRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, qc_completed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'printed_qc_pending'
        `,
            )
            .run('qc_passed', now, now, params.queue_id);

          if (qcRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`QC_PASS_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('qc_passed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'qc_passed',
            source: 'operator',
            reasonCode: 'qc_passed',
            payload: { queue_id: params.queue_id, qc_id: qcId, defect_codes: body.defect_codes, notes: body.notes },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_QC_PASSED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            qc_id: qcId,
            from_status: order.status,
            to_status: 'qc_passed',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: { ...updated, order_status: 'qc_passed', qc_id: qcId },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/qc-fail
  fastify.post('/lab/queue/:queue_id/qc-fail', { schema: { body: labQcBodySchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };
    const body = (request.body || {}) as QcBody;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'qc_failed') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'printed_qc_pending') {
          throw new Error(`Cannot QC-fail from state '${queue.state}'`);
        }

        const existingQc = db.prepare('SELECT * FROM print_qc_reports WHERE queue_id = ?').get(params.queue_id);
        if (existingQc) {
          if (!existingQc.passed) {
            return {
              objectId: params.queue_id,
              action: 'transition',
              afterSnapshot: { ...queue, order_status: order.status, idempotent: true, qc_id: existingQc.qc_id },
            };
          }
          throw new Error('QC already recorded as passed for this job');
        }

        const qcId = randomUUID();

        const txn = db.transaction(() => {
          db.prepare(
            `
          INSERT INTO print_qc_reports (
            qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            qcId,
            params.queue_id,
            queue.order_id,
            actor.actor_person_id,
            0,
            body.defect_codes ? JSON.stringify(body.defect_codes) : null,
            body.notes || null,
            now,
          );

          const qcRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, qc_completed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'printed_qc_pending'
        `,
            )
            .run('qc_failed', now, now, params.queue_id);

          if (qcRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`QC_FAIL_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('qc_failed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'qc_failed',
            source: 'operator',
            reasonCode: 'qc_failed',
            payload: { queue_id: params.queue_id, qc_id: qcId, defect_codes: body.defect_codes, notes: body.notes },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_QC_FAILED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            qc_id: qcId,
            from_status: order.status,
            to_status: 'qc_failed',
            defect_codes: body.defect_codes,
            notes: body.notes,
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: { ...updated, order_status: 'qc_failed', qc_id: qcId },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/pack
  fastify.post('/lab/queue/:queue_id/pack', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'packed') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'qc_passed') {
          throw new Error(`Cannot pack from state '${queue.state}'`);
        }

        const txn = db.transaction(() => {
          const packRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, packed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'qc_passed'
        `,
            )
            .run('packed', now, now, params.queue_id);

          if (packRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`PACK_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('packed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'packed',
            source: 'operator',
            reasonCode: 'packed',
            payload: { queue_id: params.queue_id },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_PACKED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            from_status: order.status,
            to_status: 'packed',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: { ...updated, order_status: 'packed' },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/create-shipment
  fastify.post(
    '/lab/queue/:queue_id/create-shipment',
    { schema: { body: labCreateShipmentSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const params = request.params as { queue_id: string };
      const body = request.body as CreateShipmentBody;

      return executeMutation(
        ctx,
        {
          requiredScopes: ['lab:write', 'admin'],
          objectType: 'print_queue',
        },
        async () => {
          const db = ctx.db;
          const actor = ctx.actor;
          const now = new Date().toISOString();

          if (!body?.carrier || !body?.tracking_number) {
            throw new Error('Missing required fields: carrier, tracking_number');
          }

          const { queue, order } = loadQueueAndOrder(db, params.queue_id);

          if (queue.state === 'shipment_created') {
            const shipment = db.prepare('SELECT * FROM print_shipments WHERE queue_id = ?').get(params.queue_id);
            return {
              objectId: params.queue_id,
              action: 'transition',
              afterSnapshot: { ...queue, order_status: order.status, idempotent: true, shipment },
            };
          }

          if (queue.state !== 'packed') {
            throw new Error(`Cannot create shipment from state '${queue.state}'`);
          }

          const existingShipment = db.prepare('SELECT * FROM print_shipments WHERE queue_id = ?').get(params.queue_id);
          if (existingShipment) {
            throw new Error('Shipment already exists for this job');
          }

          const shipmentId = randomUUID();

          const txn = db.transaction(() => {
            db.prepare(
              `
          INSERT INTO print_shipments (
            shipment_id, queue_id, order_id, carrier, tracking_number, label_ref, metadata_json,
            created_at, created_by_person_id, shipped_at, shipped_by_person_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
            ).run(
              shipmentId,
              params.queue_id,
              queue.order_id,
              body.carrier,
              body.tracking_number,
              body.label_ref || null,
              body.metadata ? JSON.stringify(body.metadata) : null,
              now,
              actor.actor_person_id,
              null,
              null,
            );

            const shipRes = db
              .prepare(
                `
          UPDATE print_queue
          SET state = ?, shipment_id = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'packed'
        `,
              )
              .run('shipment_created', shipmentId, now, params.queue_id);

            if (shipRes.changes !== 1) {
              const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
              throw new Error(`CREATE_SHIPMENT_CONFLICT: state=${current?.state}`);
            }

            db.prepare(
              `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
            ).run('shipment_created', now, queue.order_id);

            insertPrintStatusEvent(db, {
              orderId: queue.order_id,
              queueId: params.queue_id,
              actorPersonId: actor.actor_person_id,
              fromStatus: order.status,
              toStatus: 'shipment_created',
              source: 'operator',
              reasonCode: 'shipment_created',
              payload: {
                queue_id: params.queue_id,
                shipment_id: shipmentId,
                carrier: body.carrier,
                tracking_number: body.tracking_number,
              },
            });
          });

          txn();

          emitLabEvent(
            db,
            ctx.logger,
            EventTypes.LAB_SHIPMENT_CREATED,
            queue.order_id,
            {
              queue_id: params.queue_id,
              shipment_id: shipmentId,
              carrier: body.carrier,
              tracking_number: body.tracking_number,
              from_status: order.status,
              to_status: 'shipment_created',
            },
            actor.actor_person_id,
          );

          const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
          const shipment = db.prepare('SELECT * FROM print_shipments WHERE shipment_id = ?').get(shipmentId);
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...updated, order_status: 'shipment_created', shipment },
          };
        },
      );
    },
  );

  // POST /lab/queue/:queue_id/mark-shipped
  fastify.post('/lab/queue/:queue_id/mark-shipped', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const actor = ctx.actor;
        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'shipped') {
          const shipment = db.prepare('SELECT * FROM print_shipments WHERE queue_id = ?').get(params.queue_id);
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true, shipment },
          };
        }

        if (queue.state !== 'shipment_created') {
          throw new Error(`Cannot mark shipped from state '${queue.state}'`);
        }

        const shipment = db.prepare('SELECT * FROM print_shipments WHERE queue_id = ?').get(params.queue_id);
        if (!shipment) {
          throw new Error('Shipment record missing for this job');
        }

        const txn = db.transaction(() => {
          db.prepare(
            `
          UPDATE print_shipments
          SET shipped_at = ?, shipped_by_person_id = ?
          WHERE shipment_id = ?
        `,
          ).run(now, actor.actor_person_id, shipment.shipment_id);

          const shippedRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, shipped_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'shipment_created'
        `,
            )
            .run('shipped', now, now, params.queue_id);

          if (shippedRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`MARK_SHIPPED_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('shipped', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'shipped',
            source: 'operator',
            reasonCode: 'shipped',
            payload: {
              queue_id: params.queue_id,
              shipment_id: shipment.shipment_id,
              carrier: shipment.carrier,
              tracking_number: shipment.tracking_number,
            },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_SHIPPED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            shipment_id: shipment.shipment_id,
            carrier: shipment.carrier,
            tracking_number: shipment.tracking_number,
            from_status: order.status,
            to_status: 'shipped',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        const updatedShipment = db
          .prepare('SELECT * FROM print_shipments WHERE shipment_id = ?')
          .get(shipment.shipment_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: {
            ...updated,
            order_status: 'shipped',
            shipment: updatedShipment,
          },
        };
      },
    );
  });

  const completeHandler = async (request: any, reply: any) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'completed') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        if (queue.state !== 'shipped') {
          throw new Error(`Cannot complete job from state '${queue.state}'`);
        }

        const txn = db.transaction(() => {
          const completeRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, completed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = 'shipped'
        `,
            )
            .run('completed', now, now, params.queue_id);

          if (completeRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`COMPLETE_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('completed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'completed',
            source: 'operator',
            reasonCode: 'completed',
            payload: { queue_id: params.queue_id },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.LAB_DELIVERED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            from_status: order.status,
            to_status: 'completed',
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: {
            ...updated,
            order_status: 'completed',
          },
        };
      },
    );
  };

  // POST /lab/queue/:queue_id/complete
  fastify.post('/lab/queue/:queue_id/complete', completeHandler);

  // Back-compat: POST /lab/queue/:queue_id/mark-delivered -> /complete
  fastify.post('/lab/queue/:queue_id/mark-delivered', completeHandler);

  // POST /lab/queue/:queue_id/reprint - Create a new job after a failed QC/print (explicit, auditable reprint)
  fastify.post('/lab/queue/:queue_id/reprint', { schema: { body: labReprintSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };
    const body = (request.body || {}) as ReprintBody;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (order.status === 'completed') {
          throw new Error(`Print order '${order.order_id}' is completed (immutable)`);
        }

        if (order.status === 'cancelled') {
          throw new Error(`Print order '${order.order_id}' is cancelled`);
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
          .get(queue.order_id, ...activeStates);

        if (activeJob) {
          return {
            objectId: params.queue_id,
            action: 'issue',
            afterSnapshot: {
              ...queue,
              order_status: order.status,
              idempotent: true,
              active_queue_id: activeJob.queue_id,
              active_state: activeJob.state,
            },
          };
        }

        const allowedSourceStates = new Set(['qc_failed', 'failed']);
        if (!allowedSourceStates.has(queue.state)) {
          throw new Error(`Cannot reprint from job state '${queue.state}'`);
        }

        if (!allowedSourceStates.has(order.status)) {
          throw new Error(`Cannot reprint from order status '${order.status}'`);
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
          ).run(queueId, queue.order_id, priority, null, 'print_job_issued', 0, null, now, now);

          db.prepare(
            `
          UPDATE print_orders
          SET active_queue_id = ?, status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run(queueId, 'print_job_issued', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'print_job_issued',
            source: 'operator',
            reasonCode: 'reprint_issued',
            note: body.note || null,
            payload: {
              from_queue_id: params.queue_id,
              new_queue_id: queueId,
              priority,
              reason: body.reason,
            },
          });
        });

        txn();

        const updatedOrder = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(queue.order_id);
        return {
          objectId: params.queue_id,
          action: 'issue',
          afterSnapshot: { ...updatedOrder, new_queue_id: queueId },
        };
      },
    );
  });

  // POST /lab/queue/:queue_id/fail
  fastify.post('/lab/queue/:queue_id/fail', { schema: { body: labFailSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const params = request.params as { queue_id: string };
    const body = request.body as { error?: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['lab:write', 'admin'],
        objectType: 'print_queue',
      },
      async () => {
        const db = ctx.db;
        const actor = ctx.actor;
        const now = new Date().toISOString();

        const { queue, order } = loadQueueAndOrder(db, params.queue_id);

        if (queue.state === 'failed') {
          return {
            objectId: params.queue_id,
            action: 'transition',
            afterSnapshot: { ...queue, order_status: order.status, idempotent: true },
          };
        }

        const failableStates = new Set([
          'print_job_issued',
          'claimed',
          'printing',
          'printed_qc_pending',
          'qc_passed',
          'packed',
          'shipment_created',
        ]);

        if (!failableStates.has(queue.state)) {
          throw new Error(`Cannot fail job from state '${queue.state}'`);
        }

        const txn = db.transaction(() => {
          const failRes = db
            .prepare(
              `
          UPDATE print_queue
          SET state = ?, attempts = ?, last_error = ?, failed_at = ?, updated_at = ?
          WHERE queue_id = ?
            AND state = ?
        `,
            )
            .run(
              'failed',
              Number(queue.attempts || 0) + 1,
              body?.error || 'Unknown error',
              now,
              now,
              params.queue_id,
              queue.state,
            );

          if (failRes.changes !== 1) {
            const current = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(params.queue_id);
            throw new Error(`FAIL_CONFLICT: state=${current?.state}`);
          }

          db.prepare(
            `
          UPDATE print_orders
          SET status = ?, updated_at = ?
          WHERE order_id = ?
        `,
          ).run('failed', now, queue.order_id);

          insertPrintStatusEvent(db, {
            orderId: queue.order_id,
            queueId: params.queue_id,
            actorPersonId: actor.actor_person_id,
            fromStatus: order.status,
            toStatus: 'failed',
            source: 'operator',
            reasonCode: 'failed',
            payload: { queue_id: params.queue_id, error: body?.error },
          });
        });

        txn();

        emitLabEvent(
          db,
          ctx.logger,
          EventTypes.ORDER_CANCELLED,
          queue.order_id,
          {
            queue_id: params.queue_id,
            from_status: order.status,
            to_status: 'failed',
            error: body?.error,
          },
          actor.actor_person_id,
        );

        const updated = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(params.queue_id);
        return {
          objectId: params.queue_id,
          action: 'transition',
          afterSnapshot: {
            ...updated,
            order_status: 'failed',
          },
        };
      },
    );
  });
};

export default labRoutes;
