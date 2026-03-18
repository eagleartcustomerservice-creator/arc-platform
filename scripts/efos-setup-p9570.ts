#!/usr/bin/env node
/**
 * EFOS P9570 Print Setup Script
 *
 * One-shot setup that prepares the system for real printing:
 *   1. Runs pending DB migrations (including 173, 174)
 *   2. Seeds all ICC profiles from data/icc/ into the registry
 *   3. Identifies the AdobeRGB working space profile
 *   4. Sets pipeline mode to icc_v1 with per-layer rendering intents
 *   5. Creates and activates a transport profile for the Epson P9570
 *   6. Links the selected media ICC profile to the transport profile
 *   7. Verifies the CUPS queue exists
 *
 * Usage:
 *   npx tsx scripts/efos-setup-p9570.ts [--media <profile-name-substring>] [--intent <intent>] [--dpi <300|360|600>]
 *
 * Defaults:
 *   --media  ragphot310_m_bk   (CIFA P9500 Rag Photographique 310 Matte BK)
 *   --intent perceptual         (Layer 3 output intent — best for fine art)
 *   --dpi    360                (native Epson P9570 resolution)
 */

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { migrate } from '../src/db/migrate.js';
import {
  seedProfilesFromDisk,
  findWorkingSpaceProfile,
  findGrayProfile,
  listMediaProfiles,
  setWorkingSpaceProfile,
  setGrayProfile,
  setPipelineMode,
  setRenderingIntents,
  getPipelineConfig,
} from '../src/services/efosIccProfileService.js';
import EfosTransportService from '../src/services/efosTransportService.js';

// ── Parse CLI args ──────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const opts: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length) {
      opts[args[i].slice(2)] = args[++i];
    }
  }
  return {
    mediaFilter: opts.media ?? 'ragphot310_m_bk',
    outputIntent: opts.intent ?? 'perceptual',
    normalizationIntent: opts['norm-intent'] ?? 'relative_colorimetric',
    dpi: Number(opts.dpi ?? '360') as 300 | 360 | 600,
  };
}

const opts = parseArgs();
const iccDataDir = path.join(process.cwd(), 'data', 'icc');
const CUPS_QUEUE = 'EPSON_SC_P9570';
const PRINTER_MODEL = 'EPSON_SC_P9570';

// ── 1. Migrate ──────────────────────────────────────────────────────

console.log('\n═══════════════════════════════════════════════════════');
console.log('  EFOS P9570 Print Setup');
console.log('═══════════════════════════════════════════════════════\n');

console.log('Step 1 — Running DB migrations...');
const db = migrate();
console.log('  ✓ Migrations complete\n');

// ── 2. Seed ICC profiles ────────────────────────────────────────────

console.log('Step 2 — Seeding ICC profiles from data/icc/...');
const seedResults = seedProfilesFromDisk(db, iccDataDir);
const newProfiles = seedResults.filter((r) => !r.already_exists);
const existingProfiles = seedResults.filter((r) => r.already_exists);
console.log(`  ✓ ${seedResults.length} profiles processed (${newProfiles.length} new, ${existingProfiles.length} existing)`);

// Show breakdown by type
const bySpace: Record<string, number> = {};
for (const r of seedResults) {
  bySpace[r.color_space] = (bySpace[r.color_space] ?? 0) + 1;
}
for (const [space, count] of Object.entries(bySpace)) {
  console.log(`    ${space}: ${count} profiles`);
}
console.log();

// ── 3. Identify working space (AdobeRGB) ────────────────────────────

console.log('Step 3 — Locating AdobeRGB working space profile...');
const workingSpace = findWorkingSpaceProfile(db);
if (!workingSpace) {
  console.error('  ✗ ERROR: AdobeRGB profile not found in registry!');
  console.error('    Expected: data/icc/rgb/AdobeRGB1998.icc');
  process.exit(1);
}
console.log(`  ✓ Found: "${workingSpace.name}" (${workingSpace.profile_id})`);
console.log(`    SHA-256: ${workingSpace.sha256.substring(0, 16)}...`);
console.log(`    Color space: ${workingSpace.color_space}, PCS: ${workingSpace.pcs}\n`);

// Set as working space in pipeline config
setWorkingSpaceProfile(db, workingSpace.profile_id);

// ── 3b. Locate and configure default gray profile ────────────────

console.log('Step 3b — Locating Generic Gray Gamma 2.2 profile...');
const grayProfile = findGrayProfile(db);
if (!grayProfile) {
  console.warn('  ⚠ Gray profile not found — grayscale images will use identity normalization');
  console.warn('    Expected: data/icc/gray/Generic Gray Gamma 2.2 Profile.icc');
} else {
  console.log(`  ✓ Found: "${grayProfile.name}" (${grayProfile.profile_id})`);
  console.log(`    SHA-256: ${grayProfile.sha256.substring(0, 16)}...`);
  console.log(`    Color space: ${grayProfile.color_space}, PCS: ${grayProfile.pcs}`);
  setGrayProfile(db, grayProfile.profile_id);
  console.log(`  ✓ Set as default gray profile for grayscale source normalization\n`);
}

// ── 4. Select media ICC profile ─────────────────────────────────────

console.log(`Step 4 — Selecting media ICC profile (filter: "${opts.mediaFilter}")...`);
const mediaProfiles = listMediaProfiles(db);
console.log(`  ${mediaProfiles.length} device/media profiles available`);

// Find the matching profile
const mediaMatch = mediaProfiles.find((p) =>
  p.file_path.toLowerCase().includes(opts.mediaFilter.toLowerCase()) ||
  p.name.toLowerCase().includes(opts.mediaFilter.toLowerCase()),
);

if (!mediaMatch) {
  console.error(`  ✗ ERROR: No media profile matching "${opts.mediaFilter}"`);
  console.log('\n  Available media profiles:');
  for (const p of mediaProfiles.slice(0, 15)) {
    console.log(`    - ${p.name} (${p.file_path})`);
  }
  if (mediaProfiles.length > 15) {
    console.log(`    ... and ${mediaProfiles.length - 15} more`);
  }
  console.log('\n  Re-run with: --media <substring>');
  process.exit(1);
}

console.log(`  ✓ Selected: "${mediaMatch.name}"`);
console.log(`    Profile ID: ${mediaMatch.profile_id}`);
console.log(`    File: ${mediaMatch.file_path}`);
console.log(`    Color space: ${mediaMatch.color_space}, PCS: ${mediaMatch.pcs}\n`);

// ── 5. Configure pipeline ───────────────────────────────────────────

console.log('Step 5 — Configuring color pipeline...');
setPipelineMode(db, 'icc_v1');
setRenderingIntents(db, {
  normalizationIntent: opts.normalizationIntent,
  outputIntent: opts.outputIntent,
});

const pipelineCfg = getPipelineConfig(db);
console.log(`  ✓ Pipeline mode: ${pipelineCfg?.mode}`);
console.log(`  ✓ Normalization intent (Layer 2): ${pipelineCfg?.normalization_intent}`);
console.log(`  ✓ Output intent (Layer 3): ${pipelineCfg?.output_intent}`);
console.log(`  ✓ Black point compensation: ${pipelineCfg?.black_point_comp ? 'ON' : 'OFF'}`);
console.log(`  ✓ Working space: ${workingSpace.name}\n`);

// ── 6. Create transport profile ─────────────────────────────────────

console.log(`Step 6 — Creating transport profile for ${PRINTER_MODEL}...`);
const transportService = new EfosTransportService(db);

// Check if one already exists for this printer+media+DPI combo
const existing = transportService.listProfiles({
  printer_model: PRINTER_MODEL,
});
const matchingExisting = existing.find((p) =>
  p.dpi_x === opts.dpi &&
  p.dpi_y === opts.dpi &&
  p.media_icc_profile_id === mediaMatch.profile_id,
);

let transportProfileId: string;

if (matchingExisting) {
  console.log(`  ○ Existing profile found: ${matchingExisting.transport_profile_id} (status: ${matchingExisting.status})`);
  transportProfileId = matchingExisting.transport_profile_id;

  // Activate if still in draft
  if (matchingExisting.status === 'draft') {
    transportService.activateProfile(transportProfileId);
    console.log(`  ✓ Activated existing profile`);
  }
} else {
  // Determine ink type from profile name for lp_options
  const isMatte = mediaMatch.file_path.includes('_m_bk') || mediaMatch.name.includes('Matte BK');
  const inkType = isMatte ? 'Matte' : 'Photo';

  transportProfileId = transportService.createProfile({
    printer_model: PRINTER_MODEL,
    driver: 'epson-escpr2',
    connection: 'usb',
    media_key: path.basename(mediaMatch.file_path, '.icc'),
    dpi_x: opts.dpi,
    dpi_y: opts.dpi,
    raster_format: 'rgb8',
    lp_options_json: JSON.stringify({
      MediaType: `Fine Art ${inkType}`,
      ColorModel: 'RGB',
      Quality: 'High',
    }),
    description: `${PRINTER_MODEL} @ ${opts.dpi}dpi — ${mediaMatch.name}`,
    media_icc_profile_id: mediaMatch.profile_id,
  });

  console.log(`  ✓ Created profile: ${transportProfileId}`);

  // Activate immediately
  transportService.activateProfile(transportProfileId);
  console.log(`  ✓ Activated`);
}

const finalProfile = transportService.getProfile(transportProfileId);
console.log(`  Profile details:`);
console.log(`    Printer: ${finalProfile?.printer_model}`);
console.log(`    Connection: ${finalProfile?.connection}`);
console.log(`    DPI: ${finalProfile?.dpi_x}×${finalProfile?.dpi_y}`);
console.log(`    Media key: ${finalProfile?.media_key}`);
console.log(`    Media ICC: ${finalProfile?.media_icc_profile_id}`);
console.log(`    Status: ${finalProfile?.status}`);
console.log(`    lp_options: ${finalProfile?.lp_options_json}\n`);

// ── 7. Verify CUPS queue ────────────────────────────────────────────

console.log(`Step 7 — Verifying CUPS queue "${CUPS_QUEUE}"...`);
try {
  const output = execFileSync('lpstat', ['-p', CUPS_QUEUE], { encoding: 'utf-8' });
  console.log(`  ✓ CUPS queue found: ${output.trim()}`);
} catch {
  console.warn(`  ⚠ CUPS queue "${CUPS_QUEUE}" not found or not responding`);
  console.warn('    The transport profile is ready, but printing will fail without the queue.');
  console.warn('    To add it: System Settings → Printers & Scanners → Add Printer');
}

// ── Summary ─────────────────────────────────────────────────────────

console.log('\n═══════════════════════════════════════════════════════');
console.log('  Setup Complete');
console.log('═══════════════════════════════════════════════════════');
console.log(`
  Transport Profile: ${transportProfileId}
  Pipeline Mode:     icc_v1 (three-layer ICC)
  Working Space:     AdobeRGB (1998)
  Gray Profile:      ${grayProfile ? grayProfile.name : '(none)'}
  Media Profile:     ${mediaMatch.name}
  Output Intent:     ${opts.outputIntent}
  Norm. Intent:      ${opts.normalizationIntent}
  DPI:               ${opts.dpi}×${opts.dpi}
  CUPS Queue:        ${CUPS_QUEUE}

  To submit a test print:
    POST /v1/efos/rip/jobs
    {
      "sourceFilePath": "/path/to/artwork.tiff",
      "dpiX": ${opts.dpi},
      "dpiY": ${opts.dpi},
      "transportProfileId": "${transportProfileId}",
      "engineBuildId": "setup-test-001"
    }

  To enable the background worker:
    EFOS_RIP_WORKER_ENABLED=true EFOS_RIP_WORKER_DRY_RUN=false npm start

  To run a single job manually:
    POST /v1/efos/rip/jobs/:id/claim
    POST /v1/efos/rip/jobs/:id/process
`);

db.close();
