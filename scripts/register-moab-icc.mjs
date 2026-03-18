/**
 * Register MOAB ICC profiles from data/icc/media/ into efos_icc_profiles.
 * Run once: node scripts/register-moab-icc.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

const db = new Database('db/arc.sqlite');
const mediaDir = 'data/icc/media';
const now = new Date().toISOString();

// ICC header maps
const COLOR_SPACE_MAP = { 'RGB ': 'RGB', 'CMYK': 'CMYK', 'GRAY': 'Gray', 'Lab ': 'Lab', 'XYZ ': 'XYZ' };
const CLASS_MAP = { scnr: 'input', mntr: 'display', prtr: 'output', link: 'link', abst: 'abstract' };
const INTENT_MAP = { 0: 'perceptual', 1: 'relative_colorimetric', 2: 'saturation', 3: 'absolute_colorimetric' };

function parseIccHeader(buf) {
  const vMajor = buf[8];
  const vMinor = (buf[9] >> 4) & 0xf;
  const vBug = buf[9] & 0xf;
  const iccVersion = `${vMajor}.${vMinor}.${vBug}`;

  const profileClass = buf.toString('ascii', 12, 16).trim();
  const colorSpace = buf.toString('ascii', 16, 20);
  const pcs = buf.toString('ascii', 20, 24).trim();
  const magic = buf.toString('ascii', 36, 40);
  const intent = buf.readUInt32BE(64) & 0x3;

  return {
    iccVersion,
    profileClass: CLASS_MAP[profileClass] || profileClass,
    colorSpace: COLOR_SPACE_MAP[colorSpace] || colorSpace.trim(),
    pcs: pcs === 'XYZ' ? 'XYZ' : pcs === 'Lab' ? 'Lab' : pcs,
    renderingIntent: INTENT_MAP[intent] || 'relative_colorimetric',
    valid: magic === 'acsp',
  };
}

function deriveName(filename) {
  return filename.replace(/\.icc$/i, '');
}

function inferInk(name) {
  const lower = name.toLowerCase();
  // Photo Black papers (glossy/luster/baryta/metallic/pearl)
  if (/lust|pearl|metallic|gloss|baryta|satin|pl260/i.test(lower)) return 'PK';
  // Everything else is Matte Black
  return 'MK';
}

const insert = db.prepare(`
  INSERT OR IGNORE INTO efos_icc_profiles
    (profile_id, name, description, color_space, profile_class, rendering_intent,
     file_path, file_size_bytes, sha256, icc_version, pcs, white_point,
     role, status, approval_status, source_kind, printer_family, ink_set,
     created_at, updated_at, verified_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'device', 'active', 'approved', 'vendor', ?, ?, ?, ?, ?)
`);

const files = fs.readdirSync(mediaDir).filter(f => f.toLowerCase().includes('moab') && f.endsWith('.icc'));
let inserted = 0;

for (const filename of files) {
  const fullPath = path.join(mediaDir, filename);
  const buf = fs.readFileSync(fullPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  // Skip duplicates
  const existing = db.prepare('SELECT profile_id FROM efos_icc_profiles WHERE sha256 = ?').get(sha256);
  if (existing) {
    console.log('SKIP (exists):', filename);
    continue;
  }

  const header = parseIccHeader(buf);
  if (!header.valid) {
    console.log('SKIP (invalid ICC):', filename);
    continue;
  }

  const name = deriveName(filename);
  const profileId = 'icc_moab_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const relPath = 'media/' + filename;
  const ink = inferInk(name);

  insert.run(
    profileId, name, `MOAB ${name} — Epson SureColor P9570`,
    header.colorSpace, header.profileClass, header.renderingIntent,
    relPath, buf.length, sha256, header.iccVersion, header.pcs,
    'Epson SureColor P9570', ink,
    now, now, now,
  );

  inserted++;
  console.log('OK:', name, '|', header.colorSpace, header.profileClass, '|', ink, '|', Math.round(buf.length / 1024) + 'KB');
}

console.log('---');
console.log(`Inserted: ${inserted} / ${files.length} MOAB profiles`);

// Verify
const total = db.prepare("SELECT COUNT(*) as c FROM efos_icc_profiles WHERE name LIKE '%MOAB%'").get();
console.log('Total MOAB profiles in DB:', total.c);

// List all device profiles for confirmation
const all = db.prepare("SELECT profile_id, name, ink_set, approval_status FROM efos_icc_profiles WHERE name LIKE '%MOAB%' ORDER BY name").all();
for (const p of all) {
  console.log(`  ${p.approval_status === 'approved' ? '✓' : '○'} ${p.name}  [${p.ink_set}]`);
}

db.close();
