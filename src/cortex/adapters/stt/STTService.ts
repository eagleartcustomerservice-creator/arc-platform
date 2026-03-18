import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface STTResult {
  transcript: string;
  confidence: number;
  startedAt: string;
  finishedAt: string;
  simulated: boolean;
}

export interface STTFileResult {
  text: string;
  confidence?: number;
}

export type STTEngine = 'whisper_local';

export interface STTCommandConfig {
  bin: string;
  args: string[];
  timeoutMs?: number;
}

export interface STTConfig {
  engine: STTEngine;
  modelPath?: string;
  command?: STTCommandConfig;
}

export class STTService {
  constructor(
    private readonly cfg: STTConfig = { engine: 'whisper_local' },
  ) {}

  async transcribe(buffer: Buffer): Promise<STTResult> {
    const startedAt = new Date().toISOString();
    const fallbackText = process.env.CORTEX_STT_TEST_TRANSCRIPT || '';
    const byteLength = buffer.byteLength;

    const transcript = fallbackText || (byteLength > 0 ? '[audio captured]' : '');
    return {
      transcript,
      confidence: transcript ? 0.72 : 0,
      startedAt,
      finishedAt: new Date().toISOString(),
      simulated: true,
    };
  }

  async transcribeFile(filePath: string): Promise<STTFileResult> {
    const external = await this.runExternalTranscription(filePath);
    if (external) return external;

    try {
      const data = await readFile(filePath);
      const result = await this.transcribe(data);
      return {
        text: result.transcript,
        confidence: result.confidence,
      };
    } catch {
      const fallback = process.env.CORTEX_STT_TEST_TRANSCRIPT || '';
      return {
        text: fallback,
        confidence: fallback ? 0.5 : 0,
      };
    }
  }

  private async runExternalTranscription(filePath: string): Promise<STTFileResult | null> {
    const command = this.resolveCommand(filePath);
    if (!command) return null;

    try {
      const { stdout } = await execFileAsync(command.bin, command.args, {
        timeout: command.timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      });
      const raw = (stdout ?? '').trim();
      if (!raw) {
        return {
          text: '',
          confidence: 0,
        };
      }

      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const textCandidate =
          typeof parsed.text === 'string' ? parsed.text : typeof parsed.transcript === 'string' ? parsed.transcript : '';
        const confidenceCandidate = typeof parsed.confidence === 'number' ? parsed.confidence : undefined;
        return {
          text: textCandidate.trim(),
          confidence: confidenceCandidate,
        };
      } catch {
        return {
          text: raw,
          confidence: undefined,
        };
      }
    } catch {
      return null;
    }
  }

  private resolveCommand(filePath: string): STTCommandConfig | null {
    const configured = this.cfg.command;
    if (configured && configured.bin.trim().length > 0) {
      return {
        bin: configured.bin,
        args: configured.args.map((arg) => this.interpolateArg(arg, filePath)),
        timeoutMs: configured.timeoutMs ?? 120_000,
      };
    }

    const envBin = (process.env.CORTEX_STT_BIN ?? '').trim();
    if (!envBin) return null;
    const args = this.parseEnvArgs(process.env.CORTEX_STT_ARGS ?? '{file}');
    return {
      bin: envBin,
      args: args.map((arg) => this.interpolateArg(arg, filePath)),
      timeoutMs: Number(process.env.CORTEX_STT_TIMEOUT_MS ?? 120_000),
    };
  }

  private parseEnvArgs(raw: string): string[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((value) => String(value));
      }
    } catch {
      // fallback to space-delimited parsing below
    }
    return trimmed.split(/\s+/g).filter(Boolean);
  }

  private interpolateArg(arg: string, filePath: string): string {
    return arg
      .replaceAll('{file}', filePath)
      .replaceAll('{model}', this.cfg.modelPath ?? process.env.CORTEX_STT_MODEL_PATH ?? '');
  }
}
