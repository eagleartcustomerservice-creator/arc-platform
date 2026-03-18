/**
 * EFOS ICC Profile Service — Profile Registry & Metadata
 *
 * Manages the ICC profile registry: register profiles from disk,
 * parse ICC header metadata via LittleCMS, and provide lookups
 * for the color pipeline.
 *
 * Profiles are immutable once registered (SHA-256 is the identity).
 * The file_path is relative to the project's data/icc/ directory.
 */

import type { Database } from 'better-sqlite3';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, basename, extname } from 'path';
import { createHash, randomUUID } from 'crypto';
import { nowIso } from './efosUtil.js';

// ── Types ───────────────────────────────────────────────────────

export interface IccProfileRecord {
  profile_id: string;
  name: string;
  description: string | null;
  color_space: string;
  profile_class: string;
  rendering_intent: string;
  file_path: string;
  file_size_bytes: number;
  sha256: string;
  icc_version: string | null;
  pcs: string | null;
  white_point: string | null;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface RegisterProfileArgs {
  filePath: string;       // absolute path to .icc file
  role: 'source' | 'device' | 'proof' | 'working';
  description?: string;
  renderingIntent?: string;
}

export interface RegisterResult {
  profile_id: string;
  name: string;
  color_space: string;
  sha256: string;
  already_exists: boolean;
}

// ── ICC Header Parsing (pure binary, no lcms-wasm needed) ───────

/**
 * Parse ICC profile header (first 128 bytes) to extract basic metadata.
 *
 * ICC v2/v4 header layout:
 *   Offset  0: Profile size (4 bytes, big-endian)
 *   Offset 12: Profile/device class (4 bytes ASCII)
 *   Offset 16: Color space of data (4 bytes ASCII)
 *   Offset 20: PCS (Profile Connection Space, 4 bytes ASCII)
 *   Offset  8: Version (4 bytes: major.minor.bugfix)
 *   Offset 68: Rendering intent (4 bytes, big-endian)
 */
function parseIccHeader(buf: Buffer): {
  version: string;
  colorSpace: string;
  pcs: string;
  profileClass: string;
  renderingIntent: string;
} {
  if (buf.length < 128) {
    throw new Error('ICC profile too short (< 128 bytes header)');
  }

  // Version: bytes 8-11 (major.minor.bugfix encoded as BCD)
  const vMajor = buf[8];
  const vMinor = (buf[9] >> 4) & 0x0f;
  const vBugfix = buf[9] & 0x0f;
  const version = `${vMajor}.${vMinor}.${vBugfix}`;

  // Profile class: bytes 12-15
  const classMap: Record<string, string> = {
    'scnr': 'input',
    'mntr': 'display',
    'prtr': 'output',
    'link': 'link',
    'abst': 'abstract',
    'spac': 'colorspace',
    'nmcl': 'namedcolor',
  };
  const classRaw = buf.subarray(12, 16).toString('ascii').trim().toLowerCase();
  const profileClass = classMap[classRaw] ?? classRaw;

  // Color space: bytes 16-19
  const colorSpace = buf.subarray(16, 20).toString('ascii').trim();

  // PCS: bytes 20-23
  const pcs = buf.subarray(20, 24).toString('ascii').trim();

  // Rendering intent: byte 67 (lowest 2 bits of bytes 64-67)
  const intentVal = buf.readUInt32BE(64) & 0x03;
  const intentMap = ['perceptual', 'relative_colorimetric', 'saturation', 'absolute_colorimetric'];
  const renderingIntent = intentMap[intentVal] ?? 'perceptual';

  return { version, colorSpace, pcs, profileClass, renderingIntent };
}

/**
 * Normalize ICC color space code to canonical form.
 * ICC spec uses 4-char codes: 'RGB ' → 'RGB', 'CMYK' → 'CMYK', 'GRAY' → 'Gray'
 */
function normalizeColorSpace(raw: string): string {
  const upper = raw.toUpperCase().trim();
  if (upper === 'RGB') return 'RGB';
  if (upper === 'CMYK') return 'CMYK';
  if (upper === 'GRAY') return 'Gray';
  if (upper === 'LAB') return 'Lab';
  if (upper === 'XYZ') return 'XYZ';
  return upper;
}

/**
 * Derive a human-readable profile name from a filename.
 *
 * Handles:
 *   - CIFA convention: "cifa_p9500_ragphot310_m_bk" → "CIFA P9500 Rag Phot 310 (Matte BK)"
 *   - Adobe convention: "AdobeRGB1998" → "Adobe RGB 1998"
 *   - Generic: insert spaces before capitals and digit groups
 */
function deriveProfileName(fileName: string): string {
  // CIFA media profile convention: cifa_<printer>_<paper>_<ink>
  if (fileName.toLowerCase().startsWith('cifa_')) {
    const parts = fileName.split('_');
    const printer = (parts[1] ?? '').toUpperCase(); // p9500 → P9500
    // Paper name + weight: everything between printer and ink type suffix
    // Ink suffix: m_bk (matte black) or p_bk (photo black)
    const hasMatteBk = fileName.endsWith('_m_bk') || fileName.includes('_m_bk.');
    const hasPhotoBk = fileName.endsWith('_p_bk') || fileName.includes('_p_bk.');
    const inkSuffix = hasMatteBk ? '(Matte BK)' : hasPhotoBk ? '(Photo BK)' : '';

    // Extract paper portion (skip cifa, printer, and ink suffix parts)
    let paperParts = parts.slice(2);
    if (hasMatteBk) paperParts = paperParts.slice(0, -2);
    else if (hasPhotoBk) paperParts = paperParts.slice(0, -2);

    const paperName = paperParts
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')  // camelCase → spaces
      .replace(/(\d+)/g, ' $1 ')              // digits → spaced
      .replace(/\s+/g, ' ')
      .trim();

    return `CIFA ${printer} ${paperName} ${inkSuffix}`.trim();
  }

  // Generic: camelCase → spaces, digit boundaries
  // AdobeRGB1998 → Adobe RGB 1998
  // VideoHD → Video HD
  // ProPhotoRGB → Pro Photo RGB
  return fileName
    .replace(/([a-z])([A-Z])/g, '$1 $2')       // camelCase boundary: "Adobe" + "RGB"
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // consecutive CAPS boundary: "RGB" + "1998" or "SMPTE-C"
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')        // letter→digit: "RGB" + "1998"
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')        // digit→letter: "1998" + "Profile"
    .replace(/\s+/g, ' ')
    .trim();
}

/** Known Canon model identifiers in CIFA filenames.
 *  Canson convention: cifa_iPfpro2600_<paper>_<gsm>.icc  (iPf = imagePROGRAF)
 *  Matches both 'ipfpro2600' and 'pro2600' for flexibility. */
const CANON_CIFA_MODELS = new Set([
  'ipfpro2600', 'ipfpro4600', 'ipfpro6600',  // Canson convention (iPf prefix)
  'pro2600', 'pro4600', 'pro6600',            // short form
]);

/**
 * Derive printer brand from a CIFA filename.
 * Returns 'canon' for Canon imagePROGRAF PRO models, 'epson' for Epson P-series,
 * or null for non-CIFA or unrecognized models.
 */
function deriveCifaBrand(fileName: string): 'canon' | 'epson' | null {
  if (!fileName.toLowerCase().startsWith('cifa_')) return null;
  const parts = fileName.split('_');
  const model = (parts[1] ?? '').toLowerCase();
  if (CANON_CIFA_MODELS.has(model)) return 'canon';
  // Epson convention: p<digits> (p9500, p7570, p5380, etc.)
  if (model.startsWith('p') && /^p\d+$/.test(model)) return 'epson';
  return null;
}

// ── SQL ─────────────────────────────────────────────────────────

const SQL_INSERT = `
  INSERT OR IGNORE INTO efos_icc_profiles
    (profile_id, name, description, color_space, profile_class, rendering_intent,
     file_path, file_size_bytes, sha256, icc_version, pcs, white_point,
     role, status, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
`;

const SQL_GET_BY_SHA = `
  SELECT * FROM efos_icc_profiles WHERE sha256 = ?
`;

const SQL_GET_BY_ID = `
  SELECT * FROM efos_icc_profiles WHERE profile_id = ?
`;

const SQL_LIST = `
  SELECT * FROM efos_icc_profiles
  WHERE status = 'active'
  ORDER BY role, color_space, name
`;

const SQL_LIST_BY_ROLE = `
  SELECT * FROM efos_icc_profiles
  WHERE status = 'active' AND role = ?
  ORDER BY color_space, name
`;

const SQL_LIST_BY_COLORSPACE = `
  SELECT * FROM efos_icc_profiles
  WHERE status = 'active' AND color_space = ?
  ORDER BY role, name
`;

// ── Service ─────────────────────────────────────────────────────

/**
 * Register an ICC profile from a file path.
 *
 * Computes SHA-256, parses ICC header, and inserts into the registry.
 * Idempotent: if a profile with the same SHA-256 exists, returns it.
 */
export function registerProfile(
  db: Database,
  iccDataDir: string,
  args: RegisterProfileArgs,
): RegisterResult {
  const fileBuf = readFileSync(args.filePath);
  const sha256 = createHash('sha256').update(fileBuf).digest('hex');

  // Check for existing by SHA-256
  const existing = db.prepare(SQL_GET_BY_SHA).get(sha256) as IccProfileRecord | undefined;
  if (existing) {
    return {
      profile_id: existing.profile_id,
      name: existing.name,
      color_space: existing.color_space,
      sha256: existing.sha256,
      already_exists: true,
    };
  }

  // Parse header
  const header = parseIccHeader(fileBuf);
  const colorSpace = normalizeColorSpace(header.colorSpace);

  // Derive human-readable name from filename
  const fileName = basename(args.filePath, extname(args.filePath));
  const name = deriveProfileName(fileName);

  // Store relative path from iccDataDir
  const relPath = relative(iccDataDir, args.filePath);

  const profileId = `icc_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
  const t = nowIso();

  db.prepare(SQL_INSERT).run(
    profileId,
    name,
    args.description ?? null,
    colorSpace,
    header.profileClass,
    args.renderingIntent ?? header.renderingIntent,
    relPath,
    fileBuf.length,
    sha256,
    header.version,
    header.pcs,
    null, // white_point — can be extracted from tags later
    args.role,
    t,
    t,
  );

  return { profile_id: profileId, name, color_space: colorSpace, sha256, already_exists: false };
}

/**
 * Bulk-register all ICC profiles from data/icc/ directory structure.
 *
 * Directory convention:
 *   data/icc/rgb/   → role: 'source'
 *   data/icc/cmyk/  → role: 'device'
 *   data/icc/gray/  → role: 'source'
 *   data/icc/proof/ → role: 'proof'
 */
export function seedProfilesFromDisk(
  db: Database,
  iccDataDir: string,
): RegisterResult[] {
  const results: RegisterResult[] = [];

  const roleMap: Record<string, 'source' | 'device' | 'proof' | 'working'> = {
    rgb: 'source',
    cmyk: 'device',
    gray: 'source',
    proof: 'proof',
    media: 'device',   // Layer 3 — printer+substrate media ICC profiles
  };

  for (const subdir of Object.keys(roleMap)) {
    const dirPath = join(iccDataDir, subdir);
    let entries: string[];
    try {
      entries = readdirSync(dirPath);
    } catch {
      continue; // directory doesn't exist — skip
    }

    for (const file of entries) {
      if (!file.toLowerCase().endsWith('.icc')) continue;
      const filePath = join(dirPath, file);

      try {
        const stat = statSync(filePath);
        if (!stat.isFile()) continue;

        const result = registerProfile(db, iccDataDir, {
          filePath,
          role: roleMap[subdir],
        });
        results.push(result);
      } catch (err) {
        // Log but don't fail — one bad profile shouldn't block the rest
        console.error(`Failed to register ICC profile ${filePath}:`, (err as Error).message);
      }
    }
  }

  return results;
}

/**
 * Get a profile by ID.
 */
export function getProfile(db: Database, profileId: string): IccProfileRecord | null {
  return (db.prepare(SQL_GET_BY_ID).get(profileId) as IccProfileRecord) ?? null;
}

/**
 * Get a profile by SHA-256.
 */
export function getProfileBySha256(db: Database, sha256: string): IccProfileRecord | null {
  return (db.prepare(SQL_GET_BY_SHA).get(sha256) as IccProfileRecord) ?? null;
}

/**
 * List all active profiles, optionally filtered.
 */
export function listProfiles(
  db: Database,
  opts?: { role?: string; color_space?: string },
): IccProfileRecord[] {
  if (opts?.role) {
    return db.prepare(SQL_LIST_BY_ROLE).all(opts.role) as IccProfileRecord[];
  }
  if (opts?.color_space) {
    return db.prepare(SQL_LIST_BY_COLORSPACE).all(opts.color_space) as IccProfileRecord[];
  }
  return db.prepare(SQL_LIST).all() as IccProfileRecord[];
}

/**
 * Load ICC profile file bytes by profile_id.
 * Returns the raw .icc file content as a Buffer.
 */
export function loadProfileBytes(
  db: Database,
  iccDataDir: string,
  profileId: string,
): Buffer | null {
  const rec = getProfile(db, profileId);
  if (!rec) return null;

  const absPath = join(iccDataDir, rec.file_path);
  try {
    return readFileSync(absPath);
  } catch {
    return null;
  }
}

/**
 * Get the default color pipeline configuration.
 *
 * Returns per-layer rendering intents (migration 174):
 *   - normalization_intent: Layer 2 (source → working space)
 *   - output_intent: Layer 3 (working space → device)
 *   - rendering_intent: legacy single-value field (backwards compat)
 */
export function getPipelineConfig(db: Database): {
  config_id: string;
  source_profile_id: string | null;
  device_profile_id: string | null;
  proof_profile_id: string | null;
  working_space_profile_id: string | null;
  rendering_intent: string;
  normalization_intent: string;
  output_intent: string;
  black_point_comp: boolean;
  high_res_precalc: boolean;
  mode: string;
  gray_profile_id: string | null;
} | null {
  try {
    const row = db.prepare(
      `SELECT * FROM efos_color_pipeline_config WHERE config_id = 'default'`,
    ).get() as Record<string, unknown> | undefined;

    if (!row) return null;

    // Per-layer intents (migration 174) fall back to the legacy rendering_intent column
    const legacyIntent = (row.rendering_intent as string) ?? 'relative_colorimetric';

    return {
      config_id: row.config_id as string,
      source_profile_id: (row.source_profile_id as string) ?? null,
      device_profile_id: (row.device_profile_id as string) ?? null,
      proof_profile_id: (row.proof_profile_id as string) ?? null,
      working_space_profile_id: (row.working_space_profile_id as string) ?? null,
      rendering_intent: legacyIntent,
      normalization_intent: (row.normalization_intent as string) ?? legacyIntent,
      output_intent: (row.output_intent as string) ?? legacyIntent,
      black_point_comp: !!(row.black_point_comp as number),
      high_res_precalc: !!(row.high_res_precalc as number),
      mode: (row.mode as string) ?? 'identity',
      gray_profile_id: (row.gray_profile_id as string) ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Find the AdobeRGB working space profile in the registry.
 *
 * Searches by name pattern (case-insensitive) for "Adobe" + "RGB" profiles
 * with role = 'source'. Returns the first match.
 */
export function findWorkingSpaceProfile(db: Database): IccProfileRecord | null {
  try {
    const row = db.prepare(`
      SELECT * FROM efos_icc_profiles
      WHERE status = 'active'
        AND color_space = 'RGB'
        AND (name LIKE '%Adobe%RGB%' OR name LIKE '%adobe%rgb%')
      ORDER BY
        CASE WHEN role = 'working' THEN 0
             WHEN role = 'source' THEN 1
             ELSE 2 END,
        created_at ASC
      LIMIT 1
    `).get() as IccProfileRecord | undefined;
    return row ?? null;
  } catch {
    return null;
  }
}

/**
 * Find the default Gray ICC profile in the registry.
 *
 * Searches for active profiles with color_space = 'Gray'.
 * Prefers profiles containing "Gamma 2.2" in the name (Generic Gray Gamma 2.2).
 * This profile is used as the default source profile for grayscale images
 * that don't have an embedded ICC profile.
 */
export function findGrayProfile(db: Database): IccProfileRecord | null {
  try {
    const row = db.prepare(`
      SELECT * FROM efos_icc_profiles
      WHERE status = 'active'
        AND color_space = 'Gray'
      ORDER BY
        CASE WHEN name LIKE '%Gamma 2.2%' THEN 0
             WHEN name LIKE '%gamma%2.2%' THEN 1
             ELSE 2 END,
        created_at ASC
      LIMIT 1
    `).get() as IccProfileRecord | undefined;
    return row ?? null;
  } catch {
    return null;
  }
}

/**
 * Set the default gray profile in the pipeline config.
 *
 * This is used as the source profile for grayscale images without
 * an embedded ICC profile. The Generic Gray Gamma 2.2 profile defines
 * the correct tone reproduction curve for standard grayscale content.
 */
export function setGrayProfile(
  db: Database,
  profileId: string,
): void {
  const t = nowIso();
  db.prepare(`
    UPDATE efos_color_pipeline_config
    SET gray_profile_id = ?, updated_at = ?
    WHERE config_id = 'default'
  `).run(profileId, t);
}

/**
 * List device/media ICC profiles available for output transforms.
 *
 * These are the Layer 3 profiles — printer+substrate combinations.
 * Filters for role='device' profiles in active status.
 * Optionally filters by color space (e.g. 'CMYK' for press profiles).
 */
export function listMediaProfiles(
  db: Database,
  opts?: { color_space?: string },
): IccProfileRecord[] {
  if (opts?.color_space) {
    return db.prepare(`
      SELECT * FROM efos_icc_profiles
      WHERE status = 'active' AND role = 'device' AND color_space = ?
      ORDER BY name
    `).all(opts.color_space) as IccProfileRecord[];
  }
  return db.prepare(`
    SELECT * FROM efos_icc_profiles
    WHERE status = 'active' AND role = 'device'
    ORDER BY color_space, name
  `).all() as IccProfileRecord[];
}

/**
 * Set the working space profile in the pipeline config.
 */
export function setWorkingSpaceProfile(
  db: Database,
  profileId: string,
): void {
  const t = nowIso();
  db.prepare(`
    INSERT INTO efos_color_pipeline_config (config_id, working_space_profile_id, rendering_intent, black_point_comp, high_res_precalc, mode, created_at, updated_at)
    VALUES ('default', ?, 'relative_colorimetric', 1, 1, 'identity', ?, ?)
    ON CONFLICT(config_id) DO UPDATE SET working_space_profile_id = ?, updated_at = ?
  `).run(profileId, t, t, profileId, t);
}

/**
 * Update the pipeline config mode (identity → icc_v1).
 */
export function setPipelineMode(
  db: Database,
  mode: 'identity' | 'icc_v1',
): void {
  const t = nowIso();
  db.prepare(`
    UPDATE efos_color_pipeline_config SET mode = ?, updated_at = ? WHERE config_id = 'default'
  `).run(mode, t);
}

/**
 * Allowed rendering intents for ICC color transforms.
 * Matches the EfosRenderingIntent type in efosRip.ts.
 */
const VALID_INTENTS = new Set([
  'perceptual',
  'relative_colorimetric',
  'absolute_colorimetric',
]);

/**
 * Set per-layer rendering intents on the pipeline config.
 *
 * Supports independent intent selection for each transform layer:
 *   - normalizationIntent: Layer 2 (source ICC → AdobeRGB working space)
 *   - outputIntent: Layer 3 (AdobeRGB → device ICC for printer+substrate)
 *
 * If only one intent is provided, the other is left unchanged.
 * Also updates the legacy `rendering_intent` column to match `outputIntent`
 * for backwards compatibility with code that reads only the single field.
 *
 * @throws if an invalid intent name is provided
 */
export function setRenderingIntents(
  db: Database,
  intents: {
    normalizationIntent?: string;
    outputIntent?: string;
  },
): void {
  // Validate
  if (intents.normalizationIntent && !VALID_INTENTS.has(intents.normalizationIntent)) {
    throw new Error(
      `Invalid normalization intent "${intents.normalizationIntent}". ` +
      `Allowed: ${[...VALID_INTENTS].join(', ')}`,
    );
  }
  if (intents.outputIntent && !VALID_INTENTS.has(intents.outputIntent)) {
    throw new Error(
      `Invalid output intent "${intents.outputIntent}". ` +
      `Allowed: ${[...VALID_INTENTS].join(', ')}`,
    );
  }

  const t = nowIso();
  const sets: string[] = ['updated_at = ?'];
  const vals: unknown[] = [t];

  if (intents.normalizationIntent) {
    sets.unshift('normalization_intent = ?');
    vals.unshift(intents.normalizationIntent);
  }
  if (intents.outputIntent) {
    sets.unshift('output_intent = ?');
    vals.unshift(intents.outputIntent);
    // Keep legacy column in sync with output intent
    sets.unshift('rendering_intent = ?');
    vals.unshift(intents.outputIntent);
  }

  if (sets.length === 1) return; // nothing to update

  db.prepare(
    `UPDATE efos_color_pipeline_config SET ${sets.join(', ')} WHERE config_id = 'default'`,
  ).run(...vals);
}
