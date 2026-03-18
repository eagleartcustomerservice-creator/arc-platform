import { FastifyPluginAsync } from 'fastify';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import CertificationService from '../services/certification.js';
import CertificatePDFService from '../services/certificatePDF.js';
import { issueCertificationSchema } from '../schemas/index.js';
import { CertificationRevocationService } from '../services/certificationRevocation.js';
import { CAPABILITIES } from '../auth/capabilities.js';

type VerificationInput = {
  identifier?: string;
  qr_code_hash?: string;
  certificate_number?: string;
  qr_payload?: string;
};

function resolveIdentifier(input: VerificationInput): string {
  const explicit = typeof input.identifier === 'string' ? input.identifier.trim() : '';
  if (explicit.length > 0) return explicit;

  const qrHash = typeof input.qr_code_hash === 'string' ? input.qr_code_hash.trim() : '';
  if (qrHash.length > 0) return qrHash;

  const certNumber = typeof input.certificate_number === 'string' ? input.certificate_number.trim() : '';
  if (certNumber.length > 0) return certNumber;

  const qrPayload = typeof input.qr_payload === 'string' ? input.qr_payload.trim() : '';
  if (qrPayload.length > 0) return qrPayload;

  return '';
}

function inferVerificationMethod(input: VerificationInput): 'qr_scan' | 'web_lookup' {
  if (typeof input.qr_code_hash === 'string' && input.qr_code_hash.trim().length > 0) {
    return 'qr_scan';
  }

  const payload = typeof input.qr_payload === 'string' ? input.qr_payload.trim() : '';
  if (payload.length > 0) return 'qr_scan';

  return 'web_lookup';
}

const certificationRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /ops/certifications - Issue new certification
  fastify.post('/ops/certifications', { schema: { body: issueCertificationSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    return executeMutation(
      ctx,
      {
        requiredScopes: ['certification:issue', 'admin'],
        schema: issueCertificationSchema,
        objectType: 'optical_certification',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const certificationService = new CertificationService(db, ctx.logger);

        const certification = await certificationService.issueCertificate({
          masterId: validatedData.master_id,
          captureData: {
            lightTemperature: validatedData.light_temperature,
            colorProfile: validatedData.color_profile,
            cameraSystem: validatedData.camera_system,
            lensSpec: validatedData.lens_spec,
            polarizationApplied: validatedData.polarization_applied || false,
            dynamicRangeStops: validatedData.dynamic_range_stops,
            colorAccuracyDeltaE: validatedData.color_accuracy_delta_e,
            resolutionPPI: validatedData.resolution_ppi,
            sharpnessScore: validatedData.sharpness_score,
            grainPreservationScore: validatedData.grain_preservation_score,
          },
          technicianPersonId: ctx.actor.actor_person_id,
          printAuthorized: validatedData.print_authorized,
          maxEditionSize: validatedData.max_edition_size,
          commercialLicenseEligible: validatedData.commercial_license_eligible,
        });

        return {
          objectId: certification.certificateId,
          action: 'issue',
          afterSnapshot: certification,
        };
      },
    );
  });

  // GET /ops/certifications/:cert_id - Lookup certificate by certificate_id
  fastify.get('/ops/certifications/:cert_id', async (request, reply) => {
    const { cert_id } = request.params as { cert_id: string };
    const db = (fastify as any).db;

    const certificationService = new CertificationService(db, request.log);
    const cert = certificationService.getCertificationById(cert_id);

    if (!cert) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Certificate '${cert_id}' not found`,
      });
    }

    return reply.send({
      ok: true,
      data: cert,
    });
  });

  // GET /ops/certifications/master/:master_id - Get certification for master asset
  fastify.get('/ops/certifications/master/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const db = (fastify as any).db;

    const certificationService = new CertificationService(db, request.log);
    const cert = certificationService.getCertification(master_id);

    if (!cert) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `No certification found for master asset '${master_id}'`,
      });
    }

    return reply.send({
      ok: true,
      data: cert,
    });
  });

  // Public verification endpoint (supports JSON body for scanners).
  fastify.post('/public/verify-certificate', async (request, reply) => {
    const db = (fastify as any).db;
    const input = (request.body || {}) as VerificationInput;
    const identifier = resolveIdentifier(input);

    if (!identifier) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'Provide identifier, qr_code_hash, certificate_number, or qr_payload',
      });
    }

    const certificationService = new CertificationService(db, request.log);
    const result = certificationService.verifyCertificate(identifier, inferVerificationMethod(input), request.ip);

    if (!result) {
      return reply.send({
        ok: true,
        valid: false,
        message: 'Certificate not found or invalid',
      });
    }

    return reply.send({
      ok: true,
      ...result,
    });
  });

  // Public verification endpoint (supports direct QR URL query).
  fastify.get('/public/verify-certificate', async (request, reply) => {
    const db = (fastify as any).db;
    const query = (request.query || {}) as VerificationInput;
    const identifier = resolveIdentifier(query);

    if (!identifier) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'Provide identifier, qr_code_hash, certificate_number, or qr_payload',
      });
    }

    const certificationService = new CertificationService(db, request.log);
    const result = certificationService.verifyCertificate(identifier, 'web_lookup', request.ip);

    if (!result) {
      return reply.send({
        ok: true,
        valid: false,
        message: 'Certificate not found or invalid',
      });
    }

    return reply.send({
      ok: true,
      ...result,
    });
  });

  // POST /ops/certifications/:cert_id/physical - Mark physical certificate as issued
  fastify.post('/ops/certifications/:cert_id/physical', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { cert_id } = request.params as { cert_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['certification:issue', 'admin'],
        objectType: 'optical_certification',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const certificationService = new CertificationService(db, ctx.logger);

        certificationService.markPhysicalCertificateIssued(cert_id, validatedData.physical_certificate_number);

        return {
          objectId: cert_id,
          action: 'issue',
          afterSnapshot: { physical_certificate_issued: true },
        };
      },
    );
  });

  // GET /ops/certifications/:cert_id/pdf - Download certificate PDF
  fastify.get('/ops/certifications/:cert_id/pdf', async (request, reply) => {
    const { cert_id } = request.params as { cert_id: string };
    const db = (fastify as any).db;

    const certificationService = new CertificationService(db, request.log);
    const cert = certificationService.getCertificationById(cert_id);

    if (!cert) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Certificate '${cert_id}' not found`,
      });
    }

    const pdfService = new CertificatePDFService(db, request.log);
    const assetDigest = cert.binding?.asset_digest_sha256 || cert.master_asset_digest || '';

    const pdfBuffer = await pdfService.generateCertificatePDF({
      certificateNumber: cert.certificate_number,
      masterId: cert.master_id,
      assetDigestSha256: assetDigest,
      assetDigestSource: cert.binding?.digest_source || undefined,
      assetTitle: cert.asset_title || `Master ${cert.master_id}`,
      creatorName: cert.creator_name || 'Unknown Creator',
      fidelityScore: cert.fidelity_score,
      precisionLevel: cert.precision_level,
      precisionLabel: cert.precision_label,
      certificationDate: cert.certification_date,
      technicianName: cert.technician_name || 'Unknown Technician',
      captureSessionId: cert.capture_session_id || undefined,
      calibrationContext: {
        colorCalibrationId: cert.calibration_context?.color_calibration_id || null,
        targetChart: cert.calibration_context?.target_chart || null,
        profile: cert.calibration_context?.profile || cert.color_profile || null,
      },
      captureData: {
        lightTemperature: cert.light_temperature_k,
        colorProfile: cert.color_profile,
        cameraSystem: cert.camera_system,
        lensSpec: cert.lens_spec,
        colorAccuracyDeltaE: cert.color_accuracy_delta_e,
        resolutionPPI: cert.resolution_ppi,
      },
      qrCodeHash: cert.qr_code_hash,
      qrPayload: cert.qr_payload || undefined,
      verificationUrl: cert.binding?.verification_url || cert.verification_url || undefined,
      certificateId: cert_id, // For digital signature binding
    });

    // Update PDF generation timestamp and signature metadata if signed
    const pdfGeneratedAt = new Date().toISOString();

    // Check if PDF was signed (has signature metadata in trailer)
    const pdfContent = pdfBuffer.toString('utf8');
    const hasSignature = pdfContent.includes('/DigitalSignature');

    if (hasSignature) {
      // Extract signature metadata from PDF trailer
      const sigMatch = pdfContent.match(/\/DigitalSignature \((.*?)\)/);
      if (sigMatch) {
        try {
          const sigInfo = JSON.parse(sigMatch[1].replace(/\\/g, ''));
          db.prepare(
            `UPDATE optical_certifications
             SET pdf_generated_at = ?,
                 pdf_signature_key_id = ?,
                 pdf_signature = ?,
                 pdf_signed_at = ?
             WHERE certificate_id = ?`,
          ).run(pdfGeneratedAt, sigInfo.KeyId, sigInfo.Signature, sigInfo.SignedAt, cert_id);
        } catch (error) {
          // Signature parsing failed, just update generation timestamp
          request.log.error({ cert_id, error }, 'Failed to parse PDF signature metadata');
          db.prepare(`UPDATE optical_certifications SET pdf_generated_at = ? WHERE certificate_id = ?`)
            .run(pdfGeneratedAt, cert_id);
        }
      }
    } else {
      // No signature, just update generation timestamp
      db.prepare(`UPDATE optical_certifications SET pdf_generated_at = ? WHERE certificate_id = ?`)
        .run(pdfGeneratedAt, cert_id);
    }

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Length', String(pdfBuffer.length));
    reply.header('Content-Disposition', `attachment; filename="${cert.certificate_number}.pdf"`);

    return reply.send(pdfBuffer);
  });

  // POST /ops/certifications/:cert_id/revoke - Revoke certificate
  fastify.post('/ops/certifications/:cert_id/revoke', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { cert_id } = request.params as { cert_id: string };
    const { reason } = request.body as { reason: string };

    // Validate reason
    if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'Revocation reason is required',
      });
    }

    return executeMutation(
      ctx,
      {
        requiredScopes: [CAPABILITIES.OPS_CERTIFICATIONS_REVOKE, 'admin'],
        objectType: 'optical_certification',
      },
      async () => {
        const db = ctx.db;
        const revocationService = new CertificationRevocationService(db, ctx.logger);

        // Revoke via service (throws if not found or already revoked)
        let result;
        try {
          result = revocationService.revoke({
            certificate_id: cert_id,
            operator_id: ctx.actor.actor_person_id,
            reason: reason.trim(),
          });
        } catch (err: any) {
          if (err.message?.includes('already revoked')) {
            return reply.code(400).send({
              ok: false,
              error: 'ALREADY_REVOKED',
              reason: err.message,
            });
          }
          if (err.message?.includes('not found')) {
            return reply.code(404).send({
              ok: false,
              error: 'NOT_FOUND',
              reason: err.message,
            });
          }
          throw err;
        }

        // Attempt blockchain revocation if certificate is anchored (non-blocking)
        let blockchainRevoked = false;
        if (result.was_blockchain_anchored) {
          try {
            const contractService = (fastify as any).contractService;
            if (contractService && contractService.isAvailable()) {
              const { CertificationBlockchainService } = await import('../services/certificationBlockchain.js');
              const blockchainService = new CertificationBlockchainService(db, contractService, ctx.logger);

              await blockchainService.revokeCertificateOnChain(cert_id, reason.trim(), ctx.actor.actor_person_id);
              blockchainRevoked = true;

              ctx.logger.info({ certificate_id: cert_id }, 'Certificate revoked on blockchain');
            }
          } catch (error: any) {
            ctx.logger.error(
              { certificate_id: cert_id, error: error.message },
              'Failed to revoke certificate on blockchain (database revocation successful)',
            );
          }
        }

        return {
          objectId: cert_id,
          action: 'revoke',
          afterSnapshot: {
            revoked_at: result.revoked_at,
            revoked_by: result.revoked_by,
            revocation_reason: result.revocation_reason,
            blockchain_revoked: blockchainRevoked,
            was_blockchain_anchored: result.was_blockchain_anchored,
          },
        };
      },
    );
  });

  // GET /ops/certifications/:cert_id/blockchain-status - Get blockchain anchoring status
  fastify.get('/ops/certifications/:cert_id/blockchain-status', async (request, reply) => {
    const { cert_id } = request.params as { cert_id: string };
    const db = (fastify as any).db;

    const cert: any = db
      .prepare(
        `SELECT blockchain_tx_hash, blockchain_network, blockchain_anchored_at, blockchain_confirmed
         FROM optical_certifications
         WHERE certificate_id = ?`,
      )
      .get(cert_id);

    if (!cert) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Certificate ${cert_id} not found`,
      });
    }

    return reply.send({
      ok: true,
      data: {
        anchored: !!cert.blockchain_tx_hash,
        tx_hash: cert.blockchain_tx_hash,
        network: cert.blockchain_network,
        anchored_at: cert.blockchain_anchored_at,
        confirmed: cert.blockchain_confirmed === 1,
      },
    });
  });

  // GET /public/pdf-signing-keys - Get active public keys for PDF signature verification
  fastify.get('/public/pdf-signing-keys', async (request, reply) => {
    const db = (fastify as any).db;

    const { PDFSigningService } = await import('../services/pdfSigning.js');
    const signingService = new PDFSigningService(db, request.log);

    const activeKeys = signingService.getAllActivePublicKeys();

    return reply.send({
      ok: true,
      data: {
        keys: activeKeys,
        count: activeKeys.length,
      },
    });
  });
};

export default certificationRoutes;
