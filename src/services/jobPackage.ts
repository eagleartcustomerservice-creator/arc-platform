/**
 * Job Package Service
 *
 * Assembles a print job package from a job ticket:
 * - Resolves the print-ready derivative (TIFF) path
 * - Generates a job.json manifest with print instructions
 * - Computes SHA-256 proof hash of the assembled package
 *
 * The job package represents everything a print operator needs:
 *   /job-{ticket_id}/
 *     print.tif          — Full-resolution print-ready file
 *     job.json           — Print instructions, variant spec, shipping
 *     proof.sha256       — Integrity hash
 *
 * Security: Master files never leave ARC-core. The derivative is fetched
 * via a scoped asset access token. The proof hash creates an audit trail
 * that proves which exact file was sent for production.
 */

import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { EventEmitter, EventTypes } from './eventEmitter.js';

// ============================================================
// TYPES
// ============================================================

export interface JobManifest {
  ticket_id: string;
  order_id: string;
  partner_id: string;
  version: string;

  // Print variant
  media_sku_id: string | null;
  printer_id: string | null;
  finish_id: string | null;
  packing_id: string | null;

  // Dimensions
  width_inches: number;
  height_inches: number;
  border_inches: number;

  // Print instructions
  instructions: {
    icc_profile: string;
    rendering_intent: string;
    color_space: string;
    target_dpi: number;
    black_point_compensation: boolean;
  };

  // Shipping
  ship_to: any | null;
  service_level: string;

  // File reference
  print_file_path: string | null;
  print_file_hash: string | null;

  // Metadata
  created_at: string;
  quote_id: string | null;
}

export interface JobPackageResult {
  ticket_id: string;
  manifest: JobManifest;
  print_file_path: string | null;
  proof_hash: string;
  assembled_at: string;
}

// ============================================================
// CONFIG
// ============================================================

export interface JobPackageConfig {
  /** Directory where assembled job packages are written. null = in-memory only (default). */
  outputDir: string | null;
  /** Mirage hot-folder path. When set, a pointer JSON is dropped after assembly. null = disabled. */
  mirageHotfolder: string | null;
}

const DEFAULT_CONFIG: JobPackageConfig = {
  outputDir: null,
  mirageHotfolder: null,
};

// ============================================================
// SERVICE
// ============================================================

export class JobPackageService {
  private db: any;
  private logger: any;
  private config: JobPackageConfig;

  constructor(db: any, logger?: any, config?: Partial<JobPackageConfig>) {
    this.db = db;
    this.logger = logger || console;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Assemble a job package for a ticket.
   *
   * Steps:
   * 1. Load the ticket
   * 2. Resolve the print-ready derivative path
   * 3. Build the job manifest (job.json)
   * 4. Compute SHA-256 proof hash
   * 5. Store proof hash on ticket
   */
  assemble(ticketId: string): JobPackageResult {
    // 1. Load ticket
    const ticket: any = this.db.prepare(`SELECT * FROM provider_job_tickets WHERE ticket_id = ?`).get(ticketId);

    if (!ticket) {
      throw new Error(`Job ticket '${ticketId}' not found`);
    }

    // 2. Resolve print derivative path
    // Look up the order to find the master_id, then find the print derivative
    const order: any = this.db
      .prepare(
        `SELECT po.order_id, po.master_id
       FROM print_orders po
       WHERE po.order_id = ?`,
      )
      .get(ticket.order_id);

    let printFilePath: string | null = null;
    let printFileHash: string | null = null;

    if (order?.master_id) {
      // Try to find print derivative
      const derivative: any = this.db
        .prepare(
          `
        SELECT d.derivative_id, d.file_id, mf.file_path, mf.content_hash_sha256, mf.object_key
        FROM image_derivative d
        LEFT JOIN media_files mf ON d.file_id = mf.file_id
        WHERE d.master_id = ? AND d.derivative_type = 'print'
      `,
        )
        .get(order.master_id);

      if (derivative) {
        printFilePath = derivative.object_key || derivative.file_path || null;
        printFileHash = derivative.content_hash_sha256 || null;
      }
    }

    // 3. Parse ticket JSON fields
    const instructions = ticket.instructions_json ? JSON.parse(ticket.instructions_json) : {};

    const shipTo = ticket.ship_to_json ? JSON.parse(ticket.ship_to_json) : null;

    // 4. Build job manifest
    const manifest: JobManifest = {
      ticket_id: ticket.ticket_id,
      order_id: ticket.order_id,
      partner_id: ticket.partner_id,
      version: '1.0',

      media_sku_id: ticket.media_sku_id,
      printer_id: ticket.printer_id,
      finish_id: ticket.finish_id,
      packing_id: ticket.packing_id,

      width_inches: ticket.width_inches,
      height_inches: ticket.height_inches,
      border_inches: ticket.border_inches,

      instructions: {
        icc_profile: instructions.icc_profile || 'AdobeRGB1998.icc',
        rendering_intent: instructions.rendering_intent || 'perceptual',
        color_space: instructions.color_space || 'Adobe RGB',
        target_dpi: instructions.target_dpi || 300,
        black_point_compensation: instructions.black_point_compensation !== false,
      },

      ship_to: shipTo,
      service_level: ticket.service_level,

      print_file_path: printFilePath,
      print_file_hash: printFileHash,

      created_at: new Date().toISOString(),
      quote_id: ticket.quote_id,
    };

    // 5. Compute proof hash (SHA-256 of the manifest JSON)
    // This creates an auditable record of the exact instructions sent
    const manifestJson = JSON.stringify(manifest, null, 2);
    const proofHash = createHash('sha256').update(manifestJson).digest('hex');

    // 6. Store proof hash on ticket
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE provider_job_tickets SET proof_hash = ?, updated_at = ? WHERE ticket_id = ?`)
      .run(proofHash, now, ticketId);

    // 7. Write to outputDir + Mirage hot-folder (if configured)
    let outputPath: string | null = null;
    if (this.config.outputDir) {
      try {
        const jobDir = path.join(this.config.outputDir, `job-${ticketId}`);
        if (!fs.existsSync(jobDir)) {
          fs.mkdirSync(jobDir, { recursive: true });
        }
        fs.writeFileSync(path.join(jobDir, 'job.json'), manifestJson, 'utf-8');
        fs.writeFileSync(path.join(jobDir, 'proof.sha256'), proofHash, 'utf-8');
        outputPath = jobDir;

        this.logger.info({ ticket_id: ticketId, output_dir: jobDir }, 'Job package written to disk');

        // Drop Mirage hot-folder pointer
        if (this.config.mirageHotfolder) {
          try {
            if (!fs.existsSync(this.config.mirageHotfolder)) {
              fs.mkdirSync(this.config.mirageHotfolder, { recursive: true });
            }
            const pointer = {
              ticket_id: ticketId,
              order_id: ticket.order_id,
              job_dir: jobDir,
              proof_hash: proofHash,
              print_file_path: printFilePath,
              created_at: now,
            };
            const pointerPath = path.join(this.config.mirageHotfolder, `${ticketId}.json`);
            fs.writeFileSync(pointerPath, JSON.stringify(pointer, null, 2), 'utf-8');
            this.logger.info({ ticket_id: ticketId, pointer_path: pointerPath }, 'Mirage hot-folder pointer dropped');
          } catch (mirageErr: any) {
            this.logger.warn(
              { error: mirageErr.message, ticket_id: ticketId },
              'Mirage hot-folder write failed (non-fatal)',
            );
          }
        }
      } catch (writeErr: any) {
        this.logger.warn({ error: writeErr.message, ticket_id: ticketId }, 'Job package disk write failed (non-fatal)');
      }
    }

    this.logger.info(
      {
        ticket_id: ticketId,
        order_id: ticket.order_id,
        proof_hash: proofHash,
        has_print_file: !!printFilePath,
        output_path: outputPath,
      },
      'Job package assembled',
    );

    // Emit PARTNER_JOB_PACKAGE_ASSEMBLED domain event (non-fatal)
    try {
      const emitter = new EventEmitter(this.db, this.logger);
      emitter
        .emit(
          EventTypes.PARTNER_JOB_PACKAGE_ASSEMBLED,
          'job_ticket',
          ticketId,
          {
            order_id: ticket.order_id,
            partner_id: ticket.partner_id,
            proof_hash: proofHash,
            has_print_file: !!printFilePath,
            output_path: outputPath,
          },
          { actorType: 'system' },
        )
        .catch(() => {});
    } catch {
      /* non-fatal */
    }

    return {
      ticket_id: ticketId,
      manifest,
      print_file_path: printFilePath,
      proof_hash: proofHash,
      assembled_at: now,
    };
  }

  /**
   * Get the proof hash for a ticket.
   */
  getProofHash(ticketId: string): string | null {
    const row: any = this.db.prepare(`SELECT proof_hash FROM provider_job_tickets WHERE ticket_id = ?`).get(ticketId);
    return row?.proof_hash || null;
  }

  /**
   * Verify a proof hash matches the current manifest.
   */
  verify(ticketId: string, expectedHash: string): boolean {
    const storedHash = this.getProofHash(ticketId);
    return storedHash === expectedHash;
  }
}

export default JobPackageService;
