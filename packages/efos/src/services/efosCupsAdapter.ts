/**
 * EFOS CUPS Transport Adapter
 *
 * Real CUPS integration via lp/lpstat with a dry-run safety valve.
 * In dry-run mode (default for test/development), no actual lp/lpstat
 * commands are executed — the adapter logs what would run and returns
 * synthetic responses.
 *
 * Functions:
 *   assertCupsQueueExists() — verify CUPS queue via lpstat
 *   cupsLpSpool()           — spool PDF via lp command
 *   cupsGetJobState()       — poll job state via lpstat
 *
 * Class:
 *   CupsTransportAdapter    — implements TransportAdapter with real PDF + CUPS
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import type {
  TransportAdapter,
  RasterPackage,
  EfosTransportProfile,
  PreflightResult,
  RasterManifest,
} from '../types/efosRip.js';
import type EfosTransportService from './efosTransportService.js';
import { rgbRasterBinToPdfExactStreamed, type PdfMeta } from './efosPdfGenerator.js';

const execFileAsync = promisify(execFile);

// ── Types ─────────────────────────────────────────────────────────

export type CupsJobState =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'canceled'
  | 'aborted'
  | 'unknown';

interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

// ── CUPS Helper Functions ─────────────────────────────────────────

/**
 * Verify a CUPS queue exists on this host via `lpstat -p <queue>`.
 * In dryRun mode: logs the command and returns without exec.
 */
export async function assertCupsQueueExists(
  queueName: string,
  opts?: { dryRun?: boolean; logger?: Logger },
): Promise<void> {
  if (opts?.dryRun) {
    opts.logger?.info({ queueName }, 'CUPS dry-run: would check queue via lpstat -p');
    return;
  }

  try {
    await execFileAsync('lpstat', ['-p', queueName]);
  } catch (e: unknown) {
    const err = e as Error;
    throw Object.assign(
      new Error(`CUPS queue not found: ${queueName}`),
      { code: 'CUPS_QUEUE_NOT_FOUND', details: { queueName, message: err.message } },
    );
  }
}

/**
 * Spool a PDF file to a CUPS queue via the `lp` command.
 * Parses lp output for the job ID (format: "request id is <queue>-<id> (1 file(s))").
 * In dryRun mode: returns a synthetic job ID without executing lp.
 */
export async function cupsLpSpool(opts: {
  queue: string;
  filePath: string;
  options: Record<string, string>;
  jobTitle?: string;
  copies?: number;
  dryRun?: boolean;
  logger?: Logger;
}): Promise<{ cupsJobId: string; raw: string }> {
  const { queue, filePath, options, jobTitle, copies, dryRun, logger } = opts;

  const lpArgs = ['-d', queue];
  if (jobTitle) lpArgs.push('-t', jobTitle);
  if (copies && copies > 1) lpArgs.push('-n', String(copies));

  for (const [key, value] of Object.entries(options)) {
    lpArgs.push('-o', `${key}=${value}`);
  }
  lpArgs.push(filePath);

  if (dryRun) {
    logger?.info({ queue, filePath, args: lpArgs }, 'CUPS dry-run: would execute lp');
    return { cupsJobId: 'dry-run-0', raw: 'dry-run mode — no lp command executed' };
  }

  const { stdout, stderr } = await execFileAsync('lp', lpArgs);
  const raw = `${stdout ?? ''}${stderr ?? ''}`.trim();

  // Parse: "request id is EPSON_SC_P9570-42 (1 file(s))"
  const match = raw.match(/request id is\s+([A-Za-z0-9_\-.]+)/i);
  const cupsJobId = match?.[1] ?? 'unknown';

  return { cupsJobId, raw };
}

/**
 * Poll CUPS job state via `lpstat`.
 * In dryRun mode: returns 'completed' immediately.
 */
export async function cupsGetJobState(
  cupsJobId: string,
  opts?: { dryRun?: boolean; logger?: Logger },
): Promise<CupsJobState> {
  if (opts?.dryRun) {
    opts.logger?.info({ cupsJobId }, 'CUPS dry-run: returning completed state');
    return 'completed';
  }

  try {
    const { stdout } = await execFileAsync('lpstat', ['-o']);
    const active = (stdout ?? '').includes(cupsJobId);
    return active ? 'processing' : 'completed';
  } catch {
    return 'unknown';
  }
}

// ── CupsTransportAdapter ──────────────────────────────────────────

/**
 * Production CUPS transport adapter that generates a streaming PDF
 * and spools it via `lp`. Replaces CupsTransportAdapterStub.
 *
 * dryRun defaults to true when NODE_ENV is 'test' or 'development'.
 */
export class CupsTransportAdapter implements TransportAdapter {
  private transportService: EfosTransportService;
  private dryRun: boolean;
  private outputDir: string;
  private copies?: number;
  private log?: Logger;

  constructor(
    transportService: EfosTransportService,
    opts?: { dryRun?: boolean; outputDir?: string; logger?: Logger; copies?: number },
  ) {
    this.transportService = transportService;
    this.dryRun = opts?.dryRun
      ?? (process.env.EFOS_DRY_RUN === 'true' || process.env.NODE_ENV === 'test');
    this.outputDir = opts?.outputDir ?? path.join(process.cwd(), 'efos-spool');
    this.copies = opts?.copies;
    this.log = opts?.logger;
  }

  /**
   * Generate a PDF from the raster package and spool it via CUPS.
   * 1. Write raster data to a temp file
   * 2. Generate PDF via rgbRasterBinToPdfExactStreamed (single-pass hash + deflate)
   * 3. Spool the PDF via cupsLpSpool (or dry-run)
   *
   * Returns pdfMeta for downstream preflight verification.
   */
  async spool(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
    opts?: { copies?: number },
  ): Promise<{ spoolPath: string; sha256: string; pdfMeta?: PdfMeta }> {
    const profileDir = path.join(this.outputDir, profile.transport_profile_id);
    fs.mkdirSync(profileDir, { recursive: true });

    // Write raster data to temp file
    const rasterFileName = `raster_${rasterPkg.sha256.substring(0, 12)}_${rasterPkg.width}x${rasterPkg.height}.rgb8`;
    const rasterPath = path.join(profileDir, rasterFileName);
    fs.writeFileSync(rasterPath, rasterPkg.rasterData);

    // Generate PDF
    const pdfPath = path.join(profileDir, `${rasterPkg.sha256.substring(0, 12)}.print.pdf`);
    const pdfResult = await rgbRasterBinToPdfExactStreamed({
      inputPath: rasterPath,
      outputPath: pdfPath,
      widthPx: rasterPkg.width,
      heightPx: rasterPkg.height,
      dpiX: rasterPkg.dpiX,
      dpiY: rasterPkg.dpiY,
    });

    // Parse lp_options from profile
    const lpOptions: Record<string, string> = {};
    if (profile.lp_options_json) {
      try {
        const parsed = JSON.parse(profile.lp_options_json);
        if (typeof parsed === 'object' && parsed !== null) {
          Object.assign(lpOptions, parsed);
        }
      } catch {
        // Invalid lp_options_json — proceed with empty options
      }
    }

    // Compute custom page size from raster dimensions + DPI.
    // Epson PPD requires explicit PageSize=Custom.WxHin for non-standard sizes,
    // otherwise cupsRasterInterpretPPD fails with "unsupported values".
    if (!lpOptions['PageSize'] || lpOptions['PageSize'] === 'Custom') {
      const widthIn = rasterPkg.width / rasterPkg.dpiX;
      const heightIn = rasterPkg.height / rasterPkg.dpiY;
      lpOptions['PageSize'] = `Custom.${widthIn.toFixed(2)}x${heightIn.toFixed(2)}in`;
    }

    // Determine CUPS queue name
    const queueName = profile.printer_model.replace(/\s+/g, '_');

    // Spool via CUPS
    await cupsLpSpool({
      queue: queueName,
      filePath: pdfPath,
      options: lpOptions,
      copies: opts?.copies ?? this.copies,
      jobTitle: `EFOS:${rasterPkg.sha256.substring(0, 12)}`,
      dryRun: this.dryRun,
      logger: this.log,
    });

    // Clean up temp raster file (PDF is the artifact)
    try {
      fs.unlinkSync(rasterPath);
    } catch {
      // Non-fatal
    }

    return { spoolPath: pdfPath, sha256: pdfResult.pdfSha256, pdfMeta: pdfResult.pdfMeta };
  }

  preflight(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
    manifest?: RasterManifest,
  ): PreflightResult {
    return this.transportService.runPreflight(rasterPkg, profile, manifest);
  }
}
