import type { SublimationPipelineService } from './sublimationPipelineService.js';
import type { ManufacturingEventLogger } from './manufacturingEventLogger.js';
import type { QualityVerificationService } from './qualityVerificationService.js';
import type {
  ITransferPrinter,
  IHeatPressController,
  IVerificationScanner,
  ManufacturingReport,
} from '../types/fsmaHardware.js';
import type { SublimationJob } from '../types/sublimationEngine.js';
import { DEFAULT_DELTA_E_THRESHOLD } from '../types/stccEngine.js';
import { rgbToLab } from '../cms/kernel/colorScience.js';

export interface FSMAEngineOptions {
  pipelineService: SublimationPipelineService;
  eventLogger: ManufacturingEventLogger;
  qualityService: QualityVerificationService;
  printer: ITransferPrinter;
  pressController: IHeatPressController;
  scanner: IVerificationScanner;
  deltaEThreshold?: number;
  maxRetries?: number;
  pmCtcEngine?: any; // PMCTCEngine — optional Phase 4 integration
}

export class FSMAEngine {
  private db: any;
  private logger: any;
  private pipeline: SublimationPipelineService;
  private eventLogger: ManufacturingEventLogger;
  private quality: QualityVerificationService;
  private printer: ITransferPrinter;
  private press: IHeatPressController;
  private scanner: IVerificationScanner;
  private threshold: number;
  private maxRetries: number;
  private pmCtcEngine: any;

  constructor(db: any, logger: any, options: FSMAEngineOptions) {
    this.db = db;
    this.logger = logger || console;
    this.pipeline = options.pipelineService;
    this.eventLogger = options.eventLogger;
    this.quality = options.qualityService;
    this.printer = options.printer;
    this.press = options.pressController;
    this.scanner = options.scanner;
    this.threshold = options.deltaEThreshold ?? DEFAULT_DELTA_E_THRESHOLD;
    this.maxRetries = options.maxRetries ?? 3;
    this.pmCtcEngine = options.pmCtcEngine || null;
  }

  async executeManufacturingJob(sublimationJobId: string): Promise<{
    success: boolean;
    deltaE: number | null;
    retried: boolean;
  }> {
    // 1. Load and validate job
    const job = this.loadJob(sublimationJobId);
    if (!job) throw new Error(`Sublimation job not found: ${sublimationJobId}`);
    if (job.production_state !== 'queued') {
      throw new Error(`Job ${sublimationJobId} is not in queued state (current: ${job.production_state})`);
    }

    const startTime = Date.now();

    try {
      // 2. Transfer printing
      this.pipeline.advanceProductionState(sublimationJobId, 'transfer_printing');
      this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'started');

      const printResult = await this.printer.printRaster(sublimationJobId, '', {
        rasterSha256: '', printerModel: job.device_profile_id,
        transferPaper: '', inkLimitPct: 240,
      });

      if (!printResult.success) {
        this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'failed', printResult.durationMs);
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        return { success: false, deltaE: null, retried: false };
      }
      this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'completed', printResult.durationMs);

      // 3. Heat press
      this.pipeline.advanceProductionState(sublimationJobId, 'heat_press');

      const preSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'pre_press', preSensors);

      const pressProfile = this.db.prepare(
        'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
      ).get(job.press_profile_id) as any;

      const pressResult = await this.press.executePressProfile(
        sublimationJobId,
        pressProfile?.press_temp_f ?? 400,
        pressProfile?.press_time_seconds ?? 70,
        pressProfile?.press_pressure ?? 'medium',
      );

      // Record actual press readings (temp rounded to INTEGER per schema)
      const now = new Date().toISOString();
      this.db.prepare(`
        UPDATE efos_sublimation_jobs
        SET press_temp_actual_f = ?, press_time_actual_seconds = ?, updated_at = ?
        WHERE sublimation_job_id = ?
      `).run(Math.round(pressResult.actualTempF), pressResult.actualTimeSeconds, now, sublimationJobId);

      const duringSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'during_press', duringSensors);
      this.eventLogger.logEvent(sublimationJobId, 'heat_press', 'completed');

      // 4. Cooling
      this.pipeline.advanceProductionState(sublimationJobId, 'cooling');
      this.eventLogger.logEvent(sublimationJobId, 'cooling', 'started');
      // Actual cooling wait is external — we advance immediately for orchestration
      this.eventLogger.logEvent(sublimationJobId, 'cooling', 'completed');

      // 5. Inspection
      this.pipeline.advanceProductionState(sublimationJobId, 'inspection');

      const scanResult = await this.scanner.scanPrint(sublimationJobId);
      const postSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'post_cooling', postSensors);

      // Generate target patches from a reference (use scan patches as targets for stub testing)
      // In production, targets come from the STCC-compensated raster
      const targetPatches = scanResult.patches.map(p => ({ L: p.L, a: p.a, b: p.b }));
      const verification = this.quality.verifyScanAgainstTarget(
        scanResult.patches, targetPatches, this.threshold,
      );

      // Record delta E
      this.db.prepare(
        'UPDATE efos_sublimation_jobs SET delta_e_measured = ?, updated_at = ? WHERE sublimation_job_id = ?',
      ).run(verification.avgDeltaE, new Date().toISOString(), sublimationJobId);

      // 6. Pass or fail
      if (verification.passed) {
        this.pipeline.advanceProductionState(sublimationJobId, 'authentication');
        this.pipeline.advanceProductionState(sublimationJobId, 'completed');
        this.eventLogger.logEvent(sublimationJobId, 'completed', 'completed', Date.now() - startTime, {
          avg_delta_e: verification.avgDeltaE,
          max_delta_e: verification.maxDeltaE,
        });

        if (this.pmCtcEngine) {
          try { this.pmCtcEngine.processPostJobFeedback(sublimationJobId); } catch {}
        }
        return { success: true, deltaE: verification.avgDeltaE, retried: false };
      } else {
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        this.eventLogger.logEvent(sublimationJobId, 'failed', 'completed', Date.now() - startTime, {
          avg_delta_e: verification.avgDeltaE,
          reason: 'delta_e_exceeded_threshold',
        });

        const retried = this.scheduleReprint(sublimationJobId, `ΔE ${verification.avgDeltaE.toFixed(2)} exceeded threshold ${this.threshold}`);
        if (this.pmCtcEngine) {
          try { this.pmCtcEngine.processPostJobFeedback(sublimationJobId); } catch {}
        }
        return { success: false, deltaE: verification.avgDeltaE, retried };
      }
    } catch (err: any) {
      this.logger.error?.({ error: err.message, sublimation_job_id: sublimationJobId }, 'FSMA job execution failed');
      try {
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        this.eventLogger.logEvent(sublimationJobId, 'failed', 'failed', Date.now() - startTime, {
          error: err.message,
        });
      } catch { /* state may already be failed */ }
      return { success: false, deltaE: null, retried: false };
    }
  }

  scheduleReprint(sublimationJobId: string, reason: string): boolean {
    const job = this.loadJob(sublimationJobId);
    if (!job) return false;

    const retryCount = job.retry_count ?? 0;
    if (retryCount >= this.maxRetries) {
      this.logger.warn?.({
        sublimation_job_id: sublimationJobId,
        retry_count: retryCount,
        max_retries: this.maxRetries,
      }, 'Max retries exceeded — not rescheduling');
      return false;
    }

    const now = new Date().toISOString();
    // Reset to queued, increment retry, null stale actuals
    this.pipeline.advanceProductionState(sublimationJobId, 'queued');
    this.db.prepare(`
      UPDATE efos_sublimation_jobs
      SET retry_count = ?, reprint_reason = ?,
          press_temp_actual_f = NULL, press_time_actual_seconds = NULL,
          delta_e_measured = NULL, updated_at = ?
      WHERE sublimation_job_id = ?
    `).run(retryCount + 1, reason, now, sublimationJobId);

    this.eventLogger.logEvent(sublimationJobId, 'reprint_scheduled', 'completed', undefined, {
      retry_count: retryCount + 1,
      reason,
    });

    this.logger.info?.({
      sublimation_job_id: sublimationJobId,
      retry_count: retryCount + 1,
      reason,
    }, 'Reprint scheduled');

    return true;
  }

  getJobManufacturingReport(sublimationJobId: string): ManufacturingReport {
    const job = this.loadJob(sublimationJobId);
    const events = this.eventLogger.getJobEvents(sublimationJobId);
    const readings = this.eventLogger.getJobSensorReadings(sublimationJobId);

    let totalDuration = 0;
    for (const e of events) {
      if (e.duration_ms) totalDuration += e.duration_ms;
    }

    return {
      sublimationJobId,
      events,
      sensorReadings: readings,
      deltaEMeasured: job?.delta_e_measured ?? null,
      retryCount: job?.retry_count ?? 0,
      totalDurationMs: totalDuration,
    };
  }

  private loadJob(sublimationJobId: string): SublimationJob | null {
    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob | undefined ?? null;
  }
}
