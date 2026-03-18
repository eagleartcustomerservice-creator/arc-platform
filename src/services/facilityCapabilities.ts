/**
 * Facility Capabilities Service
 *
 * Loads structured facility data (printers, media SKUs, finishes, packing, lead times)
 * for a given print partner. Powers the Provider API v1 capabilities endpoint.
 *
 * Each partner has its own facility inventory — this service provides a unified
 * view of what a partner can produce, at what quality level, and in what timeframe.
 */

export interface FacilityPrinter {
  printer_id: string;
  printer_name: string;
  printer_model: string;
  tier_id: string;
  tier_code?: string;
  max_width_inches: number;
  max_height_inches: number;
  max_resolution_dpi: number;
  color_gamut: string;
  ink_type: string;
  calibration_status: string;
  last_calibration_date: string | null;
  calibration_delta_e: number | null;
  is_active: boolean;
  daily_capacity: number;
}

export interface FacilityMediaSku {
  media_sku_id: string;
  sku_code: string;
  display_name: string;
  paper_type_id: string | null;
  media_type_id: string | null;
  weight_gsm: number;
  finish: string;
  texture: string | null;
  base_material: string;
  compatible_printer_ids: string[];
  in_stock: boolean;
  max_width_inches: number | null;
}

export interface FacilityFinish {
  finish_id: string;
  finish_code: string;
  display_name: string;
  description: string | null;
  surcharge_cents: number;
  surcharge_per_sqft_cents: number;
}

export interface FacilityPackingOption {
  packing_id: string;
  packing_code: string;
  display_name: string;
  max_width_inches: number | null;
  max_height_inches: number | null;
  surcharge_cents: number;
  protection_level: string;
}

export interface FacilityLeadTime {
  lead_time_id: string;
  service_level: string;
  min_days: number;
  max_days: number;
  surcharge_percent: number;
  flat_surcharge_cents: number;
  cutoff_time: string | null;
}

export interface FacilityCapabilities {
  partner_id: string;
  partner_name: string;
  printers: FacilityPrinter[];
  media_skus: FacilityMediaSku[];
  finishes: FacilityFinish[];
  packing_options: FacilityPackingOption[];
  lead_times: FacilityLeadTime[];
  max_print_width_inches: number;
  max_print_height_inches: number;
  supported_sizes: string[];
}

export class FacilityCapabilitiesService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Get full facility capabilities for a partner.
   */
  getCapabilities(partnerId: string): FacilityCapabilities | null {
    // Verify partner exists
    const partner: any = this.db
      .prepare(`SELECT partner_id, partner_name FROM print_partners WHERE partner_id = ?`)
      .get(partnerId);

    if (!partner) {
      return null;
    }

    const printers = this.getPrinters(partnerId);
    const mediaSkus = this.getMediaSkus(partnerId);
    const finishes = this.getFinishes(partnerId);
    const packingOptions = this.getPackingOptions(partnerId);
    const leadTimes = this.getLeadTimes(partnerId);

    // Compute max dimensions from active printers
    let maxWidth = 0;
    let maxHeight = 0;
    for (const p of printers) {
      if (p.is_active) {
        if (p.max_width_inches > maxWidth) maxWidth = p.max_width_inches;
        if (p.max_height_inches > maxHeight) maxHeight = p.max_height_inches;
      }
    }

    // Compute supported sizes from standard_print_sizes that fit within printer limits
    const supportedSizes = this.getSupportedSizes(maxWidth, maxHeight);

    return {
      partner_id: partner.partner_id,
      partner_name: partner.partner_name,
      printers,
      media_skus: mediaSkus,
      finishes,
      packing_options: packingOptions,
      lead_times: leadTimes,
      max_print_width_inches: maxWidth,
      max_print_height_inches: maxHeight,
      supported_sizes: supportedSizes,
    };
  }

  /**
   * Get active printers for a partner, joined with tier data.
   */
  getPrinters(partnerId: string): FacilityPrinter[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT fp.*, pt.tier_code
      FROM facility_printers fp
      LEFT JOIN printer_tiers pt ON fp.tier_id = pt.tier_id
      WHERE fp.partner_id = ? AND fp.is_active = 1
      ORDER BY pt.cost_multiplier ASC
    `,
      )
      .all(partnerId);

    return rows.map((row) => ({
      printer_id: row.printer_id,
      printer_name: row.printer_name,
      printer_model: row.printer_model,
      tier_id: row.tier_id,
      tier_code: row.tier_code,
      max_width_inches: row.max_width_inches,
      max_height_inches: row.max_height_inches,
      max_resolution_dpi: row.max_resolution_dpi,
      color_gamut: row.color_gamut,
      ink_type: row.ink_type,
      calibration_status: row.calibration_status,
      last_calibration_date: row.last_calibration_date,
      calibration_delta_e: row.calibration_delta_e,
      is_active: !!row.is_active,
      daily_capacity: row.daily_capacity,
    }));
  }

  /**
   * Get in-stock media SKUs for a partner.
   */
  getMediaSkus(partnerId: string): FacilityMediaSku[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM facility_media_skus
      WHERE partner_id = ? AND in_stock = 1
      ORDER BY display_name ASC
    `,
      )
      .all(partnerId);

    return rows.map((row) => ({
      media_sku_id: row.media_sku_id,
      sku_code: row.sku_code,
      display_name: row.display_name,
      paper_type_id: row.paper_type_id,
      media_type_id: row.media_type_id || null,
      weight_gsm: row.weight_gsm,
      finish: row.finish,
      texture: row.texture,
      base_material: row.base_material,
      compatible_printer_ids: this.parseJsonArray(row.compatible_printer_ids_json),
      in_stock: !!row.in_stock,
      max_width_inches: row.max_width_inches,
    }));
  }

  /**
   * Get active finishes for a partner.
   */
  getFinishes(partnerId: string): FacilityFinish[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM facility_finishes
      WHERE partner_id = ? AND is_active = 1
      ORDER BY surcharge_cents ASC
    `,
      )
      .all(partnerId);

    return rows.map((row) => ({
      finish_id: row.finish_id,
      finish_code: row.finish_code,
      display_name: row.display_name,
      description: row.description,
      surcharge_cents: row.surcharge_cents,
      surcharge_per_sqft_cents: row.surcharge_per_sqft_cents,
    }));
  }

  /**
   * Get active packing options for a partner.
   */
  getPackingOptions(partnerId: string): FacilityPackingOption[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM facility_packing_options
      WHERE partner_id = ? AND is_active = 1
      ORDER BY surcharge_cents ASC
    `,
      )
      .all(partnerId);

    return rows.map((row) => ({
      packing_id: row.packing_id,
      packing_code: row.packing_code,
      display_name: row.display_name,
      max_width_inches: row.max_width_inches,
      max_height_inches: row.max_height_inches,
      surcharge_cents: row.surcharge_cents,
      protection_level: row.protection_level,
    }));
  }

  /**
   * Get active lead times for a partner.
   */
  getLeadTimes(partnerId: string): FacilityLeadTime[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM facility_lead_times
      WHERE partner_id = ? AND is_active = 1
      ORDER BY min_days ASC
    `,
      )
      .all(partnerId);

    return rows.map((row) => ({
      lead_time_id: row.lead_time_id,
      service_level: row.service_level,
      min_days: row.min_days,
      max_days: row.max_days,
      surcharge_percent: row.surcharge_percent,
      flat_surcharge_cents: row.flat_surcharge_cents,
      cutoff_time: row.cutoff_time,
    }));
  }

  /**
   * Validate that a media SKU is available at a specific partner
   * and compatible with a given printer.
   */
  validateMediaForPrinter(
    partnerId: string,
    mediaSkuId: string,
    printerId?: string,
  ): { valid: boolean; reason?: string } {
    const sku: any = this.db
      .prepare(`SELECT * FROM facility_media_skus WHERE media_sku_id = ? AND partner_id = ?`)
      .get(mediaSkuId, partnerId);

    if (!sku) {
      return { valid: false, reason: `Media SKU '${mediaSkuId}' not found for partner '${partnerId}'` };
    }

    if (!sku.in_stock) {
      return { valid: false, reason: `Media SKU '${mediaSkuId}' is out of stock` };
    }

    if (printerId) {
      const compatiblePrinters = this.parseJsonArray(sku.compatible_printer_ids_json);
      if (compatiblePrinters.length > 0 && !compatiblePrinters.includes(printerId)) {
        return { valid: false, reason: `Media SKU '${mediaSkuId}' is not compatible with printer '${printerId}'` };
      }
    }

    return { valid: true };
  }

  /**
   * Validate that requested dimensions fit within a partner's printer capabilities.
   */
  validateDimensions(
    partnerId: string,
    widthInches: number,
    heightInches: number,
  ): { valid: boolean; reason?: string; recommended_printer_id?: string } {
    const printers = this.getPrinters(partnerId);
    const activePrinters = printers.filter((p) => p.is_active);

    if (activePrinters.length === 0) {
      return { valid: false, reason: 'No active printers available' };
    }

    // Find a printer that can handle these dimensions
    // Allow print in either orientation
    for (const printer of activePrinters) {
      const fitsNormal = widthInches <= printer.max_width_inches && heightInches <= printer.max_height_inches;
      const fitsRotated = heightInches <= printer.max_width_inches && widthInches <= printer.max_height_inches;
      if (fitsNormal || fitsRotated) {
        return { valid: true, recommended_printer_id: printer.printer_id };
      }
    }

    const maxW = Math.max(...activePrinters.map((p) => p.max_width_inches));
    const maxH = Math.max(...activePrinters.map((p) => p.max_height_inches));
    return {
      valid: false,
      reason: `Requested ${widthInches}x${heightInches}" exceeds maximum printable area of ${maxW}x${maxH}"`,
    };
  }

  /**
   * Validate that a service level is available at a partner.
   */
  validateServiceLevel(
    partnerId: string,
    serviceLevel: string,
  ): { valid: boolean; lead_time?: FacilityLeadTime; reason?: string } {
    const leadTimes = this.getLeadTimes(partnerId);
    const match = leadTimes.find((lt) => lt.service_level === serviceLevel);

    if (!match) {
      const available = leadTimes.map((lt) => lt.service_level).join(', ');
      return { valid: false, reason: `Service level '${serviceLevel}' not available. Options: ${available}` };
    }

    return { valid: true, lead_time: match };
  }

  /**
   * Get standard print sizes that fit within the given printer dimensions.
   */
  private getSupportedSizes(maxWidth: number, maxHeight: number): string[] {
    if (maxWidth === 0 || maxHeight === 0) return [];

    const sizes: any[] = this.db
      .prepare(
        `
      SELECT size_name, width_inches, height_inches
      FROM standard_print_sizes
      ORDER BY display_order ASC
    `,
      )
      .all();

    return sizes
      .filter((s) => {
        const fitsNormal = s.width_inches <= maxWidth && s.height_inches <= maxHeight;
        const fitsRotated = s.height_inches <= maxWidth && s.width_inches <= maxHeight;
        return fitsNormal || fitsRotated;
      })
      .map((s) => s.size_name);
  }

  /**
   * Helper: safely parse a JSON array string.
   */
  private parseJsonArray(json: string | null): string[] {
    if (!json) return [];
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}

export default FacilityCapabilitiesService;
