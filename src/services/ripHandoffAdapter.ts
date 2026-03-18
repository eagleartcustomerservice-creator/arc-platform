import { randomUUID } from 'crypto';
import type {
  RipEnqueueResult,
  RipJobRow,
} from '../types/printDerivativeEngine.js';
import type { MaterialMode } from '../types/sublimationEngine.js';
import type { PrintSpecV1 } from '../types/printDerivativeEngine.js';

/* ── Handoff method (internal) ────────────────────────────────────────────── */

type HandoffMethod = 'hotfolder' | 'job_ticket' | 'api';

/* ── Service ──────────────────────────────────────────────────────────────── */

export class RipHandoffAdapter {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Enqueue a print job for the RIP system.
   *
   * Creates a rip_jobs row and returns the rip_job_id.
   * MVP: hot-folder = mark 'sent', otherwise 'queued'.
   */
  enqueuePrintJob(orderId: string, objectKey: string, manifestKey: string): RipEnqueueResult {
    const ripJobId = randomUUID();
    const vendor = this.resolveVendor(orderId);
    const method = this.resolveHandoffMethod(orderId);
    const now = new Date().toISOString();

    // Determine initial status based on method
    let status: RipJobRow['status'] = 'queued';
    if (method === 'hotfolder') {
      // Hot-folder drop: file + manifest are ready — mark as sent
      status = 'sent';
    }

    try {
      this.db.prepare(`
        INSERT INTO rip_jobs (
          rip_job_id, order_id, vendor, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `).run(ripJobId, orderId, vendor, status, now, now);

      this.logger.info?.({
        rip_job_id: ripJobId,
        order_id: orderId,
        method,
        vendor,
        status,
        object_key: objectKey,
        manifest_key: manifestKey,
      }, 'RIP job enqueued');

      return { rip_job_id: ripJobId };
    } catch (err: any) {
      this.logger.error?.({ error: err.message, order_id: orderId }, 'Failed to enqueue RIP job');
      return { rip_job_id: null };
    }
  }

  /**
   * Poll the status of a RIP job by order_id.
   */
  pollStatus(orderId: string): RipJobRow | null {
    try {
      const row = this.db.prepare(
        'SELECT * FROM rip_jobs WHERE order_id = ? ORDER BY created_at DESC LIMIT 1',
      ).get(orderId) as RipJobRow | undefined;
      return row || null;
    } catch {
      return null;
    }
  }

  /**
   * Handle a callback/webhook event from the RIP system.
   * Updates the rip_jobs row for the given order.
   */
  handleCallback(event: {
    order_id: string;
    status: string;
    error_code?: string;
    error_detail?: string;
  }): void {
    const now = new Date().toISOString();
    try {
      this.db.prepare(`
        UPDATE rip_jobs
        SET status = ?, error_code = ?, error_detail = ?, updated_at = ?
        WHERE order_id = ?
      `).run(
        event.status,
        event.error_code || null,
        event.error_detail || null,
        now,
        event.order_id,
      );

      this.logger.info?.({
        order_id: event.order_id,
        status: event.status,
      }, 'RIP callback processed');
    } catch (err: any) {
      this.logger.error?.({ error: err.message, order_id: event.order_id }, 'Failed to process RIP callback');
    }
  }

  /**
   * Resolve the handoff method from printer configuration.
   */
  private resolveHandoffMethod(orderId: string): HandoffMethod {
    try {
      // Try to resolve printer from order_print_derivatives
      const deriv = this.db.prepare(
        'SELECT print_spec_json FROM order_print_derivatives WHERE order_id = ?',
      ).get(orderId) as any;

      if (deriv?.print_spec_json) {
        const spec = JSON.parse(deriv.print_spec_json);
        const printerId = spec.printer_id;

        // Check if printer has a hotfolder preset
        const preset = this.db.prepare(
          `SELECT hotfolder_key FROM eagle_print_presets
           WHERE printer_model = ? AND hotfolder_key IS NOT NULL
           LIMIT 1`,
        ).get(printerId) as any;

        if (preset?.hotfolder_key) return 'hotfolder';

        // Check if EFOS transport profile exists
        const transport = this.db.prepare(
          `SELECT transport_profile_id FROM efos_transport_profiles
           WHERE printer_model = ? LIMIT 1`,
        ).get(printerId) as any;

        if (transport) return 'api';
      }
    } catch {
      // Tables may not exist — fall through to default
    }

    return 'job_ticket';
  }

  /**
   * Resolve the RIP vendor name from printer configuration.
   */
  private resolveVendor(orderId: string): string {
    try {
      const deriv = this.db.prepare(
        'SELECT print_spec_json FROM order_print_derivatives WHERE order_id = ?',
      ).get(orderId) as any;

      if (deriv?.print_spec_json) {
        const spec = JSON.parse(deriv.print_spec_json);
        const transport = this.db.prepare(
          `SELECT driver FROM efos_transport_profiles
           WHERE printer_model = ? LIMIT 1`,
        ).get(spec.printer_id) as any;

        if (transport?.driver) {
          if (transport.driver.includes('epson')) return 'epson';
          if (transport.driver.includes('cups')) return 'cups';
          return transport.driver;
        }
      }
    } catch {
      // Fall through
    }

    return 'arc';
  }

  /**
   * Get hotfolder path for a printer + media combination.
   */
  getHotfolderPath(printerId: string, mediaId: string): string {
    try {
      const preset = this.db.prepare(
        `SELECT hotfolder_key FROM eagle_print_presets
         WHERE printer_model = ? LIMIT 1`,
      ).get(printerId) as any;

      if (preset?.hotfolder_key) {
        const root = process.env.EAGLE_HOTFOLDER_ROOT || '/eagle/hot';
        return `${root}/${preset.hotfolder_key}/inbound`;
      }
    } catch {
      // Fall through
    }

    return `/eagle/hot/${printerId}/${mediaId}/inbound`;
  }

  /**
   * Route print job to the correct pipeline based on material mode.
   *
   * If printSpec.media_id exists in efos_sublimation_materials, routes to
   * sublimation pipeline. Otherwise, uses existing aqueous/solvent path.
   *
   * Phase 1 stub: both paths currently call enqueuePrintJob(). The caller
   * (print derivative worker) should check the returned `mode` and invoke
   * SublimationPipelineService for 'transfer_print' jobs. Full pipeline
   * wiring happens in Step 2 (STCC) when thermal compensation is active.
   * The full PrintSpecV1 is passed so Step 2 can access DPI, ICC profile,
   * and other fields needed for thermal compensation.
   */
  dispatchPrintJob(
    orderId: string,
    objectKey: string,
    manifestKey: string,
    printSpec: PrintSpecV1,
  ): { mode: MaterialMode; result: RipEnqueueResult } {
    const mode = this.determineMaterialMode(printSpec.media_id);

    if (mode === 'direct_print') {
      return { mode, result: this.enqueuePrintJob(orderId, objectKey, manifestKey) };
    }

    // Phase 1 stub: enqueue as standard RIP job with sublimation marker.
    // The caller checks returned mode and invokes SublimationPipelineService
    // for mirror transform, thermal compensation, and sublimation job creation.
    this.logger.info?.({
      order_id: orderId,
      media_id: printSpec.media_id,
      mode: 'transfer_print',
    }, 'Routing to sublimation pipeline');

    return { mode, result: this.enqueuePrintJob(orderId, objectKey, manifestKey) };
  }

  /**
   * Check if a media ID corresponds to a sublimation material.
   */
  private determineMaterialMode(mediaId: string): MaterialMode {
    try {
      const row = this.db.prepare(
        `SELECT material_id FROM efos_sublimation_materials
         WHERE material_id = ? AND status = 'active'`,
      ).get(mediaId);
      return row ? 'transfer_print' : 'direct_print';
    } catch {
      // Table may not exist in older deployments — default to direct
      return 'direct_print';
    }
  }
}
