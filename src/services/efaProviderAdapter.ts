/**
 * EFA Provider Adapter
 *
 * Implements PrintNetworkAdapter to make Eagle Fine Arts a proper print provider.
 * Includes AssetAccessSigner for secure, time-limited, scoped file access tokens.
 *
 * Security model:
 * - Provider never receives the master file by default
 * - Provider gets a time-limited, scoped, download-counted HMAC token
 * - Token grants access to print-ready derivative only
 * - Scoped to: order_id + master_id + partner_id + scope + max_downloads + expiry
 */

import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { FacilityCapabilitiesService, type FacilityCapabilities } from './facilityCapabilities.js';
import { JobTicketService, type JobTicketCreateRequest, type JobTicket } from './jobTicket.js';

// Stub types after commerce removal
interface PrintNetworkOrderData {
  orderId: string;
  printSize: string;
  paperType: string;
  quantity: number;
  fulfillmentNode?: string;
}
interface PrintNetworkResult {
  success: boolean;
  error?: string;
  externalOrderId?: string;
  estimatedCompletionDate?: string;
}
interface PrintNetworkAdapter {
  name: string;
  submitOrder(orderData: PrintNetworkOrderData): Promise<PrintNetworkResult>;
  getOrderStatus(externalOrderId: string): Promise<{ status: string; trackingUrl?: string }>;
  getCapabilities(): Promise<{ sizes: string[]; papers: string[]; regions: string[] }>;
}
type RichProviderQuote = any;
type RichQuoteRequest = any;

// ============================================================
// ASSET ACCESS SIGNER — Secure handshake for print file access
// ============================================================

export interface AssetAccessPayload {
  order_id: string;
  master_id: string;
  partner_id: string;
  scope: 'print_file' | 'proof_file';
  max_downloads: number;
  exp: number; // unix seconds
  iat: number; // issued at unix seconds
}

export class AssetAccessSigner {
  private readonly secret: string;

  constructor(secret: string) {
    if (!secret || secret.length < 16) {
      throw new Error('AssetAccessSigner requires a secret of at least 16 characters');
    }
    this.secret = secret;
  }

  static fromEnv(): AssetAccessSigner {
    const secret = process.env.PROVIDER_ASSET_SECRET || process.env.JWT_SECRET || '';
    if (!secret) {
      throw new Error('PROVIDER_ASSET_SECRET or JWT_SECRET environment variable is required');
    }
    return new AssetAccessSigner(secret);
  }

  /**
   * Issue a scoped, time-limited access token for a print file.
   * Format: base64url(JSON payload) + "." + HMAC-SHA256 hex signature
   */
  issueToken(params: {
    orderId: string;
    masterId: string;
    partnerId: string;
    scope?: 'print_file' | 'proof_file';
    maxDownloads?: number;
    expiresInSeconds?: number;
  }): { token: string; expiresAt: string } {
    const now = Math.floor(Date.now() / 1000);
    const ttl = params.expiresInSeconds ?? 4 * 60 * 60; // default 4 hours

    const payload: AssetAccessPayload = {
      order_id: params.orderId,
      master_id: params.masterId,
      partner_id: params.partnerId,
      scope: params.scope || 'print_file',
      max_downloads: params.maxDownloads ?? 3,
      exp: now + ttl,
      iat: now,
    };

    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', this.secret).update(payloadB64).digest('hex');
    const token = `${payloadB64}.${signature}`;

    const expiresAt = new Date((now + ttl) * 1000).toISOString();
    return { token, expiresAt };
  }

  /**
   * Verify and decode an access token.
   * Returns the payload if valid and not expired, null otherwise.
   */
  verifyToken(token: string, nowMs?: number): AssetAccessPayload | null {
    if (!token || !token.includes('.')) return null;

    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, providedSig] = parts;

    // Verify HMAC signature
    const expectedSig = createHmac('sha256', this.secret).update(payloadB64).digest('hex');
    const sigBuffer = Buffer.from(providedSig, 'utf8');
    const expBuffer = Buffer.from(expectedSig, 'utf8');

    if (sigBuffer.length !== expBuffer.length || !timingSafeEqual(sigBuffer, expBuffer)) {
      return null;
    }

    // Decode payload
    let payload: AssetAccessPayload;
    try {
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      return null;
    }

    // Check expiry
    const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);
    if (payload.exp <= nowSec) {
      return null;
    }

    return payload;
  }
}

// ============================================================
// PROVIDER QUOTE
// ============================================================

export interface ProviderQuote {
  quote_id: string;
  partner_id: string;
  order_id: string;
  print_size: string;
  paper_type: string;
  quantity: number;
  cost_usd: number;
  estimated_days: number;
  valid_until: string;
  capabilities_match: boolean;
}

// ============================================================
// EFA PROVIDER ADAPTER
// ============================================================

export class EFAProviderAdapter implements PrintNetworkAdapter {
  name = 'efa_master';
  private db: any;
  private logger: any;
  private facilityService: FacilityCapabilitiesService;
  private jobTicketService: JobTicketService;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.facilityService = new FacilityCapabilitiesService(db, logger);
    this.jobTicketService = new JobTicketService(db, logger);
  }

  /**
   * Submit an order to the EFA Master Lab for fulfillment.
   */
  async submitOrder(orderData: PrintNetworkOrderData): Promise<PrintNetworkResult> {
    try {
      // 1. Verify EFA master lab is active and accepting
      const partner: any = this.db
        .prepare(`SELECT * FROM print_partners WHERE partner_id = 'partner_efa_master'`)
        .get();

      if (!partner) {
        return { success: false, error: 'EFA Master Lab partner record not found' };
      }

      if (!partner.is_active || !partner.is_accepting_orders) {
        return { success: false, error: 'EFA Master Lab is not currently accepting orders' };
      }

      if (partner.maintenance_mode) {
        return { success: false, error: 'EFA Master Lab is in maintenance mode' };
      }

      // 2. Check capability match
      let capabilities: any = {};
      try {
        capabilities = JSON.parse(partner.capabilities_json || '{}');
      } catch {
        /* ignore parse errors */
      }

      const sizes: string[] = capabilities.sizes || [];
      const papers: string[] = capabilities.papers || [];

      if (sizes.length > 0 && !sizes.includes(orderData.printSize)) {
        return { success: false, error: `EFA Master Lab does not support size: ${orderData.printSize}` };
      }

      if (papers.length > 0 && !papers.includes(orderData.paperType)) {
        return { success: false, error: `EFA Master Lab does not support paper: ${orderData.paperType}` };
      }

      // 3. Generate external order ID
      const timestamp = Date.now().toString(36);
      const externalOrderId = `EFA-${orderData.orderId.slice(0, 8)}-${timestamp}`;

      // 4. Calculate estimated completion
      const baseDays = 5;
      const volumeDelay = Math.ceil(orderData.quantity / 25);
      const totalDays = baseDays + volumeDelay;
      const estimatedCompletion = new Date(Date.now() + totalDays * 24 * 60 * 60 * 1000).toISOString();

      // 5. Update print_orders with partner assignment
      const now = new Date().toISOString();
      this.db
        .prepare(
          `
        UPDATE print_orders
        SET partner_id = 'partner_efa_master',
            partner_order_id = ?,
            partner_status = 'accepted',
            fulfillment_node = 'efa_master',
            updated_at = ?
        WHERE order_id = ?
      `,
        )
        .run(externalOrderId, now, orderData.orderId);

      this.logger.info(
        {
          order_id: orderData.orderId,
          external_order_id: externalOrderId,
          estimated_days: totalDays,
        },
        'EFA Provider: order submitted',
      );

      return {
        success: true,
        externalOrderId,
        estimatedCompletionDate: estimatedCompletion,
      };
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'EFA Provider: submitOrder failed');
      return { success: false, error: err.message };
    }
  }

  /**
   * Get order status by external order ID.
   */
  async getOrderStatus(externalOrderId: string): Promise<{ status: string; trackingUrl?: string }> {
    const order: any = this.db
      .prepare(
        `SELECT status, partner_status, partner_tracking_number
       FROM print_orders
       WHERE partner_order_id = ?`,
      )
      .get(externalOrderId);

    if (!order) {
      return { status: 'unknown' };
    }

    return {
      status: order.partner_status || order.status,
      trackingUrl: order.partner_tracking_number
        ? `https://track.efa-arc.com/${order.partner_tracking_number}`
        : undefined,
    };
  }

  /**
   * Get EFA Master Lab capabilities from the database.
   */
  async getCapabilities(): Promise<{ sizes: string[]; papers: string[]; regions: string[] }> {
    const partner: any = this.db
      .prepare(`SELECT capabilities_json, country FROM print_partners WHERE partner_id = 'partner_efa_master'`)
      .get();

    if (!partner) {
      return { sizes: [], papers: [], regions: [] };
    }

    let capabilities: any = {};
    try {
      capabilities = JSON.parse(partner.capabilities_json || '{}');
    } catch {
      /* ignore */
    }

    return {
      sizes: capabilities.sizes || [],
      papers: capabilities.papers || [],
      regions: [partner.country || 'US'],
    };
  }

  /**
   * Generate a non-binding quote for a print order.
   */
  async generateQuote(params: {
    orderId: string;
    printSize: string;
    paperType: string;
    quantity: number;
    rush?: boolean;
  }): Promise<ProviderQuote> {
    // Print pricing removed — use null cost
    const cost = { total: 0, margin: 0 };

    // Estimate lead time
    const baseDays = params.rush ? 3 : 5;
    const volumeDelay = Math.ceil(params.quantity / 25);
    const estimatedDays = baseDays + volumeDelay;

    // Check capability match
    const caps = await this.getCapabilities();
    const sizeMatch = caps.sizes.length === 0 || caps.sizes.includes(params.printSize);
    const paperMatch = caps.papers.length === 0 || caps.papers.includes(params.paperType);

    // Quote valid for 24 hours
    const validUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const quote: ProviderQuote = {
      quote_id: `QT-${randomUUID().slice(0, 8)}`,
      partner_id: 'partner_efa_master',
      order_id: params.orderId,
      print_size: params.printSize,
      paper_type: params.paperType,
      quantity: params.quantity,
      cost_usd: cost.total,
      estimated_days: estimatedDays,
      valid_until: validUntil,
      capabilities_match: sizeMatch && paperMatch,
    };

    // Persist basic quote to provider_quotes (non-fatal)
    try {
      this.db
        .prepare(
          `
        INSERT OR IGNORE INTO provider_quotes (
          quote_id, partner_id, order_id, quote_type,
          total_cents, valid_until, snapshot_json, created_at
        ) VALUES (?, ?, ?, 'basic', ?, ?, ?, ?)
      `,
        )
        .run(
          quote.quote_id,
          quote.partner_id,
          quote.order_id,
          Math.round(quote.cost_usd * 100),
          quote.valid_until,
          JSON.stringify(quote),
          new Date().toISOString(),
        );
    } catch (err: any) {
      this.logger.warn({ error: err.message, quote_id: quote.quote_id }, 'Failed to persist basic quote (non-fatal)');
    }

    return quote;
  }

  // ============================================================
  // FACILITY-AWARE METHODS (Sprint P1)
  // ============================================================

  /**
   * Get structured facility capabilities (printers, media, finishes, packing, lead times).
   * This is the rich version of getCapabilities() for Provider API v1.
   */
  getStructuredCapabilities(): FacilityCapabilities | null {
    return this.facilityService.getCapabilities('partner_efa_master');
  }

  /**
   * Generate a rich, line-itemized quote.
   * Rich quote service removed — returns null.
   */
  generateRichQuote(_request: RichQuoteRequest): RichProviderQuote {
    return null;
  }

  /**
   * Create a job ticket with structured print instructions.
   */
  createJobTicket(request: JobTicketCreateRequest): JobTicket {
    return this.jobTicketService.create(request);
  }

  /**
   * Get a job ticket by ID.
   */
  getJobTicket(ticketId: string): JobTicket | null {
    return this.jobTicketService.getById(ticketId);
  }

  /**
   * Get job tickets for an order.
   */
  getJobTicketsForOrder(orderId: string): JobTicket[] {
    return this.jobTicketService.getByOrderId(orderId);
  }
}
