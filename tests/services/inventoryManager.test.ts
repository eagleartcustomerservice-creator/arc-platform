/**
 * Inventory Manager — Tests
 *
 *  1.  get hub inventory returns all materials
 *  2.  check availability: true when in stock
 *  3.  check availability: false when insufficient
 *  4.  reserve material increments reserved
 *  5.  consume material decrements on_hand + reserved
 *  6.  release material decrements reserved
 *  7.  restock material increments on_hand
 *  8.  low stock alerts when below threshold
 *
 * 8 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { InventoryManager } from '../../dist-app/src/services/inventoryManager.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let inventory: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  inventory = new InventoryManager(db, silent);
});

after(() => { db?.close(); });

describe('InventoryManager', () => {
  it('1. get hub inventory returns all materials', () => {
    const items = inventory.getHubInventory('local_hub_001');
    assert.equal(items.length, 4);
    assert.ok(items.every((i: any) => i.hub_id === 'local_hub_001'));
    assert.ok(items.every((i: any) => i.material_name)); // joined field
  });

  it('2. check availability: true when in stock', () => {
    const available = inventory.checkMaterialAvailability('local_hub_001', 'sub_mat_gloss_white', 1);
    assert.equal(available, true);
  });

  it('3. check availability: false when insufficient', () => {
    // 100 on hand, 10 reserved = 90 available; request 100 => false
    const available = inventory.checkMaterialAvailability('local_hub_001', 'sub_mat_gloss_white', 100);
    assert.equal(available, false);
  });

  it('4. reserve material increments reserved', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_matte'",
    ).get() as any;

    inventory.reserveMaterial('local_hub_001', 'sub_mat_matte_white', 5);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_matte'",
    ).get() as any;

    assert.equal(after.quantity_reserved, before.quantity_reserved + 5);
  });

  it('5. consume material decrements on_hand + reserved', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_clear'",
    ).get() as any;

    inventory.consumeMaterial('local_hub_001', 'sub_mat_clear_alum', 3);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_clear'",
    ).get() as any;

    assert.equal(after.quantity_on_hand, before.quantity_on_hand - 3);
    assert.equal(after.quantity_reserved, Math.max(0, before.quantity_reserved - 3));
  });

  it('6. release material decrements reserved', () => {
    // First reserve some
    inventory.reserveMaterial('local_hub_001', 'sub_mat_brushed_alum', 5);

    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_brushed'",
    ).get() as any;

    inventory.releaseMaterial('local_hub_001', 'sub_mat_brushed_alum', 3);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_brushed'",
    ).get() as any;

    assert.equal(after.quantity_reserved, before.quantity_reserved - 3);
  });

  it('7. restock material increments on_hand', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_gloss'",
    ).get() as any;

    inventory.restockMaterial('local_hub_001', 'sub_mat_gloss_white', 25);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_gloss'",
    ).get() as any;

    assert.equal(after.quantity_on_hand, before.quantity_on_hand + 25);
    assert.ok(after.last_restocked_at);
  });

  it('8. low stock alerts when below threshold', () => {
    // Drain stock so available < reorder_threshold (10)
    // Use a fresh material — brushed aluminum
    // Set on_hand to 12, reserved to 5 => available = 7, threshold = 10 => alert
    db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_on_hand = 12, quantity_reserved = 5
      WHERE inventory_id = 'inv_local_brushed'
    `).run();
    inventory.updateStockStatus('inv_local_brushed');

    const alerts = inventory.getLowStockAlerts('local_hub_001');
    assert.ok(alerts.length >= 1, `Expected at least 1 low stock alert, got ${alerts.length}`);
    const brushedAlert = alerts.find((a: any) => a.material_id === 'sub_mat_brushed_alum');
    assert.ok(brushedAlert, 'Brushed aluminum should be in low stock alerts');
  });
});
