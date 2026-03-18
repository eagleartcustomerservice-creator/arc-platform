/**
 * Fraud Detection Stats Routes
 *
 * Aggregated statistics and metrics for fraud detection dashboard.
 */

import type { FastifyPluginAsync } from 'fastify';
import type { Database } from 'better-sqlite3';
import { sendOk, sendError } from '../utils/response.js';
import { getMutationContext } from '../services/mutationGate.js';

const routes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db as Database;

  // GET /ops/fraud-detection/stats - Aggregated fraud detection statistics
  fastify.get('/ops/fraud-detection/stats', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    try {
      // Total scans
      const totalScans: any = db.prepare(`SELECT COUNT(*) as count FROM fraud_detection_scans`).get();

      // Scans last 24h
      const scans24h: any = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_detection_scans WHERE scanned_at > datetime('now', '-1 day')`)
        .get();

      // Risk level breakdowns
      const highRisk: any = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_detection_scans WHERE risk_score >= 0.7`)
        .get();
      const mediumRisk: any = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_detection_scans WHERE risk_score >= 0.4 AND risk_score < 0.7`)
        .get();
      const lowRisk: any = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_detection_scans WHERE risk_score < 0.4`)
        .get();

      // Flag type counts
      const duplicateFlags: any = db
        .prepare(
          `SELECT COUNT(DISTINCT scan_id) as count FROM fraud_flags WHERE flag_type IN ('duplicate_suspected','duplicate_confirmed')`
        )
        .get();
      const manipulationFlags: any = db
        .prepare(
          `SELECT COUNT(DISTINCT scan_id) as count FROM fraud_flags WHERE flag_type = 'manipulation_detected'`
        )
        .get();
      const copyrightFlags: any = db
        .prepare(
          `SELECT COUNT(DISTINCT scan_id) as count FROM fraud_flags WHERE flag_type = 'copyright_violation'`
        )
        .get();

      // Average risk score
      const avgRisk: any = db.prepare(`SELECT AVG(risk_score) as avg FROM fraud_detection_scans`).get();

      // Approval rate (scans with risk < 0.4)
      const approvalRate = totalScans.count > 0 ? lowRisk.count / totalScans.count : 0;

      return sendOk(reply, {
        total_scans: totalScans.count,
        scans_last_24h: scans24h.count,
        high_risk_count: highRisk.count,
        medium_risk_count: mediumRisk.count,
        low_risk_count: lowRisk.count,
        duplicate_flags: duplicateFlags.count,
        manipulation_flags: manipulationFlags.count,
        copyright_flags: copyrightFlags.count,
        avg_risk_score: avgRisk.avg || 0,
        approval_rate: approvalRate,
      });
    } catch (error: any) {
      ctx.logger.error({ error }, 'Failed to fetch fraud detection stats');
      return sendError(reply, 500, 'STATS_FETCH_ERROR', 'Failed to fetch statistics');
    }
  });

  // GET /ops/fraud-detection/high-risk - High-risk artworks requiring review
  fastify.get('/ops/fraud-detection/high-risk', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { limit = 20 } = request.query as { limit?: number };

    try {
      const scans = db
        .prepare(
          `
        SELECT
          s.scan_id,
          s.master_id,
          m.title as master_title,
          p.full_name as artist_name,
          s.risk_score,
          s.confidence,
          (SELECT COUNT(*) FROM fraud_flags WHERE scan_id = s.scan_id) as flag_count,
          s.scan_type,
          s.scanned_at,
          CASE
            WHEN s.risk_score >= 0.7 THEN 'reject'
            WHEN s.risk_score >= 0.4 THEN 'review'
            ELSE 'approve'
          END as recommended_action
        FROM fraud_detection_scans s
        JOIN master_assets m ON m.master_id = s.master_id
        JOIN people p ON p.person_id = m.creator_person_id
        WHERE s.risk_score >= 0.4
        ORDER BY s.risk_score DESC, s.scanned_at DESC
        LIMIT ?
      `
        )
        .all(limit);

      return sendOk(reply, { scans });
    } catch (error: any) {
      ctx.logger.error({ error }, 'Failed to fetch high-risk artworks');
      return sendError(reply, 500, 'HIGH_RISK_FETCH_ERROR', 'Failed to fetch high-risk artworks');
    }
  });

  // GET /ops/fraud-detection/duplicates - Potential duplicate matches
  fastify.get('/ops/fraud-detection/duplicates', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { limit = 15 } = request.query as { limit?: number };

    try {
      const duplicates = db
        .prepare(
          `
        SELECT
          dm.match_id,
          dm.master_id_1,
          dm.master_id_2,
          m1.title as title_1,
          m2.title as title_2,
          p1.full_name as artist_1,
          p2.full_name as artist_2,
          (
            SELECT mam.file_id
            FROM master_asset_media mam
            JOIN media_files mf ON mf.file_id = mam.file_id
            WHERE mam.master_id = dm.master_id_1
              AND COALESCE(mf.is_deprecated, 0) = 0
            ORDER BY
              CASE
                WHEN mam.media_role = 'thumbnail' THEN 0
                WHEN mam.media_role = 'derivative' AND mf.derivative_kind = 'thumbnail' THEN 1
                WHEN mam.media_role = 'primary' THEN 2
                WHEN mam.media_role = 'proof' THEN 3
                ELSE 4
              END,
              mam.created_at DESC
            LIMIT 1
          ) as preview_file_id_1,
          (
            SELECT mam.file_id
            FROM master_asset_media mam
            JOIN media_files mf ON mf.file_id = mam.file_id
            WHERE mam.master_id = dm.master_id_2
              AND COALESCE(mf.is_deprecated, 0) = 0
            ORDER BY
              CASE
                WHEN mam.media_role = 'thumbnail' THEN 0
                WHEN mam.media_role = 'derivative' AND mf.derivative_kind = 'thumbnail' THEN 1
                WHEN mam.media_role = 'primary' THEN 2
                WHEN mam.media_role = 'proof' THEN 3
                ELSE 4
              END,
              mam.created_at DESC
            LIMIT 1
          ) as preview_file_id_2,
          dm.hash_type,
          dm.hamming_distance,
          dm.similarity_pct,
          dm.detected_at
        FROM duplicate_matches dm
        JOIN master_assets m1 ON m1.master_id = dm.master_id_1
        JOIN master_assets m2 ON m2.master_id = dm.master_id_2
        JOIN people p1 ON p1.person_id = m1.creator_person_id
        JOIN people p2 ON p2.person_id = m2.creator_person_id
        WHERE dm.hamming_distance < 10
        ORDER BY dm.similarity_pct DESC, dm.detected_at DESC
        LIMIT ?
      `
        )
        .all(limit);

      return sendOk(reply, { duplicates });
    } catch (error: any) {
      ctx.logger.error({ error }, 'Failed to fetch duplicates');
      return sendError(reply, 500, 'DUPLICATES_FETCH_ERROR', 'Failed to fetch duplicates');
    }
  });

  // GET /ops/fraud-detection/scans - Recent scan history
  fastify.get('/ops/fraud-detection/scans', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { limit = 30 } = request.query as { limit?: number };

    try {
      const scans = db
        .prepare(
          `
        SELECT
          s.scan_id,
          s.master_id,
          m.title as master_title,
          s.scan_type,
          s.risk_score,
          s.confidence,
          s.status,
          s.scanned_at,
          s.scan_duration_ms,
          CASE
            WHEN s.risk_score >= 0.7 THEN 'reject'
            WHEN s.risk_score >= 0.4 THEN 'review'
            ELSE 'approve'
          END as recommended_action
        FROM fraud_detection_scans s
        JOIN master_assets m ON m.master_id = s.master_id
        ORDER BY s.scanned_at DESC
        LIMIT ?
      `
        )
        .all(limit);

      return sendOk(reply, { scans });
    } catch (error: any) {
      ctx.logger.error({ error }, 'Failed to fetch scans');
      return sendError(reply, 500, 'SCANS_FETCH_ERROR', 'Failed to fetch scans');
    }
  });
};

export default routes;
