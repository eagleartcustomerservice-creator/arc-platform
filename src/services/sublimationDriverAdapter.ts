import { randomUUID } from 'crypto';
import type {
  SublimationDeviceProfile,
  SublimationMaterial,
  SublimationPressProfile,
  SublimationDriverConfig,
  SublimationJobTicket,
} from '../types/sublimationEngine.js';
import type { RipEnqueueResult } from '../types/printDerivativeEngine.js';

export class SublimationDriverAdapter {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Driver Configuration ─────────────────────────────────────────────── */

  configureDriver(deviceProfile: SublimationDeviceProfile): SublimationDriverConfig {
    const defaults: SublimationDriverConfig = {
      ink_limit_pct: 240,
      drying_enabled: false,
      media_type: 'SublimationTransfer',
      paper_feed: 'roll',
    };

    if (!deviceProfile.driver_config_json) return defaults;

    try {
      return JSON.parse(deviceProfile.driver_config_json) as SublimationDriverConfig;
    } catch {
      this.logger.warn?.({
        device_profile_id: deviceProfile.device_profile_id,
      }, 'Invalid driver_config_json — using defaults');
      return defaults;
    }
  }

  /* ── Ink Limit Enforcement ────────────────────────────────────────────── */

  enforceInkLimit(cmykValues: number[], maxInkPct: number): number[] {
    const total = cmykValues.reduce((sum, v) => sum + v, 0);
    if (total <= maxInkPct) return cmykValues;

    // Proportional scaling to max ink limit
    const scale = maxInkPct / total;
    return cmykValues.map(v => Math.round(v * scale));
  }

  /* ── Enqueue Sublimation Job ──────────────────────────────────────────── */

  enqueueSublimationJob(
    sublimationJobId: string,
    rasterPath: string,
    jobTicket: SublimationJobTicket,
  ): RipEnqueueResult {
    const ripJobId = randomUUID();
    const now = new Date().toISOString();

    try {
      this.db.prepare(`
        INSERT INTO rip_jobs (
          rip_job_id, order_id, vendor, status, created_at, updated_at
        ) VALUES (?, ?, 'epson-sublimation', 'queued', ?, ?)
      `).run(ripJobId, sublimationJobId, now, now);

      this.logger.info?.({
        rip_job_id: ripJobId,
        sublimation_job_id: sublimationJobId,
        raster_path: rasterPath,
        material: jobTicket.final_substrate,
        press_temp: jobTicket.press_temp_f,
        press_time: jobTicket.press_time_seconds,
      }, 'Sublimation RIP job enqueued');

      return { rip_job_id: ripJobId };
    } catch (err: any) {
      this.logger.error?.({
        error: err.message,
        sublimation_job_id: sublimationJobId,
      }, 'Failed to enqueue sublimation RIP job');
      return { rip_job_id: null };
    }
  }

  /* ── Build Job Ticket ─────────────────────────────────────────────────── */

  buildJobTicket(
    deviceProfile: SublimationDeviceProfile,
    material: SublimationMaterial,
    pressProfile: SublimationPressProfile,
  ): SublimationJobTicket {
    return {
      device_profile_id: deviceProfile.device_profile_id,
      material_id: material.material_id,
      press_profile_id: pressProfile.press_profile_id,
      transfer_paper: material.transfer_paper,
      final_substrate: material.final_substrate,
      mirror_required: !!deviceProfile.mirror_required,
      press_temp_f: pressProfile.press_temp_f,
      press_time_seconds: pressProfile.press_time_seconds,
      press_pressure: pressProfile.press_pressure,
      cooling_time_seconds: pressProfile.cooling_time_seconds ?? 120,
      thermal_profile_id: null, // Step 2 STCC
    };
  }
}
