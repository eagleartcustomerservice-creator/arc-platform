#!/usr/bin/env node
/**
 * ARC-Core Evidence Bundle Generator
 *
 * Collects provenance artifacts into a dispute-ready evidence directory:
 *   - arc-core.provenance.json
 *   - arc-core.provenance.json.sig (if present)
 *   - keys/marshall-cott-publickey.asc (if present)
 *   - git-tag-verify.txt
 *   - git-log-signatures.txt
 *   - manifest-verify.txt
 *
 * Usage:
 *   npm run evidence:bundle
 *   npm run evidence:bundle -- v1.2.0
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function capture(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', cwd: ROOT, timeout: 30000 });
  } catch (err) {
    return `[command failed: ${cmd}]\n${err.stderr || err.message}\n`;
  }
}

function copyIfExists(src, destDir, destName) {
  const srcPath = path.join(ROOT, src);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(destDir, destName || path.basename(src)));
    return true;
  }
  return false;
}

function main() {
  const args = process.argv.slice(2);

  // Determine version label
  let version = args.find(a => a.startsWith('v'));
  if (!version) {
    // Try to get from latest tag
    try {
      version = execSync('git describe --tags --abbrev=0', { encoding: 'utf8', cwd: ROOT }).trim();
    } catch {
      version = 'untagged';
    }
  }

  const bundleName = `evidence-bundle-${version}`;
  const bundleDir = path.join(ROOT, bundleName);

  if (fs.existsSync(bundleDir)) {
    console.log(`Removing existing bundle: ${bundleName}/`);
    fs.rmSync(bundleDir, { recursive: true });
  }

  fs.mkdirSync(bundleDir, { recursive: true });
  console.log(`\nCreating evidence bundle: ${bundleName}/\n`);

  // 1. Provenance manifest
  const hasManifest = copyIfExists('arc-core.provenance.json', bundleDir);
  console.log(`  arc-core.provenance.json: ${hasManifest ? 'copied' : 'MISSING'}`);

  // 2. Manifest signature
  const hasSig = copyIfExists('arc-core.provenance.json.sig', bundleDir);
  console.log(`  arc-core.provenance.json.sig: ${hasSig ? 'copied' : 'not present'}`);

  // 3. Public key
  const hasKey = copyIfExists('keys/marshall-cott-publickey.asc', bundleDir, 'marshall-cott-publickey.asc');
  console.log(`  marshall-cott-publickey.asc: ${hasKey ? 'copied' : 'not present (key not yet generated)'}`);

  // 4. Git tag verification
  console.log('  git-tag-verify.txt: generating...');
  const tagVerify = version !== 'untagged'
    ? capture(`git tag -v "${version}" 2>&1`)
    : '[no tag specified or found]\n';
  fs.writeFileSync(path.join(bundleDir, 'git-tag-verify.txt'), tagVerify);

  // 5. Git log with signatures (last 25 commits)
  console.log('  git-log-signatures.txt: generating...');
  const logSigs = capture('git log --show-signature -n 25 2>&1');
  fs.writeFileSync(path.join(bundleDir, 'git-log-signatures.txt'), logSigs);

  // 6. Manifest verification
  console.log('  manifest-verify.txt: generating...');
  const manifestVerify = capture('node scripts/generate-provenance.mjs --verify 2>&1');
  fs.writeFileSync(path.join(bundleDir, 'manifest-verify.txt'), manifestVerify);

  // 7. Bundle metadata
  const metadata = {
    bundleVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    tag: version,
    commit: capture('git rev-parse HEAD').trim(),
    bundleContents: fs.readdirSync(bundleDir),
  };
  fs.writeFileSync(
    path.join(bundleDir, 'bundle-metadata.json'),
    JSON.stringify(metadata, null, 2),
  );

  console.log(`\nEvidence bundle created: ${bundleName}/`);
  console.log(`Contents: ${fs.readdirSync(bundleDir).join(', ')}`);
  console.log(`\nThis bundle is suitable for legal proceedings and dispute resolution.\n`);
}

main();
