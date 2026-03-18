#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import process from 'process';
import { randomUUID } from 'crypto';
import Database from 'better-sqlite3';

const DB_PATH = process.env.ARC_DB_PATH || 'db/arc.sqlite';
const LAB_TECH_PERSON_ID = process.env.ARC_LAB_PERSON_ID || 'tech1';
const FULFILLMENT_PREFIX = 'EAGLE-SEED';

const STATUS_PATH = [
  'print_job_issued',
  'claimed',
  'printing',
  'printed_qc_pending',
  'qc_passed',
  'packed',
  'shipment_created',
  'shipped',
];

const QUEUE_TIMESTAMP_COL = {
  claimed: 'claimed_at',
  printing: 'printing_started_at',
  printed_qc_pending: 'printed_at',
  qc_passed: 'qc_completed_at',
  qc_failed: 'qc_completed_at',
  packed: 'packed_at',
  shipped: 'shipped_at',
  completed: 'completed_at',
  failed: 'failed_at',
  cancelled: 'cancelled_at',
};

const CUSTOMER_SEEDS = [
  { person_id: 'eagle_collector_001', full_name: 'Ari Collector' },
  { person_id: 'eagle_collector_002', full_name: 'Nadia Park' },
  { person_id: 'eagle_collector_003', full_name: 'Liam Ortiz' },
  { person_id: 'eagle_collector_004', full_name: 'Emma Watts' },
];

function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function assertTableExists(db, tableName) {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(tableName);
  if (!row) {
    throw new Error(`Missing required table: ${tableName}`);
  }
}

function ensurePerson(db, person) {
  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO people (
      person_id, identity_type, full_name, email, verified, tier, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 1, 'established', ?, ?)
    ON CONFLICT(person_id) DO UPDATE SET
      identity_type = excluded.identity_type,
      full_name = excluded.full_name,
      email = COALESCE(excluded.email, people.email),
      verified = 1,
      updated_at = excluded.updated_at
  `,
  ).run(person.person_id, person.identity_type, person.full_name, person.email || null, now, now);
}

function resolveMasterSeeds(db) {
  const preferredMasterIds = ['master-001', 'master-002', 'master-003', 'master-004'];
  const selected = [];
  const seen = new Set();

  for (const masterId of preferredMasterIds) {
    const row = db.prepare('SELECT master_id, title FROM master_assets WHERE master_id = ?').get(masterId);
    if (!row) continue;
    selected.push(row);
    seen.add(row.master_id);
  }

  if (selected.length < 4) {
    const fallback = db
      .prepare(
        `
        SELECT master_id, title
        FROM master_assets
        ORDER BY created_at ASC
        LIMIT 12
      `,
      )
      .all();
    for (const row of fallback) {
      if (selected.length >= 4) break;
      if (seen.has(row.master_id)) continue;
      selected.push(row);
      seen.add(row.master_id);
    }
  }

  if (selected.length < 4) {
    throw new Error(`Need at least 4 master assets to seed queue, found ${selected.length}`);
  }

  return selected.slice(0, 4).map((master) => {
    const token = db
      .prepare('SELECT token_id FROM tokens WHERE master_id = ? ORDER BY token_id ASC LIMIT 1')
      .get(master.master_id);
    return {
      master_id: master.master_id,
      title: master.title || 'Untitled',
      token_id: token?.token_id || null,
    };
  });
}

function insertStatusEvent(db, params) {
  db.prepare(
    `
    INSERT INTO print_status_events (
      event_id, order_id, from_status, to_status, source, payload_json, timestamp,
      queue_id, actor_person_id, reason_code, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    randomUUID(),
    params.order_id,
    params.from_status || null,
    params.to_status,
    'operator',
    params.payload ? JSON.stringify(params.payload) : null,
    params.timestamp,
    params.queue_id,
    params.actor_person_id || null,
    params.reason_code || null,
    params.note || null,
  );
}

function ensureQcReport(db, job, inspectorPersonId, createdAtIso) {
  const existing = db.prepare('SELECT qc_id FROM print_qc_reports WHERE queue_id = ?').get(job.queue_id);
  if (existing) return existing.qc_id;

  const qcId = `qc_${job.queue_id}`;
  db.prepare(
    `
    INSERT INTO print_qc_reports (
      qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at
    ) VALUES (?, ?, ?, ?, 1, NULL, ?, ?)
  `,
  ).run(qcId, job.queue_id, job.order_id, inspectorPersonId, 'Seeded QC pass', createdAtIso);
  return qcId;
}

function ensureShipment(db, job, createdByPersonId, createdAtIso) {
  const existing = db
    .prepare('SELECT shipment_id, tracking_number FROM print_shipments WHERE queue_id = ?')
    .get(job.queue_id);
  if (existing) return existing.shipment_id;

  const shipmentId = `ship_${job.queue_id}`;
  const tracking = job.tracking_number || `1ZEAGLE${job.queue_id.slice(-8).toUpperCase()}`;
  db.prepare(
    `
    INSERT INTO print_shipments (
      shipment_id, queue_id, order_id, carrier, tracking_number, label_ref,
      metadata_json, created_at, created_by_person_id, shipped_at, shipped_by_person_id
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, NULL)
  `,
  ).run(
    shipmentId,
    job.queue_id,
    job.order_id,
    'UPS',
    tracking,
    JSON.stringify({ seeded: true, note: 'EAGLE live queue seed' }),
    createdAtIso,
    createdByPersonId,
  );
  return shipmentId;
}

function transitionState(db, job, toState, actorPersonId, atIso) {
  const queue = db.prepare('SELECT state FROM print_queue WHERE queue_id = ?').get(job.queue_id);
  if (!queue) {
    throw new Error(`Queue missing: ${job.queue_id}`);
  }
  const fromState = queue.state;
  if (fromState === toState) return;

  if (toState === 'qc_passed') {
    ensureQcReport(db, job, actorPersonId, atIso);
  }
  if (toState === 'shipment_created') {
    ensureShipment(db, job, actorPersonId, atIso);
  }
  if (toState === 'shipped') {
    const shipmentId = ensureShipment(db, job, actorPersonId, atIso);
    db.prepare(
      `
      UPDATE print_shipments
      SET shipped_at = ?, shipped_by_person_id = ?
      WHERE shipment_id = ?
    `,
    ).run(atIso, actorPersonId, shipmentId);
  }

  const assignments = ['state = ?', 'updated_at = ?'];
  const params = [toState, atIso];

  const timestampCol = QUEUE_TIMESTAMP_COL[toState];
  if (timestampCol) {
    assignments.push(`${timestampCol} = ?`);
    params.push(atIso);
  }
  if (toState === 'claimed') {
    assignments.push('assigned_to = ?');
    params.push(actorPersonId);
  }
  if (toState === 'shipment_created') {
    assignments.push('shipment_id = ?');
    params.push(`ship_${job.queue_id}`);
  }

  params.push(job.queue_id);
  db.prepare(`UPDATE print_queue SET ${assignments.join(', ')} WHERE queue_id = ?`).run(...params);
  db.prepare('UPDATE print_orders SET status = ?, updated_at = ? WHERE order_id = ?').run(toState, atIso, job.order_id);

  insertStatusEvent(db, {
    order_id: job.order_id,
    queue_id: job.queue_id,
    from_status: fromState,
    to_status: toState,
    actor_person_id: actorPersonId,
    reason_code: 'seed_transition',
    timestamp: atIso,
    payload: { seeded: true, queue_id: job.queue_id },
  });
}

function seed() {
  const resolvedDbPath = path.resolve(process.cwd(), DB_PATH);
  if (!fs.existsSync(resolvedDbPath)) {
    throw new Error(`Database file not found: ${resolvedDbPath}`);
  }

  const db = new Database(resolvedDbPath);
  try {
    db.pragma('foreign_keys = ON');
    assertTableExists(db, 'people');
    assertTableExists(db, 'print_orders');
    assertTableExists(db, 'print_queue');
    assertTableExists(db, 'print_qc_reports');
    assertTableExists(db, 'print_shipments');
    assertTableExists(db, 'print_status_events');

    ensurePerson(db, {
      person_id: LAB_TECH_PERSON_ID,
      identity_type: 'lab_technician',
      full_name: 'Lab Technician',
      email: null,
    });
    for (const customer of CUSTOMER_SEEDS) {
      ensurePerson(db, {
        person_id: customer.person_id,
        identity_type: 'collector',
        full_name: customer.full_name,
        email: null,
      });
    }

    const masters = resolveMasterSeeds(db);
    const jobs = [
      {
        order_id: 'ord_eagle_seed_001',
        queue_id: 'queue_eagle_seed_001',
        fulfillment_order_id: `${FULFILLMENT_PREFIX}-001`,
        requester_person_id: CUSTOMER_SEEDS[0].person_id,
        print_size: '16x20',
        paper_type: 'fine_art_matte',
        finish: 'matte',
        priority: 2,
        created_at: isoHoursAgo(30),
        target_state: 'printed_qc_pending',
        tracking_number: null,
      },
      {
        order_id: 'ord_eagle_seed_002',
        queue_id: 'queue_eagle_seed_002',
        fulfillment_order_id: `${FULFILLMENT_PREFIX}-002`,
        requester_person_id: CUSTOMER_SEEDS[1].person_id,
        print_size: '18x24',
        paper_type: 'archival_matte',
        finish: 'matte',
        priority: 1,
        created_at: isoHoursAgo(20),
        target_state: 'packed',
        tracking_number: null,
      },
      {
        order_id: 'ord_eagle_seed_003',
        queue_id: 'queue_eagle_seed_003',
        fulfillment_order_id: `${FULFILLMENT_PREFIX}-003`,
        requester_person_id: CUSTOMER_SEEDS[2].person_id,
        print_size: '24x36',
        paper_type: 'museum_giclee',
        finish: 'satin',
        priority: 1,
        created_at: isoHoursAgo(72),
        target_state: 'shipped',
        tracking_number: '1Z999AA10123456784',
      },
      {
        order_id: 'ord_eagle_seed_004',
        queue_id: 'queue_eagle_seed_004',
        fulfillment_order_id: `${FULFILLMENT_PREFIX}-004`,
        requester_person_id: CUSTOMER_SEEDS[3].person_id,
        print_size: '20x20',
        paper_type: 'canvas',
        finish: 'matte',
        priority: 3,
        created_at: isoHoursAgo(8),
        target_state: 'claimed',
        tracking_number: null,
      },
    ];

    // Attach masters/tokens in order
    for (let i = 0; i < jobs.length; i += 1) {
      jobs[i].master_id = masters[i].master_id;
      jobs[i].token_id = masters[i].token_id;
      jobs[i].title = masters[i].title;
    }

    const completedRows = db
      .prepare(
        `
        SELECT order_id
        FROM print_orders
        WHERE fulfillment_order_id LIKE ? AND status = 'completed'
      `,
      )
      .all(`${FULFILLMENT_PREFIX}-%`);
    if (completedRows.length > 0) {
      throw new Error(
        `Found completed seeded orders that are immutable: ${completedRows.map((r) => r.order_id).join(', ')}`,
      );
    }

    const tx = db.transaction(() => {
      db.prepare(
        `
        DELETE FROM print_orders
        WHERE fulfillment_order_id LIKE ?
      `,
      ).run(`${FULFILLMENT_PREFIX}-%`);

      for (const job of jobs) {
        db.prepare(
          `
          INSERT INTO print_orders (
            order_id, token_id, master_id, requester_person_id, quantity,
            print_size, paper_type, finish, status, fulfillment_node,
            fulfillment_order_id, active_queue_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, 'print_job_issued', 'eagle_internal', ?, ?, ?, ?)
        `,
        ).run(
          job.order_id,
          job.token_id,
          job.master_id,
          job.requester_person_id,
          job.print_size,
          job.paper_type,
          job.finish,
          job.fulfillment_order_id,
          job.queue_id,
          job.created_at,
          job.created_at,
        );

        db.prepare(
          `
          INSERT INTO print_queue (
            queue_id, order_id, priority, assigned_to, state, attempts, last_error, created_at, updated_at
          ) VALUES (?, ?, ?, NULL, 'print_job_issued', 0, NULL, ?, ?)
        `,
        ).run(job.queue_id, job.order_id, job.priority, job.created_at, job.created_at);

        insertStatusEvent(db, {
          order_id: job.order_id,
          queue_id: job.queue_id,
          from_status: null,
          to_status: 'print_job_issued',
          actor_person_id: LAB_TECH_PERSON_ID,
          reason_code: 'seed_initial',
          timestamp: job.created_at,
          payload: { seeded: true, queue_id: job.queue_id },
        });

        const targetIndex = STATUS_PATH.indexOf(job.target_state);
        if (targetIndex < 0) {
          throw new Error(`Unsupported target_state '${job.target_state}'`);
        }
        for (let i = 1; i <= targetIndex; i += 1) {
          const nextState = STATUS_PATH[i];
          const transitionAt = new Date(new Date(job.created_at).getTime() + i * 15 * 60 * 1000).toISOString();
          transitionState(db, job, nextState, LAB_TECH_PERSON_ID, transitionAt);
        }
      }
    });

    tx();

    const summaryRows = db
      .prepare(
        `
        SELECT
          pq.queue_id,
          pq.state,
          ma.title,
          requester.full_name AS customer_name,
          ps.tracking_number
        FROM print_queue pq
        JOIN print_orders po ON pq.order_id = po.order_id
        LEFT JOIN master_assets ma ON po.master_id = ma.master_id
        LEFT JOIN people requester ON po.requester_person_id = requester.person_id
        LEFT JOIN print_shipments ps ON ps.queue_id = pq.queue_id
        WHERE po.fulfillment_order_id LIKE ?
        ORDER BY pq.created_at ASC
      `,
      )
      .all(`${FULFILLMENT_PREFIX}-%`);

    console.log(`Seeded ${summaryRows.length} EAGLE lab queue rows`);
    for (const row of summaryRows) {
      const tracking = row.tracking_number ? ` tracking=${row.tracking_number}` : '';
      console.log(`- ${row.queue_id} state=${row.state} title="${row.title || 'Untitled'}" customer="${row.customer_name || 'Unknown'}"${tracking}`);
    }
    console.log(`DB: ${resolvedDbPath}`);
  } finally {
    db.close();
  }
}

try {
  seed();
} catch (error) {
  console.error(`[seed-eagle-lab-queue] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
