import { randomUUID } from 'crypto';

export type PrintEventSource = 'system' | 'operator' | 'internal_print_api' | 'webhook';

export type PrintFulfillmentIntentState = 'queued' | 'issued' | 'cancelled';

export type PrintOrderStatus =
  | 'print_intent_created'
  | 'print_job_issued'
  | 'claimed'
  | 'printing'
  | 'printed_qc_pending'
  | 'qc_passed'
  | 'qc_failed'
  | 'packed'
  | 'shipment_created'
  | 'shipped'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type PrintJobState =
  | 'print_job_issued'
  | 'claimed'
  | 'printing'
  | 'printed_qc_pending'
  | 'qc_passed'
  | 'qc_failed'
  | 'packed'
  | 'shipment_created'
  | 'shipped'
  | 'completed'
  | 'failed'
  | 'cancelled';

export function insertPrintStatusEvent(
  db: any,
  params: {
    orderId: string;
    queueId?: string | null;
    actorPersonId?: string | null;
    fromStatus: string | null;
    toStatus: string;
    source: PrintEventSource;
    reasonCode?: string | null;
    note?: string | null;
    payload?: any;
    timestamp?: string;
  },
) {
  db.prepare(
    `
    INSERT INTO print_status_events (
      event_id, order_id, from_status, to_status, source, payload_json, timestamp,
      queue_id, actor_person_id, reason_code, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    randomUUID(),
    params.orderId,
    params.fromStatus,
    params.toStatus,
    params.source,
    params.payload ? JSON.stringify(params.payload) : null,
    params.timestamp ?? new Date().toISOString(),
    params.queueId ?? null,
    params.actorPersonId ?? null,
    params.reasonCode ?? null,
    params.note ?? null,
  );
}

export function assertFulfillmentIntentTransition(
  fromState: PrintFulfillmentIntentState,
  toState: PrintFulfillmentIntentState,
) {
  if (fromState === toState) return;
  if (fromState === 'queued' && (toState === 'issued' || toState === 'cancelled')) return;
  throw new Error(`INVALID_PRINT_FULFILLMENT_INTENT_TRANSITION: ${fromState} -> ${toState}`);
}

export function insertPrintJobEvent(
  db: any,
  params: {
    jobId: string;
    marketplaceOrderId: string;
    actorPersonId?: string | null;
    fromStatus: string | null;
    toStatus: string;
    source: PrintEventSource;
    reasonCode?: string | null;
    note?: string | null;
    payload?: any;
    timestamp?: string;
  },
) {
  db.prepare(
    `
    INSERT INTO print_job_events (
      event_id, job_id, marketplace_order_id, from_status, to_status, source,
      payload_json, created_at, actor_person_id, reason_code, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    randomUUID(),
    params.jobId,
    params.marketplaceOrderId,
    params.fromStatus,
    params.toStatus,
    params.source,
    params.payload ? JSON.stringify(params.payload) : null,
    params.timestamp ?? new Date().toISOString(),
    params.actorPersonId ?? null,
    params.reasonCode ?? null,
    params.note ?? null,
  );
}
