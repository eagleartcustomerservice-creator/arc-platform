import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { EvidenceGatherer } from './EvidenceGatherer.js';
import { RecommendationEngine } from './RecommendationEngine.js';
import { computeRiskScore, type RiskFactors } from './RiskScorer.js';
import { CaseFileBuilder } from './CaseFileBuilder.js';
import { PoQCertificateService } from './PoQCertificateService.js';

export interface EfosActionResult {
  ok: boolean;
  output: Record<string, unknown>;
  error?: string;
}

export class EfosActionAdapter {
  private readonly evidenceGatherer: EvidenceGatherer;
  private readonly recommendationEngine: RecommendationEngine;
  private readonly caseFileBuilder: CaseFileBuilder;
  private readonly poqService: PoQCertificateService;

  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {
    this.evidenceGatherer = new EvidenceGatherer(db, logger);
    this.recommendationEngine = new RecommendationEngine(db, logger);
    this.caseFileBuilder = new CaseFileBuilder(db, logger);
    this.poqService = new PoQCertificateService(db, logger);
  }

  async execute(actionId: string, input: Record<string, unknown>, dryRun: boolean): Promise<EfosActionResult> {
    if (dryRun) {
      return { ok: true, output: { simulated: true, actionId } };
    }

    try {
      switch (actionId) {
        case 'efos.gather_drift_evidence':
          return this.gatherDriftEvidence(input);
        case 'efos.create_recommendation':
          return this.createRecommendation(input);
        case 'efos.assess_risk':
          return this.assessRisk(input);
        case 'efos.predict_eta':
          return this.predictEta(input);
        case 'efos.raise_incident':
          return this.raiseIncident(input);
        case 'efos.build_case_file':
          return this.buildCaseFile(input);
        case 'efos.propose_change_request':
          return this.proposeChangeRequest(input);
        case 'efos.generate_poq':
          return this.generatePoq(input);
        case 'efos.verify_poq':
          return this.verifyPoq(input);
        case 'efos.printer_fleet':
          return this.printerFleet();
        default:
          return { ok: false, output: {}, error: `Unknown EFOS action: ${actionId}` };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error({ actionId, error: message }, 'EFOS action failed');
      return { ok: false, output: {}, error: message };
    }
  }

  private gatherDriftEvidence(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    if (!printerId) return { ok: false, output: {}, error: 'printer_id required' };

    const bundle = this.evidenceGatherer.gatherFullDiagnosticBundle(printerId);
    return { ok: true, output: { bundle } };
  }

  private createRecommendation(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    const runId = typeof input.run_id === 'string' ? input.run_id : '';
    if (!printerId || !runId) return { ok: false, output: {}, error: 'printer_id and run_id required' };

    const bundle = this.evidenceGatherer.gatherFullDiagnosticBundle(printerId);
    const factors: RiskFactors = {
      calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
      incidentRecurrence: bundle.recentIncidents.length,
      driftSeverity: bundle.drift.driftDeltaE ?? 0,
      nozzleHealth: typeof input.nozzle_health === 'number' ? input.nozzle_health : 0.9,
      profileMismatch: typeof input.profile_mismatch === 'number' ? input.profile_mismatch : 0,
    };
    const risk = computeRiskScore(factors);
    const recommendation = this.recommendationEngine.createRecommendation(runId, bundle, risk);

    return { ok: true, output: { recommendation, riskAssessment: risk } };
  }

  private assessRisk(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    const runId = typeof input.run_id === 'string' ? input.run_id : '';
    if (!printerId) return { ok: false, output: {}, error: 'printer_id required' };

    const bundle = this.evidenceGatherer.gatherFullDiagnosticBundle(printerId);
    const factors: RiskFactors = {
      calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
      incidentRecurrence: bundle.recentIncidents.length,
      driftSeverity: bundle.drift.driftDeltaE ?? 0,
      nozzleHealth: typeof input.nozzle_health === 'number' ? input.nozzle_health : 0.9,
      profileMismatch: typeof input.profile_mismatch === 'number' ? input.profile_mismatch : 0,
    };
    const risk = computeRiskScore(factors);

    // Persist assessment
    const assessmentId = randomUUID();
    this.db.prepare(`
      INSERT INTO cortex_risk_assessments
        (assessment_id, run_id, printer_id, overall_score,
         calibration_age_days, incident_recurrence, drift_severity,
         nozzle_health, profile_mismatch, factors_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      assessmentId, runId || null, printerId, risk.overallScore,
      factors.calibrationAgeDays, factors.incidentRecurrence, factors.driftSeverity,
      factors.nozzleHealth, factors.profileMismatch, JSON.stringify(risk.weightedBreakdown),
    );

    return { ok: true, output: { assessmentId, riskAssessment: risk, bundle: { printerId: bundle.printerId, drift: bundle.drift, calibration: bundle.calibration } } };
  }

  private predictEta(input: Record<string, unknown>): EfosActionResult {
    const jobId = typeof input.job_id === 'string' ? input.job_id : '';
    if (!jobId) return { ok: false, output: {}, error: 'job_id required' };

    // Simple ETA estimation based on job data
    const job = this.db.prepare(`
      SELECT status, created_at FROM efos_print_jobs WHERE job_id = ?
    `).get(jobId) as { status: string; created_at: string } | undefined;

    if (!job) return { ok: false, output: {}, error: 'Job not found' };

    const created = new Date(job.created_at).getTime();
    const elapsed = Date.now() - created;
    const estimatedTotalMs = elapsed * 2;
    const eta = new Date(created + estimatedTotalMs).toISOString();

    return { ok: true, output: { jobId, status: job.status, estimatedCompletionAt: eta, elapsedMs: elapsed } };
  }

  private raiseIncident(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    const severity = typeof input.severity === 'string' ? input.severity : 'warning';
    const kind = typeof input.kind === 'string' ? input.kind : 'general';
    const message = typeof input.message === 'string' ? input.message : 'Cortex-raised incident';

    if (!printerId) return { ok: false, output: {}, error: 'printer_id required' };

    const incidentId = randomUUID();
    const incidentKey = `cortex:${printerId}:${Date.now()}`;

    try {
      this.db.prepare(`
        INSERT INTO efos_incidents (incident_id, incident_key, kind, severity, status, message, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'open', ?, datetime('now'), datetime('now'))
      `).run(incidentId, incidentKey, kind, severity, message);
    } catch {
      return { ok: true, output: { incidentId, note: 'efos_incidents table may not exist; incident logged only' } };
    }

    return { ok: true, output: { incidentId, printerId, severity, kind } };
  }

  private buildCaseFile(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    const runId = typeof input.run_id === 'string' ? input.run_id : '';
    const incidentId = typeof input.incident_id === 'string' ? input.incident_id : null;

    if (!printerId || !runId) return { ok: false, output: {}, error: 'printer_id and run_id required' };

    const bundle = this.evidenceGatherer.gatherFullDiagnosticBundle(printerId);
    const factors: RiskFactors = {
      calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
      incidentRecurrence: bundle.recentIncidents.length,
      driftSeverity: bundle.drift.driftDeltaE ?? 0,
      nozzleHealth: typeof input.nozzle_health === 'number' ? input.nozzle_health : 0.9,
      profileMismatch: typeof input.profile_mismatch === 'number' ? input.profile_mismatch : 0,
    };
    const risk = computeRiskScore(factors);
    const caseFile = this.caseFileBuilder.buildCaseFile(runId, incidentId, bundle, risk);

    return { ok: true, output: { caseFile } };
  }

  private proposeChangeRequest(input: Record<string, unknown>): EfosActionResult {
    const printerId = typeof input.printer_id === 'string' ? input.printer_id : '';
    const description = typeof input.description === 'string' ? input.description : '';

    if (!printerId) return { ok: false, output: {}, error: 'printer_id required' };

    // Propose a change request (read-only proposal — actual creation requires manual approval)
    return {
      ok: true,
      output: {
        proposed: true,
        printerId,
        description: description || 'Cortex-proposed change request based on risk assessment',
        note: 'Change request proposed. Requires manual approval via EFOS change request workflow.',
      },
    };
  }

  private generatePoq(input: Record<string, unknown>): EfosActionResult {
    const jobId = typeof input.job_id === 'string' ? input.job_id : '';
    if (!jobId) return { ok: false, output: {}, error: 'job_id required' };

    const certificate = this.poqService.generate(jobId);
    return { ok: true, output: { certificate } };
  }

  private verifyPoq(input: Record<string, unknown>): EfosActionResult {
    const certificateId = typeof input.certificate_id === 'string' ? input.certificate_id : '';
    if (!certificateId) return { ok: false, output: {}, error: 'certificate_id required' };

    const result = this.poqService.verify(certificateId);
    if (!result) return { ok: false, output: {}, error: 'Certificate not found' };

    return { ok: true, output: { certificate: result } };
  }

  private printerFleet(): EfosActionResult {
    // Get all known printers from recent print jobs and compute risk for each
    const printers = this.db.prepare(`
      SELECT DISTINCT printer_family FROM efos_print_jobs
      WHERE printer_family IS NOT NULL
      ORDER BY printer_family
      LIMIT 50
    `).all() as Array<{ printer_family: string }>;

    const fleet = printers.map((p) => {
      const bundle = this.evidenceGatherer.gatherFullDiagnosticBundle(p.printer_family);
      const factors: RiskFactors = {
        calibrationAgeDays: bundle.calibration.ageDays === Infinity ? 999 : bundle.calibration.ageDays,
        incidentRecurrence: bundle.recentIncidents.length,
        driftSeverity: bundle.drift.driftDeltaE ?? 0,
        nozzleHealth: 0.9,
        profileMismatch: 0,
      };
      const risk = computeRiskScore(factors);
      return {
        printerId: p.printer_family,
        riskScore: risk.overallScore,
        riskGrade: risk.grade,
        calibrationAgeDays: bundle.calibration.ageDays,
        driftDeltaE: bundle.drift.driftDeltaE,
        openIncidents: bundle.recentIncidents.filter((i) => !i.resolvedAt).length,
      };
    });

    return { ok: true, output: { printers: fleet, count: fleet.length } };
  }
}
