import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { EvidenceGatherer } from '../services/efos/EvidenceGatherer.js';
import { RecommendationEngine } from '../services/efos/RecommendationEngine.js';
import { CaseFileBuilder } from '../services/efos/CaseFileBuilder.js';
import { computeRiskScore, type RiskFactors } from '../services/efos/RiskScorer.js';
import {
  cortexDiagnoseBodySchema,
  cortexRiskAssessmentBodySchema,
  cortexCaseFileBodySchema,
} from '../../schemas/cortexProvenance.js';

const cortexEfosRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // POST /cortex/diagnose — Gather evidence → build attested recommendation
  fastify.post(
    '/cortex/diagnose',
    {
      preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_WRITE),
      schema: { body: cortexDiagnoseBodySchema },
    },
    async (request, reply) => {
      const body = request.body as { printer_id: string; nozzle_health?: number; profile_mismatch?: number };
      const evidenceGatherer = new EvidenceGatherer(db, fastify.log);
      const recommendationEngine = new RecommendationEngine(db, fastify.log);

      const bundle = evidenceGatherer.gatherFullDiagnosticBundle(body.printer_id);
      const factors: RiskFactors = {
        calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
        incidentRecurrence: bundle.recentIncidents.length,
        driftSeverity: bundle.drift.driftDeltaE ?? 0,
        nozzleHealth: body.nozzle_health ?? 0.9,
        profileMismatch: body.profile_mismatch ?? 0,
      };
      const risk = computeRiskScore(factors);

      // Use a synthetic run_id for direct route calls
      const { randomUUID } = await import('node:crypto');
      const runId = randomUUID();
      const recommendation = recommendationEngine.createRecommendation(runId, bundle, risk);

      return reply.code(201).send({
        ok: true,
        runId,
        recommendation,
        riskAssessment: risk,
        evidence: {
          drift: bundle.drift,
          calibration: bundle.calibration,
          incidentCount: bundle.recentIncidents.length,
          evidenceRefs: bundle.evidenceRefs,
        },
      });
    },
  );

  // GET /cortex/printer-fleet — Risk scores for all active printers
  fastify.get(
    '/cortex/printer-fleet',
    { preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_READ) },
    async (_request, reply) => {
      const evidenceGatherer = new EvidenceGatherer(db, fastify.log);

      const printers = db.prepare(`
        SELECT DISTINCT printer_family FROM efos_print_jobs
        WHERE printer_family IS NOT NULL
        ORDER BY printer_family
        LIMIT 50
      `).all() as Array<{ printer_family: string }>;

      const fleet = printers.map((p: { printer_family: string }) => {
        const bundle = evidenceGatherer.gatherFullDiagnosticBundle(p.printer_family);
        const factors: RiskFactors = {
          calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
          incidentRecurrence: bundle.recentIncidents.length,
          driftSeverity: bundle.drift.driftDeltaE ?? 0,
          nozzleHealth: 0.9,
          profileMismatch: 0,
        };
        const risk = computeRiskScore(factors);
        return {
          printer_id: p.printer_family,
          risk_score: risk.overallScore,
          risk_grade: risk.grade,
          calibration_age_days: bundle.calibration.ageDays,
          drift_delta_e: bundle.drift.driftDeltaE,
          open_incidents: bundle.recentIncidents.filter((i) => !i.resolvedAt).length,
        };
      });

      return reply.send({ ok: true, printers: fleet, count: fleet.length });
    },
  );

  // POST /cortex/risk-assessment — Compute risk for specific printer
  fastify.post(
    '/cortex/risk-assessment',
    {
      preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_READ),
      schema: { body: cortexRiskAssessmentBodySchema },
    },
    async (request, reply) => {
      const body = request.body as { printer_id: string; nozzle_health?: number; profile_mismatch?: number };
      const evidenceGatherer = new EvidenceGatherer(db, fastify.log);

      const bundle = evidenceGatherer.gatherFullDiagnosticBundle(body.printer_id);
      const factors: RiskFactors = {
        calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
        incidentRecurrence: bundle.recentIncidents.length,
        driftSeverity: bundle.drift.driftDeltaE ?? 0,
        nozzleHealth: body.nozzle_health ?? 0.9,
        profileMismatch: body.profile_mismatch ?? 0,
      };
      const risk = computeRiskScore(factors);

      return reply.send({
        ok: true,
        printer_id: body.printer_id,
        riskAssessment: risk,
        evidence: {
          drift: bundle.drift,
          calibration: bundle.calibration,
          incidentCount: bundle.recentIncidents.length,
        },
      });
    },
  );

  // POST /cortex/case-file — Build forensic case file for incident
  fastify.post(
    '/cortex/case-file',
    {
      preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_WRITE),
      schema: { body: cortexCaseFileBodySchema },
    },
    async (request, reply) => {
      const body = request.body as { printer_id: string; incident_id?: string; nozzle_health?: number; profile_mismatch?: number };
      const evidenceGatherer = new EvidenceGatherer(db, fastify.log);
      const caseFileBuilder = new CaseFileBuilder(db, fastify.log);

      const bundle = evidenceGatherer.gatherFullDiagnosticBundle(body.printer_id);
      const factors: RiskFactors = {
        calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
        incidentRecurrence: bundle.recentIncidents.length,
        driftSeverity: bundle.drift.driftDeltaE ?? 0,
        nozzleHealth: body.nozzle_health ?? 0.9,
        profileMismatch: body.profile_mismatch ?? 0,
      };
      const risk = computeRiskScore(factors);

      const { randomUUID } = await import('node:crypto');
      const runId = randomUUID();
      const caseFile = caseFileBuilder.buildCaseFile(runId, body.incident_id ?? null, bundle, risk);

      return reply.code(201).send({ ok: true, caseFile });
    },
  );
};

export default cortexEfosRoutes;
