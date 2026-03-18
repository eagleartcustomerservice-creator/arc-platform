import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { scheduleBatches } from '../../dist-app/src/cortex/orchestration/MultiAgentOrchestrator.js';
import type { Task } from '../../dist-app/src/cortex/brain/taskPlanner.js';

function makeTask(id: string, deps: string[] = [], overrides: Partial<Task> = {}): Task {
  return {
    id,
    description: `Task ${id}`,
    verb: 'test',
    depends_on: deps,
    estimated_risk: 0,
    can_skip_on_failure: false,
    requires_approval: false,
    params: {},
    ...overrides,
  };
}

describe('scheduleBatches', () => {
  // ── Empty / single ──

  it('returns empty array for no tasks', () => {
    assert.deepEqual(scheduleBatches([]), []);
  });

  it('single task returns single batch', () => {
    const batches = scheduleBatches([makeTask('A')]);
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 1);
    assert.equal(batches[0][0].id, 'A');
  });

  // ── Independent tasks ──

  it('independent tasks all in one batch', () => {
    const batches = scheduleBatches([
      makeTask('A'), makeTask('B'), makeTask('C'),
    ]);
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 3);
  });

  // ── Linear chain ──

  it('linear chain produces one-per-batch', () => {
    const batches = scheduleBatches([
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['B']),
    ]);
    assert.equal(batches.length, 3);
    assert.equal(batches[0][0].id, 'A');
    assert.equal(batches[1][0].id, 'B');
    assert.equal(batches[2][0].id, 'C');
  });

  // ── Diamond DAG ──
  //    A
  //   / \
  //  B   C
  //   \ /
  //    D

  it('diamond DAG produces correct batches', () => {
    const batches = scheduleBatches([
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ]);
    assert.equal(batches.length, 3);
    assert.equal(batches[0].length, 1);
    assert.equal(batches[0][0].id, 'A');
    assert.equal(batches[1].length, 2);
    const batch1Ids = batches[1].map(t => t.id).sort();
    assert.deepEqual(batch1Ids, ['B', 'C']);
    assert.equal(batches[2].length, 1);
    assert.equal(batches[2][0].id, 'D');
  });

  // ── Fork topology ──
  //    A
  //   /|\
  //  B C D

  it('fork produces two batches', () => {
    const batches = scheduleBatches([
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['A']),
    ]);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 1);
    assert.equal(batches[1].length, 3);
  });

  // ── Join topology ──
  //  A B C
  //   \|/
  //    D

  it('join produces two batches', () => {
    const batches = scheduleBatches([
      makeTask('A'),
      makeTask('B'),
      makeTask('C'),
      makeTask('D', ['A', 'B', 'C']),
    ]);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 3);
    assert.equal(batches[1].length, 1);
  });

  // ── External dependencies are ignored ──

  it('dependencies on unknown tasks are ignored', () => {
    const batches = scheduleBatches([
      makeTask('A', ['EXTERNAL']),
      makeTask('B'),
    ]);
    // 'EXTERNAL' not in task set, so A has no resolved deps → batch 0
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 2);
  });

  // ── Complex DAG ──
  //  A   B
  //  |   |
  //  C   D
  //   \ /
  //    E
  //    |
  //    F

  it('complex multi-layer DAG', () => {
    const batches = scheduleBatches([
      makeTask('A'),
      makeTask('B'),
      makeTask('C', ['A']),
      makeTask('D', ['B']),
      makeTask('E', ['C', 'D']),
      makeTask('F', ['E']),
    ]);
    assert.equal(batches.length, 4);
    // Batch 0: A, B
    assert.equal(batches[0].length, 2);
    // Batch 1: C, D
    assert.equal(batches[1].length, 2);
    // Batch 2: E
    assert.equal(batches[2].length, 1);
    // Batch 3: F
    assert.equal(batches[3].length, 1);
  });

  // ── Wide parallel ──

  it('10 independent tasks produce 1 batch', () => {
    const tasks = Array.from({ length: 10 }, (_, i) => makeTask(`t${i}`));
    const batches = scheduleBatches(tasks);
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 10);
  });

  // ── Self-dependency ──

  it('self-referencing dependency does not create infinite loop', () => {
    const batches = scheduleBatches([makeTask('A', ['A'])]);
    // Self-dep increments in-degree to 1, so A never enters ready queue
    assert.equal(batches.length, 0);
  });

  // ── Task preservation ──

  it('all tasks appear in output batches', () => {
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ];
    const batches = scheduleBatches(tasks);
    const allIds = batches.flat().map(t => t.id).sort();
    assert.deepEqual(allIds, ['A', 'B', 'C', 'D']);
  });

  // ── Order stability ──

  it('tasks within a batch maintain input order', () => {
    const batches = scheduleBatches([
      makeTask('Z'),
      makeTask('Y'),
      makeTask('X'),
    ]);
    const ids = batches[0].map(t => t.id);
    assert.deepEqual(ids, ['Z', 'Y', 'X']);
  });

  // ── Two independent chains ──

  it('two independent chains interleave correctly', () => {
    const batches = scheduleBatches([
      makeTask('A1'),
      makeTask('A2', ['A1']),
      makeTask('B1'),
      makeTask('B2', ['B1']),
    ]);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 2); // A1, B1
    assert.equal(batches[1].length, 2); // A2, B2
  });
});
