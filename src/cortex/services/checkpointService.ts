/**
 * CheckpointService — PTT signed, grade-stratified checkpoint store.
 *
 * Stores immutable snapshots of runtime state in ptt_checkpoints (migration 443).
 * Each checkpoint is identified by a UUID and integrity-verified with a SHA-256 hash.
 *
 * Immutability grades (ascending permanence):
 *   lightweight → medium → high → threshold_grade → canonical_immutable
 */

import { randomUUID, createHash } from 'node:crypto';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ImmutabilityGrade =
  | 'lightweight'
  | 'medium'
  | 'high'
  | 'threshold_grade'
  | 'canonical_immutable';

export type ModeId =
  | 'MODE_1_D_LED_BIO'
  | 'MODE_2_LOW_ENERGY_TRANSITION'
  | 'MODE_3_CENTRAL_QEM_BAND'
  | 'MODE_4_UV_D_REENTRY_TRANSITION'
  | 'MODE_5_DEEP_UV_D_HEAVY'
  | 'MODE_6_PLANCK_HANDOFF';

export interface CheckpointSummary {
  id: string;
  sessionId: string;
  timestamp: string;
  modeId: string;
  reason: string;
  hash: string;
  immutability: ImmutabilityGrade;
}

export interface CheckpointDetail extends CheckpointSummary {
  lambdaEV: number;
  lambdaGeV: number;
  alphaQ: number;
  alphaEM: number;
  alphaDMetric: number;
  rhoD: number;
  routing: {
    W_Q: number; W_EM: number; W_D_op: number; W_QD: number; W_ED: number;
    f_Q: number; f_EM: number; f_D: number; f_QD: number; f_ED: number;
    routeOrdering: string[];
    dominanceGap: number;
  };
  planckTrigger: boolean;
  detGNearZero: boolean;
}

// ─── Row shape from DB ────────────────────────────────────────────────────────

interface CheckpointRow {
  checkpoint_id: string;
  session_id: string;
  timestamp: string;
  mode_id: string;
  payload_json: string;
  hash: string;
  reason: string;
  immutability: ImmutabilityGrade;
  created_at: string;
}

// ─── CheckpointService ────────────────────────────────────────────────────────

export class CheckpointService {
  private readonly db: any;

  constructor(db: any) {
    this.db = db;
  }

  /**
   * Create a new checkpoint and persist it to ptt_checkpoints.
   *
   * @param sessionId    Session the checkpoint belongs to
   * @param modeId       Current runtime mode
   * @param reason       Human-readable reason for the checkpoint
   * @param immutability Grade of immutability for this checkpoint
   * @param payload      Arbitrary runtime state object to snapshot
   */
  createCheckpoint(
    sessionId: string,
    modeId: string,
    reason: string,
    immutability: ImmutabilityGrade,
    payload: Record<string, unknown>,
  ): CheckpointSummary {
    const id = randomUUID();
    const timestamp = new Date().toISOString();
    const payloadJson = JSON.stringify(payload);
    const hash = createHash('sha256').update(payloadJson).digest('hex');

    this.db.prepare(`
      INSERT INTO ptt_checkpoints
        (checkpoint_id, session_id, timestamp, mode_id, payload_json, hash, reason, immutability)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, sessionId, timestamp, modeId, payloadJson, hash, reason, immutability);

    return { id, sessionId, timestamp, modeId, reason, hash, immutability };
  }

  /**
   * List all checkpoints for a session, ordered newest first.
   */
  listCheckpoints(sessionId: string): CheckpointSummary[] {
    const rows: CheckpointRow[] = this.db.prepare(`
      SELECT checkpoint_id, session_id, timestamp, mode_id, hash, reason, immutability
      FROM ptt_checkpoints
      WHERE session_id = ?
      ORDER BY timestamp DESC
    `).all(sessionId);

    return rows.map(this.rowToSummary);
  }

  /**
   * Get full checkpoint detail including decoded payload fields.
   */
  getCheckpoint(checkpointId: string): CheckpointDetail | null {
    const row: CheckpointRow | undefined = this.db.prepare(`
      SELECT *
      FROM ptt_checkpoints
      WHERE checkpoint_id = ?
    `).get(checkpointId);

    if (!row) return null;

    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row.payload_json);
    } catch {
      // Malformed JSON — return empty payload fields
    }

    const routing = (payload.routing as CheckpointDetail['routing'] | undefined) ?? {
      W_Q: 0, W_EM: 0, W_D_op: 0, W_QD: 0, W_ED: 0,
      f_Q: 0, f_EM: 0, f_D: 0, f_QD: 0, f_ED: 0,
      routeOrdering: [],
      dominanceGap: 0,
    };

    return {
      ...this.rowToSummary(row),
      lambdaEV: (payload.lambdaEV as number) ?? 0,
      lambdaGeV: (payload.lambdaGeV as number) ?? 0,
      alphaQ: (payload.alphaQ as number) ?? 0,
      alphaEM: (payload.alphaEM as number) ?? 0,
      alphaDMetric: (payload.alphaDMetric as number) ?? 0,
      rhoD: (payload.rhoD as number) ?? 0,
      routing,
      planckTrigger: (payload.planckTrigger as boolean) ?? false,
      detGNearZero: (payload.detGNearZero as boolean) ?? false,
    };
  }

  /**
   * Restore a checkpoint: marks the checkpoint as the active restore point.
   * Returns the restored checkpoint summary so callers can update session state.
   *
   * Note: actual session state mutation is the responsibility of the caller
   * (typically runtimePayloadService or a route handler).
   */
  restoreCheckpoint(checkpointId: string): { restored: boolean; checkpoint: CheckpointSummary | null } {
    const checkpoint = this.getCheckpoint(checkpointId);
    if (!checkpoint) {
      return { restored: false, checkpoint: null };
    }
    // The checkpoint is immutable — restoration is a read operation.
    // Callers apply the returned state to the live session.
    return { restored: true, checkpoint };
  }

  /** Verify that the stored hash matches the payload_json content. */
  verifyIntegrity(checkpointId: string): { valid: boolean; reason?: string } {
    const row: CheckpointRow | undefined = this.db.prepare(`
      SELECT payload_json, hash FROM ptt_checkpoints WHERE checkpoint_id = ?
    `).get(checkpointId);

    if (!row) return { valid: false, reason: 'checkpoint not found' };

    const computed = createHash('sha256').update(row.payload_json).digest('hex');
    if (computed !== row.hash) {
      return { valid: false, reason: 'hash mismatch — payload may have been tampered' };
    }
    return { valid: true };
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private rowToSummary(row: CheckpointRow): CheckpointSummary {
    return {
      id: row.checkpoint_id,
      sessionId: row.session_id,
      timestamp: row.timestamp,
      modeId: row.mode_id,
      reason: row.reason,
      hash: row.hash,
      immutability: row.immutability,
    };
  }
}
