import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/src/db/migrate.js';
import { DigestScheduler } from '../../dist-app/src/cortex/jobs/digestScheduler.js';
import { CortexEventBus } from '../../dist-app/src/cortex/runtime/CortexEventBus.js';

const mockLogger = { info() {}, warn() {}, error() {}, debug() {}, child: () => mockLogger } as any;

describe('DigestScheduler', () => {
  let db: any;
  let scheduler: DigestScheduler;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    scheduler = new DigestScheduler(db, { logger: mockLogger });
  });

  afterEach(() => {
    scheduler.stop();
    db.close();
  });

  // ── Lifecycle ──

  it('starts and stops', () => {
    assert.equal(scheduler.isRunning, false);
    scheduler.start();
    assert.equal(scheduler.isRunning, true);
    scheduler.stop();
    assert.equal(scheduler.isRunning, false);
  });

  it('double start is safe', () => {
    scheduler.start();
    scheduler.start();
    assert.equal(scheduler.isRunning, true);
  });

  it('stop without start is safe', () => {
    scheduler.stop();
    assert.equal(scheduler.isRunning, false);
  });

  // ── Manual run ──

  it('run() generates a digest', async () => {
    const digest = await scheduler.run();
    assert.ok(digest.generated_at);
    assert.ok(digest.goals);
    assert.ok(digest.highlights.length > 0);
  });

  it('lastDigest is populated after run', async () => {
    assert.equal(scheduler.lastDigest, null);
    await scheduler.run();
    assert.ok(scheduler.lastDigest);
  });

  it('lastRunAt is populated after run', async () => {
    assert.equal(scheduler.lastRunAt, null);
    await scheduler.run();
    assert.ok(scheduler.lastRunAt);
  });

  // ── SSE integration ──

  it('broadcasts digest event via eventBus', async () => {
    const bus = new CortexEventBus();
    const received: any[] = [];
    bus.subscribe((e) => received.push(e));

    const busScheduler = new DigestScheduler(db, { logger: mockLogger, eventBus: bus });
    await busScheduler.run();
    busScheduler.stop();

    assert.equal(received.length, 1);
    assert.equal(received[0].type, 'digest:generated');
    assert.ok(received[0].data.summary);
  });

  it('works without eventBus', async () => {
    const digest = await scheduler.run();
    assert.ok(digest);
  });
});
