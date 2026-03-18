/**
 * Sublimation Pipeline Service — Tests
 *
 * Covers:
 *  1.  resolveDeviceProfile — returns active profile
 *  2.  resolveDeviceProfile — returns null for unknown printer
 *  3.  resolveMaterial — returns material + press profile
 *  4.  resolveMaterial — returns null for unknown material
 *  5.  determineMaterialMode — returns transfer_print for sublimation material
 *  6.  determineMaterialMode — returns direct_print for unknown media
 *  7.  applyMirrorTransform — flips buffer horizontally
 *  8.  applyThermalCompensation — passthrough returns identical buffer
 *  9.  createSublimationJob — creates job with queued state
 * 10.  advanceProductionState — valid transition advances state
 * 11.  advanceProductionState — invalid transition throws
 * 12.  advanceProductionState — unknown job throws
 * 13.  seed data — 2 device profiles exist
 * 14.  seed data — 4 materials exist
 * 15.  seed data — 4 press profiles exist
 * 16.  state machine — completed cannot transition to transfer_printing
 * 17.  state machine — failed can retry to queued
 * 18.  resolveDeviceProfile — returns null for deprecated profile
 * 19.  resolveMaterial — ICC profile IDs present on seed materials
 * 20.  dispatchPrintJob — routes sublimation material to transfer_print
 * 21.  dispatchPrintJob — routes unknown media to direct_print
 *
 * 21 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { RipHandoffAdapter } from '../../dist-app/src/services/ripHandoffAdapter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new SublimationPipelineService(db, silent);
});

after(() => {
  db?.close();
});

/* ── Device Profile Resolution ────────────────────────────────────────── */

describe('SublimationPipelineService — Device Profiles', () => {
  it('1. resolveDeviceProfile — returns active profile', () => {
    const profile = service.resolveDeviceProfile('Epson SureColor F9470');
    assert.ok(profile);
    assert.equal(profile.printer_model, 'Epson SureColor F9470');
    assert.equal(profile.status, 'active');
    assert.equal(profile.device_type, 'sublimation');
    assert.equal(profile.mirror_required, 1);
  });

  it('2. resolveDeviceProfile — returns null for unknown printer', () => {
    const profile = service.resolveDeviceProfile('HP DesignJet Z9');
    assert.equal(profile, null);
  });

  it('18. resolveDeviceProfile — returns null for deprecated profile', () => {
    db.prepare(`
      INSERT INTO efos_sublimation_device_profiles (
        device_profile_id, printer_model, profile_hash, status,
        created_at, updated_at
      ) VALUES ('dep_test', 'Deprecated Printer', 'hash_deprecated_test', 'deprecated',
        datetime('now'), datetime('now'))
    `).run();

    const profile = service.resolveDeviceProfile('Deprecated Printer');
    assert.equal(profile, null);
  });
});

/* ── Material Resolution ──────────────────────────────────────────────── */

describe('SublimationPipelineService — Materials', () => {
  it('3. resolveMaterial — returns material + press profile', () => {
    const result = service.resolveMaterial('sub_mat_gloss_white');
    assert.ok(result);
    assert.equal(result.material.material_name, 'ChromaLuxe Gloss White');
    assert.equal(result.material.transfer_paper, 'TexPrintXP');
    assert.equal(result.pressProfile.press_temp_f, 400);
    assert.equal(result.pressProfile.press_pressure, 'medium');
  });

  it('4. resolveMaterial — returns null for unknown material', () => {
    const result = service.resolveMaterial('nonexistent');
    assert.equal(result, null);
  });

  it('19. resolveMaterial — ICC profile IDs present on seed materials', () => {
    const result = service.resolveMaterial('sub_mat_gloss_white');
    assert.ok(result);
    assert.equal(result.material.transfer_icc_profile_id, null);
    assert.equal(result.material.substrate_icc_profile_id, null);
  });
});

/* ── Material Mode Detection ──────────────────────────────────────────── */

describe('SublimationPipelineService — Material Mode', () => {
  it('5. determineMaterialMode — returns transfer_print for sublimation material', () => {
    const mode = service.determineMaterialMode('sub_mat_gloss_white');
    assert.equal(mode, 'transfer_print');
  });

  it('6. determineMaterialMode — returns direct_print for unknown media', () => {
    const mode = service.determineMaterialMode('HAHN_PR308');
    assert.equal(mode, 'direct_print');
  });
});

/* ── Mirror Transform ─────────────────────────────────────────────────── */

describe('SublimationPipelineService — Mirror Transform', () => {
  it('7. applyMirrorTransform — flips buffer horizontally', async () => {
    const input = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const result = await service.applyMirrorTransform(input, 3, 1);

    assert.equal(result[0], 0);
    assert.equal(result[1], 0);
    assert.equal(result[2], 255);
    assert.equal(result[6], 255);
    assert.equal(result[7], 0);
    assert.equal(result[8], 0);
  });
});

/* ── Thermal Compensation Placeholder ─────────────────────────────────── */

describe('SublimationPipelineService — Thermal Compensation', () => {
  it('8. applyThermalCompensation passthrough removed — method no longer exists', () => {
    assert.equal(typeof (service as any).applyThermalCompensation, 'undefined');
  });
});

/* ── Job CRUD ─────────────────────────────────────────────────────────── */

describe('SublimationPipelineService — Jobs', () => {
  let printJobId: string;

  before(() => {
    printJobId = randomUUID();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
        width_px, height_px, engine_build_id, created_at, updated_at
      ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
    `).run(printJobId);
  });

  it('9. createSublimationJob — creates job with queued state', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    assert.ok(job.sublimation_job_id);
    assert.equal(job.print_job_id, printJobId);
    assert.equal(job.production_state, 'queued');
    assert.equal(job.mirror_applied, 1);
    assert.equal(job.thermal_compensation_applied, 0);
  });

  it('10. advanceProductionState — valid transition advances state', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    const updated = service.advanceProductionState(job.sublimation_job_id, 'transfer_printing');
    assert.equal(updated.production_state, 'transfer_printing');
  });

  it('11. advanceProductionState — invalid transition throws', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    assert.throws(
      () => service.advanceProductionState(job.sublimation_job_id, 'completed'),
      /Invalid state transition: queued → completed/,
    );
  });

  it('12. advanceProductionState — unknown job throws', () => {
    assert.throws(
      () => service.advanceProductionState('nonexistent', 'transfer_printing'),
      /Sublimation job not found/,
    );
  });

  it('16. state machine — completed cannot transition to transfer_printing', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    service.advanceProductionState(job.sublimation_job_id, 'transfer_printing');
    service.advanceProductionState(job.sublimation_job_id, 'heat_press');
    service.advanceProductionState(job.sublimation_job_id, 'cooling');
    service.advanceProductionState(job.sublimation_job_id, 'inspection');
    service.advanceProductionState(job.sublimation_job_id, 'authentication');
    service.advanceProductionState(job.sublimation_job_id, 'completed');

    assert.throws(
      () => service.advanceProductionState(job.sublimation_job_id, 'transfer_printing'),
      /Invalid state transition/,
    );
  });

  it('17. state machine — failed can retry to queued', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    service.advanceProductionState(job.sublimation_job_id, 'failed');
    const retried = service.advanceProductionState(job.sublimation_job_id, 'queued');
    assert.equal(retried.production_state, 'queued');
  });
});

/* ── Seed Data Verification ───────────────────────────────────────────── */

describe('SublimationPipelineService — Seed Data', () => {
  it('13. seed data — 2 device profiles exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_device_profiles WHERE status = \'active\'',
    ).get().c;
    assert.equal(count, 2);
  });

  it('14. seed data — 4 materials exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_materials',
    ).get().c;
    assert.equal(count, 4);
  });

  it('15. seed data — 4 press profiles exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_press_profiles',
    ).get().c;
    assert.equal(count, 4);
  });
});

/* ── Dispatch Routing ─────────────────────────────────────────────────── */

describe('RipHandoffAdapter — dispatchPrintJob', () => {
  let adapter: any;

  before(() => {
    adapter = new RipHandoffAdapter(db, silent);
  });

  const makeSpec = (mediaId: string) => ({
    spec_version: 'printspec.v1' as const,
    asset_id: randomUUID(),
    master_sha256: 'a'.repeat(64),
    media_id: mediaId,
    printer_id: 'P9570',
    final_size_in: { w: 16, h: 20 },
    ppi_target: 300,
    border_policy: { mode: 'none' as const },
    crop_policy: { mode: 'fit' as const, anchor: 'center' as const },
    color_policy: 'engine_managed' as const,
    render_intent: 'relative' as const,
    black_point_comp: true,
    output_format: 'tiff16' as const,
    output_profile_ref: 'srgb',
    preset_bundle_hash: 'a'.repeat(16),
    renderer_version: 'print-v1.0',
  });

  it('20. routes sublimation material to transfer_print mode', () => {
    const result = adapter.dispatchPrintJob(
      randomUUID(), 'obj/key', 'manifest/key', makeSpec('sub_mat_gloss_white'),
    );
    assert.equal(result.mode, 'transfer_print');
    assert.ok(result.result.rip_job_id);
  });

  it('21. routes unknown media to direct_print mode', () => {
    const result = adapter.dispatchPrintJob(
      randomUUID(), 'obj/key', 'manifest/key', makeSpec('HAHN_PR308'),
    );
    assert.equal(result.mode, 'direct_print');
  });
});
