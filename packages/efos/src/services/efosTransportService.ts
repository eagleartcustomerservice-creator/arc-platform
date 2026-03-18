/**
 * EFOS Transport Service
 *
 * Manages transport profiles (immutable, hashed entities) and runs the
 * 6-gate preflight check that ensures raster output matches the declared
 * transport configuration before spooling.
 *
 * Option A Enforcement:
 * - color_management is always "off_no_color_adjustment"
 * - scaling is always "none_1to1"
 * - These are CHECK constraints in the DB and enforced in code.
 */

import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  EfosTransportProfile,
  EfosTransportStatus,
  CreateTransportProfileInput,
  RasterPackage,
  PreflightResult,
  PreflightGate,
  RasterManifest,
} from '../types/efosRip.js';
import { PREFLIGHT_ERROR_CODES } from '../types/efosRip.js';

interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

const ALLOWED_DPIS = new Set([300, 360, 600]);

// Points per inch (PDF standard)
const POINTS_PER_INCH = 72;

export default class EfosTransportService {
  private db: Database;
  private log?: Logger;

  constructor(db: Database, logger?: Logger) {
    this.db = db;
    this.log = logger;
  }

  // ── Profile CRUD ──────────────────────────────────────────────

  createProfile(input: CreateTransportProfileInput): string {
    const profileId = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    // Compute deterministic profile hash
    const profileHash = this._computeProfileHash(input);

    this.db.prepare(`
      INSERT INTO efos_transport_profiles (
        transport_profile_id, printer_model, driver, connection, media_key,
        color_management, scaling, dpi_x, dpi_y, raster_format,
        lp_options_json, pdf_media_box_width_pt, pdf_media_box_height_pt,
        profile_hash, status, description, created_by, media_icc_profile_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'off_no_color_adjustment', 'none_1to1', ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)
    `).run(
      profileId,
      input.printer_model,
      input.driver,
      input.connection,
      input.media_key,
      input.dpi_x,
      input.dpi_y,
      input.raster_format ?? 'rgb8',
      input.lp_options_json ?? null,
      input.pdf_media_box_width_pt ?? null,
      input.pdf_media_box_height_pt ?? null,
      profileHash,
      input.description ?? null,
      input.created_by ?? null,
      input.media_icc_profile_id ?? null,
      now,
      now,
    );

    this.log?.info({ profileId, profileHash }, 'Transport profile created');
    return profileId;
  }

  getProfile(profileId: string): EfosTransportProfile | null {
    const row = this.db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId);
    return (row as EfosTransportProfile) ?? null;
  }

  getProfileByHash(hash: string): EfosTransportProfile | null {
    const row = this.db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE profile_hash = ?',
    ).get(hash);
    return (row as EfosTransportProfile) ?? null;
  }

  listProfiles(opts?: { status?: EfosTransportStatus; printer_model?: string }): EfosTransportProfile[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.status) {
      conditions.push('status = ?');
      params.push(opts.status);
    }
    if (opts?.printer_model) {
      conditions.push('printer_model = ?');
      params.push(opts.printer_model);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(
      `SELECT * FROM efos_transport_profiles ${where} ORDER BY created_at DESC`,
    ).all(...params) as EfosTransportProfile[];
  }

  activateProfile(profileId: string): EfosTransportProfile {
    return this._transitionProfile(profileId, 'draft', 'active');
  }

  deprecateProfile(profileId: string): EfosTransportProfile {
    return this._transitionProfile(profileId, 'active', 'deprecated');
  }

  revokeProfile(profileId: string): EfosTransportProfile {
    const profile = this.getProfile(profileId);
    if (!profile) {
      throw new Error(`Transport profile not found: ${profileId}`);
    }
    if (profile.status === 'revoked') {
      throw new Error('Transport profile already revoked');
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_transport_profiles SET status = 'revoked', updated_at = ?
      WHERE transport_profile_id = ?
    `).run(now, profileId);

    this.log?.info({ profileId }, 'Transport profile revoked');
    return this.getProfile(profileId)!;
  }

  // ── 6 Preflight Gates ────────────────────────────────────────

  runPreflight(rasterPkg: RasterPackage, profile: EfosTransportProfile, manifest?: RasterManifest): PreflightResult {
    const gates: PreflightGate[] = [];

    // Gate 1: DPI Allowed — raster DPI must be in {300, 360, 600} AND match profile
    gates.push(this._gate1DpiAllowed(rasterPkg, profile));

    // Gate 2: Geometry Match — raster dimensions match expected from MediaBox + DPI
    gates.push(this._gate2GeometryMatch(rasterPkg, profile));

    // Gate 3: Scaling Policy — profile must declare none_1to1
    gates.push(this._gate3ScalingPolicy(profile));

    // Gate 4: Driver Attestation — driver and connection must be present
    gates.push(this._gate4DriverAttestation(profile));

    // Gate 5: lp_options Valid — must be valid JSON with expected keys
    gates.push(this._gate5LpOptionsValid(profile));

    // Gate 6: PDF Page Size — MediaBox must match raster at declared DPI
    gates.push(this._gate6PdfPageSize(rasterPkg, profile));

    // Gate 7 (Option A §3.2): Driver must have color management OFF — EFOS owns all color
    gates.push(this._gateColorManagementPolicy(profile));

    // Stage 2: Manifest validation gates (only if manifest provided)
    if (manifest) {
      gates.push(this._gate7ManifestFormat(manifest));
      gates.push(this._gate8ManifestGeometry(rasterPkg, manifest));
      gates.push(this._gate9ManifestTileGrid(manifest));
      gates.push(this._gate10ManifestHashCount(manifest));
    }

    const passed = gates.every((g) => g.passed);

    if (!passed) {
      this.log?.warn({ profileId: profile.transport_profile_id, failedGates: gates.filter((g) => !g.passed).map((g) => g.gate) }, 'Preflight failed');
    }

    return { passed, gates };
  }

  // ── Private Helpers ───────────────────────────────────────────

  private _transitionProfile(profileId: string, fromStatus: EfosTransportStatus, toStatus: EfosTransportStatus): EfosTransportProfile {
    const profile = this.getProfile(profileId);
    if (!profile) {
      throw new Error(`Transport profile not found: ${profileId}`);
    }
    if (profile.status !== fromStatus) {
      throw new Error(`Cannot transition transport profile from ${profile.status} to ${toStatus} (expected ${fromStatus})`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_transport_profiles SET status = ?, updated_at = ?
      WHERE transport_profile_id = ?
    `).run(toStatus, now, profileId);

    this.log?.info({ profileId, from: fromStatus, to: toStatus }, 'Transport profile transitioned');
    return this.getProfile(profileId)!;
  }

  _computeProfileHash(input: CreateTransportProfileInput): string {
    const canonical = JSON.stringify({
      connection: input.connection,
      dpi_x: input.dpi_x,
      dpi_y: input.dpi_y,
      driver: input.driver,
      lp_options_json: input.lp_options_json ?? null,
      media_key: input.media_key,
      pdf_media_box_height_pt: input.pdf_media_box_height_pt ?? null,
      pdf_media_box_width_pt: input.pdf_media_box_width_pt ?? null,
      printer_model: input.printer_model,
      raster_format: input.raster_format ?? 'rgb8',
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  // ── Gate Implementations ──────────────────────────────────────

  private _gate1DpiAllowed(rasterPkg: RasterPackage, profile: EfosTransportProfile): PreflightGate {
    const dpiMatch = ALLOWED_DPIS.has(rasterPkg.dpiX) && ALLOWED_DPIS.has(rasterPkg.dpiY) &&
      rasterPkg.dpiX === profile.dpi_x && rasterPkg.dpiY === profile.dpi_y;

    return {
      gate: 'dpi_allowed',
      passed: dpiMatch,
      expected: `${profile.dpi_x}x${profile.dpi_y}`,
      actual: `${rasterPkg.dpiX}x${rasterPkg.dpiY}`,
      ...(!dpiMatch ? { errorCode: PREFLIGHT_ERROR_CODES.DPI_MISMATCH } : {}),
    };
  }

  private _gate2GeometryMatch(rasterPkg: RasterPackage, profile: EfosTransportProfile): PreflightGate {
    if (!profile.pdf_media_box_width_pt || !profile.pdf_media_box_height_pt) {
      // No MediaBox declared — skip geometry check (pass)
      return {
        gate: 'geometry_match',
        passed: true,
        expected: 'no_media_box',
        actual: `${rasterPkg.width}x${rasterPkg.height}`,
      };
    }

    // Convert MediaBox points to pixels: px = pt * dpi / 72
    const expectedW = Math.round(profile.pdf_media_box_width_pt * profile.dpi_x / POINTS_PER_INCH);
    const expectedH = Math.round(profile.pdf_media_box_height_pt * profile.dpi_y / POINTS_PER_INCH);

    const match = rasterPkg.width === expectedW && rasterPkg.height === expectedH;

    return {
      gate: 'geometry_match',
      passed: match,
      expected: `${expectedW}x${expectedH}`,
      actual: `${rasterPkg.width}x${rasterPkg.height}`,
      ...(!match ? { errorCode: PREFLIGHT_ERROR_CODES.GEOMETRY_MISMATCH } : {}),
    };
  }

  private _gate3ScalingPolicy(profile: EfosTransportProfile): PreflightGate {
    const pass = profile.scaling === 'none_1to1';
    return {
      gate: 'scaling_policy',
      passed: pass,
      expected: 'none_1to1',
      actual: profile.scaling,
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.SCALING_VIOLATION } : {}),
    };
  }

  private _gate4DriverAttestation(profile: EfosTransportProfile): PreflightGate {
    const hasDriver = !!profile.driver && profile.driver.length > 0;
    const validConnection = ['usb', 'network', 'cups'].includes(profile.connection);
    const pass = hasDriver && validConnection;

    return {
      gate: 'driver_attestation',
      passed: pass,
      expected: 'driver_present+valid_connection',
      actual: `driver=${profile.driver || 'missing'},connection=${profile.connection}`,
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.DRIVER_MISSING } : {}),
    };
  }

  private _gate5LpOptionsValid(profile: EfosTransportProfile): PreflightGate {
    if (!profile.lp_options_json) {
      return {
        gate: 'lp_options_valid',
        passed: true,
        expected: 'optional',
        actual: 'not_provided',
      };
    }

    try {
      const parsed = JSON.parse(profile.lp_options_json);
      const isObj = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);

      return {
        gate: 'lp_options_valid',
        passed: isObj,
        expected: 'valid_json_object',
        actual: isObj ? 'valid' : 'not_object',
        ...(!isObj ? { errorCode: PREFLIGHT_ERROR_CODES.LP_OPTIONS_INVALID } : {}),
      };
    } catch {
      return {
        gate: 'lp_options_valid',
        passed: false,
        expected: 'valid_json_object',
        actual: 'parse_error',
        errorCode: PREFLIGHT_ERROR_CODES.LP_OPTIONS_INVALID,
      };
    }
  }

  private _gate6PdfPageSize(rasterPkg: RasterPackage, profile: EfosTransportProfile): PreflightGate {
    if (!profile.pdf_media_box_width_pt || !profile.pdf_media_box_height_pt) {
      return {
        gate: 'pdf_page_size',
        passed: true,
        expected: 'no_media_box',
        actual: 'skipped',
      };
    }

    // Verify: MediaBox in points = raster pixels * 72 / dpi
    const expectedWidthPt = rasterPkg.width * POINTS_PER_INCH / rasterPkg.dpiX;
    const expectedHeightPt = rasterPkg.height * POINTS_PER_INCH / rasterPkg.dpiY;

    // Allow 1pt tolerance for rounding
    const tolerance = 1.0;
    const match =
      Math.abs(expectedWidthPt - profile.pdf_media_box_width_pt) <= tolerance &&
      Math.abs(expectedHeightPt - profile.pdf_media_box_height_pt) <= tolerance;

    return {
      gate: 'pdf_page_size',
      passed: match,
      expected: `${profile.pdf_media_box_width_pt}x${profile.pdf_media_box_height_pt}pt`,
      actual: `${expectedWidthPt.toFixed(1)}x${expectedHeightPt.toFixed(1)}pt`,
      ...(!match ? { errorCode: PREFLIGHT_ERROR_CODES.PDF_SIZE_MISMATCH } : {}),
    };
  }

  // ── Stage 2: Manifest Validation Gates ──────────────────────────

  private _gate7ManifestFormat(manifest: RasterManifest): PreflightGate {
    const hasVersion = manifest.schema_version === '1.0.0';
    const hasFormat = manifest.format === 'rgb8_interleaved';
    const hasRequiredFields = typeof manifest.width_px === 'number' &&
      typeof manifest.height_px === 'number' &&
      Array.isArray(manifest.tile_hashes_sha256) &&
      typeof manifest.raw_raster_sha256 === 'string';
    const pass = hasVersion && hasFormat && hasRequiredFields;

    return {
      gate: 'manifest_format',
      passed: pass,
      expected: 'schema_version=1.0.0,format=rgb8_interleaved,required_fields_present',
      actual: `schema_version=${manifest.schema_version},format=${manifest.format},fields=${hasRequiredFields}`,
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.MANIFEST_FORMAT_INVALID } : {}),
    };
  }

  private _gate8ManifestGeometry(rasterPkg: RasterPackage, manifest: RasterManifest): PreflightGate {
    const widthMatch = manifest.width_px === rasterPkg.width;
    const heightMatch = manifest.height_px === rasterPkg.height;
    const pass = widthMatch && heightMatch;

    return {
      gate: 'manifest_geometry',
      passed: pass,
      expected: `${rasterPkg.width}x${rasterPkg.height}`,
      actual: `${manifest.width_px}x${manifest.height_px}`,
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.MANIFEST_GEOMETRY_MISMATCH } : {}),
    };
  }

  private _gate9ManifestTileGrid(manifest: RasterManifest): PreflightGate {
    const expectedTilesX = Math.ceil(manifest.width_px / manifest.tile_w);
    const expectedTilesY = Math.ceil(manifest.height_px / manifest.tile_h);
    const gridMatch = manifest.tiles_x === expectedTilesX && manifest.tiles_y === expectedTilesY;

    return {
      gate: 'manifest_tile_grid',
      passed: gridMatch,
      expected: `${expectedTilesX}x${expectedTilesY}`,
      actual: `${manifest.tiles_x}x${manifest.tiles_y}`,
      ...(!gridMatch ? { errorCode: PREFLIGHT_ERROR_CODES.MANIFEST_TILE_GRID_MISMATCH } : {}),
    };
  }

  private _gate10ManifestHashCount(manifest: RasterManifest): PreflightGate {
    const expectedCount = manifest.tiles_x * manifest.tiles_y;
    const actualCount = manifest.tile_hashes_sha256.length;
    const pass = actualCount === expectedCount;

    return {
      gate: 'manifest_hash_count',
      passed: pass,
      expected: `${expectedCount}`,
      actual: `${actualCount}`,
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.MANIFEST_HASH_COUNT_MISMATCH } : {}),
    };
  }

  /**
   * Option A §3.2 — Driver Neutrality Hard Block
   * EFOS owns all color transforms; the transport driver MUST have color
   * management disabled. Any profile without `off_no_color_adjustment` is
   * rejected here so no downstream color shift can corrupt the canonical raster.
   */
  private _gateColorManagementPolicy(profile: EfosTransportProfile): PreflightGate {
    const required = 'off_no_color_adjustment';
    const pass = profile.color_management === required;
    return {
      gate: 'color_management_policy',
      passed: pass,
      expected: required,
      actual: profile.color_management ?? '(not set)',
      ...(!pass ? { errorCode: PREFLIGHT_ERROR_CODES.COLOR_MANAGEMENT_VIOLATION } : {}),
    };
  }
}
