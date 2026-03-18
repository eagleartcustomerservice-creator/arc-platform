/**
 * Gate: Node Runtime Consistency
 *
 * Enforces Node version alignment across:
 *  - runtime (process.versions.node)
 *  - .nvmrc / .node-version
 *  - package engines for root/web/chain
 *
 * Override (emergency only): ARC_ALLOW_NODE_VERSION_MISMATCH=1
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OVERRIDE = process.env.ARC_ALLOW_NODE_VERSION_MISMATCH === '1';

function readText(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), 'utf8').trim();
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function parseSemverInput(value) {
  const cleaned = String(value).trim().replace(/^v/, '');
  const parts = cleaned.split('.');
  if (parts.length < 1 || parts.length > 3) {
    return null;
  }

  const parsed = parts.map(part => Number.parseInt(part, 10));
  if (parsed.some(part => !Number.isInteger(part) || part < 0)) {
    return null;
  }

  const [major, minor = 0, patch = 0] = parsed;
  return {
    major,
    minor,
    patch,
    normalized: `${major}.${minor}.${patch}`,
  };
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  return 0;
}

function fail(message) {
  console.error(`GATE FAIL: node-version — ${message}`);
  process.exit(1);
}

const nvmrc = readText('.nvmrc');
const nodeVersionFile = readText('.node-version');
const required = parseSemverInput(nvmrc);
const nodeVersionParsed = parseSemverInput(nodeVersionFile);
const runtime = parseSemverInput(process.versions.node);

if (!required) {
  fail(`.nvmrc is invalid (${nvmrc})`);
}
if (!nodeVersionParsed) {
  fail(`.node-version is invalid (${nodeVersionFile})`);
}
if (nvmrc !== nodeVersionFile) {
  fail(`.nvmrc (${nvmrc}) and .node-version (${nodeVersionFile}) must match`);
}

const expectedRange = `>=${required.normalized} <${required.major + 1}.0.0`;
const manifests = [
  { name: 'root', path: 'package.json' },
  { name: 'web', path: 'web/package.json' },
  { name: 'chain', path: 'chain/package.json' },
];

for (const manifest of manifests) {
  const pkg = readJson(manifest.path);
  const actualRange = pkg?.engines?.node;
  if (actualRange !== expectedRange) {
    fail(
      `${manifest.name} engines.node must be "${expectedRange}" (found "${actualRange ?? 'undefined'}")`,
    );
  }
}

if (!runtime) {
  fail(`unable to parse runtime version: ${process.versions.node}`);
}

const maxExclusive = { major: required.major + 1, minor: 0, patch: 0 };
const tooLow = compareSemver(runtime, required) < 0;
const tooHigh = compareSemver(runtime, maxExclusive) >= 0;

if (tooLow || tooHigh) {
  const message =
    `runtime ${runtime.normalized} does not satisfy required range ${expectedRange}. ` +
    `Run: nvm use ${nvmrc}`;
  if (OVERRIDE) {
    console.warn(`GATE WARN: node-version override enabled — ${message}`);
    console.warn('GATE WARN: remove ARC_ALLOW_NODE_VERSION_MISMATCH=1 for strict enforcement');
  } else {
    fail(message);
  }
}

console.log(
  `GATE PASS: node-version (runtime=${runtime.normalized}, required=${required.normalized}, engines=${expectedRange})`,
);
