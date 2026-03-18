/**
 * Job Ticket Service
 *
 * Creates, validates, and retrieves provider_job_tickets.
 * A job ticket is the structured instruction set that tells the print operator
 * exactly what to produce: media, dimensions, borders, finish, packing,
 * color management instructions, and shipping destination.
 *
 * Job tickets are the bridge between ARC-core's order system and the
 * provider's production floor.
 */

import { randomUUID } from 'crypto';
import { FacilityCapabilitiesService } from './facilityCapabilities.js';
import { EventEmitter, EventTypes } from './eventEmitter.js';

// ============================================================
// TYPES
// ============================================================

export interface PrintInstructions {
  icc_profile?: string; // e.g., 'AdobeRGB1998.icc'
  rendering_intent?: string; // 'perceptual' | 'relative_colorimetric' | 'saturation' | 'absolute_colorimetric'
  color_space?: string; // 'Adobe RGB' | 'sRGB' | 'ProPhoto RGB'
  target_dpi?: number; // e.g., 300, 360, 720
  black_point_compensation?: boolean;
  proof_required?: boolean;
  special_notes?: string;
}

export interface ShipTo {
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone?: string;
}

export interface JobTicketCreateRequest {
  order_id: string;
  partner_id: string;
  media_sku_id?: string;
  printer_id?: string;
  finish_id?: string;
  packing_id?: string;
  width_inches: number;
  height_inches: number;
  border_inches?: number;
  instructions?: PrintInstructions;
  ship_to?: ShipTo;
  quote_id?: string;
  quote_snapshot?: any;
  service_level?: string;
}

export interface JobTicket {
  ticket_id: string;
  order_id: string;
  partner_id: string;
  media_sku_id: string | null;
  printer_id: string | null;
  finish_id: string | null;
  packing_id: string | null;
  width_inches: number;
  height_inches: number;
  border_inches: number;
  instructions: PrintInstructions | null;
  ship_to: ShipTo | null;
  quote_id: string | null;
  quote_snapshot: any | null;
  service_level: string;
  status: string;
  asset_access_token: string | null;
  asset_fetched_at: string | null;
  proof_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobTicketValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// ============================================================
// SERVICE
// ============================================================

export class JobTicketService {
  private db: any;
  private logger: any;
  private facilityService: FacilityCapabilitiesService;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.facilityService = new FacilityCapabilitiesService(db, logger);
  }

  /**
   * Validate a job ticket request against facility capabilities.
   */
  validate(request: JobTicketCreateRequest): JobTicketValidation {
    const errors: string[] = [];
    const warnings: string[] = [];

    // 1. Partner must exist
    const capabilities = this.facilityService.getCapabilities(request.partner_id);
    if (!capabilities) {
      errors.push(`Partner '${request.partner_id}' not found`);
      return { valid: false, errors, warnings };
    }

    // 2. Dimensions must be positive
    if (request.width_inches <= 0 || request.height_inches <= 0) {
      errors.push('Dimensions must be positive numbers');
    }

    // 3. Dimensions must fit within printer capabilities
    if (request.width_inches > 0 && request.height_inches > 0) {
      const dimCheck = this.facilityService.validateDimensions(
        request.partner_id,
        request.width_inches,
        request.height_inches,
      );
      if (!dimCheck.valid) {
        errors.push(dimCheck.reason!);
      }
    }

    // 4. Media SKU must be valid if provided
    if (request.media_sku_id) {
      const mediaCheck = this.facilityService.validateMediaForPrinter(
        request.partner_id,
        request.media_sku_id,
        request.printer_id,
      );
      if (!mediaCheck.valid) {
        errors.push(mediaCheck.reason!);
      }
    }

    // 5. Service level must be available if provided
    if (request.service_level) {
      const slCheck = this.facilityService.validateServiceLevel(request.partner_id, request.service_level);
      if (!slCheck.valid) {
        warnings.push(slCheck.reason!);
      }
    }

    // 6. Border must be non-negative
    if (request.border_inches !== undefined && request.border_inches < 0) {
      errors.push('Border inches cannot be negative');
    }

    // 7. Verify order exists
    const order: any = this.db
      .prepare(`SELECT order_id, status FROM print_orders WHERE order_id = ?`)
      .get(request.order_id);
    if (!order) {
      errors.push(`Order '${request.order_id}' not found`);
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Create a new job ticket.
   * Validates the request first — throws on validation errors.
   */
  create(request: JobTicketCreateRequest): JobTicket {
    // Validate
    const validation = this.validate(request);
    if (!validation.valid) {
      throw new Error(`Job ticket validation failed: ${validation.errors.join('; ')}`);
    }

    const ticketId = `JT-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      INSERT INTO provider_job_tickets (
        ticket_id, order_id, partner_id,
        media_sku_id, printer_id, finish_id, packing_id,
        width_inches, height_inches, border_inches,
        instructions_json, ship_to_json,
        quote_id, quote_snapshot_json,
        service_level, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created', ?, ?)
    `,
      )
      .run(
        ticketId,
        request.order_id,
        request.partner_id,
        request.media_sku_id || null,
        request.printer_id || null,
        request.finish_id || null,
        request.packing_id || null,
        request.width_inches,
        request.height_inches,
        request.border_inches ?? 0,
        request.instructions ? JSON.stringify(request.instructions) : null,
        request.ship_to ? JSON.stringify(request.ship_to) : null,
        request.quote_id || null,
        request.quote_snapshot ? JSON.stringify(request.quote_snapshot) : null,
        request.service_level || 'standard',
        now,
        now,
      );

    this.logger.info(
      {
        ticket_id: ticketId,
        order_id: request.order_id,
        partner_id: request.partner_id,
      },
      'Job ticket created',
    );

    // Emit domain event (non-fatal)
    try {
      const emitter = new EventEmitter(this.db, this.logger);
      emitter
        .emit(
          EventTypes.PARTNER_JOB_TICKET_CREATED,
          'job_ticket',
          ticketId,
          {
            order_id: request.order_id,
            partner_id: request.partner_id,
            width_inches: request.width_inches,
            height_inches: request.height_inches,
            media_sku_id: request.media_sku_id,
            service_level: request.service_level || 'standard',
            quote_id: request.quote_id,
          },
          { actorType: 'system' },
        )
        .catch(() => {});
    } catch {
      /* non-fatal */
    }

    return this.getById(ticketId)!;
  }

  /**
   * Get a job ticket by ID.
   */
  getById(ticketId: string): JobTicket | null {
    const row: any = this.db.prepare(`SELECT * FROM provider_job_tickets WHERE ticket_id = ?`).get(ticketId);

    if (!row) return null;
    return this.mapRow(row);
  }

  /**
   * Get all job tickets for an order.
   */
  getByOrderId(orderId: string): JobTicket[] {
    const rows: any[] = this.db
      .prepare(`SELECT * FROM provider_job_tickets WHERE order_id = ? ORDER BY created_at ASC`)
      .all(orderId);

    return rows.map((row) => this.mapRow(row));
  }

  /**
   * Get all job tickets for a partner.
   */
  getByPartnerId(partnerId: string, status?: string): JobTicket[] {
    let query = `SELECT * FROM provider_job_tickets WHERE partner_id = ?`;
    const params: any[] = [partnerId];

    if (status) {
      query += ` AND status = ?`;
      params.push(status);
    }

    query += ` ORDER BY created_at DESC`;

    const rows: any[] = this.db.prepare(query).all(...params);
    return rows.map((row) => this.mapRow(row));
  }

  /**
   * Update job ticket status.
   */
  updateStatus(ticketId: string, status: string): void {
    const validStatuses = ['created', 'validated', 'queued', 'in_production', 'completed', 'cancelled', 'failed'];
    if (!validStatuses.includes(status)) {
      throw new Error(`Invalid ticket status: '${status}'. Valid: ${validStatuses.join(', ')}`);
    }

    const now = new Date().toISOString();
    const result = this.db
      .prepare(`UPDATE provider_job_tickets SET status = ?, updated_at = ? WHERE ticket_id = ?`)
      .run(status, now, ticketId);

    if (result.changes === 0) {
      throw new Error(`Job ticket '${ticketId}' not found`);
    }
  }

  /**
   * Set the asset access token on a ticket.
   */
  setAssetToken(ticketId: string, token: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE provider_job_tickets SET asset_access_token = ?, updated_at = ? WHERE ticket_id = ?`)
      .run(token, now, ticketId);
  }

  /**
   * Record that the asset was fetched and set the proof hash.
   */
  setProofHash(ticketId: string, proofHash: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE provider_job_tickets SET proof_hash = ?, asset_fetched_at = ?, updated_at = ? WHERE ticket_id = ?`,
      )
      .run(proofHash, now, now, ticketId);
  }

  /**
   * Map a database row to a JobTicket object.
   */
  private mapRow(row: any): JobTicket {
    return {
      ticket_id: row.ticket_id,
      order_id: row.order_id,
      partner_id: row.partner_id,
      media_sku_id: row.media_sku_id,
      printer_id: row.printer_id,
      finish_id: row.finish_id,
      packing_id: row.packing_id,
      width_inches: row.width_inches,
      height_inches: row.height_inches,
      border_inches: row.border_inches,
      instructions: row.instructions_json ? JSON.parse(row.instructions_json) : null,
      ship_to: row.ship_to_json ? JSON.parse(row.ship_to_json) : null,
      quote_id: row.quote_id,
      quote_snapshot: row.quote_snapshot_json ? JSON.parse(row.quote_snapshot_json) : null,
      service_level: row.service_level,
      status: row.status,
      asset_access_token: row.asset_access_token,
      asset_fetched_at: row.asset_fetched_at,
      proof_hash: row.proof_hash,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}

export default JobTicketService;
