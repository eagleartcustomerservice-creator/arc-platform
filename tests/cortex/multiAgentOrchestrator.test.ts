import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MultiAgentOrchestrator } from '../../dist-app/src/cortex/orchestration/MultiAgentOrchestrator.js';
import type { RoutedIntent } from '../../dist-app/src/cortex/brain/intentRouter.js';
import type { Task } from '../../dist-app/src/cortex/brain/taskPlanner.js';

const mockLogger = { info() {}, warn() {} };

function makeIntent(overrides: Partial<RoutedIntent> = {}): RoutedIntent {
  return {
    category: 'asset_verification' as any,
    sub_category: 'verify',
    suggested_verb: 'verify',
    confidence: 0.9,
    source: 'system',
    entities: {},
    parameters: {},
    ...overrides,
  };
}

function makeTask(id: string, deps: string[] = [], overrides: Partial<Task> = {}): Task {
  return {
    id,
    description: `Task ${id}`,
    verb: 'test',
    depends_on: deps,
    estimated_risk: 0,
    can_skip_on_failure: true,
    requires_approval: false,
    params: {},
    ...overrides,
  };
}

describe('MultiAgentOrchestrator', () => {
  let orch: MultiAgentOrchestrator;
  let dispatched: string[];

  beforeEach(() => {
    dispatched = [];
    orch = new MultiAgentOrchestrator({
      dispatchAgent: async (intent) => {
        dispatched.push(intent.sub_category);
        return {
          agent: 'mock',
          success: true,
          actions: ['done'],
          summary: `Completed ${intent.sub_category}`,
        };
      },
      logger: mockLogger,
    });
    orch.registerAgent('fraud', ['security_event'], 3);
    orch.registerAgent('verification', ['asset_verification'], 3);
  });

  // ── isReady ──

  it('is ready after registering agents', () => {
    assert.equal(orch.isReady, true);
  });

  it('is not ready before registration', () => {
    const empty = new MultiAgentOrchestrator({
      dispatchAgent: async () => null,
      logger: mockLogger,
    });
    assert.equal(empty.isReady, false);
  });

  // ── execute — single task ──

  it('executes a single task', async () => {
    const result = await orch.execute([makeTask('A')], makeIntent(), 'trace-1');
    assert.equal(result.total_tasks, 1);
    assert.equal(result.success, true);
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].status, 'completed');
  });

  // ── execute — parallel tasks ──

  it('executes independent tasks in parallel', async () => {
    const result = await orch.execute(
      [makeTask('A'), makeTask('B'), makeTask('C')],
      makeIntent(),
    );
    assert.equal(result.total_tasks, 3);
    assert.equal(result.batches_executed, 1);
    assert.equal(result.parallel_tasks, 3);
    assert.equal(result.success, true);
  });

  // ── execute — sequential tasks ──

  it('executes dependent tasks sequentially', async () => {
    const result = await orch.execute(
      [makeTask('A'), makeTask('B', ['A']), makeTask('C', ['B'])],
      makeIntent(),
    );
    assert.equal(result.batches_executed, 3);
    assert.equal(dispatched.length, 3);
  });

  // ── execute — diamond DAG ──

  it('handles diamond dependency correctly', async () => {
    const result = await orch.execute([
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ], makeIntent());
    assert.equal(result.total_tasks, 4);
    assert.equal(result.batches_executed, 3);
    assert.equal(result.success, true);
  });

  // ── Failure handling ──

  it('marks failed task correctly', async () => {
    const failOrch = new MultiAgentOrchestrator({
      dispatchAgent: async () => ({
        agent: 'mock', success: false, actions: [], summary: 'Failed',
      }),
      logger: mockLogger,
    });
    failOrch.registerAgent('test', ['asset_verification'], 3);
    const result = await failOrch.execute([makeTask('A')], makeIntent());
    assert.equal(result.results[0].status, 'failed');
  });

  it('mandatory failure aborts remaining batches', async () => {
    let callCount = 0;
    const failOrch = new MultiAgentOrchestrator({
      dispatchAgent: async () => {
        callCount++;
        if (callCount === 1) return { agent: 'mock', success: false, actions: [], summary: 'Failed' };
        return { agent: 'mock', success: true, actions: [], summary: 'OK' };
      },
      logger: mockLogger,
    });
    failOrch.registerAgent('test', ['asset_verification'], 3);
    const result = await failOrch.execute([
      makeTask('A', [], { can_skip_on_failure: false }),
      makeTask('B', ['A']),
    ], makeIntent());
    assert.equal(result.success, false);
    const skipped = result.results.filter(r => r.status === 'skipped');
    assert.equal(skipped.length, 1);
  });

  it('skippable failure does not abort', async () => {
    const failOrch = new MultiAgentOrchestrator({
      dispatchAgent: async (intent) => {
        if (intent.sub_category === 'test') {
          return { agent: 'mock', success: false, actions: [], summary: 'Failed' };
        }
        return { agent: 'mock', success: true, actions: [], summary: 'OK' };
      },
      logger: mockLogger,
    });
    failOrch.registerAgent('test', ['asset_verification'], 3);
    const result = await failOrch.execute([
      makeTask('A', [], { can_skip_on_failure: true }),
      makeTask('B', ['A'], { can_skip_on_failure: true }),
    ], makeIntent());
    // Skippable failure does not abort — B should still be executed
    assert.equal(result.results.length, 2);
  });

  // ── Exception handling ──

  it('catches agent exceptions gracefully', async () => {
    const errOrch = new MultiAgentOrchestrator({
      dispatchAgent: async () => { throw new Error('Agent crashed'); },
      logger: mockLogger,
    });
    errOrch.registerAgent('test', ['asset_verification'], 3);
    const result = await errOrch.execute([makeTask('A')], makeIntent());
    assert.equal(result.results[0].status, 'failed');
    assert.ok(result.results[0].error!.includes('Agent crashed'));
  });

  // ── Stats ──

  it('tracks orchestration stats', async () => {
    await orch.execute([makeTask('A'), makeTask('B')], makeIntent());
    const stats = orch.getStats();
    assert.equal(stats.total_orchestrations, 1);
    assert.equal(stats.total_tasks_dispatched, 2);
  });

  it('stats accumulate across executions', async () => {
    await orch.execute([makeTask('A')], makeIntent());
    await orch.execute([makeTask('B'), makeTask('C')], makeIntent());
    const stats = orch.getStats();
    assert.equal(stats.total_orchestrations, 2);
    assert.equal(stats.total_tasks_dispatched, 3);
  });

  // ── Empty tasks ──

  it('handles empty task list', async () => {
    const result = await orch.execute([], makeIntent());
    assert.equal(result.total_tasks, 0);
    assert.equal(result.success, true);
    assert.equal(result.results.length, 0);
  });

  // ── Duration tracking ──

  it('records duration_ms', async () => {
    const result = await orch.execute([makeTask('A')], makeIntent());
    assert.ok(result.duration_ms >= 0);
  });

  // ── Summary format ──

  it('produces summary string', async () => {
    const result = await orch.execute([makeTask('A')], makeIntent());
    assert.ok(result.summary.includes('Orchestrated'));
  });

  // ── Agent pool access ──

  it('exposes agents pool', () => {
    assert.ok(orch.agents);
    assert.equal(orch.agents.size, 2);
  });

  // ── Result metadata ──

  it('results contain batch_index', async () => {
    const result = await orch.execute([
      makeTask('A'),
      makeTask('B', ['A']),
    ], makeIntent());
    assert.equal(result.results[0].batch_index, 0);
    assert.equal(result.results[1].batch_index, 1);
  });

  it('results contain timestamps', async () => {
    const result = await orch.execute([makeTask('A')], makeIntent());
    assert.ok(result.results[0].started_at);
    assert.ok(result.results[0].completed_at);
  });
});
