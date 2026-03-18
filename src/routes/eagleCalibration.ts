import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';

/* ── Helpers ─────────────────────────────────────────────────────────── */

/** Euclidean ΔE76: sqrt(ΔL² + Δa² + Δb²) */
function deltaE76(
  tL: number, tA: number, tB: number,
  mL: number, mA: number, mB: number,
): number {
  return Math.sqrt(
    Math.pow(mL - tL, 2) +
    Math.pow(mA - tA, 2) +
    Math.pow(mB - tB, 2),
  );
}

/**
 * Generate evenly-spaced target LAB values for an N³ grid.
 * L: 10–90, a: -50 to 50, b: -50 to 50
 */
function generateGridPatches(gridSize: number): Array<{ index: number; L: number; a: number; b: number }> {
  const patches: Array<{ index: number; L: number; a: number; b: number }> = [];
  const n = gridSize;

  // Evenly spaced steps
  function steps(lo: number, hi: number, count: number): number[] {
    if (count === 1) return [(lo + hi) / 2];
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      out.push(lo + (hi - lo) * (i / (count - 1)));
    }
    return out;
  }

  const Ls = steps(10, 90, n);
  const As = steps(-50, 50, n);
  const Bs = steps(-50, 50, n);

  let idx = 0;
  for (const L of Ls) {
    for (const a of As) {
      for (const b of Bs) {
        patches.push({ index: idx++, L, a, b });
      }
    }
  }
  return patches;
}

/** Parse CSV body — returns array of {L, a, b} per data row (skips header). */
function parseCsv(text: string): Array<{ L: number; a: number; b: number }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  // Skip header row if first cell is non-numeric
  const dataLines = lines.filter((line) => {
    const first = line.split(',')[0].trim();
    return !Number.isNaN(Number(first));
  });

  return dataLines.map((line) => {
    const parts = line.split(',').map((p) => p.trim());
    return {
      L: parseFloat(parts[0] ?? '0'),
      a: parseFloat(parts[1] ?? '0'),
      b: parseFloat(parts[2] ?? '0'),
    };
  });
}

/* ── Route Plugin ────────────────────────────────────────────────────── */

const eagleCalibrationRoutes: FastifyPluginAsync = async (fastify) => {

  /**
   * GET /eagle/sublimation/calibration/sessions
   * List sessions (last 20) joined with material name.
   */
  fastify.get('/eagle/sublimation/calibration/sessions', async (_request, reply) => {
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.send({ ok: true, sessions: [] });
      }

      const rows = db.prepare(`
        SELECT
          s.session_id,
          s.material_id,
          m.material_name,
          s.grid_size,
          s.patch_count,
          s.status,
          s.avg_delta_e,
          s.max_delta_e,
          s.profile_version_before,
          s.profile_version_after,
          s.created_by,
          s.created_at,
          s.updated_at
        FROM efos_calibration_sessions s
        LEFT JOIN efos_sublimation_materials m ON m.material_id = s.material_id
        ORDER BY s.created_at DESC
        LIMIT 20
      `).all() as Record<string, unknown>[];

      return reply.send({ ok: true, sessions: rows });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to list calibration sessions');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions
   * Create a new calibration session with N³ patches.
   */
  fastify.post('/eagle/sublimation/calibration/sessions', async (request, reply) => {
    const body = request.body as { material_id?: string; grid_size?: number };

    if (!body.material_id) {
      return reply.code(400).send({ ok: false, error: 'MISSING_FIELD', reason: 'material_id is required' });
    }

    const gridSize = Number(body.grid_size);
    if (![5, 7, 9].includes(gridSize)) {
      return reply.code(400).send({ ok: false, error: 'INVALID_GRID_SIZE', reason: 'grid_size must be 5, 7, or 9' });
    }

    try {
      const db = (fastify as any).db;

      // Look up active press_profile for this material (required FK)
      let pressProfileId: string | null = null;
      let deviceProfileId: string | null = null;
      if (db) {
        const pp = db.prepare(`
          SELECT press_profile_id FROM efos_sublimation_press_profiles
          WHERE material_id = ? AND status = 'active'
          LIMIT 1
        `).get(body.material_id) as { press_profile_id: string } | undefined;
        pressProfileId = pp?.press_profile_id ?? null;

        const dp = db.prepare(`
          SELECT device_profile_id FROM efos_sublimation_device_profiles
          LIMIT 1
        `).get() as { device_profile_id: string } | undefined;
        deviceProfileId = dp?.device_profile_id ?? null;
      }

      if (!pressProfileId) {
        return reply.code(400).send({
          ok: false,
          error: 'NO_PRESS_PROFILE',
          reason: 'No active press profile found for this material',
        });
      }

      if (!deviceProfileId) {
        return reply.code(400).send({
          ok: false,
          error: 'NO_DEVICE_PROFILE',
          reason: 'No device profile found in system',
        });
      }

      const sessionId = randomUUID();
      const patches = generateGridPatches(gridSize);
      const patchCount = patches.length; // gridSize³
      const now = new Date().toISOString();

      if (db) {
        db.prepare(`
          INSERT INTO efos_calibration_sessions (
            session_id, device_profile_id, material_id, press_profile_id,
            grid_size, patch_count, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'pending_print', ?, ?)
        `).run(sessionId, deviceProfileId, body.material_id, pressProfileId, gridSize, patchCount, now, now);

        const insertPatch = db.prepare(`
          INSERT INTO efos_calibration_patches (
            patch_id, session_id, patch_index,
            target_L, target_a, target_b,
            created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        const insertMany = db.transaction((pts: typeof patches) => {
          for (const p of pts) {
            insertPatch.run(randomUUID(), sessionId, p.index, p.L, p.a, p.b, now);
          }
        });
        insertMany(patches);
      }

      fastify.log.info({ session_id: sessionId, grid_size: gridSize, patch_count: patchCount }, 'Calibration session created');

      return reply.code(201).send({ ok: true, session_id: sessionId, patch_count: patchCount });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to create calibration session');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * GET /eagle/sublimation/calibration/sessions/:id
   * Full session detail + all patches.
   */
  fastify.get('/eagle/sublimation/calibration/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(`
        SELECT
          s.*,
          m.material_name
        FROM efos_calibration_sessions s
        LEFT JOIN efos_sublimation_materials m ON m.material_id = s.material_id
        WHERE s.session_id = ?
      `).get(id) as Record<string, unknown> | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const patches = db.prepare(`
        SELECT * FROM efos_calibration_patches
        WHERE session_id = ?
        ORDER BY patch_index ASC
      `).all(id) as Record<string, unknown>[];

      return reply.send({ ok: true, session, patches });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch calibration session');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions/:id/chart
   * Return the patch grid as JSON for frontend rendering.
   */
  fastify.post('/eagle/sublimation/calibration/sessions/:id/chart', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(`
        SELECT session_id, grid_size FROM efos_calibration_sessions WHERE session_id = ?
      `).get(id) as { session_id: string; grid_size: number } | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const patches = db.prepare(`
        SELECT patch_index, target_L, target_a, target_b
        FROM efos_calibration_patches
        WHERE session_id = ?
        ORDER BY patch_index ASC
      `).all(id) as Array<{ patch_index: number; target_L: number; target_a: number; target_b: number }>;

      const chart = {
        grid_size: session.grid_size,
        patches: patches.map((p) => ({
          index: p.patch_index,
          target_l: p.target_L,
          target_a: p.target_a,
          target_b: p.target_b,
        })),
      };

      return reply.send({ ok: true, chart });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to generate calibration chart');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions/:id/printed
   * Update status to pending_scan.
   */
  fastify.post('/eagle/sublimation/calibration/sessions/:id/printed', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(
        `SELECT session_id, status FROM efos_calibration_sessions WHERE session_id = ?`,
      ).get(id) as { session_id: string; status: string } | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      if (session.status !== 'pending_print') {
        return reply.code(409).send({
          ok: false,
          error: 'WRONG_STATUS',
          reason: `Session status is '${session.status}', expected 'pending_print'`,
        });
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE efos_calibration_sessions SET status = 'pending_scan', updated_at = ? WHERE session_id = ?`,
      ).run(now, id);

      return reply.send({ ok: true });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to mark session as printed');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions/:id/import
   * Parse uploaded CSV, validate count, store measured values, update status to analyzing.
   * Accepts Content-Type: text/csv body.
   */
  fastify.addContentTypeParser('text/csv', { parseAs: 'string' }, (_req, body, done) => {
    done(null, body);
  });

  fastify.post('/eagle/sublimation/calibration/sessions/:id/import', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(`
        SELECT session_id, grid_size, status FROM efos_calibration_sessions WHERE session_id = ?
      `).get(id) as { session_id: string; grid_size: number; status: string } | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const csvText = typeof request.body === 'string' ? request.body : '';
      const measurements = parseCsv(csvText);
      const expectedCount = Math.pow(session.grid_size, 3);

      if (measurements.length !== expectedCount) {
        return reply.code(400).send({
          ok: false,
          error: 'MEASUREMENT_COUNT_MISMATCH',
          reason: `Expected ${expectedCount} measurements for grid_size=${session.grid_size}, got ${measurements.length}`,
        });
      }

      // Fetch patches in order
      const patches = db.prepare(`
        SELECT patch_id, patch_index, target_L, target_a, target_b
        FROM efos_calibration_patches
        WHERE session_id = ?
        ORDER BY patch_index ASC
      `).all(id) as Array<{
        patch_id: string;
        patch_index: number;
        target_L: number;
        target_a: number;
        target_b: number;
      }>;

      const now = new Date().toISOString();

      // Store measured values
      const updatePatch = db.prepare(`
        UPDATE efos_calibration_patches
        SET measured_L = ?, measured_a = ?, measured_b = ?
        WHERE patch_id = ?
      `);

      db.transaction(() => {
        for (let i = 0; i < patches.length; i++) {
          const m = measurements[i];
          updatePatch.run(m.L, m.a, m.b, patches[i].patch_id);
        }
      })();

      // Update session status to analyzing
      db.prepare(
        `UPDATE efos_calibration_sessions SET status = 'analyzing', updated_at = ? WHERE session_id = ?`,
      ).run(now, id);

      // Build 8 sample patches preview
      const sampleIndices = patches.length <= 8
        ? patches.map((_, i) => i)
        : [0, 1, 2, 3, patches.length - 4, patches.length - 3, patches.length - 2, patches.length - 1];

      const samples = sampleIndices.map((i) => {
        const p = patches[i];
        const m = measurements[i];
        const de = deltaE76(p.target_L, p.target_a, p.target_b, m.L, m.a, m.b);
        return {
          index: p.patch_index,
          target_l: p.target_L,
          target_a: p.target_a,
          target_b: p.target_b,
          measured_l: m.L,
          measured_a: m.a,
          measured_b: m.b,
          delta_e: Math.round(de * 1000) / 1000,
        };
      });

      return reply.send({ ok: true, imported: measurements.length, samples });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to import calibration measurements');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions/:id/analyze
   * Compute ΔE76 per patch, update session stats, return analysis results.
   */
  fastify.post('/eagle/sublimation/calibration/sessions/:id/analyze', async (request, reply) => {
    const { id } = request.params as { id: string };
    const PASS_THRESHOLD = 2.0;

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(
        `SELECT session_id, status FROM efos_calibration_sessions WHERE session_id = ?`,
      ).get(id) as { session_id: string; status: string } | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      // Fetch all patches with measured values
      const patches = db.prepare(`
        SELECT patch_id, patch_index,
               target_L, target_a, target_b,
               measured_L, measured_a, measured_b
        FROM efos_calibration_patches
        WHERE session_id = ?
        ORDER BY patch_index ASC
      `).all(id) as Array<{
        patch_id: string;
        patch_index: number;
        target_L: number;
        target_a: number;
        target_b: number;
        measured_L: number | null;
        measured_a: number | null;
        measured_b: number | null;
      }>;

      if (patches.length === 0) {
        return reply.code(400).send({ ok: false, error: 'NO_PATCHES', reason: 'No patches found for this session' });
      }

      const measuredPatches = patches.filter(
        (p) => p.measured_L !== null && p.measured_a !== null && p.measured_b !== null,
      );

      if (measuredPatches.length === 0) {
        return reply.code(400).send({
          ok: false,
          error: 'NO_MEASUREMENTS',
          reason: 'No measured values — run import first',
        });
      }

      // Compute ΔE per patch
      const deltaEs = measuredPatches.map((p) => ({
        patch_id: p.patch_id,
        de: deltaE76(p.target_L, p.target_a, p.target_b, p.measured_L!, p.measured_a!, p.measured_b!),
        dL: (p.measured_L ?? 0) - p.target_L,
        dA: (p.measured_a ?? 0) - p.target_a,
        dB: (p.measured_b ?? 0) - p.target_b,
      }));

      const avgDeltaE = deltaEs.reduce((s, x) => s + x.de, 0) / deltaEs.length;
      const maxDeltaE = Math.max(...deltaEs.map((x) => x.de));
      const passCount = deltaEs.filter((x) => x.de <= PASS_THRESHOLD).length;

      // Drift vector (avg of measured − target per channel)
      const dL = deltaEs.reduce((s, x) => s + x.dL, 0) / deltaEs.length;
      const dA = deltaEs.reduce((s, x) => s + x.dA, 0) / deltaEs.length;
      const dB = deltaEs.reduce((s, x) => s + x.dB, 0) / deltaEs.length;

      const now = new Date().toISOString();

      // Update each patch delta_e
      const updatePatch = db.prepare(
        `UPDATE efos_calibration_patches SET delta_e = ? WHERE patch_id = ?`,
      );
      db.transaction(() => {
        for (const x of deltaEs) {
          updatePatch.run(Math.round(x.de * 10000) / 10000, x.patch_id);
        }
      })();

      // Update session stats
      db.prepare(`
        UPDATE efos_calibration_sessions
        SET avg_delta_e = ?, max_delta_e = ?, status = 'completed', updated_at = ?
        WHERE session_id = ?
      `).run(
        Math.round(avgDeltaE * 10000) / 10000,
        Math.round(maxDeltaE * 10000) / 10000,
        now,
        id,
      );

      return reply.send({
        ok: true,
        avg_delta_e: Math.round(avgDeltaE * 10000) / 10000,
        max_delta_e: Math.round(maxDeltaE * 10000) / 10000,
        pass_count: passCount,
        total_patches: measuredPatches.length,
        drift: {
          dL: Math.round(dL * 10000) / 10000,
          dA: Math.round(dA * 10000) / 10000,
          dB: Math.round(dB * 10000) / 10000,
        },
      });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to analyze calibration session');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/calibration/sessions/:id/apply
   * Apply drift correction (0.5×) to the press profile thermal shifts.
   */
  fastify.post('/eagle/sublimation/calibration/sessions/:id/apply', async (request, reply) => {
    const { id } = request.params as { id: string };
    const CORRECTION_FACTOR = 0.5;

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      const session = db.prepare(`
        SELECT s.session_id, s.material_id, s.press_profile_id, s.status
        FROM efos_calibration_sessions s
        WHERE s.session_id = ?
      `).get(id) as {
        session_id: string;
        material_id: string;
        press_profile_id: string;
        status: string;
      } | undefined;

      if (!session) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Session not found' });
      }

      if (session.status !== 'completed') {
        return reply.code(409).send({
          ok: false,
          error: 'WRONG_STATUS',
          reason: `Session must be 'completed' before applying correction (current: '${session.status}')`,
        });
      }

      // Compute drift vector from patches
      const patches = db.prepare(`
        SELECT target_L, target_a, target_b, measured_L, measured_a, measured_b
        FROM efos_calibration_patches
        WHERE session_id = ? AND measured_L IS NOT NULL
      `).all(id) as Array<{
        target_L: number; target_a: number; target_b: number;
        measured_L: number; measured_a: number; measured_b: number;
      }>;

      if (patches.length === 0) {
        return reply.code(400).send({ ok: false, error: 'NO_MEASUREMENTS', reason: 'No measured patches found' });
      }

      const driftL = patches.reduce((s, p) => s + (p.measured_L - p.target_L), 0) / patches.length;
      const driftA = patches.reduce((s, p) => s + (p.measured_a - p.target_a), 0) / patches.length;
      const driftB = patches.reduce((s, p) => s + (p.measured_b - p.target_b), 0) / patches.length;

      // Read current press profile thermal shifts
      const profile = db.prepare(`
        SELECT press_profile_id, thermal_shift_r, thermal_shift_g, thermal_shift_b, thermal_profile_version
        FROM efos_sublimation_press_profiles
        WHERE press_profile_id = ?
      `).get(session.press_profile_id) as {
        press_profile_id: string;
        thermal_shift_r: number | null;
        thermal_shift_g: number | null;
        thermal_shift_b: number | null;
        thermal_profile_version: number | null;
      } | undefined;

      if (!profile) {
        return reply.code(404).send({ ok: false, error: 'PRESS_PROFILE_NOT_FOUND', reason: 'Press profile not found' });
      }

      const oldShifts = {
        thermal_shift_r: profile.thermal_shift_r ?? 0,
        thermal_shift_g: profile.thermal_shift_g ?? 0,
        thermal_shift_b: profile.thermal_shift_b ?? 0,
        thermal_profile_version: profile.thermal_profile_version ?? 0,
      };

      // Apply 0.5× correction: new_shift = old_shift - 0.5 * drift
      const newShiftR = Math.round((oldShifts.thermal_shift_r - CORRECTION_FACTOR * driftL) * 10000) / 10000;
      const newShiftG = Math.round((oldShifts.thermal_shift_g - CORRECTION_FACTOR * driftA) * 10000) / 10000;
      const newShiftB = Math.round((oldShifts.thermal_shift_b - CORRECTION_FACTOR * driftB) * 10000) / 10000;
      const newVersion = oldShifts.thermal_profile_version + 1;

      const newShifts = {
        thermal_shift_r: newShiftR,
        thermal_shift_g: newShiftG,
        thermal_shift_b: newShiftB,
        thermal_profile_version: newVersion,
      };

      const now = new Date().toISOString();

      // Update press profile
      db.prepare(`
        UPDATE efos_sublimation_press_profiles
        SET thermal_shift_r = ?,
            thermal_shift_g = ?,
            thermal_shift_b = ?,
            thermal_profile_version = ?,
            updated_at = ?
        WHERE press_profile_id = ?
      `).run(newShiftR, newShiftG, newShiftB, newVersion, now, session.press_profile_id);

      // Record version on session
      db.prepare(`
        UPDATE efos_calibration_sessions
        SET profile_version_before = ?,
            profile_version_after = ?,
            updated_at = ?
        WHERE session_id = ?
      `).run(oldShifts.thermal_profile_version, newVersion, now, id);

      fastify.log.info(
        { session_id: id, press_profile_id: session.press_profile_id, new_version: newVersion },
        'Calibration correction applied',
      );

      return reply.send({ ok: true, old_shifts: oldShifts, new_shifts: newShifts });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to apply calibration correction');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });
};

export default eagleCalibrationRoutes;
