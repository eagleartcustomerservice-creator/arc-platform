import ObjectStorageService from '../services/objectStorage.js';
import { runCmsWorker } from '../../modules/chroma_master_studio/worker/worker.js';

const DEFAULT_POLL_MS = 1_000;

export class CmsWorker {
  private readonly db: any;
  private readonly log: any;
  private readonly storage: ObjectStorageService;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private inFlight = false;
  private readonly pollIntervalMs: number;

  constructor(db: any, logger?: any, opts?: { pollIntervalMs?: number }) {
    this.db = db;
    this.log = logger || console;
    this.storage = ObjectStorageService.fromEnv();
    this.pollIntervalMs = opts?.pollIntervalMs
      || parseInt(process.env.CMS_WORKER_POLL_MS || '', 10)
      || DEFAULT_POLL_MS;
  }

  static isEnabledByEnv(): boolean {
    return process.env.CMS_WORKER_ENABLED === 'true';
  }

  start(): void {
    if (this.timer) return;
    this.running = true;

    this.log.info?.(
      { poll_ms: this.pollIntervalMs, provider: this.storage.provider },
      'CMS worker started',
    );

    // Initial tick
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
    this.log.info?.('CMS worker stopped');
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) return;

    this.inFlight = true;
    try {
      await runCmsWorker(
        {
          db: this.db,
          objectStorage: {
            getObjectBytes: (key) => this.storage.getObjectBytes(key),
            putObjectStream: async (key, chunks) => {
              await this.storage.putObjectStream({ objectKey: key, chunks });
            },
            readObjectBuffer: (args) => this.storage.readObjectBuffer(args),
            putImmutableBuffer: (args) => this.storage.putImmutableBuffer(args),
          },
          logger: this.log,
        },
        { once: true },
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.log.warn?.({ error: message }, 'CMS worker tick failed');
    } finally {
      this.inFlight = false;
    }
  }
}

export function startCmsWorker(
  db: any,
  logger?: any,
  opts?: { pollIntervalMs?: number },
): { stop: () => void } {
  const worker = new CmsWorker(db, logger, opts);
  worker.start();
  return { stop: () => worker.stop() };
}
