/**
 * Register Epson factory ICC profiles from data/icc/media/ into efos_icc_profiles.
 * Run once: node scripts/register-epson-icc.mjs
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

const COLOR_SPACE_MAP = { 'RGB ': 'RGB', 'CMYK': 'CMYK', 'GRAY': 'Gray', 'Lab ': 'Lab', 'XYZ ': 'XYZ' };
const CLASS_MAP = { scnr: 'input', mntr: 'display', prtr: 'output', link: 'link', abst: 'abstract' };
const INTENT_MAP = { 0: 'perceptual', 1: 'relative_colorimetric', 2: 'saturation', 3: 'absolute_colorimetric' };

function parseIccHeader(buf) {
  const vMajor = buf[8];
  const vMinor = (buf[9] >> 4) & 0xf;
  const vBug = buf[9] & 0xf;
  const profileClass = buf.toString('ascii', 12, 16).trim();
  const colorSpace = buf.toString('ascii', 16, 20);
  const pcs = buf.toString('ascii', 20, 24).trim();
  const magic = buf.toString('ascii', 36, 40);
  const intent = buf.readUInt32BE(64) & 0x3;
  return {
    iccVersion: `${vMajor}.${vMinor}.${vBug}`,
    profileClass: CLASS_MAP[profileClass] || profileClass,
    colorSpace: COLOR_SPACE_MAP[colorSpace] || colorSpace.trim(),
    pcs: pcs === 'XYZ' ? 'XYZ' : pcs === 'Lab' ? 'Lab' : pcs,
    renderingIntent: INTENT_MAP[intent] || 'relative_colorimetric',
    valid: magic === 'acsp',
  };
}

function deriveName(filename) {
  // EPSON_SC-P9500_7500_EnhancedMattePaper.icc -> Epson P9570 Enhanced Matte Paper
  let name = filename.replace(/\.icc$/i, '');
  name = name.replace(/^EPSON_SC-P9500_7500_/, '');
  // Insert spaces before capitals: ColdPressBright -> Cold Press Bright
  name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  // Insert space before trailing numbers
  name = name.replace(/([a-zA-Z])(\d)/g, '$1 $2');
  return 'Epson P9570 ' + name;
}

function inferInk(name) {
  const lower = name.toLowerCase();
  // Photo Black: glossy, luster, semigloss, semimatte, baryta, photo paper, satin
  if (/gloss|luster|lustre|semigloss|semimatte|baryta|photo.*paper|satin/i.test(lower)) return 'PK';
  // Matte Black: everything else (matte, canvas, fine art, velvet, washi, watercolor, plain)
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

const files = fs.readdirSync(mediaDir).filter(f => f.startsWith('EPSON_SC-P9500') && f.endsWith('.icc'));
let inserted = 0;

for (const filename of files) {
  const fullPath = path.join(mediaDir, filename);
  const buf = fs.readFileSync(fullPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  const existing = db.prepare('SELECT profile_id FROM efos_icc_profiles WHERE sha256 = ?').get(sha256);
  if (existing) {
    console.log('SKIP (exists):', filename);
    continue;
  }

  const header = parseIccHeader(buf);
  if (!header.valid) {
    console.log('SKIP (invalid):', filename);
    continue;
  }

  const name = deriveName(filename);
  const profileId = 'icc_epson_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const relPath = 'media/' + filename;
  const ink = inferInk(name);

  insert.run(
    profileId, name, `Epson factory ICC — ${name}`,
    header.colorSpace, header.profileClass, header.renderingIntent,
    relPath, buf.length, sha256, header.iccVersion, header.pcs,
    'Epson SureColor P9570', ink,
    now, now, now,
  );

  inserted++;
  console.log('OK:', name, '|', header.colorSpace, header.profileClass, '|', ink, '|', Math.round(buf.length / 1024) + 'KB');
}

console.log('---');
console.log(`Inserted: ${inserted} / ${files.length} Epson profiles`);

const all = db.prepare("SELECT name, ink_set FROM efos_icc_profiles WHERE name LIKE 'Epson P9570%' ORDER BY name").all();
console.log('Total Epson P9570 factory profiles in DB:', all.length);
for (const p of all) {
  console.log(`  [${p.ink_set}] ${p.name}`);
}

db.close();
