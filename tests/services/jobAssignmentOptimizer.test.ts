/**
 * Job Assignment Optimizer — Tests
 *
 *  1.  score node with high health → high score
 *  2.  score node with low health → lower score
 *  3.  find optimal node returns ranked list
 *  4.  ineligible nodes excluded (offline)
 *  5.  assign job creates assignment + increments queue
 *  6.  release assignment cancels + decrements queue
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { JobAssignmentOptimizer } from '../../dist-app/src/services/jobAssignmentOptimizer.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let optimizer: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Create efos_stcc_thermal_profiles table (referenced by getProfileMatchScore)
  db.exec(`
    CREATE TABLE IF NOT EXISTS efos_stcc_thermal_profiles (
      profile_id TEXT PRIMARY KEY,
      device_profile_id TEXT NOT NULL,
      material_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  optimizer = new JobAssignmentOptimizer(db, silent);

  // Seed node metrics for scoring tests
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 90, current_queue_size = 2
    WHERE node_id = 'local_node_f9470'
  `).run();
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 60, current_queue_size = 15
    WHERE node_id = 'local_node_f570'
  `).run();

  // Ensure inventory is available
  db.prepare(`
    UPDATE efos_hub_inventory
    SET quantity_on_hand = 100, quantity_reserved = 10
    WHERE hub_id = 'local_hub_001'
  `).run();

  // Seed a sublimation job for assignment tests
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id, material_id, press_profile_id,
      production_state, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
  `).run('test_gso_job_001', 'test_print_job_001', 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', now, now);
});

after(() => { db?.close(); });

describe('JobAssignmentOptimizer', () => {
  it('1. score node with high health → high score', () => {
    const node = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get();
    const scored = optimizer.scoreNode(node, 'sub_mat_gloss_white');
    // health=90*0.4=36, queue=(1-2/50)*100=96*0.2=19.2, profile≥50*0.3=15, dist=100*0.1=10
    assert.ok(scored.score >= 60, `Expected ≥60, got ${scored.score}`);
    assert.equal(scored.nodeId, 'local_node_f9470');
    assert.ok(scored.breakdown.healthScore === 90);
  });

  it('2. score node with low health → lower score', () => {
    const goodNode = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get();
    const badNode = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f570'").get();

    const goodScore = optimizer.scoreNode(goodNode, 'sub_mat_gloss_white');
    const badScore = optimizer.scoreNode(badNode, 'sub_mat_gloss_white');

    assert.ok(badScore.score < goodScore.score,
      `Bad score ${badScore.score} should be < good score ${goodScore.score}`);
  });

  it('3. find optimal node returns ranked list', () => {
    const ranked = optimizer.findOptimalNode('sub_mat_gloss_white');
    assert.ok(ranked.length >= 2, `Expected ≥2 nodes, got ${ranked.length}`);
    // First should be highest score
    assert.ok(ranked[0].score >= ranked[1].score,
      `Scores should be descending: ${ranked[0].score} >= ${ranked[1].score}`);
  });

  it('4. ineligible nodes excluded (offline)', () => {
    // Take a node offline
    db.prepare("UPDATE efos_production_nodes SET status = 'offline' WHERE node_id = 'local_node_f570'").run();

    const ranked = optimizer.findOptimalNode('sub_mat_gloss_white');
    const offlineNode = ranked.find((r: any) => r.nodeId === 'local_node_f570');
    assert.equal(offlineNode, undefined, 'Offline node should be excluded');

    // Restore
    db.prepare("UPDATE efos_production_nodes SET status = 'online' WHERE node_id = 'local_node_f570'").run();
  });

  it('5. assign job creates assignment + increments queue', () => {
    const before = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;

    const assignment = optimizer.assignJob('test_gso_job_001', 'local_node_f9470');
    assert.ok(assignment.assignment_id);
    assert.equal(assignment.sublimation_job_id, 'test_gso_job_001');
    assert.equal(assignment.node_id, 'local_node_f9470');
    assert.equal(assignment.status, 'assigned');
    assert.ok(assignment.score > 0);

    const after = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;
    assert.equal(after.current_queue_size, before.current_queue_size + 1);
  });

  it('6. release assignment cancels + decrements queue', () => {
    const before = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;

    optimizer.releaseAssignment('test_gso_job_001', 'local_node_f9470');

    const assignment = db.prepare(
      "SELECT * FROM efos_job_assignments WHERE sublimation_job_id = 'test_gso_job_001' ORDER BY created_at DESC LIMIT 1",
    ).get() as any;
    assert.equal(assignment.status, 'cancelled');

    const after = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;
    assert.equal(after.current_queue_size, before.current_queue_size - 1);
  });
});
