/* ── EFOS FSMA — Hardware Abstraction Layer Types ────────────────────────── */

import type { LABColor } from './stccEngine.js';

// ── Transfer Printer Interface ─────────────────────────────────────────

export interface TransferPrintConfig {
  rasterSha256: string;
  printerModel: string;
  transferPaper: string;
  inkLimitPct: number;
}

export interface TransferPrintResult {
  success: boolean;
  rasterSha256: string;
  inkUsageMl: number;
  durationMs: number;
}

export interface ITransferPrinter {
  printRaster(jobId: string, rasterPath: string, config: TransferPrintConfig): Promise<TransferPrintResult>;
}

// ── Heat Press Controller Interface ────────────────────────────────────

export interface PressResult {
  success: boolean;
  actualTempF: number;
  actualTimeSeconds: number;
  actualPressure: string;
}

export interface PressSensorData {
  tempF: number;
  pressurePsi: number;
  ambientTempF: number;
  ambientHumidity: number;
}

export interface IHeatPressController {
  executePressProfile(jobId: string, tempF: number, timeSeconds: number, pressure: string): Promise<PressResult>;
  readSensors(): Promise<PressSensorData>;
}

// ── Verification Scanner Interface ─────────────────────────────────────

export interface ScanResult {
  success: boolean;
  patches: LABColor[];
  avgLuminance: number;
  captureTimestamp: string;
}

export interface IVerificationScanner {
  scanPrint(jobId: string): Promise<ScanResult>;
}

// ── Verification Report ────────────────────────────────────────────────

export interface VerificationResult {
  passed: boolean;
  avgDeltaE: number;
  maxDeltaE: number;
  patchResults: Array<{ targetLab: LABColor; measuredLab: LABColor; deltaE: number }>;
}

export interface ManufacturingReport {
  sublimationJobId: string;
  events: ManufacturingEvent[];
  sensorReadings: SensorReading[];
  deltaEMeasured: number | null;
  retryCount: number;
  totalDurationMs: number;
}

// ── DB Row Types ───────────────────────────────────────────────────────

export type ManufacturingEventStage =
  | 'transfer_printing' | 'heat_press' | 'cooling' | 'inspection'
  | 'authentication' | 'completed' | 'failed' | 'reprint_scheduled';

export type ManufacturingEventStatus = 'started' | 'completed' | 'failed' | 'skipped';

export type SensorReadingType = 'pre_press' | 'during_press' | 'post_press' | 'post_cooling';

export interface ManufacturingEvent {
  event_id: string;
  sublimation_job_id: string;
  stage: ManufacturingEventStage;
  status: ManufacturingEventStatus;
  duration_ms: number | null;
  metadata_json: string | null;
  created_at: string;
}

export interface SensorReading {
  reading_id: string;
  sublimation_job_id: string;
  device_profile_id: string;
  press_temp_f: number | null;
  press_pressure_psi: number | null;
  ambient_temp_f: number | null;
  ambient_humidity: number | null;
  reading_type: SensorReadingType;
  created_at: string;
}
