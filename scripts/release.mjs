#!/usr/bin/env node
/**
 * ARC-Core Canonical Release Script
 *
 * Usage:
 *   npm run release -- v1.2.0
 *   npm run release -- --dry-run v1.2.0
 *
 * Steps:
 *   1. Parse + validate semver version
 *   2. Ensure clean working tree
 *   3. Build (npm run build:app)
 *   4. Generate provenance manifest
 *   5. Attempt GPG detached signature (skip with warning if unavailable)
 *   6. Self-verify manifest
 *   7. Create signed git tag (unless --dry-run)
 *   8. Push tag (unless --dry-run)
 *   9. Print summary
 */
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SEMVER_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\w.]+))?(?:\+([\w.]+))?$/;

function run(cmd, opts = {}) {
  console.log(`  $ ${cmd}`);
  return execSync(cmd, { encoding: 'utf8', cwd: ROOT, stdio: 'inherit', ...opts });
}

function runCapture(cmd) {
  return execSync(cmd, { encoding: 'utf8', cwd: ROOT }).trim();
}

function fail(msg) {
  console.error(`\nError: ${msg}`);
  process.exit(1);
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const version = args.find(a => a.startsWith('v'));

  if (!version) {
    fail('Usage: npm run release -- [--dry-run] v<semver>\n  Example: npm run release -- v1.2.0');
  }

  if (!SEMVER_RE.test(version)) {
    fail(`Invalid semver version: ${version}\n  Expected format: v1.2.3 or v1.2.3-beta.1`);
  }

  console.log(`\nARC-Core Release: ${version}${dryRun ? ' (DRY RUN)' : ''}\n`);

  // Step 1: Check for clean working tree
  console.log('Step 1: Checking working tree...');
  try {
    execSync('git diff-index --quiet HEAD --', { cwd: ROOT });
    console.log('  Working tree is clean.');
  } catch {
    fail('Working tree has uncommitted changes. Commit or stash before releasing.');
  }

  // Step 2: Check tag doesn't already exist
  console.log('Step 2: Checking tag availability...');
  try {
    runCapture(`git rev-parse ${version}`);
    fail(`Tag ${version} already exists.`);
  } catch {
    console.log(`  Tag ${version} is available.`);
  }

  // Step 3: Build
  console.log('Step 3: Building...');
  run('npm run build:app');

  // Step 4: Generate provenance manifest
  console.log('Step 4: Generating provenance manifest...');
  run('npm run provenance:gen');

  // Step 5: Attempt GPG signature
  console.log('Step 5: Signing manifest...');
  const manifestPath = path.join(ROOT, 'arc-core.provenance.json');
  const sigPath = path.join(ROOT, 'arc-core.provenance.json.sig');
  try {
    execSync(`gpg --armor --detach-sign --output "${sigPath}" "${manifestPath}"`, {
      cwd: ROOT,
      stdio: 'inherit',
    });
    console.log('  Manifest signed successfully.');
  } catch {
    console.warn('  Warning: GPG signing failed or unavailable — continuing without signature.');
    console.warn('  To enable signing, ensure GPG is installed and a signing key is configured.');
  }

  // Step 6: Self-verify
  console.log('Step 6: Verifying manifest integrity...');
  run('node scripts/generate-provenance.mjs --verify');

  if (dryRun) {
    console.log('\n--- DRY RUN COMPLETE ---');
    console.log('Steps 7-8 (tag + push) skipped.');
    console.log(`\nTo perform the actual release:\n  npm run release -- ${version}\n`);
    return;
  }

  // Step 7: Create signed tag
  console.log('Step 7: Creating signed git tag...');
  try {
    execSync(
      `git tag -s "${version}" -m "ARC-Core ${version} (Marshall Cott)"`,
      { cwd: ROOT, stdio: 'inherit' },
    );
    console.log(`  Created signed tag: ${version}`);
  } catch {
    // Fall back to annotated (unsigned) tag
    console.warn('  Warning: GPG tag signing failed — creating annotated tag instead.');
    execSync(
      `git tag -a "${version}" -m "ARC-Core ${version} (Marshall Cott)"`,
      { cwd: ROOT, stdio: 'inherit' },
    );
    console.log(`  Created annotated tag: ${version}`);
  }

  // Step 8: Generate evidence bundle (before push, so bundle reflects final state)
  console.log('Step 8: Generating evidence bundle...');
  try {
    run(`node scripts/evidence-bundle.mjs ${version}`);
  } catch {
    console.warn('  Warning: Evidence bundle generation failed — continuing with release.');
  }

  // Step 9: Push tag
  console.log('Step 9: Pushing tag...');
  run(`git push origin "${version}"`);

  // Summary
  const commit = runCapture('git rev-parse HEAD').slice(0, 12);
  const bundleDir = `evidence-bundle-${version}`;
  console.log('\n========================================');
  console.log(`  Release: ${version}`);
  console.log(`  Commit:  ${commit}`);
  console.log(`  Signed:  ${fs.existsSync(sigPath) ? 'yes' : 'no'}`);
  console.log(`  Bundle:  ${fs.existsSync(path.join(ROOT, bundleDir)) ? bundleDir + '/' : 'not generated'}`);
  console.log('========================================');
  console.log('\nVerification commands:');
  console.log(`  git tag -v ${version}`);
  console.log(`  gpg --verify arc-core.provenance.json.sig arc-core.provenance.json`);
  console.log(`  node scripts/generate-provenance.mjs --verify`);
  console.log(`\nEvidence bundle: ${bundleDir}/`);
  console.log('Upload the bundle contents to GitHub Release assets or your evidence vault.\n');
}

main();
