/**
 * Ops Ledger — Global Hash-Chained Append-Only Event Log
 *
 * Every significant ops mutation (incident raised, status change, etc.)
 * is appended as an event whose hash links to the previous event hash,
 * forming an immutable provenance chain:
 *
 *   event_hash = sha256(canonical_event_json + ":" + prev_event_hash)
 *
 * The head pointer (single row, head_id=1) tracks the latest seq + hash.
 *
 * Usage:
 *   appendOpsLedgerEvent(db, { kind, ref_type, ref_id, incident, source })
 *   verifyOpsLedger(db, { from_seq, to_seq, limit_steps })
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Helpers ─────────────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Types ───────────────────────────────────────────────────────

export interface OpsLedgerEventInput {
  kind: string;
  ref_type: string;
  ref_id: string;
  incident?: OpsLedgerIncidentPayload | null;
  source?: OpsLedgerSourcePayload | null;
}

export interface OpsLedgerIncidentPayload {
  kind: string;
  severity: string;
  status: string;
  batch_id: string;
  dedupe_key: string;
  drilldown_href: string;
}

export interface OpsLedgerSourcePayload {
  endpoint: string;
  actor: string;
}

export interface AppendResult {
  /** Whether a new event was appended (false = idempotent dedupe hit) */
  created: boolean;
  /** The sequence number of the event */
  seq: number;
  /** The event hash */
  event_hash: string;
}

export interface VerifyResult {
  ok: boolean;
  error?: string;
  at_seq?: number;
  expected_seq?: number;
  verified?: number;
  from_seq?: number;
  to_seq?: number;
  head_seq?: number;
  head_event_hash?: string;
}

// ── Canonical JSON ──────────────────────────────────────────────

/**
 * Build the canonical JSON representation of an ops event.
 *
 * Key order is frozen — changing it would break the hash chain
 * for all future events. New fields must be appended, never inserted.
 */
export function canonicalOpsEventJson(e: {
  kind: string;
  ts: string;
  ref_type: string;
  ref_id: string;
  incident?: OpsLedgerIncidentPayload | null;
  source?: OpsLedgerSourcePayload | null;
}): string {
  const o = {
    schema_version: 1,
    kind: e.kind,
    ts: e.ts,
    ref_type: e.ref_type,
    ref_id: e.ref_id,
    incident: e.incident ?? null,
    source: e.source ?? null,
  };
  return JSON.stringify(o);
}

// ── Append (idempotent) ─────────────────────────────────────────

/**
 * Append an event to the ops ledger hash chain.
 *
 * Idempotent: if an event with the same (ref_type, ref_id, kind) already
 * exists, returns the existing record without appending.
 *
 * The function runs inside a transaction to ensure the head pointer
 * and event row are always consistent.
 */
export function appendOpsLedgerEvent(
  db: Database,
  input: OpsLedgerEventInput,
): AppendResult {
  const t = nowIso();
  const eventId = `opsev_${randomUUID()}`;

  // Read current head
  const head = db
    .prepare(
      `SELECT head_seq, head_event_hash
       FROM efos_ops_ledger_head
       WHERE head_id = 1`,
    )
    .get() as { head_seq: number; head_event_hash: string } | undefined;

  if (!head) {
    throw new Error('efos_ops_ledger_head missing — run migration 182');
  }

  const prevEventHash = head.head_event_hash;

  // Idempotency check: if already exists for this (ref_type, ref_id, kind), return it
  const existing = db
    .prepare(
      `SELECT seq, event_hash
       FROM efos_global_chain_events
       WHERE ref_type = ? AND ref_id = ? AND kind = ?
       LIMIT 1`,
    )
    .get(input.ref_type, input.ref_id, input.kind) as
    | { seq: number; event_hash: string }
    | undefined;

  if (existing) {
    return {
      created: false,
      seq: Number(existing.seq),
      event_hash: existing.event_hash,
    };
  }

  // Build canonical event + hash
  const eventJson = canonicalOpsEventJson({
    kind: input.kind,
    ts: t,
    ref_type: input.ref_type,
    ref_id: input.ref_id,
    incident: input.incident ?? null,
    source: input.source ?? null,
  });

  const eventHash = sha256(eventJson + ':' + prevEventHash);

  // Atomic: insert event + advance head
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO efos_global_chain_events
         (event_id, kind, ref_type, ref_id,
          prev_event_hash, event_json, event_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(eventId, input.kind, input.ref_type, input.ref_id, prevEventHash, eventJson, eventHash, t);

    // Get the auto-generated seq
    const row = db
      .prepare(`SELECT seq FROM efos_global_chain_events WHERE event_id = ?`)
      .get(eventId) as { seq: number };
    const seq = Number(row.seq);

    // Advance head
    db.prepare(
      `UPDATE efos_ops_ledger_head
       SET head_seq = ?, head_event_hash = ?, updated_at = ?
       WHERE head_id = 1`,
    ).run(seq, eventHash, t);

    return { created: true, seq, event_hash: eventHash } as AppendResult;
  });

  return tx();
}

// ── Verify (full-chain or partial) ──────────────────────────────

/**
 * Walk the ops ledger chain and verify every event hash links correctly.
 *
 * By default verifies from genesis (seq=0) to head.
 * Supports partial verification via from_seq / to_seq.
 */
export function verifyOpsLedger(
  db: Database,
  opts?: { from_seq?: number; to_seq?: number; limit_steps?: number },
): VerifyResult {
  const head = db
    .prepare(
      `SELECT head_seq, head_event_hash
       FROM efos_ops_ledger_head
       WHERE head_id = 1`,
    )
    .get() as { head_seq: number; head_event_hash: string } | undefined;

  if (!head) {
    return { ok: false, error: 'ops_ledger_head_missing' };
  }

  const headSeq = Number(head.head_seq);
  const fromSeq = Math.max(1, Number(opts?.from_seq ?? 1));
  const toSeq = Math.min(Number(opts?.to_seq ?? headSeq), headSeq);
  const limitSteps = Number(opts?.limit_steps ?? 50_000);

  // Genesis or empty ledger
  if (headSeq === 0) {
    return {
      ok: true,
      verified: 0,
      from_seq: fromSeq,
      to_seq: toSeq,
      head_seq: headSeq,
      head_event_hash: head.head_event_hash,
    };
  }

  // Establish the starting prev_hash
  let prevHash = 'GENESIS';
  let expectedPrevSeq = 0;

  if (fromSeq > 1) {
    // Partial verify: load (fromSeq - 1) to set prevHash
    const prev = db
      .prepare(
        `SELECT seq, event_hash
         FROM efos_global_chain_events
         WHERE seq = ?`,
      )
      .get(fromSeq - 1) as { seq: number; event_hash: string } | undefined;

    if (!prev) {
      return {
        ok: false,
        error: 'missing_seq_for_partial_verify',
        at_seq: fromSeq - 1,
      };
    }
    prevHash = prev.event_hash;
    expectedPrevSeq = fromSeq - 1;
  }

  // Walk the chain
  const rows = db
    .prepare(
      `SELECT seq, prev_event_hash, event_json, event_hash
       FROM efos_global_chain_events
       WHERE seq BETWEEN ? AND ?
       ORDER BY seq ASC`,
    )
    .all(fromSeq, toSeq) as Array<{
    seq: number;
    prev_event_hash: string;
    event_json: string;
    event_hash: string;
  }>;

  if (rows.length === 0) {
    return {
      ok: true,
      verified: 0,
      from_seq: fromSeq,
      to_seq: toSeq,
      head_seq: headSeq,
      head_event_hash: head.head_event_hash,
    };
  }

  let steps = 0;
  for (const r of rows) {
    steps++;
    if (steps > limitSteps) {
      return {
        ok: false,
        error: 'verify_step_limit_exceeded',
        verified: steps - 1,
      };
    }

    const seq = Number(r.seq);

    // Check for gaps
    if (seq !== expectedPrevSeq + 1) {
      return {
        ok: false,
        error: 'seq_gap',
        at_seq: seq,
        expected_seq: expectedPrevSeq + 1,
      };
    }

    // Verify prev_event_hash linkage
    if (r.prev_event_hash !== prevHash) {
      return { ok: false, error: 'prev_hash_mismatch', at_seq: seq };
    }

    // Recompute and verify event hash
    const recomputed = sha256(r.event_json + ':' + prevHash);
    if (recomputed !== r.event_hash) {
      return { ok: false, error: 'event_hash_mismatch', at_seq: seq };
    }

    prevHash = r.event_hash;
    expectedPrevSeq = seq;
  }

  // If we verified to head, ensure head pointer matches
  if (toSeq === headSeq && prevHash !== head.head_event_hash) {
    return { ok: false, error: 'head_pointer_mismatch' };
  }

  return {
    ok: true,
    verified: rows.length,
    from_seq: fromSeq,
    to_seq: toSeq,
    head_seq: headSeq,
    head_event_hash: head.head_event_hash,
  };
}
