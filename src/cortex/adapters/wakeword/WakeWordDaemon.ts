import { EventEmitter } from 'node:events';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { createInterface, type Interface as ReadLineInterface } from 'node:readline';

const execFileAsync = promisify(execFile);

export interface WakeWordArmedEvent {
  armedAt: string;
  commandWindowSeconds: number;
}

export interface WakeWordTranscriptEvent {
  capturedAt: string;
  transcript: string;
  confidence?: number;
  source: 'manual' | 'stt';
}

export interface WakeWordConfig {
  wakeWord: string;
  recordSeconds: number;
  recordPath: string;
  engine: 'manual' | 'openwakeword' | 'porcupine';
}

type WakeQueueEvent = {
  commandWindowSeconds: number;
  transcript?: string;
};

type WakeWordStt = {
  transcribeFile: (filePath: string) => Promise<{ text: string; confidence?: number }>;
};

type WakeWordLogger = {
  info?: (payload: unknown, msg?: string) => void;
  warn?: (payload: unknown, msg?: string) => void;
  error?: (payload: unknown, msg?: string) => void;
};

export class WakeWordDaemon extends EventEmitter {
  private running = false;
  private wakeQueue: WakeQueueEvent[] = [];
  private wakeResolver: (() => void) | null = null;
  private loopPromise: Promise<void> | null = null;
  private detectorProcess: ChildProcess | null = null;
  private detectorReadline: ReadLineInterface | null = null;
  private detectorUnavailable = false;

  constructor(
    private readonly cfg: WakeWordConfig,
    private readonly stt: WakeWordStt,
    private readonly onTranscript: (payload: WakeWordTranscriptEvent) => Promise<void>,
    private readonly logger?: WakeWordLogger,
  ) {
    super();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loopPromise = this.loop();
  }

  stop(): void {
    this.running = false;
    if (this.wakeResolver) {
      this.wakeResolver();
      this.wakeResolver = null;
    }
    this.stopDetector();
  }

  isRunning(): boolean {
    return this.running;
  }

  getStatus(): {
    running: boolean;
    engine: WakeWordConfig['engine'];
    wakeWord: string;
    recordSeconds: number;
    recordPath: string;
    queuedTriggers: number;
    detectorRunning: boolean;
    detectorUnavailable: boolean;
  } {
    return {
      running: this.running,
      engine: this.cfg.engine,
      wakeWord: this.cfg.wakeWord,
      recordSeconds: this.cfg.recordSeconds,
      recordPath: this.cfg.recordPath,
      queuedTriggers: this.wakeQueue.length,
      detectorRunning: this.detectorProcess !== null,
      detectorUnavailable: this.detectorUnavailable,
    };
  }

  simulateWake(commandWindowSeconds = 10, transcript?: string): void {
    if (!this.running) return;
    this.wakeQueue.push({
      commandWindowSeconds,
      transcript: typeof transcript === 'string' ? transcript : undefined,
    });
    if (this.wakeResolver) {
      this.wakeResolver();
      this.wakeResolver = null;
    }
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        const wake = await this.waitForWake();
        if (!this.running || !wake) continue;

        const armedEvent: WakeWordArmedEvent = {
          armedAt: new Date().toISOString(),
          commandWindowSeconds: wake.commandWindowSeconds,
        };
        this.emit('armed', armedEvent);

        if (wake.transcript && wake.transcript.trim().length > 0) {
          const transcriptEvent: WakeWordTranscriptEvent = {
            capturedAt: new Date().toISOString(),
            transcript: wake.transcript.trim(),
            source: 'manual',
          };
          this.emit('transcript', transcriptEvent);
          await this.onTranscript(transcriptEvent);
          continue;
        }

        await this.recordAudio();
        const tr = await this.stt.transcribeFile(this.cfg.recordPath);
        const text = (tr.text ?? '').trim();
        if (!text) continue;

        const transcriptEvent: WakeWordTranscriptEvent = {
          capturedAt: new Date().toISOString(),
          transcript: text,
          confidence: tr.confidence,
          source: 'stt',
        };
        this.emit('transcript', transcriptEvent);
        await this.onTranscript(transcriptEvent);
      } catch (error: any) {
        const message = String(error?.message ?? error ?? 'WAKEWORD_LOOP_ERROR');
        this.logger?.warn?.({ err: message }, 'Wake-word loop iteration failed');
        this.emit('error', message);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }

  private async waitForWake(): Promise<WakeQueueEvent | null> {
    if (!this.running) return null;

    if (this.wakeQueue.length > 0) {
      return this.wakeQueue.shift() ?? null;
    }

    if (this.cfg.engine === 'manual') {
      await new Promise<void>((resolve) => {
        this.wakeResolver = resolve;
      });
      if (!this.running) return null;
      return this.wakeQueue.shift() ?? null;
    }

    this.ensureDetectorStarted();
    if (this.detectorUnavailable) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return null;
    }
    await new Promise<void>((resolve) => {
      this.wakeResolver = resolve;
    });
    if (!this.running) return null;
    return this.wakeQueue.shift() ?? null;
  }

  private ensureDetectorStarted(): void {
    if (!this.running || this.cfg.engine === 'manual' || this.detectorProcess || this.detectorUnavailable) return;

    const bin = (process.env.CORTEX_WAKE_DETECT_BIN ?? '').trim();
    if (!bin) {
      this.detectorUnavailable = true;
      this.logger?.warn?.(
        { engine: this.cfg.engine },
        'Wake detector binary not configured (set CORTEX_WAKE_DETECT_BIN)',
      );
      return;
    }

    const args = this.parseDetectorArgs(process.env.CORTEX_WAKE_DETECT_ARGS ?? '');
    const interpolatedArgs = args.map((arg) => this.interpolateDetectorArg(arg));

    try {
      const child = spawn(bin, interpolatedArgs, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.detectorProcess = child;
      this.detectorReadline = createInterface({ input: child.stdout });

      this.detectorReadline.on('line', (line) => this.onDetectorLine(line));
      child.stderr.on('data', (chunk) => {
        const line = String(chunk ?? '').trim();
        if (!line) return;
        this.logger?.warn?.({ line }, 'Wake detector stderr');
      });
      child.on('error', (error) => {
        const message = String(error?.message ?? error);
        this.logger?.warn?.({ err: message }, 'Wake detector failed to start');
        this.detectorUnavailable = true;
      });
      child.on('exit', (code, signal) => {
        this.logger?.warn?.({ code, signal }, 'Wake detector process exited');
        this.stopDetector();
        if (this.running) {
          setTimeout(() => this.ensureDetectorStarted(), 1000);
        }
      });
    } catch (error: any) {
      const message = String(error?.message ?? error ?? 'WAKE_DETECTOR_START_FAILED');
      this.logger?.warn?.({ err: message }, 'Unable to start wake detector process');
      this.detectorUnavailable = true;
    }
  }

  private onDetectorLine(line: string): void {
    const normalized = line.trim();
    if (!normalized) return;

    const lower = normalized.toLowerCase();
    const wakeWordLower = this.cfg.wakeWord.toLowerCase();
    const matched = lower.includes(wakeWordLower) || lower.includes('wake') || lower.includes('detected');
    if (!matched) return;

    this.wakeQueue.push({
      commandWindowSeconds: this.cfg.recordSeconds,
    });
    if (this.wakeResolver) {
      this.wakeResolver();
      this.wakeResolver = null;
    }
  }

  private stopDetector(): void {
    if (this.detectorReadline) {
      this.detectorReadline.close();
      this.detectorReadline = null;
    }
    if (this.detectorProcess) {
      try {
        this.detectorProcess.kill('SIGTERM');
      } catch {
        // no-op
      }
      this.detectorProcess = null;
    }
  }

  private parseDetectorArgs(raw: string): string[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((value) => String(value));
      }
    } catch {
      // fallback to whitespace split below
    }
    return trimmed.split(/\s+/g).filter(Boolean);
  }

  private interpolateDetectorArg(arg: string): string {
    return arg
      .replaceAll('{wake_word}', this.cfg.wakeWord)
      .replaceAll('{record_path}', this.cfg.recordPath)
      .replaceAll('{record_seconds}', String(this.cfg.recordSeconds));
  }

  private async recordAudio(): Promise<void> {
    await execFileAsync('afrecord', ['-q', '-t', 'wav', '-d', String(this.cfg.recordSeconds), this.cfg.recordPath], {
      timeout: (this.cfg.recordSeconds + 3) * 1000,
      maxBuffer: 2 * 1024 * 1024,
    });
  }
}
