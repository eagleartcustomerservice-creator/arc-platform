import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ProvenanceManifest {
  schemaVersion: string;
  repo: string;
  origin: string | null;
  version: string | null;
  gitCommit: string;
  gitTree: string;
  gitBranch: string;
  gitDirty: boolean;
  authorIdentity: string;
  authorName: string;
  copyright: string;
  timestamp: string;
  buildEnv: {
    nodeVersion: string;
    platform: string;
    arch: string;
    ci: boolean;
    ciProvider: string | null;
  };
  fileCount: number;
  fileHashes: Record<string, string>;
  integrityDigest: string;
}

export interface ProvenanceInfo {
  manifest: ProvenanceManifest;
  signaturePresent: boolean;
  manifestPath: string;
}

// Resolve app root: go up from src/ to repo root
const APP_ROOT = path.resolve(__dirname, '..');

const MANIFEST_NAME = 'arc-core.provenance.json';
const SIGNATURE_NAME = 'arc-core.provenance.json.sig';

let cachedManifest: ProvenanceManifest | null | undefined;

/**
 * Load the provenance manifest from a deterministic location relative
 * to the application root (not process.cwd(), which is unreliable in
 * containers, PM2, systemd, etc.).
 */
export function getProvenance(): ProvenanceInfo | null {
  if (cachedManifest === undefined) {
    const manifestPath = path.join(APP_ROOT, MANIFEST_NAME);
    if (fs.existsSync(manifestPath)) {
      try {
        cachedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      } catch {
        cachedManifest = null;
      }
    } else {
      cachedManifest = null;
    }
  }

  if (!cachedManifest) return null;

  const sigPath = path.join(APP_ROOT, SIGNATURE_NAME);
  return {
    manifest: cachedManifest,
    signaturePresent: fs.existsSync(sigPath),
    manifestPath: path.join(APP_ROOT, MANIFEST_NAME),
  };
}

/**
 * Lightweight summary for health-check / banner embedding.
 * Excludes file hashes to keep payloads small.
 */
export function getProvenanceSummary() {
  const info = getProvenance();
  if (!info) return null;
  const { fileHashes, ...rest } = info.manifest;
  return {
    ...rest,
    signaturePresent: info.signaturePresent,
  };
}

/** Constants embedded in the binary for quick identity assertion */
export const ARC_CORE_AUTHOR = 'Marshall Cott';
export const ARC_CORE_COPYRIGHT = '(c) 2024-2026 Marshall Cott. All rights reserved.';
