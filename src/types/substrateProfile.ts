/* ── EFOS Substrate Profile — Unified Bundle ─────────────────────────────── */

import type { SublimationMaterial, SublimationPressProfile } from './sublimationEngine.js';
import type { InkDensityProfile } from './stccEngine.js';

export interface AIPOParameters {
  param_id: string;
  material_id: string;
  device_profile_id: string | null;
  gamma_correction: number;
  halftone_contrast: number;
  diffusion_strength: number;
  shadow_bias: number;
  midtone_bias: number;
  highlight_bias: number;
  version: number;
  avg_delta_e: number | null;
  job_count: number;
  status: 'active' | 'deprecated';
  created_at: string;
  updated_at: string;
}

export interface HalftoneProfileData {
  shadowBias: number;
  midtoneBias: number;
  highlightBias: number;
  dotExpansionFactor: number;
}

export interface DiffusionProfileData {
  baseDotRadius: number;
  thermalExpansion: number;
  substrateAbsorption: number;
  diffusionRate: number;
  absorptionGamma: number;
}

export interface SubstrateProfile {
  material: SublimationMaterial;
  pressProfile: SublimationPressProfile;
  inkDensityProfile: InkDensityProfile;
  aipoParams: AIPOParameters;
  halftoneProfile: HalftoneProfileData;
  diffusionProfile: DiffusionProfileData;
}

export interface SpectralAnalysis {
  avgR: number;
  avgG: number;
  avgB: number;
  avgL: number;
  avgA: number;
  avgB_lab: number;
  thermalShiftR: number;
  thermalShiftG: number;
  thermalShiftB: number;
  diffusionSigma: number;
  thermalMultiplier: number;
  halftoneContrast: number;
}
