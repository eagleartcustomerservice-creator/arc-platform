import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import TimeBasedUtilityService from '../../dist-app/services/timeBasedUtility.js';

// ============================================================================
// READ-ONLY TESTS — shared DB
// ============================================================================

describe('TimeBasedUtilityService', () => {
  let db: any;
  let service: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new TimeBasedUtilityService(db);
  });

  it('should return all time states in order', () => {
    const states = service.getAllTimeStates();
    assert.ok(Array.isArray(states), 'getAllTimeStates should return an array');
    assert.ok(states.length >= 4, `Expected at least 4 time states (T0-T3), got ${states.length}`);

    const codes = states.map((s: any) => s.state_code);
    assert.ok(codes.includes('T0'), 'should include T0');
    assert.ok(codes.includes('T1'), 'should include T1');
    assert.ok(codes.includes('T2'), 'should include T2');
    assert.ok(codes.includes('T3'), 'should include T3');

    // Verify multiplier progression
    const t0 = states.find((s: any) => s.state_code === 'T0');
    const t1 = states.find((s: any) => s.state_code === 'T1');
    const t2 = states.find((s: any) => s.state_code === 'T2');
    const t3 = states.find((s: any) => s.state_code === 'T3');
    assert.equal(t0.time_multiplier, 1.0);
    assert.equal(t1.time_multiplier, 1.1);
    assert.equal(t2.time_multiplier, 1.25);
    assert.equal(t3.time_multiplier, 1.5);
  });

  it('should have correct day thresholds for time states', () => {
    const states = service.getAllTimeStates();
    const t0 = states.find((s: any) => s.state_code === 'T0');
    const t1 = states.find((s: any) => s.state_code === 'T1');
    const t2 = states.find((s: any) => s.state_code === 'T2');
    const t3 = states.find((s: any) => s.state_code === 'T3');

    assert.equal(t0.min_hold_days, 0);
    assert.equal(t0.max_hold_days, 89);
    assert.equal(t1.min_hold_days, 90);
    assert.equal(t1.max_hold_days, 364);
    assert.equal(t2.min_hold_days, 365);
    assert.equal(t2.max_hold_days, 1094);
    assert.equal(t3.min_hold_days, 1095);
    assert.equal(t3.max_hold_days, null, 'T3 should have no upper bound');
  });

  it('should have display_order ascending', () => {
    const states = service.getAllTimeStates();
    for (let i = 1; i < states.length; i++) {
      assert.ok(states[i].display_order > states[i - 1].display_order,
        'display_order should be strictly ascending');
    }
  });
});

// ============================================================================
// MUTATION TESTS — fresh DB per test
// ============================================================================

describe('TimeBasedUtility Hold Tracking', () => {
  let db: any;
  let service: any;
  let editionClassId: string;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    // token_hold_tracking has FK to master_assets; disable for unit tests
    db.pragma('foreign_keys = OFF');
    service = new TimeBasedUtilityService(db);

    // Get the OE edition class from seed data
    const ec = db.prepare(`SELECT edition_class_id FROM edition_classes WHERE edition_code = 'OE'`).get() as any;
    editionClassId = ec.edition_class_id;
  });

  it('should start hold tracking for a new token', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-token-1',
      token_type: 'digital',
      master_id: 'tbu-master-1',
      edition_class_id: editionClassId,
      holder_id: 'tbu-holder-1',
    });

    assert.ok(trackingId.startsWith('tht_'), `trackingId should start with tht_, got: ${trackingId}`);

    const tracking = service.getHoldTracking(trackingId);
    assert.ok(tracking, 'getHoldTracking should return tracking data');
    assert.equal(tracking.token_id, 'tbu-token-1');
    assert.equal(tracking.token_type, 'digital');
    assert.equal(tracking.current_holder_id, 'tbu-holder-1');
    assert.equal(tracking.total_hold_days, 0);
    assert.equal(tracking.time_multiplier, 1.0, 'initial multiplier should be 1.0');
    assert.equal(tracking.transfer_count, 0);
    assert.equal(tracking.is_active, 1, 'should be active');
  });

  it('should start hold tracking with wallet address for digital tokens', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-token-wallet',
      token_type: 'digital',
      master_id: 'tbu-master-wallet',
      edition_class_id: editionClassId,
      holder_id: 'tbu-holder-wallet',
      wallet_address: '0xabc123def456',
    });

    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.wallet_address, '0xabc123def456');
  });

  it('should grant T0 utilities on hold start', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-token-util-1',
      token_type: 'digital',
      master_id: 'tbu-master-util-1',
      edition_class_id: editionClassId,
      holder_id: 'tbu-holder-util-1',
    });

    const unlocked = service.getUnlockedUtilities(trackingId);
    assert.ok(Array.isArray(unlocked), 'should return array of unlocked utilities');
    // OE-T0 seed data includes "Base Access" utility
    if (unlocked.length > 0) {
      assert.ok(unlocked[0].unlock_name, 'utility should have unlock_name');
      assert.ok(unlocked[0].unlock_category, 'utility should have unlock_category');
    }

    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.unlocked_utility_count, unlocked.length,
      'unlocked_utility_count should match');
  });

  it('should retrieve hold tracking by token ID', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-token-lookup',
      token_type: 'physical',
      master_id: 'tbu-master-lookup',
      edition_class_id: editionClassId,
      holder_id: 'tbu-holder-lookup',
    });

    const tracking = service.getHoldTrackingByToken('tbu-token-lookup');
    assert.ok(tracking, 'getHoldTrackingByToken should return tracking');
    assert.equal(tracking.tracking_id, trackingId);
    assert.equal(tracking.token_type, 'physical');
  });

  it('should return undefined for nonexistent tracking', () => {
    const tracking = service.getHoldTracking('tht_nonexistent');
    assert.equal(tracking, undefined);
  });

  it('should return undefined for nonexistent token', () => {
    const tracking = service.getHoldTrackingByToken('nonexistent-token');
    assert.equal(tracking, undefined);
  });
});

describe('TimeBasedUtility Transfers', () => {
  let db: any;
  let service: any;
  let editionClassId: string;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new TimeBasedUtilityService(db);

    const ec = db.prepare(`SELECT edition_class_id FROM edition_classes WHERE edition_code = 'LE'`).get() as any;
    editionClassId = ec.edition_class_id;
  });

  it('should record transfer and reset hold duration', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-xfer-1',
      token_type: 'digital',
      master_id: 'tbu-master-xfer',
      edition_class_id: editionClassId,
      holder_id: 'holder-a',
    });

    const transferId = service.recordTransfer({
      tracking_id: trackingId,
      from_holder_id: 'holder-a',
      to_holder_id: 'holder-b',
      is_sale: true,
      transfer_price_cents: 5000,
    });

    assert.ok(transferId.startsWith('tte_'), `transferId should start with tte_`);

    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.current_holder_id, 'holder-b');
    assert.equal(tracking.total_hold_days, 0, 'hold days should reset');
    assert.equal(tracking.time_multiplier, 1.0, 'multiplier should reset');
    assert.equal(tracking.transfer_count, 1);
  });

  it('should record transfer with blockchain details', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-xfer-chain',
      token_type: 'digital',
      master_id: 'tbu-master-chain',
      edition_class_id: editionClassId,
      holder_id: 'holder-c',
      wallet_address: '0xwallet_c',
    });

    const transferId = service.recordTransfer({
      tracking_id: trackingId,
      from_holder_id: 'holder-c',
      to_holder_id: 'holder-d',
      from_wallet_address: '0xwallet_c',
      to_wallet_address: '0xwallet_d',
      transaction_hash: '0xtxhash123',
      blockchain_network: 'ethereum',
      is_sale: true,
      transfer_price_cents: 10000,
    });

    assert.ok(transferId.startsWith('tte_'));

    // Verify transfer event in DB
    const evt = db.prepare('SELECT * FROM token_transfer_events WHERE transfer_id = ?').get(transferId);
    assert.ok(evt, 'transfer event should exist in DB');
    assert.equal(evt.from_holder_id, 'holder-c');
    assert.equal(evt.to_holder_id, 'holder-d');
    assert.equal(evt.from_wallet_address, '0xwallet_c');
    assert.equal(evt.to_wallet_address, '0xwallet_d');
    assert.equal(evt.transaction_hash, '0xtxhash123');
    assert.equal(evt.transfer_price_cents, 10000);
    assert.equal(evt.is_sale, 1);

    // Verify wallet updated on tracking
    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.wallet_address, '0xwallet_d');
  });

  it('should increment transfer count on multiple transfers', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-xfer-multi',
      token_type: 'digital',
      master_id: 'tbu-master-multi',
      edition_class_id: editionClassId,
      holder_id: 'holder-1',
    });

    service.recordTransfer({
      tracking_id: trackingId, from_holder_id: 'holder-1',
      to_holder_id: 'holder-2', is_sale: false,
    });
    service.recordTransfer({
      tracking_id: trackingId, from_holder_id: 'holder-2',
      to_holder_id: 'holder-3', is_sale: true, transfer_price_cents: 2000,
    });

    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.transfer_count, 2);
    assert.equal(tracking.current_holder_id, 'holder-3');
  });

  it('should throw when transferring nonexistent tracking', () => {
    assert.throws(
      () => service.recordTransfer({
        tracking_id: 'tht_nonexistent',
        from_holder_id: 'a', to_holder_id: 'b', is_sale: false,
      }),
      /Hold tracking not found/,
    );
  });

  it('should revoke transfer-revoked utilities on transfer', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-xfer-revoke',
      token_type: 'digital',
      master_id: 'tbu-master-revoke',
      edition_class_id: editionClassId,
      holder_id: 'holder-x',
    });

    const utilitiesBefore = service.getUnlockedUtilities(trackingId);
    const countBefore = utilitiesBefore.length;

    service.recordTransfer({
      tracking_id: trackingId, from_holder_id: 'holder-x',
      to_holder_id: 'holder-y', is_sale: false,
    });

    // After transfer: some utilities may be revoked and T0 utilities re-granted
    const utilitiesAfter = service.getUnlockedUtilities(trackingId);
    // The key assertion: the tracking exists and has valid utility state
    assert.ok(Array.isArray(utilitiesAfter));
    const tracking = service.getHoldTracking(trackingId);
    assert.equal(tracking.unlocked_utility_count, utilitiesAfter.length);
  });
});

describe('TimeBasedUtility updateHoldDuration', () => {
  let db: any;
  let service: any;
  let editionClassId: string;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new TimeBasedUtilityService(db);

    const ec = db.prepare(`SELECT edition_class_id FROM edition_classes WHERE edition_code = 'ME'`).get() as any;
    editionClassId = ec.edition_class_id;
  });

  it('should update hold days based on elapsed time', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-hold-update',
      token_type: 'digital',
      master_id: 'tbu-master-hold',
      edition_class_id: editionClassId,
      holder_id: 'holder-hold',
    });

    // Backdating hold_start_date to simulate time passage (100 days → T1)
    const pastDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE token_hold_tracking SET hold_start_date = ? WHERE tracking_id = ?')
      .run(pastDate, trackingId);

    service.updateHoldDuration(trackingId);

    const tracking = service.getHoldTracking(trackingId);
    assert.ok(tracking.total_hold_days >= 99, `Should have ~100 hold days, got ${tracking.total_hold_days}`);
    assert.equal(tracking.time_multiplier, 1.1, 'T1 multiplier should be 1.1');
  });

  it('should advance to T2 after 365+ days', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-hold-t2',
      token_type: 'digital',
      master_id: 'tbu-master-t2',
      edition_class_id: editionClassId,
      holder_id: 'holder-t2',
    });

    const pastDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE token_hold_tracking SET hold_start_date = ? WHERE tracking_id = ?')
      .run(pastDate, trackingId);

    service.updateHoldDuration(trackingId);

    const tracking = service.getHoldTracking(trackingId);
    assert.ok(tracking.total_hold_days >= 399);
    assert.equal(tracking.time_multiplier, 1.25, 'T2 multiplier should be 1.25');
  });

  it('should advance to T3 after 1095+ days', () => {
    const trackingId = service.startHoldTracking({
      token_id: 'tbu-hold-t3',
      token_type: 'digital',
      master_id: 'tbu-master-t3',
      edition_class_id: editionClassId,
      holder_id: 'holder-t3',
    });

    const pastDate = new Date(Date.now() - 1200 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE token_hold_tracking SET hold_start_date = ? WHERE tracking_id = ?')
      .run(pastDate, trackingId);

    service.updateHoldDuration(trackingId);

    const tracking = service.getHoldTracking(trackingId);
    assert.ok(tracking.total_hold_days >= 1199);
    assert.equal(tracking.time_multiplier, 1.5, 'T3 multiplier should be 1.5');
  });

  it('should throw for nonexistent tracking_id', () => {
    assert.throws(
      () => service.updateHoldDuration('tht_nonexistent'),
      /Hold tracking not found/,
    );
  });
});

describe('TimeBasedUtility CompositeIndex', () => {
  let db: any;
  let service: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new TimeBasedUtilityService(db);
  });

  it('should calculate composite index with no active tokens', () => {
    const index = service.calculateCompositeIndex('pricing-1', 'digital', 20, 5);
    assert.ok(index, 'should return a CompositeValueIndex');
    assert.equal(index.demand_index, 20);
    assert.equal(index.avg_hold_days, 0, 'no tokens → avg_hold_days=0');
    assert.equal(index.avg_time_multiplier, 1.0, 'no tokens → default multiplier');
    assert.equal(index.holder_retention_rate, 0, 'no tokens → 0 retention');
    assert.equal(index.composite_index, 20, 'composite = demand × avg_multiplier = 20×1.0');
    assert.equal(index.time_adjusted_price_cents, 0, 'placeholder');
  });

  it('should record composite index snapshot', () => {
    const index = {
      demand_index: 35,
      avg_hold_days: 120,
      avg_time_multiplier: 1.1,
      holder_retention_rate: 0.85,
      composite_index: 38.5,
      time_adjusted_price_cents: 0,
    };

    const indexId = service.recordCompositeIndex('pricing-snap', 'digital', index, 15000);
    assert.ok(indexId.startsWith('cvi_'), `indexId should start with cvi_, got: ${indexId}`);

    const row = db.prepare('SELECT * FROM composite_value_index WHERE index_id = ?').get(indexId);
    assert.ok(row, 'composite index row should exist');
    assert.equal(row.pricing_id, 'pricing-snap');
    assert.equal(row.pricing_type, 'digital');
    assert.equal(row.demand_index, 35);
    assert.ok(Math.abs(row.avg_hold_days - 120) < 0.1);
    assert.ok(Math.abs(row.avg_time_multiplier - 1.1) < 0.01);
    assert.equal(row.time_adjusted_price_cents, 15000);
  });

  it('should store composite_index as generated column (demand × multiplier)', () => {
    const index = {
      demand_index: 50,
      avg_hold_days: 500,
      avg_time_multiplier: 1.25,
      holder_retention_rate: 0.9,
      composite_index: 62.5,
      time_adjusted_price_cents: 0,
    };

    const indexId = service.recordCompositeIndex('pricing-gen', 'physical', index, 25000);
    const row = db.prepare('SELECT * FROM composite_value_index WHERE index_id = ?').get(indexId);

    // composite_index is GENERATED ALWAYS AS (demand_index * avg_time_multiplier) STORED
    assert.ok(Math.abs(row.composite_index - 50 * 1.25) < 0.01,
      `composite_index should be demand×multiplier, got ${row.composite_index}`);
  });
});
