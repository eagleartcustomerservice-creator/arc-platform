import { createHash, randomBytes } from 'crypto';
import type {
  ITransferPrinter,
  IHeatPressController,
  IVerificationScanner,
  TransferPrintConfig,
  TransferPrintResult,
  PressResult,
  PressSensorData,
  ScanResult,
} from '../types/fsmaHardware.js';
import type { LABColor } from '../types/stccEngine.js';

/* ── Stub Transfer Printer ──────────────────────────────────────────────── */

export class StubTransferPrinter implements ITransferPrinter {
  async printRaster(
    _jobId: string,
    _rasterPath: string,
    config: TransferPrintConfig,
  ): Promise<TransferPrintResult> {
    return {
      success: true,
      rasterSha256: config.rasterSha256 || createHash('sha256').update(randomBytes(32)).digest('hex'),
      inkUsageMl: 5.0,
      durationMs: 30000,
    };
  }
}

/* ── Stub Heat Press Controller ─────────────────────────────────────────── */

export class StubHeatPressController implements IHeatPressController {
  async executePressProfile(
    _jobId: string,
    tempF: number,
    timeSeconds: number,
    pressure: string,
  ): Promise<PressResult> {
    return {
      success: true,
      actualTempF: tempF,
      actualTimeSeconds: timeSeconds,
      actualPressure: pressure,
    };
  }

  async readSensors(): Promise<PressSensorData> {
    return {
      tempF: 400,
      pressurePsi: 40,
      ambientTempF: 72,
      ambientHumidity: 45,
    };
  }
}

/* ── Stub Verification Scanner ──────────────────────────────────────────── */

export class StubVerificationScanner implements IVerificationScanner {
  private maxDrift: number;
  private targetPatches: LABColor[];

  constructor(targetPatches: LABColor[] = [], maxDrift: number = 0.5) {
    this.targetPatches = targetPatches;
    this.maxDrift = maxDrift;
  }

  setTargetPatches(patches: LABColor[]): void {
    this.targetPatches = patches;
  }

  async scanPrint(_jobId: string): Promise<ScanResult> {
    const patches = this.targetPatches.map(p => ({
      L: p.L + (Math.random() - 0.5) * this.maxDrift * 2,
      a: p.a + (Math.random() - 0.5) * this.maxDrift * 2,
      b: p.b + (Math.random() - 0.5) * this.maxDrift * 2,
    }));

    return {
      success: true,
      patches,
      avgLuminance: patches.reduce((s, p) => s + p.L, 0) / (patches.length || 1),
      captureTimestamp: new Date().toISOString(),
    };
  }
}
