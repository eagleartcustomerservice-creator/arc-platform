/**
 * EFOS Core Plugin — Production Operating System
 *
 * Registers all EFOS (RIP, color management, print orchestration, anchoring)
 * and Eagle (fulfillment, print jobs) routes as a single Fastify plugin.
 *
 * Usage in server.ts:
 *   import efosPlugin from '../packages/efos/src/plugin.js';
 *   await v1.register(efosPlugin);
 */
import type { FastifyPluginAsync } from 'fastify';

// ── EFOS Route imports ─────────────────────────────────────────────────────
import efosRipRoutes from './routes/efosRipRoutes.js';
import efosAdminDashboardRoutes from './routes/efosAdminDashboardRoutes.js';
import efosChainRegistryRoutes from './routes/efosChainRegistryRoutes.js';
import efosDerivativeResizeRoutes from './routes/efosDerivativeResizeRoutes.js';
import efosDerivativeJobsRoutes from './routes/efosDerivativeJobsRoutes.js';
import efosDerivativeManifestRoutes from './routes/efosDerivativeManifestRoutes.js';
import efosDerivativeOutputRoutes from './routes/efosDerivativeOutputRoutes.js';
import efosDerivativeVerifyRoutes from './routes/efosDerivativeVerifyRoutes.js';
import efosDerivativeVerifyAttestRoutes from './routes/efosDerivativeVerifyAttestRoutes.js';
import efosOpsLedgerTailRoutes from './routes/efosOpsLedgerTailRoutes.js';
import efosDerivativeVerifyOnchainRoutes from './routes/efosDerivativeVerifyOnchainRoutes.js';
import efosAnchorJobsRoutes from './routes/efosAnchorJobsRoutes.js';
import efosJobsCountsRoutes from './routes/efosJobsCountsRoutes.js';
import efosIncidentsRoutes from './routes/efosIncidentsRoutes.js';
import efosAnchorDecisionsRoutes from './routes/efosAnchorDecisionsRoutes.js';
import efosAnchorCostRoutes from './routes/efosAnchorCostRoutes.js';
import efosFxRatesRoutes from './routes/efosFxRatesRoutes.js';
import efosAnchorKpisUsdRoutes from './routes/efosAnchorKpisUsdRoutes.js';
import efosFxHealthRoutes from './routes/efosFxHealthRoutes.js';
import efosForensicEventsRoutes from './routes/efosForensicEventsRoutes.js';
import efosTailAnchorRoutes from './routes/efosTailAnchorRoutes.js';
import efosOpsLedgerRoutes from './routes/efosOpsLedgerRoutes.js';
import efosOpsLedgerAnchorRoutes from './routes/efosOpsLedgerAnchorRoutes.js';
import episRecommendationRoutes from './routes/episRecommendationRoutes.js';
import efosRecommendationsRoutes from './routes/efosRecommendationsRoutes.js';
import efosChangeRequestsRoutes from './routes/efosChangeRequestsRoutes.js';
import efosColorPolicyRoutes from './routes/efosColorPolicyRoutes.js';
import efosColorRoutes from './routes/efosColorRoutes.js';
import efosPrintJobsRoutes from './routes/efosPrintJobsRoutes.js';
import efosChannelSetRoutes from './routes/efosChannelSetRoutes.js';
import efosCpcRoutes from './routes/efosCpcRoutes.js';
import efosCalibrationRoutes from './routes/efosCalibrationRoutes.js';
import efosRipUploadRoute from './routes/efosRipUploadRoute.js';
import adminEagleIntegrityRoutes from './routes/adminEagleIntegrity.js';

// ── Eagle Route imports ────────────────────────────────────────────────────
import eaglePrintRoutes from './routes/eaglePrint.js';
import eagleConfigRoutes from './routes/eagleConfig.js';
import eagleCustomerRoutes from './routes/eagleCustomer.js';

/**
 * Register all EFOS + Eagle routes.
 *
 * Must be registered inside the v1 prefix scope so routes get /v1/efos/* paths.
 */
const efosRoutesPlugin: FastifyPluginAsync = async (fastify) => {
  // EFOS RIP Engine
  await fastify.register(efosRipRoutes);
  await fastify.register(efosAdminDashboardRoutes);
  await fastify.register(efosChainRegistryRoutes);
  await fastify.register(efosDerivativeResizeRoutes);
  await fastify.register(efosDerivativeJobsRoutes);
  await fastify.register(efosDerivativeManifestRoutes);
  await fastify.register(efosDerivativeOutputRoutes);
  await fastify.register(efosDerivativeVerifyRoutes);
  await fastify.register(efosDerivativeVerifyAttestRoutes);
  await fastify.register(efosOpsLedgerTailRoutes);
  await fastify.register(efosDerivativeVerifyOnchainRoutes);
  await fastify.register(efosAnchorJobsRoutes);
  await fastify.register(efosJobsCountsRoutes);

  // EFOS SLA Incidents
  await fastify.register(efosIncidentsRoutes);
  // EFOS Forensic Breach Events
  await fastify.register(efosForensicEventsRoutes);
  // EFOS Ops Ledger
  await fastify.register(efosOpsLedgerRoutes);
  await fastify.register(efosOpsLedgerAnchorRoutes);
  // EFOS Recommendations
  await fastify.register(episRecommendationRoutes);
  await fastify.register(efosRecommendationsRoutes);
  // EFOS Change Requests
  await fastify.register(efosChangeRequestsRoutes);
  // EFOS Tail Anchor Batches
  await fastify.register(efosTailAnchorRoutes);
  // EFOS Anchor Decisions + KPIs
  await fastify.register(efosAnchorDecisionsRoutes);
  await fastify.register(efosAnchorCostRoutes);
  // EFOS FX Rates
  await fastify.register(efosFxRatesRoutes);
  await fastify.register(efosAnchorKpisUsdRoutes);
  await fastify.register(efosFxHealthRoutes);
  // EFOS Color Policy + ICC Registry
  await fastify.register(efosColorPolicyRoutes);
  await fastify.register(efosColorRoutes);
  // EFOS Print Jobs
  await fastify.register(efosPrintJobsRoutes);
  // EFOS ChannelSet Registry
  await fastify.register(efosChannelSetRoutes);
  // EFOS Color Pipeline Configs (CPC)
  await fastify.register(efosCpcRoutes);
  // EFOS Calibration States
  await fastify.register(efosCalibrationRoutes);
  // EFOS RIP Upload
  await fastify.register(efosRipUploadRoute);
  // Eagle Integrity Admin
  await fastify.register(adminEagleIntegrityRoutes);
};

/**
 * Register Eagle routes under the /eagle namespace.
 *
 * Must be registered inside the /v1/eagle prefix scope.
 */
const eagleRoutesPlugin: FastifyPluginAsync = async (fastify) => {
  await fastify.register(eaglePrintRoutes, { prefix: '/print' });
  await fastify.register(eagleConfigRoutes, { prefix: '/config' });
  await fastify.register(eagleCustomerRoutes, { prefix: '/customer' });
};

/**
 * Start all EFOS background workers.
 *
 * Returns an array of stoppable job references for graceful shutdown.
 */
export async function startEfosWorkers(
  db: any,
  log: any,
): Promise<Array<{ name: string; stop: () => void }>> {
  const jobs: Array<{ name: string; stop: () => void }> = [];

  // Anchor Confirm Worker
  try {
    const { startAnchorConfirmWorker } = await import('./efos/workers/anchorConfirmWorker.js');
    const anchorWorker = startAnchorConfirmWorker(db, log);
    jobs.push({ name: 'anchorConfirmWorker', stop: () => anchorWorker.stop() });
  } catch (err: any) {
    log.warn({ error: err.message }, 'Anchor confirm worker failed to start (non-fatal)');
  }

  // Anchor Supervisor V2
  try {
    const { startAnchorSupervisorV2 } = await import('./efos/workers/anchorSupervisorV2.js');
    const supervisorV2 = startAnchorSupervisorV2(db, log);
    jobs.push({ name: 'anchorSupervisorV2', stop: () => supervisorV2.stop() });
  } catch (err: any) {
    log.warn({ error: err.message }, 'Anchor supervisor v2 failed to start (non-fatal)');
  }

  // FX Ingest Worker
  try {
    const { startFxIngestWorker } = await import('./efos/workers/fxIngestWorker.js');
    const fxWorker = startFxIngestWorker(db, log);
    jobs.push({ name: 'fxIngestWorker', stop: () => fxWorker.stop() });
  } catch (err: any) {
    log.warn({ error: err.message }, 'FX ingest worker failed to start (non-fatal)');
  }

  // EFOS Resize Scheduler
  try {
    const { EfosResizeScheduler } = await import('./jobs/efosResizeScheduler.js');
    if (EfosResizeScheduler.isEnabledByEnv()) {
      const scheduler = new EfosResizeScheduler(db, log);
      scheduler.start();
      jobs.push({ name: 'efosResizeScheduler', stop: () => scheduler.stop() });
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'EFOS resize scheduler failed to start (non-fatal)');
  }

  // SLA Evaluator
  try {
    const { runSlaEvaluator, getSlaIntervalMs } = await import('./services/efosSlaEvaluator.js');
    const slaIntervalMs = getSlaIntervalMs(db);
    if (slaIntervalMs) {
      try { runSlaEvaluator(db, log); } catch { /* non-fatal */ }
      const slaTimer = setInterval(() => {
        try { runSlaEvaluator(db, log); } catch { /* non-fatal */ }
      }, slaIntervalMs);
      slaTimer.unref();
      jobs.push({ name: 'slaEvaluator', stop: () => clearInterval(slaTimer) });
      log.info({ interval_ms: slaIntervalMs }, 'SLA evaluator started');
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'SLA evaluator failed to start (non-fatal)');
  }

  // FX Dual-Ingest Worker
  try {
    const { startFxDualIngestWorker } = await import('./efos/workers/fxDualIngestWorker.js');
    const { CoinbaseProvider } = await import('./efos/fx/providers/CoinbaseProvider.js');
    const { CoinGeckoProvider } = await import('./efos/fx/providers/CoinGeckoProvider.js');
    const fxWorker = startFxDualIngestWorker(db, log, {
      primary: new CoinbaseProvider(),
      secondary: new CoinGeckoProvider(),
    });
    jobs.push({ name: 'fxDualIngestWorker', stop: () => fxWorker.stop() });
  } catch (err: any) {
    log.warn({ error: err.message }, 'FX dual-ingest worker failed to start (non-fatal)');
  }

  // Tx Receipt Worker
  try {
    const { startTxReceiptWorker } = await import('./efos/workers/txReceiptWorker.js');
    const receiptWorker = startTxReceiptWorker(db, log);
    jobs.push({ name: 'txReceiptWorker', stop: () => receiptWorker.stop() });
  } catch (err: any) {
    log.warn({ error: err.message }, 'Tx receipt worker failed to start (non-fatal)');
  }

  // Tail Anchor Scheduler
  try {
    const { startTailAnchorSchedulerWorker, isTailAnchorSchedulerEnabled } =
      await import('./efos/workers/tailAnchorSchedulerWorker.js');
    if (isTailAnchorSchedulerEnabled()) {
      const tailAnchorWorker = startTailAnchorSchedulerWorker(db, log);
      jobs.push({ name: 'tailAnchorScheduler', stop: () => tailAnchorWorker.stop() });
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'Tail anchor scheduler failed to start (non-fatal)');
  }

  // USD Cost Backfill
  try {
    const { scheduleStartupBackfill } = await import('./jobs/usdCostBackfillJob.js');
    scheduleStartupBackfill(db, log);
  } catch (err: any) {
    log.warn({ error: err.message }, 'USD cost backfill failed to schedule (non-fatal)');
  }

  // Eagle Integrity Sweep
  try {
    const { EagleIntegritySweep } = await import('./jobs/eagleIntegritySweep.js');
    const rawEnabled = String(process.env.EAGLE_INTEGRITY_SWEEP_ENABLED ?? 'true').trim().toLowerCase();
    const enabled = !['0', 'false', 'off', 'no'].includes(rawEnabled);
    if (enabled) {
      const sweep = new EagleIntegritySweep(db, log);
      sweep.start();
      jobs.push({ name: 'eagleIntegritySweep', stop: () => sweep.stop() });
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'Eagle integrity sweep failed to start (non-fatal)');
  }

  // Eagle Pipeline Conductor / Hotfolder + sub-workers
  try {
    const { EaglePipelineConductorWorker } = await import('./jobs/eaglePipelineConductor.js');
    if (EaglePipelineConductorWorker.isEnabledByEnv()) {
      const worker = new EaglePipelineConductorWorker(db, log);
      worker.start();
      jobs.push({ name: 'eaglePipelineConductor', stop: () => worker.stop() });
    } else {
      const { EagleHotfolderIngestionWorker } = await import('./jobs/eagleHotfolderIngestion.js');
      if (EagleHotfolderIngestionWorker.isEnabledByEnv()) {
        const worker = new EagleHotfolderIngestionWorker(db, log);
        worker.start();
        jobs.push({ name: 'eagleHotfolderIngestion', stop: () => worker.stop() });
      }

      try {
        const { EagleDispatchExecutorWorker } = await import('./jobs/eagleDispatchExecutor.js');
        if (EagleDispatchExecutorWorker.isEnabledByEnv()) {
          const worker = new EagleDispatchExecutorWorker(db, log);
          worker.start();
          jobs.push({ name: 'eagleDispatchExecutor', stop: () => worker.stop() });
        }
      } catch (err: any) {
        log.warn({ error: err.message }, 'Eagle dispatch executor failed (non-fatal)');
      }

      try {
        const { EagleTelemetryCorrelatorWorker } = await import('./jobs/eagleTelemetryCorrelator.js');
        if (EagleTelemetryCorrelatorWorker.isEnabledByEnv()) {
          const worker = new EagleTelemetryCorrelatorWorker(db, log);
          worker.start();
          jobs.push({ name: 'eagleTelemetryCorrelator', stop: () => worker.stop() });
        }
      } catch (err: any) {
        log.warn({ error: err.message }, 'Eagle telemetry correlator failed (non-fatal)');
      }

      try {
        const { EagleQcExecutorWorker } = await import('./jobs/eagleQcExecutor.js');
        if (EagleQcExecutorWorker.isEnabledByEnv()) {
          const worker = new EagleQcExecutorWorker(db, log);
          worker.start();
          jobs.push({ name: 'eagleQcExecutor', stop: () => worker.stop() });
        }
      } catch (err: any) {
        log.warn({ error: err.message }, 'Eagle QC executor failed (non-fatal)');
      }

      try {
        const { EagleShipCloseoutExecutorWorker } = await import('./jobs/eagleShipCloseoutExecutor.js');
        if (EagleShipCloseoutExecutorWorker.isEnabledByEnv()) {
          const worker = new EagleShipCloseoutExecutorWorker(db, log);
          worker.start();
          jobs.push({ name: 'eagleShipCloseoutExecutor', stop: () => worker.stop() });
        }
      } catch (err: any) {
        log.warn({ error: err.message }, 'Eagle ship closeout executor failed (non-fatal)');
      }
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'Eagle EFOS pipeline workers failed (non-fatal)');
  }

  // EFOS RIP Worker
  try {
    const { EfosRipWorker } = await import('./jobs/efosRipWorker.js');
    if (EfosRipWorker.isEnabledByEnv()) {
      const efosRipWorker = new EfosRipWorker(db, log);
      efosRipWorker.start();
      jobs.push({ name: 'efosRipWorker', stop: () => efosRipWorker.stop() });
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'EFOS RIP worker failed to start (non-fatal)');
  }

  // Tile Worker
  try {
    const { TileWorker } = await import('./jobs/tileWorker.js');
    if (TileWorker.isEnabledByEnv()) {
      const tileWorker = new TileWorker(db, log);
      tileWorker.start();
      jobs.push({ name: 'tileWorker', stop: () => tileWorker.stop() });
    }
  } catch (err: any) {
    log.warn({ error: err.message }, 'Tile worker failed to start (non-fatal)');
  }

  return jobs;
}

export { efosRoutesPlugin, eagleRoutesPlugin };
export default efosRoutesPlugin;
