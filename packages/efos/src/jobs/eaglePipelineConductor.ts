import cron from 'node-cron';
import { EagleDispatchExecutorWorker } from './eagleDispatchExecutor.js';
import { EagleHotfolderIngestionWorker } from './eagleHotfolderIngestion.js';
import { EagleTelemetryCorrelatorWorker } from './eagleTelemetryCorrelator.js';
import { EagleQcExecutorWorker } from './eagleQcExecutor.js';
import { EagleShipCloseoutExecutorWorker } from './eagleShipCloseoutExecutor.js';

function parseEnvBool(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

function parseEnvInt(value: string | undefined, defaultValue: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

type PipelineStepSummary = Record<string, unknown>;

type PipelineConductorSummary = {
  worker_id: string;
  dry_run: boolean;
  hotfolder?: PipelineStepSummary;
  dispatch?: PipelineStepSummary;
  telemetry?: PipelineStepSummary;
  qc?: PipelineStepSummary;
  ship?: PipelineStepSummary;
  errors: number;
};

export class EaglePipelineConductorWorker {
  private readonly logger: any;
  private readonly cronExpr: string;
  private readonly workerId: string;
  private readonly runHotfolder: boolean;
  private readonly runDispatch: boolean;
  private readonly runTelemetry: boolean;
  private readonly runQc: boolean;
  private readonly runShip: boolean;
  private readonly telemetryDispatchGraceMinutes: number;
  private readonly hotfolderWorker: EagleHotfolderIngestionWorker;
  private readonly dispatchWorker: EagleDispatchExecutorWorker;
  private readonly telemetryWorker: EagleTelemetryCorrelatorWorker;
  private readonly qcWorker: EagleQcExecutorWorker;
  private readonly shipWorker: EagleShipCloseoutExecutorWorker;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      cron_expr?: string;
      worker_id?: string;
      run_hotfolder?: boolean;
      run_dispatch?: boolean;
      run_telemetry?: boolean;
      run_qc?: boolean;
      run_ship?: boolean;
      telemetry_dispatch_grace_minutes?: number;
    },
  ) {
    this.logger = logger || console;
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_PIPELINE_CONDUCTOR_CRON || '* * * * *';
    this.workerId = (opts?.worker_id || process.env.EAGLE_PIPELINE_CONDUCTOR_WORKER_ID || 'pipeline-conductor-01').trim();

    this.runHotfolder = opts?.run_hotfolder
      ?? parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_RUN_HOTFOLDER, true);
    this.runDispatch = opts?.run_dispatch
      ?? parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_RUN_DISPATCH, true);
    this.runTelemetry = opts?.run_telemetry
      ?? parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_RUN_TELEMETRY, true);
    this.runQc = opts?.run_qc
      ?? parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_RUN_QC, true);
    this.runShip = opts?.run_ship
      ?? parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_RUN_SHIP, true);
    this.telemetryDispatchGraceMinutes = opts?.telemetry_dispatch_grace_minutes
      ?? parseEnvInt(process.env.EAGLE_PIPELINE_CONDUCTOR_TELEMETRY_GRACE_MINUTES, 0, 0, 720);

    this.hotfolderWorker = new EagleHotfolderIngestionWorker(db, this.logger);
    this.dispatchWorker = new EagleDispatchExecutorWorker(db, this.logger);
    this.telemetryWorker = new EagleTelemetryCorrelatorWorker(db, this.logger, {
      dispatch_grace_minutes: this.telemetryDispatchGraceMinutes,
    });
    this.qcWorker = new EagleQcExecutorWorker(db, this.logger);
    this.shipWorker = new EagleShipCloseoutExecutorWorker(db, this.logger);
  }

  start(): void {
    if (this.job) {
      return;
    }
    this.job = cron.schedule(this.cronExpr, async () => {
      await this.run();
    });
    this.logger.info(
      {
        worker_id: this.workerId,
        cron: this.cronExpr,
        steps: {
          hotfolder: this.runHotfolder,
          dispatch: this.runDispatch,
          telemetry: this.runTelemetry,
          qc: this.runQc,
          ship: this.runShip,
        },
        telemetry_dispatch_grace_minutes: this.telemetryDispatchGraceMinutes,
      },
      'Eagle pipeline conductor worker started',
    );
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info({ worker_id: this.workerId }, 'Eagle pipeline conductor worker stopped');
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_PIPELINE_CONDUCTOR_ENABLED, false);
  }

  async run(opts?: { dry_run?: boolean }): Promise<PipelineConductorSummary> {
    const dryRun = Boolean(opts?.dry_run);
    const summary: PipelineConductorSummary = {
      worker_id: this.workerId,
      dry_run: dryRun,
      errors: 0,
    };

    if (dryRun) {
      if (this.runHotfolder) {
        summary.hotfolder = await this.runPreviewStep('hotfolder', () => this.hotfolderWorker.preview(), summary);
      }
      if (this.runDispatch) {
        summary.dispatch = await this.runPreviewStep('dispatch', () => this.dispatchWorker.preview(), summary);
      }
      if (this.runTelemetry) {
        summary.telemetry = await this.runPreviewStep('telemetry', () => this.telemetryWorker.preview(), summary);
      }
      if (this.runQc) {
        summary.qc = await this.runPreviewStep('qc', () => this.qcWorker.preview(), summary);
      }
      if (this.runShip) {
        summary.ship = await this.runPreviewStep('ship', () => this.shipWorker.preview(), summary);
      }
    } else {
      if (this.runHotfolder) {
        summary.hotfolder = await this.runStep('hotfolder', async () => this.hotfolderWorker.run(), summary);
      }
      if (this.runDispatch) {
        summary.dispatch = await this.runStep('dispatch', async () => this.dispatchWorker.run(), summary);
      }
      if (this.runTelemetry) {
        summary.telemetry = await this.runStep('telemetry', async () => this.telemetryWorker.run(), summary);
      }
      if (this.runQc) {
        summary.qc = await this.runStep('qc', async () => this.qcWorker.run(), summary);
      }
      if (this.runShip) {
        summary.ship = await this.runStep('ship', async () => this.shipWorker.run(), summary);
      }
    }

    this.logger.info(summary, dryRun
      ? 'Eagle pipeline conductor dry run completed'
      : 'Eagle pipeline conductor sweep completed');
    return summary;
  }

  private async runPreviewStep(
    name: string,
    fn: () => PipelineStepSummary,
    summary: { errors: number },
  ): Promise<PipelineStepSummary> {
    try {
      return fn();
    } catch (err: any) {
      summary.errors += 1;
      this.logger.error(
        {
          worker_id: this.workerId,
          step: name,
          error: err?.message || String(err),
        },
        'Eagle pipeline conductor dry run step failed',
      );
      return {
        error: err?.message || String(err),
      };
    }
  }

  private async runStep(
    name: string,
    fn: () => Promise<PipelineStepSummary>,
    summary: { errors: number },
  ): Promise<PipelineStepSummary> {
    try {
      return await fn();
    } catch (err: any) {
      summary.errors += 1;
      this.logger.error(
        {
          worker_id: this.workerId,
          step: name,
          error: err?.message || String(err),
        },
        'Eagle pipeline conductor step failed',
      );
      return {
        error: err?.message || String(err),
      };
    }
  }
}
