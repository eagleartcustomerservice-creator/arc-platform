import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'fs';
import { basename, dirname, join } from 'path';
import { createHash } from 'crypto';
import cron from 'node-cron';
import { EagleEfosService } from '../services/eagleEfos.js';

function parseEnvBool(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

type HotfolderCandidate = {
  rip_queue_id: string;
  media_sku: string;
  inbound_path: string;
  inbound_filename: string;
};

export class EagleHotfolderIngestionWorker {
  private readonly db: any;
  private readonly logger: any;
  private readonly efos: EagleEfosService;
  private readonly hotfolderRoot: string;
  private readonly cacheRoot: string;
  private readonly cronExpr: string;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      hotfolder_root?: string;
      cache_root?: string;
      cron_expr?: string;
    },
  ) {
    this.db = db;
    this.logger = logger || console;
    this.efos = new EagleEfosService(db, this.logger);
    this.hotfolderRoot = opts?.hotfolder_root || process.env.EAGLE_HOTFOLDER_ROOT || '/eagle/hot';
    this.cacheRoot = opts?.cache_root || process.env.EAGLE_CACHE_ROOT || '/eagle/cache';
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_HOTFOLDER_INGESTION_CRON || '* * * * *';
  }

  start(): void {
    if (this.job) {
      return;
    }
    this.job = cron.schedule(this.cronExpr, async () => {
      await this.run();
    });
    this.logger.info({ hotfolder_root: this.hotfolderRoot, cron: this.cronExpr }, 'Eagle hotfolder ingestion worker started');
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info('Eagle hotfolder ingestion worker stopped');
  }

  async run(): Promise<{
    scanned: number;
    accepted: number;
    rejected: number;
    errors: number;
  }> {
    const result = {
      scanned: 0,
      accepted: 0,
      rejected: 0,
      errors: 0,
    };

    if (!existsSync(this.hotfolderRoot)) {
      this.logger.warn({ hotfolder_root: this.hotfolderRoot }, 'Hotfolder root missing; ingestion sweep skipped');
      return result;
    }

    const candidates = this.collectCandidates();
    result.scanned = candidates.length;

    for (const candidate of candidates) {
      try {
        const processed = this.processCandidate(candidate);
        if (processed === 'accepted') result.accepted += 1;
        else if (processed === 'rejected') result.rejected += 1;
        else result.errors += 1;
      } catch (err: any) {
        result.errors += 1;
        this.logger.error(
          {
            error: err?.message || String(err),
            inbound_path: candidate.inbound_path,
          },
          'Hotfolder candidate processing failed',
        );
      }
    }

    if (result.scanned > 0) {
      this.logger.info(result, 'Eagle hotfolder ingestion sweep completed');
    }

    return result;
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_HOTFOLDER_INGESTION_ENABLED, false);
  }

  preview(): { scanned: number } {
    if (!existsSync(this.hotfolderRoot)) {
      return { scanned: 0 };
    }
    return { scanned: this.collectCandidates().length };
  }

  private collectCandidates(): HotfolderCandidate[] {
    const candidates: HotfolderCandidate[] = [];
    const queueDirs = readdirSync(this.hotfolderRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('RIP_'))
      .map((entry) => entry.name);

    for (const ripQueueId of queueDirs) {
      const queueRoot = join(this.hotfolderRoot, ripQueueId);
      const mediaDirs = readdirSync(queueRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);

      for (const mediaSku of mediaDirs) {
        const inboundRoot = join(queueRoot, mediaSku, 'inbound');
        if (!existsSync(inboundRoot)) {
          continue;
        }

        const files = readdirSync(inboundRoot, { withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => entry.name)
          .filter((name) => name.endsWith('.json'))
          .filter((name) => !name.endsWith('.artifact.ref.json') && !name.endsWith('.checksum.json'));

        for (const inboundFilename of files) {
          candidates.push({
            rip_queue_id: ripQueueId,
            media_sku: mediaSku,
            inbound_filename: inboundFilename,
            inbound_path: join(inboundRoot, inboundFilename),
          });
        }
      }
    }

    return candidates;
  }

  private processCandidate(candidate: HotfolderCandidate): 'accepted' | 'rejected' | 'error' {
    let manifest: Record<string, unknown>;
    try {
      manifest = JSON.parse(readFileSync(candidate.inbound_path, 'utf8')) as Record<string, unknown>;
    } catch (err: any) {
      this.moveWithFallback(candidate.inbound_path, this.toFailedPath(candidate.inbound_path), err?.message ?? 'invalid_json');
      return 'error';
    }

    const sidecarPrefix = candidate.inbound_path.slice(0, -'.json'.length);
    const artifactRefPath = `${sidecarPrefix}.artifact.ref.json`;
    const checksumPath = `${sidecarPrefix}.checksum.json`;

    let artifactRef: Record<string, unknown> | null = null;
    if (existsSync(artifactRefPath)) {
      try {
        artifactRef = JSON.parse(readFileSync(artifactRefPath, 'utf8')) as Record<string, unknown>;
      } catch {
        artifactRef = null;
      }
    }

    let checksum: { manifest_sha256?: string; artifact_ref_sha256?: string } | null = null;
    if (existsSync(checksumPath)) {
      try {
        checksum = JSON.parse(readFileSync(checksumPath, 'utf8')) as { manifest_sha256?: string; artifact_ref_sha256?: string };
      } catch {
        checksum = null;
      }
    }

    const intake = this.efos.ingestHotfolderInbound({
      rip_queue_id: candidate.rip_queue_id,
      media_sku: candidate.media_sku,
      inbound_filename: candidate.inbound_filename,
      inbound_path: candidate.inbound_path,
      manifest,
      artifact_ref: artifactRef,
      checksum,
    });

    if (!intake.accepted) {
      this.moveWithFallback(candidate.inbound_path, intake.routing.fail_path, intake.errors.join('; '));
      if (existsSync(artifactRefPath)) this.moveSidecar(artifactRefPath, intake.routing.fail_path);
      if (existsSync(checksumPath)) this.moveSidecar(checksumPath, intake.routing.fail_path);
      return 'rejected';
    }

    const workManifestPath = intake.routing.work_path;
    const failManifestPath = intake.routing.fail_path;
    const outManifestPath = this.toOutPath(workManifestPath);

    this.moveWithFallback(candidate.inbound_path, workManifestPath);
    const artifactWorkPath = existsSync(artifactRefPath)
      ? this.moveSidecar(artifactRefPath, workManifestPath)
      : null;
    const checksumWorkPath = existsSync(checksumPath)
      ? this.moveSidecar(checksumPath, workManifestPath)
      : null;

    const rip = this.executeRipPipeline({
      candidate,
      intake,
      manifest,
      artifact_ref: artifactRef,
    });
    if (!rip.completed) {
      this.moveWithFallback(workManifestPath, failManifestPath, rip.reason);
      if (artifactWorkPath && existsSync(artifactWorkPath)) this.moveSidecar(artifactWorkPath, failManifestPath);
      if (checksumWorkPath && existsSync(checksumWorkPath)) this.moveSidecar(checksumWorkPath, failManifestPath);
      return 'rejected';
    }

    this.moveWithFallback(workManifestPath, outManifestPath);
    if (artifactWorkPath && existsSync(artifactWorkPath)) this.moveSidecar(artifactWorkPath, outManifestPath);
    if (checksumWorkPath && existsSync(checksumWorkPath)) this.moveSidecar(checksumWorkPath, outManifestPath);
    return 'accepted';
  }

  private moveSidecar(sourcePath: string, targetManifestPath: string): string {
    const base = targetManifestPath.slice(0, -'.json'.length);
    const sourceName = basename(sourcePath);
    const suffix = sourceName.endsWith('.artifact.ref.json')
      ? '.artifact.ref.json'
      : '.checksum.json';
    const destination = `${base}${suffix}`;
    this.moveWithFallback(sourcePath, destination);
    return destination;
  }

  private toFailedPath(sourcePath: string): string {
    if (sourcePath.includes('/inbound/')) {
      return sourcePath.replace('/inbound/', '/fail/');
    }
    const name = basename(sourcePath);
    return join(dirname(sourcePath), '..', 'fail', name);
  }

  private toOutPath(sourcePath: string): string {
    if (sourcePath.includes('/work/')) {
      return sourcePath.replace('/work/', '/out/');
    }
    const name = basename(sourcePath);
    return join(dirname(sourcePath), '..', 'out', name);
  }

  private executeRipPipeline(params: {
    candidate: HotfolderCandidate;
    intake: {
      manifest_hash: string;
    };
    manifest: Record<string, unknown>;
    artifact_ref: Record<string, unknown> | null;
  }): { completed: boolean; reason?: string } {
    const jobId = String(params.manifest.job_id ?? '').trim();
    const rawJobVersion = Number(params.manifest.job_version);
    if (!jobId || !Number.isInteger(rawJobVersion) || rawJobVersion < 1) {
      return {
        completed: false,
        reason: 'manifest does not include a valid job_id/job_version',
      };
    }
    const jobVersion = rawJobVersion;

    const colorLock = (params.manifest.color_lock && typeof params.manifest.color_lock === 'object')
      ? (params.manifest.color_lock as Record<string, unknown>)
      : {};
    const presetHash = String(colorLock.preset_hash ?? '').trim();
    const manifestHash = String(params.intake.manifest_hash ?? '').trim();
    const artifactRef = params.artifact_ref && typeof params.artifact_ref === 'object'
      ? params.artifact_ref
      : null;

    const derivativeUri = String(artifactRef?.derivative_render_uri ?? '').trim()
      || join(this.cacheRoot, 'derivatives', jobId, `v${jobVersion}`, 'render.tif');
    const derivativeHash = this.normalizeSha256OrDerive(
      artifactRef?.derivative_render_hash,
      `derivative|${jobId}|${jobVersion}|${manifestHash}|${presetHash}|${derivativeUri}`,
    );

    const renderStage = this.efos.completeRenderDerivative({
      job_id: jobId,
      job_version: jobVersion,
      idempotency_key: `render:${jobId}:${jobVersion}`,
      worker_id: params.candidate.rip_queue_id,
      derivative_uri: derivativeUri,
      derivative_hash: derivativeHash,
      metadata: {
        source: 'hotfolder_ingestion_worker',
        rip_queue_id: params.candidate.rip_queue_id,
        media_sku: params.candidate.media_sku,
      },
    });
    if (!renderStage.completed) {
      return {
        completed: false,
        reason: renderStage.warnings.join('; ') || 'render derivative stage incomplete',
      };
    }

    const spoolUri = join(this.cacheRoot, 'spools', jobId, `v${jobVersion}`, 'spool.prn');
    const spoolHash = this.toSha256(
      `spool|${jobId}|${jobVersion}|${derivativeHash}|${presetHash}|${params.candidate.rip_queue_id}|${params.candidate.media_sku}`,
    );
    const ripLogUri = join(this.cacheRoot, 'rip-logs', jobId, `v${jobVersion}`, 'rip.log');
    const ripLogHash = this.toSha256(`riplog|${spoolHash}`);
    const ripStage = this.efos.completeRipSpool({
      job_id: jobId,
      job_version: jobVersion,
      idempotency_key: `rip:${jobId}:${jobVersion}`,
      worker_id: params.candidate.rip_queue_id,
      spool_uri: spoolUri,
      spool_hash: spoolHash,
      rip_log_uri: ripLogUri,
      rip_log_hash: ripLogHash,
      metadata: {
        source: 'hotfolder_ingestion_worker',
        rip_queue_id: params.candidate.rip_queue_id,
        media_sku: params.candidate.media_sku,
      },
      output: {
        preset_hash: presetHash || null,
        manifest_hash: manifestHash || null,
      },
    });
    if (!ripStage.completed) {
      return {
        completed: false,
        reason: ripStage.warnings.join('; ') || 'rip spool stage incomplete',
      };
    }

    return { completed: true };
  }

  private toSha256(value: string): string {
    return `sha256:${createHash('sha256').update(value, 'utf8').digest('hex')}`;
  }

  private normalizeSha256OrDerive(candidate: unknown, seed: string): string {
    const raw = String(candidate ?? '').trim().toLowerCase();
    if (raw) {
      if (raw.startsWith('sha256:') && /^[a-f0-9]{64}$/.test(raw.slice('sha256:'.length))) {
        return raw;
      }
      if (/^[a-f0-9]{64}$/.test(raw)) {
        return `sha256:${raw}`;
      }
    }
    return this.toSha256(seed);
  }

  private moveWithFallback(sourcePath: string, destinationPath: string, reason?: string): void {
    mkdirSync(dirname(destinationPath), { recursive: true });
    if (!existsSync(sourcePath)) {
      return;
    }

    let finalDestination = destinationPath;
    if (existsSync(finalDestination)) {
      const stamp = Date.now();
      finalDestination = finalDestination.endsWith('.json')
        ? finalDestination.replace(/\.json$/, `.${stamp}.json`)
        : `${finalDestination}.${stamp}`;
    }

    renameSync(sourcePath, finalDestination);
    if (reason) {
      this.logger.warn({ source_path: sourcePath, destination_path: finalDestination, reason }, 'Moved hotfolder file to fail path');
    }
  }
}
