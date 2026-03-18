import { deltaE2000 } from '../cms/kernel/colorScience.js';
import type { LABColor } from '../types/stccEngine.js';
import type { VerificationResult } from '../types/fsmaHardware.js';
import { DEFAULT_DELTA_E_THRESHOLD } from '../types/stccEngine.js';

export class QualityVerificationService {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  verifyScanAgainstTarget(
    scanPatches: LABColor[],
    targetPatches: LABColor[],
    threshold: number = DEFAULT_DELTA_E_THRESHOLD,
  ): VerificationResult {
    if (scanPatches.length === 0 || targetPatches.length === 0) {
      return {
        passed: false,
        avgDeltaE: 0,
        maxDeltaE: 0,
        patchResults: [],
      };
    }

    const count = Math.min(scanPatches.length, targetPatches.length);
    const patchResults: VerificationResult['patchResults'] = [];
    let sumDe = 0;
    let maxDe = 0;

    for (let i = 0; i < count; i++) {
      const de = deltaE2000(targetPatches[i], scanPatches[i]);
      patchResults.push({
        targetLab: targetPatches[i],
        measuredLab: scanPatches[i],
        deltaE: de,
      });
      sumDe += de;
      if (de > maxDe) maxDe = de;
    }

    const avgDe = sumDe / count;

    this.logger.info?.({
      avg_delta_e: avgDe,
      max_delta_e: maxDe,
      passed: avgDe <= threshold,
      patch_count: count,
    }, 'Quality verification completed');

    return {
      passed: avgDe <= threshold,
      avgDeltaE: avgDe,
      maxDeltaE: maxDe,
      patchResults,
    };
  }

  generateVerificationReport(
    sublimationJobId: string,
    avgDeltaE: number,
    passed: boolean,
    sensorData?: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      sublimation_job_id: sublimationJobId,
      avg_delta_e: avgDeltaE,
      passed,
      verified_at: new Date().toISOString(),
      sensor_data: sensorData || null,
    };
  }

  computeDefectRate(
    expectedBuffer: Buffer,
    actualBuffer: Buffer,
    width: number,
    height: number,
    threshold: number = 10, // max allowed per-pixel RGB distance (0-255 scale)
  ): { defectRate: number; defectPixelCount: number; totalPixels: number; passed: boolean } {
    const totalPixels = width * height;
    let defectPixelCount = 0;

    for (let i = 0; i < totalPixels; i++) {
      const offset = i * 3;
      const dr = expectedBuffer[offset] - actualBuffer[offset];
      const dg = expectedBuffer[offset + 1] - actualBuffer[offset + 1];
      const db = expectedBuffer[offset + 2] - actualBuffer[offset + 2];
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist > threshold) defectPixelCount++;
    }

    const defectRate = totalPixels > 0 ? defectPixelCount / totalPixels : 0;
    return {
      defectRate,
      defectPixelCount,
      totalPixels,
      passed: defectRate <= 0.02, // 2% max defect rate
    };
  }
}
