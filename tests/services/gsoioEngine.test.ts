/**
 * GSO-IO Engine — Tests
 *
 *  1.  submit job: finds node, assigns, reserves material
 *  2.  complete job: consumes material, updates assignment
 *  3.  cancel job: releases material, cancels assignment
 *  4.  global status returns hub overview
 *  5.  hub status returns node + inventory details
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { GSOIOEngine } from '../../dist-app/src/services/gsoioEngine.js';
import { NodeRegistry } from '../../dist-app/src/services/nodeRegistry.js';
import { InventoryManager } from '../../dist-app/src/services/inventoryManager.js';
import { JobAssignmentOptimizer } from '../../dist-app/src/services/jobAssignmentOptimizer.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let engine: any;
let inventory: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Create efos_stcc_thermal_profiles table (referenced by JobAssignmentOptimizer.getProfileMatchScore)
  db.exec(`
    CREATE TABLE IF NOT EXISTS efos_stcc_thermal_profiles (
      profile_id TEXT PRIMARY KEY,
      device_profile_id TEXT NOT NULL,
      material_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  const registry = new NodeRegistry(db, silent);
  inventory = new InventoryManager(db, silent);
  const optimizer = new JobAssignmentOptimizer(db, silent);

  engine = new GSOIOEngine(db, silent, {
    nodeRegistry: registry,
    inventoryManager: inventory,
    optimizer,
  });

  // Seed node metrics
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 85, current_queue_size = 0
    WHERE node_id = 'local_node_f9470'
  `).run();
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 75, current_queue_size = 0
    WHERE node_id = 'local_node_f570'
  `).run();

  // Ensure inventory
  db.prepare(`
    UPDATE efos_hub_inventory
    SET quantity_on_hand = 100, quantity_reserved = 0
    WHERE hub_id = 'local_hub_001'
  `).run();

  // Seed sublimation jobs for testing
  const now = new Date().toISOString();
  const seedJob = db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id, material_id, press_profile_id,
      production_state, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
  `);
  seedJob.run('gso_test_submit', 'gso_pj_submit', 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', now, now);
  seedJob.run('gso_test_complete', 'gso_pj_complete', 'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', now, now);
  seedJob.run('gso_test_cancel', 'gso_pj_cancel', 'sub_dev_f9470', 'sub_mat_clear_alum', 'sub_press_clear', now, now);
});

after(() => { db?.close(); });

describe('GSOIOEngine', () => {
  it('1. submit job: finds node, assigns, reserves material', () => {
    const invBefore = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_gloss_white'",
    ).get() as any;

    const assignment = engine.submitJob('gso_test_submit', 'sub_mat_gloss_white');
    assert.ok(assignment, 'Should return assignment');
    assert.equal(assignment.sublimation_job_id, 'gso_test_submit');
    assert.equal(assignment.status, 'assigned');
    assert.ok(assignment.score > 0);

    const invAfter = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_gloss_white'",
    ).get() as any;
    assert.equal(invAfter.quantity_reserved, invBefore.quantity_reserved + 1);
  });

  it('2. complete job: consumes material, updates assignment', () => {
    // First submit a job
    engine.submitJob('gso_test_complete', 'sub_mat_matte_white');

    const invBefore = db.prepare(
      "SELECT quantity_on_hand FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_matte_white'",
    ).get() as any;

    const completed = engine.completeJob('gso_test_complete');
    assert.ok(completed);
    assert.equal(completed.status, 'completed');
    assert.ok(completed.completed_at);

    const invAfter = db.prepare(
      "SELECT quantity_on_hand FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_matte_white'",
    ).get() as any;
    assert.equal(invAfter.quantity_on_hand, invBefore.quantity_on_hand - 1);
  });

  it('3. cancel job: releases material, cancels assignment', () => {
    // First submit a job
    engine.submitJob('gso_test_cancel', 'sub_mat_clear_alum');

    const invBefore = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_clear_alum'",
    ).get() as any;

    const cancelled = engine.cancelJob('gso_test_cancel');
    assert.ok(cancelled);
    assert.equal(cancelled.status, 'cancelled');

    const invAfter = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_clear_alum'",
    ).get() as any;
    assert.equal(invAfter.quantity_reserved, invBefore.quantity_reserved - 1);
  });

  it('4. global status returns hub overview', () => {
    const status = engine.getGlobalStatus();
    assert.ok(status.totalHubs >= 1);
    assert.ok(Array.isArray(status.hubs));

    const localHub = status.hubs.find((h: any) => h.hubId === 'local_hub_001');
    assert.ok(localHub, 'Local hub should be in global status');
    assert.equal(localHub.hubName, 'Local Studio');
    assert.ok(localHub.nodeCount >= 2);
    assert.ok(localHub.totalCapacity > 0);
    assert.ok(typeof localHub.onlineNodes === 'number');
    assert.ok(typeof localHub.inventoryCount === 'number');
  });

  it('5. hub status returns node + inventory details', () => {
    const status = engine.getHubStatus('local_hub_001');
    assert.ok(status);
    assert.equal(status.hub.hub_id, 'local_hub_001');
    assert.ok(Array.isArray(status.nodes));
    assert.ok(status.nodes.length >= 2);
    assert.ok(Array.isArray(status.inventory));
    assert.equal(status.inventory.length, 4);
    assert.ok(Array.isArray(status.lowStockAlerts));
    assert.ok(Array.isArray(status.pendingAssignments));
  });
});
