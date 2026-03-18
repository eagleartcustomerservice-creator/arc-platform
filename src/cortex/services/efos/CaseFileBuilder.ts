import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import type { DiagnosticBundle } from './EvidenceGatherer.js';
import type { RiskAssessment } from './RiskScorer.js';

export interface CaseFile {
  caseFileId: string;
  incidentId: string | null;
  printerId: string;
  evidenceHash: string;
  evidenceBundle: Record<string, unknown>;
  rootCauseHypothesis: string;
  suggestedActions: string[];
  status: 'open' | 'investigating' | 'resolved' | 'escalated';
  createdAt: string;
}

function inferRootCause(bundle: DiagnosticBundle, risk: RiskAssessment): string {
  const causes: string[] = [];

  if (bundle.drift.driftDeltaE !== null && bundle.drift.driftDeltaE > 5.0) {
    causes.push('Severe color drift indicates possible ink system degradation or media mismatch.');
  } else if (bundle.drift.driftDeltaE !== null && bundle.drift.driftDeltaE > 2.0) {
    causes.push('Moderate color drift suggests calibration aging or environmental changes.');
  }

  if (bundle.calibration.ageDays > 60) {
    causes.push('Calibration is significantly overdue, likely contributing to quality deviations.');
  }

  const nozzleIncidents = bundle.recentIncidents.filter(
    (inc) => inc.kind === 'nozzle' || inc.message.toLowerCase().includes('nozzle'),
  );
  if (nozzleIncidents.length >= 2) {
    causes.push('Recurring nozzle-related incidents indicate possible printhead wear.');
  }

  const profileIncidents = bundle.recentIncidents.filter(
    (inc) => inc.kind === 'profile' || inc.message.toLowerCase().includes('profile'),
  );
  if (profileIncidents.length >= 1) {
    causes.push('Profile-related incidents suggest CPC binding or ICC profile mismatch.');
  }

  if (risk.grade === 'critical' && causes.length === 0) {
    causes.push('Multiple risk factors combined exceed critical threshold. Manual inspection recommended.');
  }

  return causes.length > 0
    ? causes.join(' ')
    : 'No dominant root cause identified from available evidence. Recommend scheduled diagnostic print.';
}

function suggestNextActions(bundle: DiagnosticBundle, risk: RiskAssessment): string[] {
  const actions: string[] = [];

  if (risk.grade === 'critical') {
    actions.push('Pause production queue for this printer.');
    actions.push('Schedule immediate on-site inspection.');
  }

  if (bundle.drift.driftDeltaE !== null && bundle.drift.driftDeltaE > 2.0) {
    actions.push('Run spectrophotometer measurement cycle.');
    actions.push('Recalibrate printer with current media profile.');
  }

  if (bundle.calibration.ageDays > 30) {
    actions.push('Schedule full calibration cycle.');
  }

  const hasNozzleIssues = bundle.recentIncidents.some(
    (inc) => inc.kind === 'nozzle' || inc.message.toLowerCase().includes('nozzle'),
  );
  if (hasNozzleIssues) {
    actions.push('Run nozzle check and head cleaning.');
  }

  if (actions.length === 0) {
    actions.push('Run diagnostic print for baseline assessment.');
  }

  return actions;
}

export class CaseFileBuilder {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {}

  buildCaseFile(
    runId: string,
    incidentId: string | null,
    bundle: DiagnosticBundle,
    risk: RiskAssessment,
  ): CaseFile {
    const caseFileId = randomUUID();
    const createdAt = new Date().toISOString();

    const evidenceBundle: Record<string, unknown> = {
      printerId: bundle.printerId,
      drift: bundle.drift,
      calibration: bundle.calibration,
      recentIncidents: bundle.recentIncidents,
      recentJobs: bundle.recentJobs,
      riskAssessment: {
        overallScore: risk.overallScore,
        grade: risk.grade,
        weightedBreakdown: risk.weightedBreakdown,
      },
      evidenceRefs: bundle.evidenceRefs,
      gatheredAt: bundle.gatheredAt,
    };

    const canonicalStr = JSON.stringify(evidenceBundle, Object.keys(evidenceBundle).sort());
    const evidenceHash = createHash('sha256').update(canonicalStr, 'utf8').digest('hex');

    const rootCauseHypothesis = inferRootCause(bundle, risk);
    const suggestedActions = suggestNextActions(bundle, risk);

    this.db.prepare(`
      INSERT INTO cortex_case_files
        (case_file_id, run_id, incident_id, printer_id, evidence_hash, evidence_bundle_json,
         root_cause_hypothesis, suggested_actions_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(
      caseFileId,
      runId,
      incidentId,
      bundle.printerId,
      evidenceHash,
      JSON.stringify(evidenceBundle),
      rootCauseHypothesis,
      JSON.stringify(suggestedActions),
      createdAt,
    );

    this.logger.info({ caseFileId, runId, printerId: bundle.printerId }, 'Built forensic case file');

    return {
      caseFileId,
      incidentId,
      printerId: bundle.printerId,
      evidenceHash,
      evidenceBundle,
      rootCauseHypothesis,
      suggestedActions,
      status: 'open',
      createdAt,
    };
  }

  getCaseFile(caseFileId: string): CaseFile | null {
    const row = this.db.prepare(`
      SELECT case_file_id, incident_id, printer_id, evidence_hash, evidence_bundle_json,
             root_cause_hypothesis, suggested_actions_json, status, created_at
      FROM cortex_case_files
      WHERE case_file_id = ?
    `).get(caseFileId) as {
      case_file_id: string;
      incident_id: string | null;
      printer_id: string;
      evidence_hash: string;
      evidence_bundle_json: string;
      root_cause_hypothesis: string;
      suggested_actions_json: string;
      status: string;
      created_at: string;
    } | undefined;

    if (!row) return null;

    return {
      caseFileId: row.case_file_id,
      incidentId: row.incident_id,
      printerId: row.printer_id,
      evidenceHash: row.evidence_hash,
      evidenceBundle: JSON.parse(row.evidence_bundle_json),
      rootCauseHypothesis: row.root_cause_hypothesis,
      suggestedActions: JSON.parse(row.suggested_actions_json),
      status: row.status as CaseFile['status'],
      createdAt: row.created_at,
    };
  }
}
