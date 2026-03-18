import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/src/db/migrate.js';
import { buildCortexOrchestrator } from '../../dist-app/src/cortex/index.js';

describe('CortexOrchestrator (v0.1 subsystem)', () => {
  let db: any;
  let orchestrator: ReturnType<typeof buildCortexOrchestrator>;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    orchestrator = buildCortexOrchestrator(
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

  it('defaults to draft mode in status', () => {
    const status = orchestrator.getStatus();
    assert.equal(status.mode.mode, 'draft');
  });

  it('blocks send in draft mode and leaves run awaiting confirmation', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'send draft 123',
      dryRun: false,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'awaiting_confirmation');
    assert.equal(result.result!.actions[0]?.policyReason, 'EXECUTE_MODE_REQUIRED');
  });

  it('execute mode still requires dual confirmation for send', async () => {
    orchestrator.setMode('execute', 2);

    const result = await orchestrator.runTextCommand({
      text: 'send draft 123',
      dryRun: false,
      voiceConfirmed: true,
      visualConfirmed: false,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'awaiting_confirmation');
    assert.equal(result.result!.actions[0]?.policyReason, 'DUAL_CONFIRMATION_REQUIRED');
  });

  it('creates draft rows through createEmailDraft', async () => {
    const result = await orchestrator.createEmailDraft({
      provider: 'gmail',
      threadId: 'thr_1',
      subject: 'Follow up',
      body: 'Can you share two times next week?',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');

    const drafts = orchestrator.listDrafts({ provider: 'gmail' });
    assert.ok(drafts.length >= 1);
  });

  it('routes selected-email draft intent through mail adapter actions', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'draft reply to selected email',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'mail.create_draft_reply');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
  });

  it('routes move selected email intent with mailbox target', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'move selected email to Archive',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'mail.move_message');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
    assert.equal(result.result!.actions[0]?.input.mailbox_name, 'Archive');
  });

  it('routes flag selected email intent', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'flag selected email',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'mail.flag_message');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
    assert.equal(result.result!.actions[0]?.input.flag, true);
  });

  it('routes mark selected unread intent', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'mark selected email unread',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'mail.mark_read');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
    assert.equal(result.result!.actions[0]?.input.read, false);
  });

  it('routes open app intent', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'open app Safari',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'sys.open_app');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
    assert.equal(result.result!.actions[0]?.input.app_name, 'Safari');
  });

  it('routes clipboard set intent', async () => {
    const result = await orchestrator.runTextCommand({
      text: 'set clipboard to "hello team"',
      dryRun: true,
    });

    assert.ok(result.result);
    assert.equal(result.result!.run.status, 'completed');
    assert.equal(result.result!.actions[0]?.actionId, 'sys.set_clipboard_text');
    assert.equal(result.result!.actions[0]?.status, 'simulated');
    assert.equal(result.result!.actions[0]?.input.text, 'hello team');
  });
});
