/**
 * Utility Schedule Service — Calendar-Based Milestone CRUD
 *
 * Complements the existing hold-duration T0–T3 system (migration 042)
 * with explicit calendar-date milestones per master asset.
 *
 * Each milestone represents a scheduled utility unlock:
 *   - PRINT_BUY: print purchasing becomes available
 *   - HIRES_VIEW: high-res viewing unlocked
 *   - LICENSE_TIER_A/B: licensing tiers enabled
 *   - COLLECTOR_PERKS: collector perks activated
 *   - MINT_ELIGIBLE: minting eligibility opens
 *   - CUSTOM: free-form milestone
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type {
  ArcUtilityScheduleRow,
  CreateUtilityScheduleInput,
  UpdateUtilityScheduleInput,
} from '../types/assetPassport.js';

export class UtilityScheduleService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  /**
   * Create a new utility schedule milestone for a master asset.
   * Validates that the master asset exists.
   */
  createSchedule(input: CreateUtilityScheduleInput): ArcUtilityScheduleRow {
    // Verify master exists
    const master = this.db.prepare(
      `SELECT master_id FROM master_assets WHERE master_id = ?`,
    ).get(input.master_asset_id);
    if (!master) {
      throw new Error(`Master asset not found: ${input.master_asset_id}`);
    }

    const scheduleId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_utility_schedules (
        schedule_id, master_asset_id, milestone_at, utility_code,
        label, description, condition_json, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scheduleId,
      input.master_asset_id,
      input.milestone_at,
      input.utility_code,
      input.label,
      input.description ?? null,
      input.condition_json ?? null,
      input.created_by,
      now,
    );

    this.logger.info?.({ scheduleId, assetId: input.master_asset_id }, 'Utility schedule created');

    return this.db.prepare(
      `SELECT * FROM arc_utility_schedules WHERE schedule_id = ?`,
    ).get(scheduleId) as ArcUtilityScheduleRow;
  }

  /**
   * Get all utility schedules for a master asset, ordered by milestone_at.
   */
  getSchedules(masterAssetId: string): ArcUtilityScheduleRow[] {
    return this.db.prepare(`
      SELECT * FROM arc_utility_schedules
      WHERE master_asset_id = ?
      ORDER BY milestone_at ASC
    `).all(masterAssetId) as ArcUtilityScheduleRow[];
  }

  /**
   * Get a single schedule by ID.
   */
  getSchedule(scheduleId: string): ArcUtilityScheduleRow | undefined {
    return this.db.prepare(
      `SELECT * FROM arc_utility_schedules WHERE schedule_id = ?`,
    ).get(scheduleId) as ArcUtilityScheduleRow | undefined;
  }

  /**
   * Partial update of a utility schedule.
   * Only updates fields that are provided.
   */
  updateSchedule(scheduleId: string, updates: UpdateUtilityScheduleInput): ArcUtilityScheduleRow {
    const existing = this.getSchedule(scheduleId);
    if (!existing) {
      throw new Error(`Schedule not found: ${scheduleId}`);
    }

    const setClauses: string[] = [];
    const params: any[] = [];

    if (updates.milestone_at !== undefined) {
      setClauses.push('milestone_at = ?');
      params.push(updates.milestone_at);
    }
    if (updates.label !== undefined) {
      setClauses.push('label = ?');
      params.push(updates.label);
    }
    if (updates.description !== undefined) {
      setClauses.push('description = ?');
      params.push(updates.description);
    }
    if (updates.condition_json !== undefined) {
      setClauses.push('condition_json = ?');
      params.push(updates.condition_json);
    }
    if (updates.is_enabled !== undefined) {
      setClauses.push('is_enabled = ?');
      params.push(updates.is_enabled);
    }

    if (setClauses.length === 0) {
      return existing;
    }

    params.push(scheduleId);
    this.db.prepare(`
      UPDATE arc_utility_schedules
      SET ${setClauses.join(', ')}
      WHERE schedule_id = ?
    `).run(...params);

    this.logger.info?.({ scheduleId }, 'Utility schedule updated');

    return this.db.prepare(
      `SELECT * FROM arc_utility_schedules WHERE schedule_id = ?`,
    ).get(scheduleId) as ArcUtilityScheduleRow;
  }

  /**
   * Delete a utility schedule.
   * Schedules are mutable/deletable before their milestone_at date.
   */
  deleteSchedule(scheduleId: string): void {
    const existing = this.getSchedule(scheduleId);
    if (!existing) {
      throw new Error(`Schedule not found: ${scheduleId}`);
    }

    this.db.prepare(
      `DELETE FROM arc_utility_schedules WHERE schedule_id = ?`,
    ).run(scheduleId);

    this.logger.info?.({ scheduleId }, 'Utility schedule deleted');
  }
}
