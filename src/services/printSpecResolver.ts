import { createHash } from 'crypto';
import type {
  PrintSpecV1,
  BorderPolicy,
  CropMode,
  Anchor,
  ColorPolicy,
  RenderingIntent,
} from '../types/printDerivativeEngine.js';

/* ── Constants ────────────────────────────────────────────────────────────── */

const ALLOWED_PPI = [300, 360, 600] as const;
const DEFAULT_PPI = 300;
const DEFAULT_COLOR_POLICY = 'engine_managed' as const;
const DEFAULT_INTENT: RenderingIntent = 'relative';
const DEFAULT_BORDER_POLICY: { mode: BorderPolicy; inches?: number } = { mode: 'none' };
const DEFAULT_CROP_POLICY: { mode: CropMode; anchor: Anchor } = { mode: 'fit', anchor: 'center' };

export const PRINT_RENDERER_VERSION = 'print-v1.0';

/* ── Service ──────────────────────────────────────────────────────────────── */

export class PrintSpecResolver {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Resolve an order + asset into a fully-specified PrintSpec v1.
   *
   * Falls back to global config defaults when preset/profile are not found.
   */
  resolve(params: {
    orderId: string;
    assetId: string;
    masterSha256: string;
    presetId?: string;
    printerId?: string;
    mediaId?: string;
    sizeOverride?: { w: number; h: number };
  }): PrintSpecV1 {
    // 1. Try to resolve preset from order or explicit param
    const preset = params.presetId
      ? this.getPreset(params.presetId)
      : this.getPresetForOrder(params.orderId);

    // 2. Resolve ICC profile
    const profileId = preset?.icc_profile_id || params.mediaId || 'srgb';
    const profile = this.getIccProfile(profileId);

    // 3. Resolve printer
    const printerId = params.printerId || preset?.printer_model || 'default';

    // 4. Resolve size: explicit override > order line item > fallback
    const size = params.sizeOverride || this.getSizeFromOrder(params.orderId) || { w: 16, h: 20 };

    // 5. Resolve PPI
    const configPpi = this.getConfigValue('print_default_ppi');
    const rawPpi = configPpi ? parseInt(configPpi, 10) : DEFAULT_PPI;
    const ppi = ALLOWED_PPI.includes(rawPpi as any) ? rawPpi : DEFAULT_PPI;

    // 6. Resolve color policy
    const configColorPolicy = this.getConfigValue('print_color_policy');
    const colorPolicy: ColorPolicy = (configColorPolicy === 'rip_managed')
      ? 'rip_managed'
      : DEFAULT_COLOR_POLICY;

    // 7. Resolve rendering intent from preset or default
    const renderIntent: RenderingIntent = this.mapIntent(preset?.rendering_intent) || DEFAULT_INTENT;

    // 8. Resolve black point compensation
    const bpc = preset?.black_point_comp === 1 || preset?.black_point_comp === true;

    // 9. Build output profile ref
    const outputProfileRef = colorPolicy === 'rip_managed'
      ? null
      : (profile?.icc_profile_id || profileId);

    // 10. Compute preset bundle hash
    const presetBundleHash = this.computePresetBundleHash(preset, profile);

    const spec: PrintSpecV1 = {
      spec_version: 'printspec.v1',
      asset_id: params.assetId,
      master_sha256: params.masterSha256,
      media_id: params.mediaId || preset?.paper_name || profileId,
      printer_id: printerId,
      final_size_in: size,
      ppi_target: ppi,
      border_policy: DEFAULT_BORDER_POLICY,
      crop_policy: DEFAULT_CROP_POLICY,
      color_policy: colorPolicy,
      render_intent: renderIntent,
      black_point_comp: bpc,
      output_format: 'tiff16',
      output_profile_ref: outputProfileRef,
      preset_bundle_hash: presetBundleHash,
      renderer_version: PRINT_RENDERER_VERSION,
    };

    this.logger.info?.({ order_id: params.orderId, spec_hash: this.computeSpecHash(spec) },
      'Print spec resolved');

    return spec;
  }

  /**
   * Compute a deterministic SHA-256 hash of a PrintSpec.
   * Canonical JSON: sorted keys, no whitespace.
   */
  computeSpecHash(spec: PrintSpecV1): string {
    const sortKeys = (obj: any): any => {
      if (obj === null || typeof obj !== 'object') return obj;
      if (Array.isArray(obj)) return obj.map(sortKeys);
      return Object.keys(obj).sort().reduce((acc: any, key: string) => {
        acc[key] = sortKeys(obj[key]);
        return acc;
      }, {} as Record<string, any>);
    };
    const canonical = JSON.stringify(sortKeys(spec));
    return createHash('sha256').update(canonical).digest('hex');
  }

  /**
   * Compute a hash of the resolved preset + profile bundle.
   */
  computePresetBundleHash(preset: any, profile: any): string {
    const data = JSON.stringify({
      preset_id: preset?.preset_id || null,
      paper_name: preset?.paper_name || null,
      icc_profile_id: profile?.icc_profile_id || null,
      rendering_intent: preset?.rendering_intent || null,
      black_point_comp: preset?.black_point_comp || null,
    });
    return createHash('sha256').update(data).digest('hex').slice(0, 16);
  }

  /**
   * Get a print preset by ID.
   */
  getPreset(presetId: string): any | null {
    try {
      return this.db.prepare(
        'SELECT * FROM eagle_print_presets WHERE preset_id = ?',
      ).get(presetId) || null;
    } catch {
      return null;
    }
  }

  /**
   * Resolve a preset from an order (via paper_type → preset matching).
   */
  getPresetForOrder(orderId: string): any | null {
    try {
      const order = this.db.prepare(
        'SELECT paper_type, sku FROM print_orders WHERE order_id = ?',
      ).get(orderId) as any;

      if (!order?.paper_type) return null;

      return this.db.prepare(
        'SELECT * FROM eagle_print_presets WHERE paper_name = ? LIMIT 1',
      ).get(order.paper_type) || null;
    } catch {
      return null;
    }
  }

  /**
   * Get an ICC profile by ID.
   */
  getIccProfile(profileId: string): any | null {
    try {
      return this.db.prepare(
        'SELECT * FROM eagle_icc_profiles WHERE icc_profile_id = ?',
      ).get(profileId) || null;
    } catch {
      return null;
    }
  }

  /**
   * Get print size from order line items.
   */
  private getSizeFromOrder(orderId: string): { w: number; h: number } | null {
    try {
      const item = this.db.prepare(
        `SELECT width_in, height_in FROM print_order_items
         WHERE order_id = ? LIMIT 1`,
      ).get(orderId) as any;

      if (item?.width_in && item?.height_in) {
        return { w: item.width_in, h: item.height_in };
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Read a value from derivative_global_config.
   */
  private getConfigValue(key: string): string | null {
    try {
      const row = this.db.prepare(
        'SELECT config_value FROM derivative_global_config WHERE config_key = ?',
      ).get(key) as any;
      return row?.config_value || null;
    } catch {
      return null;
    }
  }

  /**
   * Map preset rendering_intent string to RenderingIntent type.
   */
  private mapIntent(raw?: string | null): RenderingIntent | null {
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (lower === 'perceptual') return 'perceptual';
    if (lower === 'relative' || lower === 'relative_colorimetric') return 'relative';
    return null;
  }
}
