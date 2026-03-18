import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { PerceptionOrchestrator } from './PerceptionOrchestrator.js';
import type { AuthenticityEngine } from './AuthenticityEngine.js';
import type { IdentityGraph } from './IdentityGraph.js';
import type { CortexMemoryEngine } from './MemoryEngine.js';
import type { DataTrustPipeline } from '../../trust/index.js';
import type { GovernanceService } from '../governance/index.js';

/* ────────────────────────── types ────────────────────────── */

export type IntakeStatus =
  | 'pending' | 'perception' | 'authenticity' | 'trust_pipeline'
  | 'anchoring' | 'completed' | 'failed' | 'needs_review';

export interface IntakeRun {
  intake_id: string;
  master_id: string;
  status: IntakeStatus;
  steps_json: string;
  confidence: number | null;
  error_message: string | null;
  requires_human: number;
  started_at: string;
  completed_at: string | null;
}

export interface IntakeInput {
  master_id: string;
  creator_person_id: string;
  creator_name: string;
  image_path: string;
  file_buffer?: Buffer;
  original_filename?: string;
  storage_key?: string;
}

interface IntakeStep {
  stage: string;
  status: 'success' | 'failed' | 'skipped';
  detail?: unknown;
  timestamp: string;
}

/* ────────────────────────── IntakeOrchestrator ────────────────────────── */

export class IntakeOrchestrator {
  constructor(
    private readonly db: Database,
    private readonly perceptionOrchestrator: PerceptionOrchestrator,
    private readonly authenticityEngine: AuthenticityEngine,
    private readonly identityGraph: IdentityGraph,
    private readonly memoryEngine: CortexMemoryEngine,
    private readonly trustPipeline: DataTrustPipeline,
    private readonly governanceService: GovernanceService,
  ) {}

  async runIntake(input: IntakeInput): Promise<IntakeRun> {
    const intakeId = randomUUID();
    const now = new Date().toISOString();
    const steps: IntakeStep[] = [];

    // Create run row
    this.db.prepare(`
      INSERT INTO cortex_intake_runs
        (intake_id, master_id, status, steps_json, requires_human, started_at)
      VALUES (?, ?, 'pending', '[]', 0, ?)
    `).run(intakeId, input.master_id, now);

    try {
      // ── Governance gate ──
      const govResult = this.governanceService.evaluateAndRecord({
        subject: { kind: 'service', id: 'cortex-intake', roles: ['system'], capabilities: ['asset.ingest'] },
        object: { kind: 'asset', id: input.master_id, classification: 'unknown' },
        action: 'asset.ingest',
        context: { channel: 'automation', timestamp: now },
      });
      if (govResult.outcome === 'deny') {
        return this.failRun(intakeId, steps, `Governance denied: ${govResult.reason}`);
      }
      steps.push({ stage: 'governance', status: 'success', detail: { outcome: govResult.outcome }, timestamp: new Date().toISOString() });

      // ── Perception ──
      this.updateStatus(intakeId, 'perception', steps);
      try {
        const perception = await this.perceptionOrchestrator.perceive(input.master_id, input.image_path);
        steps.push({ stage: 'perception', status: 'success', detail: { perception_id: perception.perception_id }, timestamp: new Date().toISOString() });
      } catch (err) {
        steps.push({ stage: 'perception', status: 'failed', detail: { error: String(err) }, timestamp: new Date().toISOString() });
        // Non-fatal — continue
      }

      // ── Authenticity ──
      this.updateStatus(intakeId, 'authenticity', steps);
      const aix = this.authenticityEngine.computeAIx(input.master_id);
      steps.push({ stage: 'authenticity', status: 'success', detail: { aix_score: aix.aix_score }, timestamp: new Date().toISOString() });

      if (aix.aix_score < 30) {
        return this.reviewRun(intakeId, steps, aix.aix_score, 'AIx score below threshold (< 30)');
      }

      // ── Trust Pipeline ──
      this.updateStatus(intakeId, 'trust_pipeline', steps);
      if (input.file_buffer) {
        const trustResult = this.trustPipeline.execute({
          creator_person_id: input.creator_person_id,
          creator_name: input.creator_name,
          master_asset_id: input.master_id,
          file_buffer: input.file_buffer,
          original_filename: input.original_filename ?? 'unknown',
          storage_key: input.storage_key ?? `intake/${input.master_id}`,
        });
        steps.push({ stage: 'trust_pipeline', status: trustResult.ok ? 'success' : 'failed', detail: { summary: trustResult.summary }, timestamp: new Date().toISOString() });

        if (!trustResult.ok) {
          // Check forensic risk
          if (trustResult.forensic_report && trustResult.forensic_report.risk_score > 0.7) {
            return this.reviewRun(intakeId, steps, aix.aix_score, `Forensic risk too high: ${trustResult.forensic_report.risk_score}`);
          }
          if (trustResult.forensic_report?.verdict === 'suspicious') {
            return this.reviewRun(intakeId, steps, aix.aix_score, 'Trust pipeline verdict: suspicious');
          }
        }
      } else {
        steps.push({ stage: 'trust_pipeline', status: 'skipped', detail: { reason: 'no file_buffer' }, timestamp: new Date().toISOString() });
      }

      // ── Identity Graph ──
      this.identityGraph.addRelation(
        input.creator_person_id, 'person', 'CREATED',
        input.master_id, 'master_asset',
      );
      steps.push({ stage: 'identity_graph', status: 'success', timestamp: new Date().toISOString() });

      // ── Memory ──
      this.memoryEngine.memorize('analysis_result',
        `Intake completed for ${input.master_id} — AIx: ${aix.aix_score.toFixed(1)}`,
        { intake_id: intakeId, master_id: input.master_id, aix_score: aix.aix_score },
        { entity_id: input.master_id, entity_type: 'master_asset', importance: 0.7 },
      );
      steps.push({ stage: 'memory', status: 'success', timestamp: new Date().toISOString() });

      // ── Complete ──
      return this.completeRun(intakeId, steps, aix.aix_score);
    } catch (err) {
      return this.failRun(intakeId, steps, String(err));
    }
  }

  /* ── status helpers ── */

  private updateStatus(intakeId: string, status: IntakeStatus, steps: IntakeStep[]): void {
    this.db.prepare(`
      UPDATE cortex_intake_runs SET status = ?, steps_json = ? WHERE intake_id = ?
    `).run(status, JSON.stringify(steps), intakeId);
  }

  private completeRun(intakeId: string, steps: IntakeStep[], confidence: number): IntakeRun {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'completed', steps_json = ?, confidence = ?, completed_at = ?
      WHERE intake_id = ?
    `).run(JSON.stringify(steps), confidence, now, intakeId);
    return this.getIntake(intakeId)!;
  }

  private failRun(intakeId: string, steps: IntakeStep[], errorMessage: string): IntakeRun {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'failed', steps_json = ?, error_message = ?, completed_at = ?
      WHERE intake_id = ?
    `).run(JSON.stringify(steps), errorMessage, now, intakeId);
    return this.getIntake(intakeId)!;
  }

  private reviewRun(intakeId: string, steps: IntakeStep[], confidence: number, reason: string): IntakeRun {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'needs_review', steps_json = ?, confidence = ?,
          error_message = ?, requires_human = 1, completed_at = ?
      WHERE intake_id = ?
    `).run(JSON.stringify(steps), confidence, reason, now, intakeId);
    return this.getIntake(intakeId)!;
  }

  /* ── read ── */

  getIntake(intakeId: string): IntakeRun | null {
    return (this.db.prepare('SELECT * FROM cortex_intake_runs WHERE intake_id = ?').get(intakeId) as IntakeRun | undefined) ?? null;
  }

  getIntakeByMaster(masterId: string): IntakeRun | null {
    return (this.db.prepare(`
      SELECT * FROM cortex_intake_runs WHERE master_id = ? ORDER BY started_at DESC LIMIT 1
    `).get(masterId) as IntakeRun | undefined) ?? null;
  }

  listPending(): IntakeRun[] {
    return this.db.prepare(`SELECT * FROM cortex_intake_runs WHERE status = 'pending' ORDER BY started_at ASC`).all() as IntakeRun[];
  }

  listNeedsReview(): IntakeRun[] {
    return this.db.prepare(`SELECT * FROM cortex_intake_runs WHERE status = 'needs_review' ORDER BY started_at ASC`).all() as IntakeRun[];
  }

  /* ── review actions ── */

  approveReview(intakeId: string, approvedBy: string): IntakeRun {
    const now = new Date().toISOString();
    const steps = this.getSteps(intakeId);
    steps.push({ stage: 'human_review', status: 'success', detail: { approved_by: approvedBy }, timestamp: now });

    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'completed', steps_json = ?, requires_human = 0, completed_at = ?
      WHERE intake_id = ?
    `).run(JSON.stringify(steps), now, intakeId);
    return this.getIntake(intakeId)!;
  }

  rejectReview(intakeId: string, rejectedBy: string, reason: string): IntakeRun {
    const now = new Date().toISOString();
    const steps = this.getSteps(intakeId);
    steps.push({ stage: 'human_review', status: 'failed', detail: { rejected_by: rejectedBy, reason }, timestamp: now });

    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'failed', steps_json = ?, error_message = ?, requires_human = 0, completed_at = ?
      WHERE intake_id = ?
    `).run(JSON.stringify(steps), `Rejected by ${rejectedBy}: ${reason}`, now, intakeId);
    return this.getIntake(intakeId)!;
  }

  async retryFailed(intakeId: string): Promise<IntakeRun> {
    const run = this.getIntake(intakeId);
    if (!run) throw new Error(`Intake ${intakeId} not found`);
    if (run.status !== 'failed') throw new Error(`Intake ${intakeId} is not in failed state`);

    // Reset the run
    this.db.prepare(`
      UPDATE cortex_intake_runs SET status = 'pending', steps_json = '[]', error_message = NULL, completed_at = NULL
      WHERE intake_id = ?
    `).run(intakeId);

    // Retrieve master info and re-run
    const master = this.db.prepare(`
      SELECT master_id, creator_person_id, title FROM master_assets WHERE master_id = ?
    `).get(run.master_id) as { master_id: string; creator_person_id: string; title: string } | undefined;

    if (!master) throw new Error(`Master asset ${run.master_id} not found`);

    // We don't have the original image path, so mark as needs_review
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_intake_runs
      SET status = 'needs_review', error_message = 'Retry requires manual image path', requires_human = 1, completed_at = ?
      WHERE intake_id = ?
    `).run(now, intakeId);

    return this.getIntake(intakeId)!;
  }

  private getSteps(intakeId: string): IntakeStep[] {
    const run = this.getIntake(intakeId);
    if (!run) return [];
    try { return JSON.parse(run.steps_json); } catch { return []; }
  }
}
