import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import type { DiagnosticBundle, EpisEvidenceRef } from './EvidenceGatherer.js';
import type { RiskAssessment } from './RiskScorer.js';

export interface RecommendationPayload {
  printerId: string;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  suggestedActions: string[];
  evidenceRefs: EpisEvidenceRef[];
}

export interface RecommendationResult {
  recommendationId: string;
  attestationHash: string;
  opsLedgerSeq: number | null;
  payload: RecommendationPayload;
  createdAt: string;
}

function deriveCategory(bundle: DiagnosticBundle, risk: RiskAssessment): string {
  if (risk.grade === 'critical') return 'critical_maintenance';
  if (bundle.drift.driftDeltaE !== null && bundle.drift.driftDeltaE > 3.0) return 'color_drift';
  if (bundle.calibration.ageDays > 30) return 'calibration_overdue';
  if (bundle.recentIncidents.length > 3) return 'recurring_incidents';
  return 'general_maintenance';
}

function deriveSeverity(risk: RiskAssessment): RecommendationPayload['severity'] {
  if (risk.grade === 'critical' || risk.grade === 'high') return 'critical';
  if (risk.grade === 'moderate') return 'warning';
  return 'info';
}

function buildTitle(category: string, printerId: string): string {
  const categoryLabels: Record<string, string> = {
    critical_maintenance: 'Critical maintenance required',
    color_drift: 'Color drift detected',
    calibration_overdue: 'Calibration overdue',
    recurring_incidents: 'Recurring incidents pattern',
    general_maintenance: 'Maintenance recommendation',
  };
  return `${categoryLabels[category] ?? 'Recommendation'} — ${printerId}`;
}

function buildBody(bundle: DiagnosticBundle, risk: RiskAssessment, category: string): string {
  const lines: string[] = [];
  lines.push(`Risk score: ${risk.overallScore} (${risk.grade})`);

  if (bundle.drift.driftDeltaE !== null) {
    lines.push(`Current drift ΔE: ${bundle.drift.driftDeltaE}`);
  }
  lines.push(`Calibration age: ${bundle.calibration.ageDays} days`);
  lines.push(`Recent incidents: ${bundle.recentIncidents.length}`);
  lines.push(`Recent print jobs: ${bundle.recentJobs.length}`);

  if (category === 'color_drift') {
    lines.push('Action: Re-run spectrophotometer measurement and recalibrate if ΔE > 2.0.');
  } else if (category === 'calibration_overdue') {
    lines.push('Action: Schedule full calibration cycle including nozzle check.');
  } else if (category === 'recurring_incidents') {
    lines.push('Action: Review incident pattern for systemic root cause. Consider head replacement if nozzle-related.');
  } else if (category === 'critical_maintenance') {
    lines.push('Action: Immediate maintenance intervention required. Halt production queue for this printer.');
  }

  return lines.join('\n');
}

function buildSuggestedActions(category: string): string[] {
  const actions: Record<string, string[]> = {
    critical_maintenance: ['halt_print_queue', 'schedule_maintenance', 'notify_ops_team'],
    color_drift: ['run_spectro_measurement', 'recalibrate_printer', 'verify_profile_binding'],
    calibration_overdue: ['schedule_calibration', 'run_nozzle_check'],
    recurring_incidents: ['review_incident_pattern', 'check_consumables', 'run_diagnostic_print'],
    general_maintenance: ['schedule_routine_check'],
  };
  return actions[category] ?? ['schedule_routine_check'];
}

export class RecommendationEngine {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {}

  createRecommendation(
    runId: string,
    bundle: DiagnosticBundle,
    risk: RiskAssessment,
  ): RecommendationResult {
    const category = deriveCategory(bundle, risk);
    const severity = deriveSeverity(risk);
    const title = buildTitle(category, bundle.printerId);
    const body = buildBody(bundle, risk, category);
    const suggestedActions = buildSuggestedActions(category);

    const payload: RecommendationPayload = {
      printerId: bundle.printerId,
      category,
      severity,
      title,
      body,
      suggestedActions,
      evidenceRefs: bundle.evidenceRefs,
    };

    const recommendationId = randomUUID();
    const createdAt = new Date().toISOString();

    const payloadStr = JSON.stringify({ ...payload, recommendationId, createdAt });
    const attestationHash = createHash('sha256').update(payloadStr, 'utf8').digest('hex');

    // Write EPIS recommendation record
    try {
      this.db.prepare(`
        INSERT INTO epis_recommendations (recommendation_id, printer_id, category, severity, title, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(recommendationId, bundle.printerId, category, severity, title, body, createdAt);
    } catch {
      this.logger.warn({ recommendationId }, 'epis_recommendations table may not exist; skipping insert');
    }

    // Link run → recommendation
    const linkId = randomUUID();
    this.db.prepare(`
      INSERT INTO cortex_recommendation_links (link_id, run_id, recommendation_id, attestation_hash, evidence_refs_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(linkId, runId, recommendationId, attestationHash, JSON.stringify(bundle.evidenceRefs), createdAt);

    this.logger.info({ recommendationId, runId, category, severity }, 'Created provenance-linked recommendation');

    return {
      recommendationId,
      attestationHash,
      opsLedgerSeq: null,
      payload,
      createdAt,
    };
  }

  getRecommendationsByRun(runId: string): Array<{
    linkId: string;
    recommendationId: string;
    attestationHash: string | null;
    createdAt: string;
  }> {
    const rows = this.db.prepare(`
      SELECT link_id, recommendation_id, attestation_hash, created_at
      FROM cortex_recommendation_links
      WHERE run_id = ?
      ORDER BY created_at DESC
    `).all(runId) as Array<{
      link_id: string;
      recommendation_id: string;
      attestation_hash: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      linkId: r.link_id,
      recommendationId: r.recommendation_id,
      attestationHash: r.attestation_hash,
      createdAt: r.created_at,
    }));
  }
}
