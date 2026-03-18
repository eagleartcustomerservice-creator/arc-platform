import { FastifyInstance } from 'fastify';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getProvenance, getProvenanceSummary, ARC_CORE_AUTHOR, ARC_CORE_COPYRIGHT } from '../../provenance.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..', '..', '..');

export default async function provenanceRoutes(fastify: FastifyInstance) {
  /**
   * GET /__provenance
   * Admin-only endpoint returning the full provenance manifest,
   * signature status, and verification instructions.
   */
  fastify.get('/__provenance', {
    schema: {
      description: 'Internal provenance and authorship verification endpoint.',
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            author: { type: 'string' },
            copyright: { type: 'string' },
            manifest: { type: 'object' },
            signaturePresent: { type: 'boolean' },
            signature: { type: ['string', 'null'] },
            fileCount: { type: 'number' },
            verify_how: { type: 'array', items: { type: 'string' } },
          },
        },
        404: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            error: { type: 'string' },
          },
        },
      },
    },
    preHandler: async (request, reply) => {
      // Guard: require ops provenance read capability
      const requireCap = (fastify as any).requireCapability;
      if (requireCap) {
        await requireCap('cap:ops.provenance.read')(request, reply);
      }
    },
  }, async (request, reply) => {
    const info = getProvenance();

    if (!info) {
      return reply.code(404).send({
        ok: false,
        error: 'Provenance manifest not found. Run `npm run provenance:gen` to create it.',
      });
    }

    // Read signature if present
    const sigPath = path.join(APP_ROOT, 'arc-core.provenance.json.sig');
    let signature: string | null = null;
    if (fs.existsSync(sigPath)) {
      try {
        signature = fs.readFileSync(sigPath, 'utf8');
      } catch { /* ignore */ }
    }

    // Strip fileHashes and buildEnv from response — keep only identity/integrity fields
    const { fileHashes, buildEnv, ...manifestSummary } = info.manifest;

    // Audit trail: log provenance reads (non-blocking)
    try {
      const auditLog = (fastify as any).adminAuditLog;
      if (auditLog) {
        const actor = (request as any).actor;
        auditLog.logAction({
          actorPersonId: actor?.person_id || 'anonymous',
          actorEmail: actor?.email,
          actionType: 'provenance.read',
          actionCategory: 'security',
          resourceType: 'provenance_manifest',
          resourceId: info.manifest.gitCommit?.slice(0, 12) || 'unknown',
          ipAddress: request.ip,
          userAgent: request.headers['user-agent'],
          requestId: request.id,
          metadata: {
            signaturePresent: info.signaturePresent,
            fileCount: info.manifest.fileCount,
            schemaVersion: info.manifest.schemaVersion,
          },
        });
      }
    } catch {
      // Audit failure must not break the endpoint
    }

    return {
      ok: true,
      author: ARC_CORE_AUTHOR,
      copyright: ARC_CORE_COPYRIGHT,
      manifest: manifestSummary,
      signaturePresent: info.signaturePresent,
      signature,
      fileCount: info.manifest.fileCount,
      verify_how: [
        'Verify signature against manifest using the public key fingerprint in manifest.author.signing_fingerprint or AUTHORS.md',
        'Cross-check manifest.source.git_commit exists in the remote and is signed: git log --show-signature',
        'Cross-check release tag is signed for the deployed version: git tag -v <tag>',
        'GPG verify: gpg --verify arc-core.provenance.json.sig arc-core.provenance.json',
      ],
    };
  });
}
