import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GraphMemoryBridge } from '../../dist-app/src/cortex/knowledge/GraphMemoryBridge.js';
import type { RoutedIntent } from '../../dist-app/src/cortex/brain/intentRouter.js';
import type { AgentResult } from '../../dist-app/src/cortex/agents/index.js';

const mockLogger = { info() {}, warn() {} };

function makeIntent(overrides: Partial<RoutedIntent> = {}): RoutedIntent {
  return {
    category: 'security_event' as any,
    sub_category: 'fraud_scan',
    suggested_verb: 'scan',
    confidence: 0.9,
    source: 'system',
    entities: { master_id: 'asset-1', person_id: 'person-1' },
    parameters: {},
    ...overrides,
  };
}

function makeResult(agent: string, overrides: Partial<AgentResult> = {}): AgentResult {
  return {
    agent,
    success: true,
    actions: ['scanned'],
    summary: `${agent} completed`,
    ...overrides,
  };
}

describe('GraphMemoryBridge', () => {
  let bridge: GraphMemoryBridge;
  let memorized: Array<{ category: string; summary: string; data: any; opts: any }>;
  let observations: Array<{ type: string; summary: string; data: any }>;
  let edges: Array<{ subjectId: string; relation: string; objectId: string }>;
  let mockMemoryEngine: any;
  let mockIdentityGraph: any;

  beforeEach(() => {
    memorized = [];
    observations = [];
    edges = [];

    mockMemoryEngine = {
      memorize: (cat: string, summary: string, data: any, opts: any) => {
        memorized.push({ category: cat, summary, data, opts });
      },
      recordObservation: (type: string, summary: string, data: any) => {
        observations.push({ type, summary, data });
      },
      recall: () => [],
      getContext: (_key: string, _opts: any) => ({
        long_term: [],
        short_term: [],
        observations: [],
      }),
      findPatterns: () => [],
    };

    mockIdentityGraph = {
      getRelations: () => [],
      addRelation: (subjectId: string, _st: string, relation: string, objectId: string) => {
        edges.push({ subjectId, relation, objectId });
      },
    };

    bridge = new GraphMemoryBridge({
      db: {} as any,
      identityGraph: mockIdentityGraph,
      memoryEngine: mockMemoryEngine,
      logger: mockLogger,
    });
  });

  // ── ingestAgentResult — fraud agent ──

  it('memorizes fraud agent result', () => {
    bridge.ingestAgentResult(makeIntent(), makeResult('fraud'), 'trace-1');
    assert.equal(memorized.length, 1);
    assert.equal(memorized[0].category, 'fraud_risk');
    assert.equal(memorized[0].opts.importance, 0.9);
  });

  it('records fraud observation', () => {
    bridge.ingestAgentResult(makeIntent(), makeResult('fraud'), 'trace-1');
    assert.equal(observations.length, 1);
    assert.equal(observations[0].type, 'fraud_detection');
  });

  it('sets entity_id from intent entities', () => {
    bridge.ingestAgentResult(makeIntent(), makeResult('fraud'), 'trace-1');
    assert.equal(memorized[0].opts.entity_id, 'asset-1');
  });

  // ── ingestAgentResult — verification agent ──

  it('memorizes verification result', () => {
    bridge.ingestAgentResult(
      makeIntent({ category: 'asset_verification' as any }),
      makeResult('verification'),
      'trace-1',
    );
    assert.equal(memorized.length, 1);
    assert.equal(memorized[0].category, 'verification');
    assert.equal(memorized[0].opts.importance, 0.7);
  });

  it('adds CREATED edge for verification', () => {
    bridge.ingestAgentResult(
      makeIntent({ category: 'asset_verification' as any }),
      makeResult('verification'),
      'trace-1',
    );
    assert.equal(edges.length, 1);
    assert.equal(edges[0].relation, 'CREATED');
    assert.equal(edges[0].subjectId, 'person-1');
    assert.equal(edges[0].objectId, 'asset-1');
  });

  // ── ingestAgentResult — licensing agent ──

  it('memorizes licensing result', () => {
    bridge.ingestAgentResult(
      makeIntent({
        category: 'licensing_operation' as any,
        entities: { master_id: 'asset-1', licensee_id: 'org-1' },
      }),
      makeResult('licensing'),
      'trace-1',
    );
    assert.equal(memorized.length, 1);
    assert.equal(memorized[0].category, 'licensing');
    assert.equal(memorized[0].opts.importance, 0.6);
  });

  it('adds LICENSED_TO edge for licensing', () => {
    bridge.ingestAgentResult(
      makeIntent({
        category: 'licensing_operation' as any,
        entities: { master_id: 'asset-1', licensee_id: 'org-1' },
      }),
      makeResult('licensing'),
      'trace-1',
    );
    assert.equal(edges.length, 1);
    assert.equal(edges[0].relation, 'LICENSED_TO');
  });

  // ── ingestAgentResult — unknown agent ──

  it('does nothing for unknown agent', () => {
    bridge.ingestAgentResult(makeIntent(), makeResult('unknown'), 'trace-1');
    assert.equal(memorized.length, 0);
    assert.equal(observations.length, 0);
    assert.equal(edges.length, 0);
  });

  // ── ingestWorkflowResult ──

  it('memorizes successful workflow result', () => {
    bridge.ingestWorkflowResult(
      { type: 'asset_verification', payload: { assetId: 'a1' } },
      { success: true, workflow: 'asset_verification', stepsCompleted: 3 },
      makeIntent(),
    );
    assert.equal(memorized.length, 1);
    assert.equal(memorized[0].category, 'workflow');
    assert.equal(memorized[0].opts.importance, 0.5);
  });

  it('skips failed workflow result', () => {
    bridge.ingestWorkflowResult(
      { type: 'test', payload: {} },
      { success: false },
      makeIntent(),
    );
    assert.equal(memorized.length, 0);
  });

  it('skips null workflow result', () => {
    bridge.ingestWorkflowResult(
      { type: 'test', payload: {} },
      null,
      makeIntent(),
    );
    assert.equal(memorized.length, 0);
  });

  // ── consolidateMemories ──

  it('returns 0 when no mature patterns', () => {
    assert.equal(bridge.consolidateMemories(), 0);
  });

  it('promotes mature patterns (confidence >= 0.8, count >= 5)', () => {
    mockMemoryEngine.findPatterns = () => [{
      pattern_id: 'p1',
      pattern_type: 'fraud_cluster',
      description: 'High-risk cluster',
      confidence: 0.85,
      occurrence_count: 10,
      first_seen: '2026-01-01',
      last_seen: '2026-03-01',
    }];
    const promoted = bridge.consolidateMemories();
    assert.equal(promoted, 1);
    assert.equal(memorized[0].category, 'pattern_promotion');
  });

  it('skips immature patterns (low confidence)', () => {
    mockMemoryEngine.findPatterns = () => [{
      pattern_id: 'p1', pattern_type: 'test',
      description: 'Weak', confidence: 0.5,
      occurrence_count: 10, first_seen: '', last_seen: '',
    }];
    assert.equal(bridge.consolidateMemories(), 0);
  });

  it('skips immature patterns (low count)', () => {
    mockMemoryEngine.findPatterns = () => [{
      pattern_id: 'p1', pattern_type: 'test',
      description: 'Rare', confidence: 0.9,
      occurrence_count: 2, first_seen: '', last_seen: '',
    }];
    assert.equal(bridge.consolidateMemories(), 0);
  });

  // ── getEntityRiskContext ──

  it('returns empty context for entity with no edges', () => {
    const ctx = bridge.getEntityRiskContext('entity-1');
    assert.equal(ctx.neighbor_count, 0);
    assert.equal(ctx.flagged_neighbors, 0);
    assert.deepEqual(ctx.relationship_types, []);
    assert.equal(ctx.fraud_memories, 0);
    assert.equal(ctx.verification_memories, 0);
  });

  it('counts neighbors from graph edges', () => {
    mockIdentityGraph.getRelations = () => [
      { subject_id: 'entity-1', object_id: 'n1', relation: 'CREATED' },
      { subject_id: 'entity-1', object_id: 'n2', relation: 'LICENSED_TO' },
    ];
    const ctx = bridge.getEntityRiskContext('entity-1');
    assert.equal(ctx.neighbor_count, 2);
    assert.deepEqual(ctx.relationship_types.sort(), ['CREATED', 'LICENSED_TO']);
  });

  it('counts flagged neighbors', () => {
    mockIdentityGraph.getRelations = () => [
      { subject_id: 'entity-1', object_id: 'flagged-1', relation: 'CREATED' },
    ];
    mockMemoryEngine.getContext = (_key: string, opts: any) => {
      if (opts?.categories?.includes('fraud_risk')) {
        return { long_term: [{ category: 'fraud_risk' }], short_term: [], observations: [] };
      }
      return { long_term: [], short_term: [], observations: [] };
    };
    const ctx = bridge.getEntityRiskContext('entity-1');
    assert.equal(ctx.flagged_neighbors, 1);
  });

  // ── Error resilience ──

  it('handles memorize failure gracefully', () => {
    mockMemoryEngine.memorize = () => { throw new Error('DB full'); };
    // Should not throw
    bridge.ingestAgentResult(makeIntent(), makeResult('fraud'), 'trace-1');
    assert.ok(true);
  });

  it('handles graph failure gracefully in risk context', () => {
    mockIdentityGraph.getRelations = () => { throw new Error('Graph down'); };
    const ctx = bridge.getEntityRiskContext('entity-1');
    assert.equal(ctx.neighbor_count, 0);
  });
});
