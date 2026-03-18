/**
 * Node Registry — Tests
 *
 *  1.  seed data: 1 hub exists
 *  2.  seed data: 2 nodes exist in local hub
 *  3.  register node creates record
 *  4.  get hub nodes returns correct nodes
 *  5.  update node status works
 *  6.  update node metrics caches health score
 *  7.  update certification status
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { NodeRegistry } from '../../dist-app/src/services/nodeRegistry.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let registry: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  registry = new NodeRegistry(db, silent);
});

after(() => { db?.close(); });

describe('NodeRegistry', () => {
  it('1. seed data: 1 hub exists', () => {
    const hub = registry.getHub('local_hub_001');
    assert.ok(hub);
    assert.equal(hub.hub_name, 'Local Studio');
    assert.equal(hub.region, 'local');
    assert.equal(hub.status, 'active');
  });

  it('2. seed data: 2 nodes exist in local hub', () => {
    const nodes = registry.getHubNodes('local_hub_001');
    assert.equal(nodes.length, 2);
    const ids = nodes.map((n: any) => n.node_id).sort();
    assert.ok(ids.includes('local_node_f570'));
    assert.ok(ids.includes('local_node_f9470'));
  });

  it('3. register node creates record', () => {
    const node = registry.registerNode('local_hub_001', 'sub_dev_test_register', 'Test Node', 30);
    assert.ok(node.node_id);
    assert.equal(node.hub_id, 'local_hub_001');
    assert.equal(node.node_name, 'Test Node');
    assert.equal(node.capacity_jobs_per_day, 30);
    assert.equal(node.status, 'online');
    assert.equal(node.certification_status, 'certified');
  });

  it('4. get hub nodes returns correct nodes', () => {
    const all = registry.getHubNodes('local_hub_001');
    assert.ok(all.length >= 2);

    const onlineOnly = registry.getHubNodes('local_hub_001', true);
    assert.ok(onlineOnly.length >= 2);
    assert.ok(onlineOnly.every((n: any) => n.status === 'online'));
  });

  it('5. update node status works', () => {
    const updated = registry.updateNodeStatus('local_node_f570', 'maintenance');
    assert.equal(updated.status, 'maintenance');

    // Restore
    registry.updateNodeStatus('local_node_f570', 'online');
  });

  it('6. update node metrics caches health score', () => {
    const updated = registry.updateNodeMetrics('local_node_f9470', 85.5, 1.2, 5);
    assert.equal(updated.last_health_score, 85.5);
    assert.equal(updated.last_delta_e_avg, 1.2);
    assert.equal(updated.current_queue_size, 5);
  });

  it('7. update certification status', () => {
    const updated = registry.updateCertificationStatus('local_node_f9470', 'calibration_warning');
    assert.equal(updated.certification_status, 'calibration_warning');

    // Restore
    registry.updateCertificationStatus('local_node_f9470', 'certified');
  });
});
