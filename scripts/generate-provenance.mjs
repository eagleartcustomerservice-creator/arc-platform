#!/usr/bin/env node
/**
 * ARC-Core Provenance Manifest Generator
 *
 * Produces arc-core.provenance.json with:
 * - Canonical JSON (sorted keys) for deterministic hashing
 * - SHA-256 file hashes for all tracked source files
 * - Manifest integrity digest (hash of the manifest body itself)
 * - Schema version for forward compatibility
 * - Optional signing via PROVENANCE_SIGN_CMD
 * - Verification mode via --verify flag
 */
import { execSync } from 'child_process';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_SCHEMA_VERSION = '2.0.0';

// Source directories to hash (skip node_modules, dist, uploads, etc.)
const SOURCE_GLOBS = [
  'src/**',
  'packages/**/src/**',
  'db/migrations/**',
  'scripts/**',
  'web/**/app/**',
  'web/**/components/**',
  'web/**/lib/**',
  'web/**/hooks/**',
  'package.json',
  'package-lock.json',
  'tsconfig*.json',
  'AUTHORS.md',
  'COPYRIGHT.md',
  'LICENSE.md',
  'NOTICE',
  'PROVENANCE.md',
];

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function git(cmd) {
  return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();
}

/** Canonical JSON: sorted keys, deterministic output */
function canonicalStringify(obj) {
  return JSON.stringify(obj, (_, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.keys(v).sort().reduce((sorted, key) => {
        sorted[key] = v[key];
        return sorted;
      }, {});
    }
    return v;
  }, 2);
}

function getSourceFiles(repoRoot) {
  // Use git ls-files with pathspecs for targeted hashing
  const pathspecs = SOURCE_GLOBS.map(g => `'${g}'`).join(' ');
  try {
    const files = execSync(`git ls-files -- ${pathspecs}`, {
      encoding: 'utf8',
      cwd: repoRoot,
    }).trim().split('\n').filter(Boolean);
    return files;
  } catch {
    // Fallback: hash all tracked files
    console.warn('Warning: pathspec filtering failed, hashing all tracked files');
    return git('ls-files').split('\n').filter(Boolean);
  }
}

function verifyManifest(repoRoot) {
  const manifestPath = path.join(repoRoot, 'arc-core.provenance.json');
  if (!fs.existsSync(manifestPath)) {
    console.error('No manifest found at', manifestPath);
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const files = Object.keys(manifest.fileHashes || {});
  let mismatches = 0;
  let missing = 0;

  for (const f of files) {
    const fullPath = path.join(repoRoot, f);
    if (!fs.existsSync(fullPath)) {
      console.error(`  MISSING: ${f}`);
      missing++;
      continue;
    }
    const actual = sha256(fs.readFileSync(fullPath));
    if (actual !== manifest.fileHashes[f]) {
      console.error(`  CHANGED: ${f}`);
      console.error(`    manifest: ${manifest.fileHashes[f]}`);
      console.error(`    actual:   ${actual}`);
      mismatches++;
    }
  }

  if (mismatches === 0 && missing === 0) {
    console.log(`Verified: all ${files.length} file hashes match manifest.`);
    console.log(`Manifest commit: ${manifest.gitCommit}`);
    console.log(`Manifest timestamp: ${manifest.timestamp}`);
    console.log(`Integrity digest: ${manifest.integrityDigest}`);
    process.exit(0);
  } else {
    console.error(`Verification failed: ${mismatches} changed, ${missing} missing (of ${files.length})`);
    process.exit(1);
  }
}

async function main() {
  const repoRoot = path.resolve(__dirname, '..');
  const args = process.argv.slice(2);

  if (args.includes('--verify')) {
    verifyManifest(repoRoot);
    return;
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const commit = git('rev-parse HEAD');
  const tree = git('rev-parse HEAD^{tree}');
  const branch = git('rev-parse --abbrev-ref HEAD');
  const authorEmail = process.env.PROVENANCE_AUTHOR_ID || git('config user.email') || 'unknown';
  const timestamp = new Date().toISOString();

  // Check for dirty working tree
  let dirty = false;
  try {
    execSync('git diff-index --quiet HEAD --', { cwd: repoRoot });
  } catch {
    dirty = true;
  }

  if (dirty) {
    console.warn('Warning: working tree has uncommitted changes. Manifest will reflect disk state, not HEAD.');
  }

  // Hash source files only (not every tracked file)
  const files = getSourceFiles(repoRoot);
  const fileHashes = {};
  let hashErrors = 0;
  for (const f of files) {
    try {
      const buf = fs.readFileSync(path.join(repoRoot, f));
      fileHashes[f] = sha256(buf);
    } catch (e) {
      console.warn(`  Warning: could not hash ${f}: ${e.message}`);
      hashErrors++;
    }
  }

  const manifestBody = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    repo: pkg.name || path.basename(repoRoot),
    origin: typeof pkg.repository === 'string'
      ? pkg.repository
      : pkg.repository?.url || null,
    version: pkg.version || null,
    gitCommit: commit,
    gitTree: tree,
    gitBranch: branch,
    gitDirty: dirty,
    authorIdentity: authorEmail,
    authorName: 'Marshall Cott',
    copyright: `Copyright (c) 2024-${new Date().getFullYear()} Marshall Cott. All rights reserved.`,
    timestamp,
    buildEnv: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      ci: !!process.env.CI,
      ciProvider: process.env.GITHUB_ACTIONS ? 'github-actions' :
                  process.env.GITLAB_CI ? 'gitlab-ci' :
                  process.env.CI ? 'unknown' : null,
    },
    fileCount: Object.keys(fileHashes).length,
    fileHashes,
  };

  // Compute integrity digest over the canonical manifest (before adding the digest itself)
  const canonicalBody = canonicalStringify(manifestBody);
  const integrityDigest = sha256(Buffer.from(canonicalBody, 'utf8'));
  manifestBody.integrityDigest = integrityDigest;

  const outPath = path.join(repoRoot, 'arc-core.provenance.json');
  fs.writeFileSync(outPath, canonicalStringify(manifestBody), 'utf8');
  console.log(`Wrote ${outPath}`);
  console.log(`  Version: ${manifestBody.version}`);
  console.log(`  Commit: ${commit.slice(0, 12)}`);
  console.log(`  Files hashed: ${manifestBody.fileCount}`);
  console.log(`  Integrity: ${integrityDigest.slice(0, 16)}...`);
  if (hashErrors > 0) {
    console.warn(`  ${hashErrors} file(s) could not be hashed`);
  }

  // Optional signing hook
  const signCmd = process.env.PROVENANCE_SIGN_CMD;
  if (signCmd) {
    console.log('Running signing command...');
    execSync(signCmd, { stdio: 'inherit', cwd: repoRoot });
    console.log('Signing complete.');
  }

  // Copy into dist-app if present
  const distTarget = path.join(repoRoot, 'dist-app');
  if (fs.existsSync(distTarget)) {
    fs.copyFileSync(outPath, path.join(distTarget, 'arc-core.provenance.json'));
    const sigPath = path.join(repoRoot, 'arc-core.provenance.json.sig');
    if (fs.existsSync(sigPath)) {
      fs.copyFileSync(sigPath, path.join(distTarget, 'arc-core.provenance.json.sig'));
    }
    console.log(`Copied manifest (+ sig if present) into ${distTarget}/`);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
