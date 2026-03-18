import { randomUUID } from 'crypto';
import {
  srgbToLinear,
  linearToSrgb,
  rgbToLab,
  labToRgb,
  deltaE2000,
  clamp01,
} from '../cms/kernel/colorScience.js';
import type { SublimationPressProfile } from '../types/sublimationEngine.js';
import type {
  LABColor,
  CalibrationSession,
  CalibrationSessionStatus,
  CalibrationPatch,
  CalibrationReport,
  DriftVector,
} from '../types/stccEngine.js';
import {
  CALIBRATION_STATE_TRANSITIONS,
  DEFAULT_DELTA_E_THRESHOLD,
} from '../types/stccEngine.js';

export class STCCEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Thermal Compensation ─────────────────────────────────────────────── */

  applyThermalCompensation(
    buffer: Buffer,
    width: number,
    height: number,
    pressProfile: SublimationPressProfile,
  ): Buffer {
    const { thermal_shift_r, thermal_shift_g, thermal_shift_b, gamma_correction, saturation_boost } = pressProfile;
    const hasGamma = gamma_correction !== 1.0 && gamma_correction > 0;
    const hasSaturation = saturation_boost !== 0;
    const invGamma = hasGamma ? 1.0 / gamma_correction : 1;

    const result = Buffer.alloc(buffer.length);
    const pixels = width * height;

    for (let i = 0; i < pixels; i++) {
      const offset = i * 3;

      // Step 1: sRGB → linear
      let lr = srgbToLinear(buffer[offset] / 255);
      let lg = srgbToLinear(buffer[offset + 1] / 255);
      let lb = srgbToLinear(buffer[offset + 2] / 255);

      // Step 2: Gamma correction in linear RGB space
      if (hasGamma) {
        lr = Math.pow(lr, invGamma);
        lg = Math.pow(lg, invGamma);
        lb = Math.pow(lb, invGamma);
      }

      // Step 3: Linear RGB → LAB
      const lab = rgbToLab(
        clamp01(linearToSrgb(lr)),
        clamp01(linearToSrgb(lg)),
        clamp01(linearToSrgb(lb)),
      );

      // Step 4: Apply thermal shifts
      lab.L += thermal_shift_b;
      lab.a += thermal_shift_r;
      lab.b += thermal_shift_g;

      // Step 5: Saturation boost
      if (hasSaturation) {
        const scale = 1 + saturation_boost;
        lab.a *= scale;
        lab.b *= scale;
      }

      // Step 6: LAB → sRGB
      const [r, g, b] = labToRgb(lab.L, lab.a, lab.b);

      // Step 7: Write clamped output
      result[offset] = Math.round(clamp01(r) * 255);
      result[offset + 1] = Math.round(clamp01(g) * 255);
      result[offset + 2] = Math.round(clamp01(b) * 255);
    }

    return result;
  }

  /* ── Calibration Target Generation ────────────────────────────────────── */

  generateCalibrationTarget(gridSize: number): LABColor[] {
    const patches: LABColor[] = [];
    for (let ri = 0; ri < gridSize; ri++) {
      for (let gi = 0; gi < gridSize; gi++) {
        for (let bi = 0; bi < gridSize; bi++) {
          const r = ri / (gridSize - 1);
          const g = gi / (gridSize - 1);
          const b = bi / (gridSize - 1);
          patches.push(rgbToLab(r, g, b));
        }
      }
    }
    return patches;
  }

  /* ── Calibration Session Management ───────────────────────────────────── */

  createCalibrationSession(
    deviceProfileId: string,
    materialId: string,
    pressProfileId: string,
    gridSize: number,
  ): CalibrationSession {
    const id = randomUUID();
    const patchCount = gridSize * gridSize * gridSize;
    const now = new Date().toISOString();

    // Get current profile version
    const profile = this.db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(pressProfileId) as any;

    this.db.prepare(`
      INSERT INTO efos_calibration_sessions (
        session_id, device_profile_id, material_id, press_profile_id,
        grid_size, patch_count, profile_version_before, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_print', ?, ?)
    `).run(id, deviceProfileId, materialId, pressProfileId, gridSize, patchCount,
           profile?.thermal_profile_version ?? 1, now, now);

    // Generate and store target patches
    const targets = this.generateCalibrationTarget(gridSize);
    const insertPatch = this.db.prepare(`
      INSERT INTO efos_calibration_patches (
        patch_id, session_id, patch_index, target_L, target_a, target_b, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction(() => {
      for (let i = 0; i < targets.length; i++) {
        insertPatch.run(randomUUID(), id, i, targets[i].L, targets[i].a, targets[i].b, now);
      }
    });
    insertMany();

    this.logger.info?.({ session_id: id, grid_size: gridSize, patch_count: patchCount }, 'Calibration session created');

    return this.db.prepare('SELECT * FROM efos_calibration_sessions WHERE session_id = ?').get(id) as CalibrationSession;
  }

  advanceCalibrationState(sessionId: string, nextState: CalibrationSessionStatus): CalibrationSession {
    const session = this.db.prepare(
      'SELECT * FROM efos_calibration_sessions WHERE session_id = ?',
    ).get(sessionId) as CalibrationSession | undefined;

    if (!session) throw new Error(`Calibration session not found: ${sessionId}`);

    const allowed = CALIBRATION_STATE_TRANSITIONS[session.status];
    if (!allowed.includes(nextState)) {
      throw new Error(`Invalid calibration state transition: ${session.status} → ${nextState}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE efos_calibration_sessions SET status = ?, updated_at = ? WHERE session_id = ?',
    ).run(nextState, now, sessionId);

    return this.db.prepare('SELECT * FROM efos_calibration_sessions WHERE session_id = ?').get(sessionId) as CalibrationSession;
  }

  /* ── Scan Import ──────────────────────────────────────────────────────── */

  importScanMeasurements(sessionId: string, measurements: LABColor[]): void {
    const update = this.db.prepare(`
      UPDATE efos_calibration_patches
      SET measured_L = ?, measured_a = ?, measured_b = ?
      WHERE session_id = ? AND patch_index = ?
    `);

    const importAll = this.db.transaction(() => {
      for (let i = 0; i < measurements.length; i++) {
        update.run(measurements[i].L, measurements[i].a, measurements[i].b, sessionId, i);
      }
    });
    importAll();
  }

  /* ── Calibration Analysis ─────────────────────────────────────────────── */

  analyzeCalibration(sessionId: string, threshold: number = DEFAULT_DELTA_E_THRESHOLD): CalibrationReport {
    const patches = this.db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(sessionId) as CalibrationPatch[];

    let sumDe = 0;
    let maxDe = 0;
    let passCount = 0;
    let driftL = 0, driftA = 0, driftB = 0;
    let measuredCount = 0;

    const computeDe = this.db.prepare(
      'UPDATE efos_calibration_patches SET delta_e = ? WHERE patch_id = ?',
    );

    const analyze = this.db.transaction(() => {
      for (const p of patches) {
        if (p.measured_L == null) continue;
        measuredCount++;

        const target: LABColor = { L: p.target_L, a: p.target_a, b: p.target_b };
        const measured: LABColor = { L: p.measured_L, a: p.measured_a!, b: p.measured_b! };
        const de = deltaE2000(target, measured);

        computeDe.run(de, p.patch_id);
        p.delta_e = de;

        sumDe += de;
        if (de > maxDe) maxDe = de;
        if (de <= threshold) passCount++;

        driftL += measured.L - target.L;
        driftA += measured.a - target.a;
        driftB += measured.b - target.b;
      }
    });
    analyze();

    const avgDe = measuredCount > 0 ? sumDe / measuredCount : 0;
    const driftVector: DriftVector = {
      driftL: measuredCount > 0 ? driftL / measuredCount : 0,
      driftA: measuredCount > 0 ? driftA / measuredCount : 0,
      driftB: measuredCount > 0 ? driftB / measuredCount : 0,
    };

    // Update session stats
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE efos_calibration_sessions SET avg_delta_e = ?, max_delta_e = ?, updated_at = ? WHERE session_id = ?',
    ).run(avgDe, maxDe, now, sessionId);

    return {
      sessionId,
      avgDeltaE: avgDe,
      maxDeltaE: maxDe,
      patchCount: patches.length,
      passCount,
      failCount: measuredCount - passCount,
      passDeltaEThreshold: threshold,
      driftVector,
      patches,
    };
  }

  /* ── Auto-Profile Update ──────────────────────────────────────────────── */

  autoUpdateProfile(sessionId: string, pressProfileId: string): void {
    const session = this.db.prepare(
      'SELECT * FROM efos_calibration_sessions WHERE session_id = ?',
    ).get(sessionId) as CalibrationSession;

    const report = this.analyzeCalibration(sessionId);
    const { driftA, driftB, driftL } = report.driftVector;

    const gain = 0.5;
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE efos_sublimation_press_profiles
      SET thermal_shift_r = thermal_shift_r - ? * ?,
          thermal_shift_g = thermal_shift_g - ? * ?,
          thermal_shift_b = thermal_shift_b - ? * ?,
          thermal_profile_version = thermal_profile_version + 1,
          updated_at = ?
      WHERE press_profile_id = ?
    `).run(driftA, gain, driftB, gain, driftL, gain, now, pressProfileId);

    // Record version after update
    const updated = this.db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(pressProfileId) as any;

    this.db.prepare(
      'UPDATE efos_calibration_sessions SET profile_version_after = ?, updated_at = ? WHERE session_id = ?',
    ).run(updated?.thermal_profile_version, now, sessionId);

    this.logger.info?.({
      session_id: sessionId,
      drift: report.driftVector,
      avg_delta_e: report.avgDeltaE,
    }, 'Thermal profile auto-updated');
  }

  /* ── Calibration History ──────────────────────────────────────────────── */

  getCalibrationHistory(materialId: string, limit: number = 10): CalibrationSession[] {
    return this.db.prepare(
      `SELECT * FROM efos_calibration_sessions
       WHERE material_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(materialId, limit) as CalibrationSession[];
  }
}
