import { randomUUID } from 'crypto';
import sharp from 'sharp';
import type {
  SublimationDeviceProfile,
  SublimationMaterial,
  SublimationPressProfile,
  SublimationJob,
  SublimationProductionState,
  MaterialMode,
} from '../types/sublimationEngine.js';
import { SUBLIMATION_STATE_TRANSITIONS } from '../types/sublimationEngine.js';
import type { STCCEngine } from './stccEngine.js';
import type { SpectralInkDensityService } from './spectralInkDensityService.js';
import type { InkDensityProfile } from '../types/stccEngine.js';
import { applyFloydSteinbergDiffusion } from '../cms/kernel/dotDiffusion.js';
import { applyAdaptiveSmoothing } from '../cms/kernel/multiResolutionRaster.js';
import { applyAdaptiveHalftone } from '../cms/kernel/adaptiveHalftone.js';
import type { HalftoneProfile } from '../cms/kernel/adaptiveHalftone.js';
import { applyPredictiveDiffusion } from '../cms/kernel/psseEngine.js';
import type { DiffusionProfile } from '../cms/kernel/psseEngine.js';
import { EPCVEngine } from './epcvEngine.js';
import type { EPCVMetadata } from './epcvEngine.js';

export class SublimationPipelineService {
  private db: any;
  private logger: any;
  private stccEngine: STCCEngine | null;
  private inkDensityService: SpectralInkDensityService | null;

  constructor(db: any, logger?: any, stccEngine?: STCCEngine, inkDensityService?: SpectralInkDensityService) {
    this.db = db;
    this.logger = logger || console;
    this.stccEngine = stccEngine || null;
    this.inkDensityService = inkDensityService || null;
  }

  /* ── Device Resolution ────────────────────────────────────────────────── */

  resolveDeviceProfile(printerModel: string): SublimationDeviceProfile | null {
    return this.db.prepare(
      `SELECT * FROM efos_sublimation_device_profiles
       WHERE printer_model = ? AND status = 'active' LIMIT 1`,
    ).get(printerModel) as SublimationDeviceProfile | undefined ?? null;
  }

  /* ── Material Resolution ──────────────────────────────────────────────── */

  resolveMaterial(materialId: string): {
    material: SublimationMaterial;
    pressProfile: SublimationPressProfile;
  } | null {
    const material = this.db.prepare(
      `SELECT * FROM efos_sublimation_materials
       WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as SublimationMaterial | undefined;

    if (!material) return null;

    const pressProfile = this.db.prepare(
      `SELECT * FROM efos_sublimation_press_profiles
       WHERE material_id = ? AND status = 'active'
       ORDER BY thermal_profile_version DESC LIMIT 1`,
    ).get(materialId) as SublimationPressProfile | undefined;

    if (!pressProfile) return null;

    return { material, pressProfile };
  }

  /* ── Material Mode Detection ──────────────────────────────────────────── */

  determineMaterialMode(mediaId: string): MaterialMode {
    const row = this.db.prepare(
      `SELECT material_id FROM efos_sublimation_materials
       WHERE material_id = ? AND status = 'active'`,
    ).get(mediaId);
    return row ? 'transfer_print' : 'direct_print';
  }

  /* ── Mirror Transform ─────────────────────────────────────────────────── */

  async applyMirrorTransform(
    buffer: Buffer,
    width: number,
    height: number,
    channels: 3 | 4 = 3,
  ): Promise<Buffer> {
    return sharp(buffer, {
      raw: { width, height, channels },
    })
      .flop() // horizontal flip
      .raw()
      .toBuffer();
  }

  /* ── Sublimation Buffer Processing Pipeline ───────────────────────────── */

  async processSublimationBuffer(
    buffer: Buffer,
    width: number,
    height: number,
    pressProfile: SublimationPressProfile,
    inkProfile: InkDensityProfile | null,
    channels: 3 | 4 = 3,
    options?: {
      halftoneProfile?: HalftoneProfile;
      diffusionProfile?: DiffusionProfile;
      enableDotDiffusion?: boolean;
      enableMRRE?: boolean;
      enableHalftone?: boolean;
      enablePSSE?: boolean;
      epcvMetadata?: EPCVMetadata;
    },
  ): Promise<Buffer> {
    let result = buffer;

    // Step 1: STCC thermal compensation
    if (this.stccEngine) {
      result = this.stccEngine.applyThermalCompensation(result, width, height, pressProfile);
    }

    // Step 2: Spectral ink density control
    if (this.inkDensityService && inkProfile) {
      result = this.inkDensityService.applyInkDensityControl(result, width, height, inkProfile);
    }

    // Step 3: Dot diffusion (Floyd-Steinberg error diffusion)
    if (options?.enableDotDiffusion !== false) {
      result = applyFloydSteinbergDiffusion(result, width, height);
    }

    // Step 4: MRRE adaptive smoothing
    if (options?.enableMRRE !== false) {
      result = applyAdaptiveSmoothing(result, width, height);
    }

    // Step 5: Adaptive halftone (substrate-aware tone adjustment)
    if (options?.enableHalftone !== false) {
      result = applyAdaptiveHalftone(result, width, height, options?.halftoneProfile);
    }

    // Step 6: PSSE predictive diffusion
    if (options?.enablePSSE !== false) {
      result = applyPredictiveDiffusion(result, width, height, options?.diffusionProfile);
    }

    // Step 7: Mirror transform
    result = await this.applyMirrorTransform(result, width, height, channels);

    // Step 8: EPCV watermark embedding (optional, requires metadata)
    if (options?.epcvMetadata) {
      const epcv = new EPCVEngine(this.db, this.logger);
      const hash = epcv.generateWatermark(options.epcvMetadata);
      result = epcv.embedWatermark(result, width, height, hash);
    }

    return result;
  }

  /* ── Sublimation Job CRUD ─────────────────────────────────────────────── */

  createSublimationJob(
    printJobId: string,
    deviceProfileId: string,
    materialId: string,
    pressProfileId: string,
  ): SublimationJob {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
    `).run(id, printJobId, deviceProfileId, materialId, pressProfileId, now, now);

    this.logger.info?.({
      sublimation_job_id: id,
      print_job_id: printJobId,
      material_id: materialId,
    }, 'Sublimation job created');

    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(id) as SublimationJob;
  }

  /* ── Production State Machine ─────────────────────────────────────────── */

  advanceProductionState(
    sublimationJobId: string,
    nextState: SublimationProductionState,
  ): SublimationJob {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob | undefined;

    if (!job) {
      throw new Error(`Sublimation job not found: ${sublimationJobId}`);
    }

    const allowed = SUBLIMATION_STATE_TRANSITIONS[job.production_state];
    if (!allowed.includes(nextState)) {
      throw new Error(
        `Invalid state transition: ${job.production_state} → ${nextState}`,
      );
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_sublimation_jobs
      SET production_state = ?, updated_at = ?
      WHERE sublimation_job_id = ?
    `).run(nextState, now, sublimationJobId);

    this.logger.info?.({
      sublimation_job_id: sublimationJobId,
      from: job.production_state,
      to: nextState,
    }, 'Sublimation production state advanced');

    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob;
  }
}
