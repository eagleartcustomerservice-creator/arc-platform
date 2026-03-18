/**
 * Admin Evidence + Fingerprint Routes — Sprint 2
 *
 * Cap-protected. Manages evidence bundles (capture sessions, calibration,
 * QC reports) and asset fingerprints.
 *
 * POST /admin/evidence/capture-sessions                          cap:evidence.write
 * GET  /admin/evidence/capture-sessions/:session_id             cap:evidence.read
 * POST /admin/evidence/capture-sessions/:session_id/calibration cap:evidence.write
 * POST /admin/evidence/capture-sessions/:session_id/qc-report   cap:evidence.write
 * GET  /admin/evidence/master-assets/:master_asset_id/packet    cap:evidence.read
 * GET  /admin/evidence/stats                                     cap:evidence.read
 *
 * POST /admin/fingerprints/register          cap:fingerprint.admin
 * PUT  /admin/fingerprints/:master_asset_id  cap:fingerprint.admin
 * GET  /admin/fingerprints/:master_asset_id  cap:fingerprint.admin
 * GET  /admin/fingerprints/stats             cap:fingerprint.admin
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { EvidenceService } from '../services/evidenceService.js';
import { FingerprintService } from '../services/fingerprintService.js';

const adminEvidenceRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const evidenceService = new EvidenceService(db);
  const fingerprintService = new FingerprintService(db, fastify.log);

  // ═══════════════════════════════════════════════════════════════
  // EVIDENCE CAPTURE SESSIONS
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/evidence/capture-sessions
  fastify.post(
    '/admin/evidence/capture-sessions',
    {
      schema: {
        body: {
          type: 'object',
          required: ['master_asset_id'],
          properties: {
            master_asset_id: { type: 'string', minLength: 1 },
            operator_id: { type: 'string' },
            capture_device_fingerprint: { type: 'string' },
            lighting_profile: { type: 'object' },
            polarization_profile: { type: 'object' },
            notes: { type: 'string' },
            started_at: { type: 'string' },
            completed_at: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: {
          master_asset_id: string;
          operator_id?: string;
          capture_device_fingerprint?: string;
          lighting_profile?: Record<string, unknown>;
          polarization_profile?: Record<string, unknown>;
          notes?: string;
          started_at?: string;
          completed_at?: string;
        };
      }>,
      reply,
    ) => {
      const {
        master_asset_id,
        operator_id,
        capture_device_fingerprint,
        lighting_profile,
        polarization_profile,
        notes,
        started_at,
        completed_at,
      } = req.body ?? {};

      if (!master_asset_id) {
        return reply.code(400).send({ error: 'master_asset_id is required' });
      }

      const session = evidenceService.createCaptureSession({
        masterAssetId: master_asset_id,
        operatorId: operator_id,
        captureDeviceFingerprint: capture_device_fingerprint,
        lightingProfile: lighting_profile,
        polarizationProfile: polarization_profile,
        notes,
        startedAt: started_at,
        completedAt: completed_at,
      });

      return reply.code(201).send({ session });
    },
  );

  // GET /admin/evidence/capture-sessions/:session_id
  fastify.get(
    '/admin/evidence/capture-sessions/:session_id',
    async (req: FastifyRequest<{ Params: { session_id: string } }>, reply) => {
      const { session_id } = req.params;
      const session = evidenceService.getCaptureSession(session_id);
      if (!session) {
        return reply.code(404).send({ error: 'Capture session not found', session_id });
      }
      return reply.code(200).send({ session });
    },
  );

  // POST /admin/evidence/capture-sessions/:session_id/calibration
  fastify.post(
    '/admin/evidence/capture-sessions/:session_id/calibration',
    {
      schema: {
        params: {
          type: 'object',
          required: ['session_id'],
          properties: { session_id: { type: 'string' } },
        },
        body: {
          type: 'object',
          properties: {
            icc_profile_name: { type: 'string' },
            target_chart_id: { type: 'string' },
            delta_e_stats: { type: 'object' },
            calibrated_at: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { session_id: string };
        Body: {
          icc_profile_name?: string;
          target_chart_id?: string;
          delta_e_stats?: Record<string, unknown>;
          calibrated_at?: string;
        };
      }>,
      reply,
    ) => {
      const { session_id } = req.params;
      const { icc_profile_name, target_chart_id, delta_e_stats, calibrated_at } = req.body ?? {};

      const session = evidenceService.getCaptureSession(session_id);
      if (!session) {
        return reply.code(404).send({ error: 'Capture session not found', session_id });
      }

      const bundle = evidenceService.createCalibrationBundle({
        sessionId: session_id,
        iccProfileName: icc_profile_name,
        targetChartId: target_chart_id,
        deltaEStats: delta_e_stats,
        calibratedAt: calibrated_at,
      });

      return reply.code(201).send({ bundle });
    },
  );

  // POST /admin/evidence/capture-sessions/:session_id/qc-report
  fastify.post(
    '/admin/evidence/capture-sessions/:session_id/qc-report',
    {
      schema: {
        params: {
          type: 'object',
          required: ['session_id'],
          properties: { session_id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['checklist', 'qc_result'],
          properties: {
            checklist: { type: 'object' },
            qc_photos_manifest_hash: { type: 'string' },
            qc_result: { type: 'string', enum: ['pass', 'fail', 'conditional'] },
            qc_signer_key_id: { type: 'string' },
            qc_signed_at: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { session_id: string };
        Body: {
          checklist: Record<string, unknown>;
          qc_photos_manifest_hash?: string;
          qc_result: 'pass' | 'fail' | 'conditional';
          qc_signer_key_id?: string;
          qc_signed_at?: string;
        };
      }>,
      reply,
    ) => {
      const { session_id } = req.params;
      const { checklist, qc_photos_manifest_hash, qc_result, qc_signer_key_id, qc_signed_at } = req.body ?? {};

      if (!checklist) {
        return reply.code(400).send({ error: 'checklist is required' });
      }
      if (!qc_result || !['pass', 'fail', 'conditional'].includes(qc_result)) {
        return reply.code(400).send({ error: 'qc_result must be pass, fail, or conditional' });
      }

      const session = evidenceService.getCaptureSession(session_id);
      if (!session) {
        return reply.code(404).send({ error: 'Capture session not found', session_id });
      }

      const report = evidenceService.createQcReport({
        sessionId: session_id,
        checklistJson: checklist,
        qcPhotosManifestHash: qc_photos_manifest_hash,
        qcResult: qc_result,
        qcSignerKeyId: qc_signer_key_id,
        qcSignedAt: qc_signed_at,
      });

      return reply.code(201).send({ report });
    },
  );

  // GET /admin/evidence/master-assets/:master_asset_id/packet
  fastify.get(
    '/admin/evidence/master-assets/:master_asset_id/packet',
    async (req: FastifyRequest<{ Params: { master_asset_id: string } }>, reply) => {
      const { master_asset_id } = req.params;
      const packet = evidenceService.assembleEvidencePacket(master_asset_id);
      if (!packet) {
        return reply.code(404).send({ error: 'No evidence session found for this asset', master_asset_id });
      }
      return reply.code(200).send({ packet });
    },
  );

  // GET /admin/evidence/stats
  fastify.get('/admin/evidence/stats', async (_req, reply) => {
    const stats = evidenceService.getStats();
    return reply.code(200).send(stats);
  });

  // ═══════════════════════════════════════════════════════════════
  // FINGERPRINTS
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/fingerprints/register
  fastify.post(
    '/admin/fingerprints/register',
    {
      schema: {
        body: {
          type: 'object',
          required: ['master_asset_id', 'phash'],
          properties: {
            master_asset_id: { type: 'string', minLength: 1 },
            phash: { type: 'string', minLength: 1 },
            phash_bits: { type: 'integer' },
            dhash: { type: 'string' },
            keypoint_sig: { type: 'object' },
            embed_model: { type: 'string' },
            embed_vector: { type: 'array', items: { type: 'number' } },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: {
          master_asset_id: string;
          phash: string;
          phash_bits?: number;
          dhash?: string;
          keypoint_sig?: Record<string, unknown>;
          embed_model?: string;
          embed_vector?: number[];
        };
      }>,
      reply,
    ) => {
      const { master_asset_id, phash, phash_bits, dhash, keypoint_sig, embed_model, embed_vector } = req.body ?? {};

      if (!master_asset_id) {
        return reply.code(400).send({ error: 'master_asset_id is required' });
      }
      if (!phash || typeof phash !== 'string') {
        return reply.code(400).send({ error: 'phash is required' });
      }

      const fingerprint = fingerprintService.registerFingerprint({
        masterAssetId: master_asset_id,
        phash,
        phashBits: phash_bits,
        dhash,
        keypointSig: keypoint_sig,
        embedModel: embed_model,
        embedVector: embed_vector,
      });

      return reply.code(201).send({ fingerprint });
    },
  );

  // PUT /admin/fingerprints/:master_asset_id  (upsert)
  fastify.put(
    '/admin/fingerprints/:master_asset_id',
    {
      schema: {
        params: {
          type: 'object',
          required: ['master_asset_id'],
          properties: { master_asset_id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['phash'],
          properties: {
            phash: { type: 'string', minLength: 1 },
            phash_bits: { type: 'integer' },
            dhash: { type: 'string' },
            keypoint_sig: { type: 'object' },
            embed_model: { type: 'string' },
            embed_vector: { type: 'array', items: { type: 'number' } },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { master_asset_id: string };
        Body: {
          phash: string;
          phash_bits?: number;
          dhash?: string;
          keypoint_sig?: Record<string, unknown>;
          embed_model?: string;
          embed_vector?: number[];
        };
      }>,
      reply,
    ) => {
      const { master_asset_id } = req.params;
      const { phash, phash_bits, dhash, keypoint_sig, embed_model, embed_vector } = req.body ?? {};

      if (!phash || typeof phash !== 'string') {
        return reply.code(400).send({ error: 'phash is required' });
      }

      const fingerprint = fingerprintService.upsertFingerprint({
        masterAssetId: master_asset_id,
        phash,
        phashBits: phash_bits,
        dhash,
        keypointSig: keypoint_sig,
        embedModel: embed_model,
        embedVector: embed_vector,
      });

      return reply.code(200).send({ fingerprint });
    },
  );

  // GET /admin/fingerprints/:master_asset_id
  fastify.get(
    '/admin/fingerprints/:master_asset_id',
    async (req: FastifyRequest<{ Params: { master_asset_id: string } }>, reply) => {
      const { master_asset_id } = req.params;
      const fingerprint = fingerprintService.getByMasterAsset(master_asset_id);
      if (!fingerprint) {
        return reply.code(404).send({ error: 'Fingerprint not found', master_asset_id });
      }
      return reply.code(200).send({ fingerprint });
    },
  );

  // GET /admin/fingerprints/stats
  fastify.get('/admin/fingerprints/stats', async (_req, reply) => {
    const stats = fingerprintService.getStats();
    return reply.code(200).send(stats);
  });
};

export default adminEvidenceRoutes;
