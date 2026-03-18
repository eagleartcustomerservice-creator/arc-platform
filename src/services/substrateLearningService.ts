import { randomUUID } from 'crypto';
import { rgbToLab } from '../cms/kernel/colorScience.js';
import type { SpectralAnalysis } from '../types/substrateProfile.js';

export class SubstrateLearningService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  learnFromSample(
    substrateName: string,
    sampleBuffer: Buffer,
    width: number,
    height: number,
  ): string {
    // 1. Analyze spectral response
    const spectral = this.analyzeSpectralResponse(sampleBuffer, width, height);

    // 2. Create material record
    const materialId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sublimation_materials (
        material_id, material_name, material_mode, transfer_paper, final_substrate,
        substrate_surface, dot_gain_factor, thermal_absorption, release_rate,
        status, description, created_by, created_at, updated_at
      ) VALUES (?, ?, 'transfer_print', 'TexPrintXP', ?, NULL, 1.0, 'medium', 1.0,
        'active', ?, 'auto-learn', ?, ?)
    `).run(
      materialId, substrateName, substrateName,
      `Auto-learned substrate profile from sample scan`,
      now, now,
    );

    // 3. Generate all profiles
    this.generatePressProfile(materialId, spectral);
    this.generateInkDensityProfile(materialId, spectral);
    this.generateAIPOParams(materialId, spectral);

    this.logger.info?.({
      material_id: materialId,
      substrate: substrateName,
      spectral,
    }, 'Substrate learned from sample');

    return materialId;
  }

  analyzeSpectralResponse(buffer: Buffer, width: number, height: number): SpectralAnalysis {
    const pixels = width * height;
    let sumR = 0, sumG = 0, sumB = 0;

    for (let i = 0; i < pixels; i++) {
      const offset = i * 3;
      sumR += buffer[offset] / 255;
      sumG += buffer[offset + 1] / 255;
      sumB += buffer[offset + 2] / 255;
    }

    const avgR = sumR / pixels;
    const avgG = sumG / pixels;
    const avgB = sumB / pixels;

    const lab = rgbToLab(avgR, avgG, avgB);

    // Derive thermal shifts from deviation from neutral (L*=50, a*=0, b*=0)
    const thermalShiftR = -(lab.a * 0.1);
    const thermalShiftG = -(lab.b * 0.1);
    const thermalShiftB = -((lab.L - 50) * 0.05);

    // Derive diffusion from luminance (brighter = tighter diffusion)
    const diffusionSigma = 0.02 + (1 - avgR) * 0.01;

    // Derive thermal multiplier from green deviation
    const thermalMultiplier = 1.0 + (0.5 - avgG) * 0.05;

    // Derive halftone contrast from blue deviation
    const halftoneContrast = 1.0 + (0.5 - avgB) * 0.05;

    return {
      avgR, avgG, avgB,
      avgL: lab.L, avgA: lab.a, avgB_lab: lab.b,
      thermalShiftR, thermalShiftG, thermalShiftB,
      diffusionSigma, thermalMultiplier, halftoneContrast,
    };
  }

  generatePressProfile(materialId: string, spectral: SpectralAnalysis): void {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sublimation_press_profiles (
        press_profile_id, profile_name, material_id,
        press_temp_f, press_time_seconds, press_pressure, cooling_time_seconds,
        thermal_shift_r, thermal_shift_g, thermal_shift_b,
        gamma_correction, saturation_boost, thermal_profile_version,
        status, description, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, 400, 70, 'medium', 120, ?, ?, ?, ?, 0, 1,
        'active', 'Auto-learned press profile', 'auto-learn', ?, ?)
    `).run(
      id, `${materialId} — Auto-learned`, materialId,
      spectral.thermalShiftR, spectral.thermalShiftG, spectral.thermalShiftB,
      spectral.thermalMultiplier,
      now, now,
    );
  }

  generateInkDensityProfile(materialId: string, spectral: SpectralAnalysis): void {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Brighter substrates need lower ink limits
    const luminanceFactor = spectral.avgL / 100;
    const cyanLimit = 0.92 - luminanceFactor * 0.04;
    const magentaLimit = 0.94 - luminanceFactor * 0.04;
    const yellowLimit = 0.90 - luminanceFactor * 0.04;
    const blackLimit = 0.88 - luminanceFactor * 0.04;
    const totalInk = 2.60 - luminanceFactor * 0.2;

    this.db.prepare(`
      INSERT INTO efos_ink_density_profiles (
        ink_profile_id, material_id, device_profile_id,
        cyan_limit, magenta_limit, yellow_limit, black_limit,
        total_ink_limit, shadow_threshold, shadow_compression,
        status, description, created_by, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 0.70, 0.85,
        'active', 'Auto-learned ink density profile', 'auto-learn', ?, ?)
    `).run(id, materialId, cyanLimit, magentaLimit, yellowLimit, blackLimit, totalInk, now, now);
  }

  generateAIPOParams(materialId: string, spectral: SpectralAnalysis): void {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_aipo_parameters (
        param_id, material_id, device_profile_id,
        gamma_correction, halftone_contrast, diffusion_strength,
        shadow_bias, midtone_bias, highlight_bias,
        version, status, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, 0.95, 1.02, 1.08, 1,
        'active', ?, ?)
    `).run(
      id, materialId,
      2.2 * spectral.thermalMultiplier,
      spectral.halftoneContrast,
      spectral.diffusionSigma,
      now, now,
    );
  }
}
