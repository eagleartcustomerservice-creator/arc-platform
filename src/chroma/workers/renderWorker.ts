import crypto from 'node:crypto';
import { decodeRawToLinear16 } from '../engine/rawDecode.js';
import { applyRecipeToLinear16 } from '../engine/executeRecipe.js';
import { convertWorkingToOutput } from '../engine/colorConvert.js';
import { writeJpegPreview, writeTiff16 } from '../engine/exportWriters.js';
import ChromaObjectStorage from '../storage/objectStorage.js';

function nowIso(): string {
  return new Date().toISOString();
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function emitEvent(db: any, renderJobId: string, kind: string, detail?: unknown): Promise<void> {
  db.prepare(
    `INSERT INTO chroma_render_job_events (id, render_job_id, kind, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    `rje_${crypto.randomUUID()}`,
    renderJobId,
    kind,
    detail === undefined ? null : JSON.stringify(detail),
    nowIso(),
  );
}

export class ChromaRenderWorker {
  private readonly db: any;
  private readonly log: any;
  private readonly storage: ChromaObjectStorage;
  private readonly pollIntervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private inFlight = false;

  constructor(db: any, logger?: any, opts?: { pollIntervalMs?: number }) {
    this.db = db;
    this.log = logger || console;
    this.storage = new ChromaObjectStorage();
    const envPollMs = parseInt(process.env.CHROMA_RENDER_WORKER_POLL_MS || '', 10);
    this.pollIntervalMs =
      opts?.pollIntervalMs ?? (Number.isFinite(envPollMs) && envPollMs > 0 ? envPollMs : 1_000);
  }

  static isEnabledByEnv(): boolean {
    return process.env.CHROMA_RENDER_WORKER_ENABLED === 'true';
  }

  start(): void {
    if (this.timer) return;
    this.running = true;
    this.log.info?.({ poll_ms: this.pollIntervalMs }, 'Chroma render worker started');

    void this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.pollIntervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.log.info?.('Chroma render worker stopped');
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    try {
      const job = this.db
        .prepare(
          `SELECT id
           FROM chroma_render_jobs
           WHERE status='queued'
           ORDER BY queued_at ASC
           LIMIT 1`,
        )
        .get() as { id: string } | undefined;

      if (!job) return;

      const claimed = this.db
        .prepare(
          `UPDATE chroma_render_jobs
           SET status='running', started_at=?
           WHERE id=? AND status='queued'`,
        )
        .run(nowIso(), job.id);

      if (claimed.changes !== 1) return;

      await emitEvent(this.db, job.id, 'claimed');
      await this.runOne(job.id);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.log.warn?.({ error: message }, 'Chroma render worker tick failed');
    } finally {
      this.inFlight = false;
    }
  }

  private async runOne(jobId: string): Promise<void> {
    const job = this.db
      .prepare('SELECT * FROM chroma_render_jobs WHERE id=?')
      .get(jobId) as
      | {
          id: string;
          org_id: string;
          raw_asset_id: string;
          edit_recipe_id: string;
          render_kind: 'preview' | 'proof' | 'master_tiff';
          output_format: 'jpeg' | 'tiff';
          pipeline_version: string;
          recipe_sha256: string;
          raw_sha256: string;
        }
      | undefined;

    if (!job) return;

    try {
      const raw = this.db
        .prepare(
          `SELECT storage_key, sha256, byte_length
           FROM chroma_raw_assets
           WHERE id=? AND org_id=?`,
        )
        .get(job.raw_asset_id, job.org_id) as
        | { storage_key: string; sha256: string; byte_length: number }
        | undefined;
      if (!raw) {
        throw Object.assign(new Error('raw asset missing'), { code: 'chroma.worker.raw_missing' });
      }

      const recipeRow = this.db
        .prepare(
          `SELECT recipe_json, recipe_sha256, status
           FROM chroma_edit_recipes
           WHERE id=? AND org_id=? AND raw_asset_id=?`,
        )
        .get(job.edit_recipe_id, job.org_id, job.raw_asset_id) as
        | { recipe_json: string; recipe_sha256: string; status: 'draft' | 'locked' | 'archived' }
        | undefined;
      if (!recipeRow) {
        throw Object.assign(new Error('recipe missing'), { code: 'chroma.worker.recipe_missing' });
      }

      if (recipeRow.recipe_sha256 !== job.recipe_sha256) {
        throw Object.assign(new Error('recipe sha mismatch'), {
          code: 'chroma.worker.immutability_breach',
          details: {
            job_recipe_sha: job.recipe_sha256,
            current_recipe_sha: recipeRow.recipe_sha256,
          },
        });
      }

      if (job.raw_sha256 !== raw.sha256) {
        throw Object.assign(new Error('raw sha mismatch'), {
          code: 'chroma.worker.raw_sha_mismatch',
          details: {
            job_raw_sha: job.raw_sha256,
            current_raw_sha: raw.sha256,
          },
        });
      }

      const rawBytes = await this.storage.getBytes(raw.storage_key);
      await emitEvent(this.db, jobId, 'downloaded_raw', { bytes: rawBytes.length });

      const recipeObj = JSON.parse(recipeRow.recipe_json);

      const linear = await decodeRawToLinear16(rawBytes);
      await emitEvent(this.db, jobId, 'decoded', { wb: linear.metadata?.as_shot_wb ?? null });

      const working = await applyRecipeToLinear16(
        linear,
        recipeObj,
        linear.metadata?.as_shot_wb ? { as_shot_wb: linear.metadata.as_shot_wb } : undefined,
      );
      await emitEvent(this.db, jobId, 'applied_recipe');

      const outImg = await convertWorkingToOutput(working, recipeObj);
      await emitEvent(this.db, jobId, 'converted_color');

      const artifact =
        job.output_format === 'jpeg'
          ? await writeJpegPreview(outImg)
          : await writeTiff16(outImg, true);

      const outSha = sha256Hex(artifact);
      const storageKey = await this.storage.putBytes({
        bytes: artifact,
        contentType: job.output_format === 'jpeg' ? 'image/jpeg' : 'image/tiff',
        namespace: 'derivatives',
        originalFilename: `${job.id}.${job.output_format === 'jpeg' ? 'jpg' : 'tiff'}`,
      });

      await emitEvent(this.db, jobId, 'written_artifact', { sha256: outSha });

      const renderId = `rd_${crypto.randomUUID()}`;
      this.db.prepare(
        `INSERT INTO chroma_renders (
          id, org_id, raw_asset_id, edit_recipe_id, render_kind, render_status, output_format,
          byte_length, sha256, storage_key, recipe_sha256, raw_sha256, pipeline_version, created_at
        ) VALUES (?, ?, ?, ?, ?, 'succeeded', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        renderId,
        job.org_id,
        job.raw_asset_id,
        job.edit_recipe_id,
        job.render_kind,
        job.output_format,
        artifact.length,
        outSha,
        storageKey,
        job.recipe_sha256,
        job.raw_sha256,
        job.pipeline_version,
        nowIso(),
      );

      this.db.prepare(
        `UPDATE chroma_render_jobs
         SET status='completed', completed_at=?
         WHERE id=? AND status='running'`,
      ).run(nowIso(), jobId);

      await emitEvent(this.db, jobId, 'completed', { render_id: renderId });
    } catch (error: unknown) {
      const code = (error as any)?.code ?? 'chroma.worker.failed';
      const detail = error instanceof Error ? error.message : String(error);

      this.db.prepare(
        `UPDATE chroma_render_jobs
         SET status='failed', completed_at=?, failure_code=?, failure_detail=?
         WHERE id=? AND status='running'`,
      ).run(nowIso(), code, detail, jobId);

      await emitEvent(this.db, jobId, 'failed', { code, detail });
    }
  }
}

export function startChromaRenderWorker(
  db: any,
  logger?: any,
  opts?: { pollIntervalMs?: number },
): { stop: () => void } {
  const worker = new ChromaRenderWorker(db, logger, opts);
  worker.start();
  return { stop: () => worker.stop() };
}
