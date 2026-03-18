import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { CortexRuntimeService } from '../../dist-app/src/services/cortexRuntime.js';

describe('CortexRuntimeService (Dual Control Plane v0.1)', () => {
  let db: any;
  let service: CortexRuntimeService;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new CortexRuntimeService(
      db,
      {
        info: () => {},
        warn: () => {},
        error: () => {},
      } as any,
    );
  });

  afterEach(() => {
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('lists dual-email catalog actions and excludes disabled legacy actions by default', () => {
    const actions = service.listCatalog();
    const actionIds = new Set(actions.map((entry) => entry.actionId));
    assert.ok(actionIds.has('gmail.create_draft_reply'));
    assert.ok(actionIds.has('mail.create_draft_reply'));
    assert.ok(actionIds.has('sys.run_shortcut'));
    assert.ok(actionIds.has('safety.lockdown'));
    assert.ok(!actionIds.has('email.draft_reply'));
  });

  it('defaults to Draft mode and allows draft creation actions', () => {
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Draft reply to thread 123',
    });
    assert.equal(run.mode, 'draft');

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'gmail.create_draft_reply',
      dryRun: false,
      input: { thread_id: 'thr_123', body: 'Thanks, next week works.' },
    });

    assert.equal(result.action.policyOutcome, 'allow');
    assert.equal(result.action.status, 'executed');
    assert.equal(result.run.status, 'completed');
  });

  it('listen mode blocks non-safety execution', () => {
    service.setMode({ mode: 'listen', reason: 'voice command' });
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Open Mail',
    });

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'sys.open_app',
      dryRun: false,
      input: { app_name: 'Mail' },
    });

    assert.equal(result.action.policyOutcome, 'deny');
    assert.equal(result.action.status, 'blocked');
  });

  it('draft mode requires execute mode for Tier 2 send', () => {
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Send draft to client',
    });

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'gmail.send_draft',
      dryRun: false,
      input: { draft_id: 'drf_001' },
    });

    assert.equal(result.action.policyOutcome, 'needs_approval');
    assert.equal(result.action.policyReason, 'EXECUTE_MODE_REQUIRED');
    assert.equal(result.action.status, 'pending_approval');
    assert.equal(result.run.status, 'awaiting_approval');
  });

  it('execute mode enforces dual confirmation for send', () => {
    service.setMode({ mode: 'execute', executeForMinutes: 5, reason: 'temporary execution window' });
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Send draft to client',
    });

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'gmail.send_draft',
      dryRun: false,
      approvalToken: 'approved-by-human',
      input: { draft_id: 'drf_001', confirm_voice: true },
    });

    assert.equal(result.action.policyOutcome, 'needs_approval');
    assert.equal(result.action.policyReason, 'DUAL_CONFIRMATION_REQUIRED');
    assert.equal(result.action.status, 'pending_approval');

    const detail = service.getRunDetail(run.runId);
    assert.ok(detail);
    const hasVoiceChallenge = detail!.confirmations.some((entry) => entry.challengeType === 'voice');
    const hasVisualChallenge = detail!.confirmations.some((entry) => entry.challengeType === 'visual');
    assert.equal(hasVoiceChallenge, true);
    assert.equal(hasVisualChallenge, true);
  });

  it('execute mode + dual confirmation + approval token allows send', () => {
    service.setMode({ mode: 'execute', executeForMinutes: 5, reason: 'temporary execution window' });
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Send draft to client',
    });

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'gmail.send_draft',
      dryRun: false,
      approvalToken: 'approved-by-human',
      input: {
        draft_id: 'drf_001',
        confirm_voice: true,
        confirm_visual: true,
      },
    });

    assert.equal(result.action.policyOutcome, 'allow');
    assert.equal(result.action.status, 'executed');
    assert.equal(result.run.status, 'completed');
  });

  it('safety.lockdown forces listen mode', () => {
    service.setMode({ mode: 'execute', executeForMinutes: 5, reason: 'temporary execution window' });
    const run = service.createRun({
      source: 'voice',
      rawIntent: 'Lock down now',
    });

    const result = service.executeAction({
      runId: run.runId,
      actionId: 'safety.lockdown',
      dryRun: false,
      input: {},
    });

    assert.equal(result.action.policyOutcome, 'allow');
    assert.equal(result.action.status, 'executed');

    const mode = service.getModeState();
    assert.equal(mode.mode, 'listen');
  });
});
