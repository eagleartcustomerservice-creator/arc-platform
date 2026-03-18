import type { SubstrateProfile, AIPOParameters, HalftoneProfileData, DiffusionProfileData } from '../types/substrateProfile.js';
import type { SublimationMaterial, SublimationPressProfile } from '../types/sublimationEngine.js';
import type { InkDensityProfile } from '../types/stccEngine.js';

export class SubstrateProfileResolver {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  resolveFullProfile(materialId: string, deviceProfileId?: string): SubstrateProfile | null {
    const material = this.db.prepare(
      `SELECT * FROM efos_sublimation_materials WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as SublimationMaterial | undefined;
    if (!material) return null;

    const pressProfile = this.db.prepare(
      `SELECT * FROM efos_sublimation_press_profiles WHERE material_id = ? AND status = 'active' ORDER BY thermal_profile_version DESC LIMIT 1`,
    ).get(materialId) as SublimationPressProfile | undefined;
    if (!pressProfile) return null;

    // Ink density: try device-specific, then material-wide
    let inkDensityProfile: InkDensityProfile | undefined;
    if (deviceProfileId) {
      inkDensityProfile = this.db.prepare(
        `SELECT * FROM efos_ink_density_profiles WHERE material_id = ? AND device_profile_id = ? AND status = 'active'`,
      ).get(materialId, deviceProfileId) as InkDensityProfile | undefined;
    }
    if (!inkDensityProfile) {
      inkDensityProfile = this.db.prepare(
        `SELECT * FROM efos_ink_density_profiles WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'`,
      ).get(materialId) as InkDensityProfile | undefined;
    }
    if (!inkDensityProfile) return null;

    // AIPO params: try device-specific, then material-wide
    let aipoParams: AIPOParameters | undefined;
    if (deviceProfileId) {
      aipoParams = this.db.prepare(
        `SELECT * FROM efos_aipo_parameters WHERE material_id = ? AND device_profile_id = ? AND status = 'active'`,
      ).get(materialId, deviceProfileId) as AIPOParameters | undefined;
    }
    if (!aipoParams) {
      aipoParams = this.db.prepare(
        `SELECT * FROM efos_aipo_parameters WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'`,
      ).get(materialId) as AIPOParameters | undefined;
    }
    if (!aipoParams) return null;

    // Build halftone + diffusion profiles from AIPO params
    const halftoneProfile: HalftoneProfileData = {
      shadowBias: aipoParams.shadow_bias,
      midtoneBias: aipoParams.midtone_bias,
      highlightBias: aipoParams.highlight_bias,
      dotExpansionFactor: 1.3, // default ChromaLuxe
    };

    const diffusionProfile: DiffusionProfileData = {
      baseDotRadius: 1.0,
      thermalExpansion: 1.35,
      substrateAbsorption: 0.82,
      diffusionRate: aipoParams.diffusion_strength,
      absorptionGamma: 1.35,
    };

    return { material, pressProfile, inkDensityProfile, aipoParams, halftoneProfile, diffusionProfile };
  }

  isSubstrateKnown(materialId: string): boolean {
    return this.resolveFullProfile(materialId) !== null;
  }
}
