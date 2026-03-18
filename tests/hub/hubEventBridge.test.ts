import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubEventBridge } from '../../dist-app/src/services/hubEventBridge.js';

describe('HubEventBridge', () => {
  let db: any;
  let bridge: HubEventBridge;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS domain_event (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        ingested_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT,
        event_data TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT,
        partition_key TEXT NOT NULL,
        CHECK (json_valid(event_data)),
        CHECK (metadata IS NULL OR json_valid(metadata))
      );
    `);
    bridge = new HubEventBridge(db);
  });

  after(() => db.close());
  beforeEach(() => { db.exec('DELETE FROM domain_event'); });

  function getEvents(): any[] {
    return db.prepare('SELECT * FROM domain_event ORDER BY occurred_at DESC').all().map((r: any) => ({
      ...r,
      event_data: JSON.parse(r.event_data),
    }));
  }

  /* ── Exchange Events ──────────────────────────────────── */

  describe('Exchange events', () => {
    it('emits order placed event', async () => {
      const id = await bridge.emitOrderPlaced({
        orderId: 'ord-1', masterId: 'master-1', side: 'buy',
        orderType: 'limit', quantity: 10, priceUsd: 500, actorId: 'trader-1',
      });
      assert.ok(id);
      const events = getEvents();
      assert.equal(events.length, 1);
      assert.equal(events[0].event_type, 'exchange.order_placed');
      assert.equal(events[0].aggregate_type, 'exchange_order');
      assert.equal(events[0].aggregate_id, 'ord-1');
      assert.equal(events[0].actor_id, 'trader-1');
      assert.equal(events[0].event_data.side, 'buy');
      assert.equal(events[0].event_data.price_usd, 500);
    });

    it('emits order matched event', async () => {
      await bridge.emitOrderMatched({
        tradeId: 'trade-1', buyOrderId: 'ord-b', sellOrderId: 'ord-s',
        masterId: 'master-1', quantity: 5, priceUsd: 250,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'exchange.order_matched');
      assert.equal(events[0].aggregate_type, 'exchange_trade');
      assert.equal(events[0].event_data.buy_order_id, 'ord-b');
      assert.equal(events[0].event_data.quantity, 5);
    });

    it('emits trade settled event', async () => {
      await bridge.emitTradeSettled({
        tradeId: 'trade-1', masterId: 'master-1', buyerId: 'buyer-1',
        sellerId: 'seller-1', quantity: 5, settlementUsd: 1250,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'exchange.trade_settled');
      assert.equal(events[0].event_data.settlement_usd, 1250);
    });

    it('emits halt triggered event', async () => {
      await bridge.emitHaltTriggered({
        masterId: 'master-1', reason: 'price_move',
        priceMovePct: 22.5, cooldownMinutes: 15,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'exchange.halt_triggered');
      assert.equal(events[0].aggregate_type, 'exchange_instrument');
      assert.equal(events[0].event_data.price_move_pct, 22.5);
    });

    it('emits surveillance alert event', async () => {
      await bridge.emitSurveillanceAlert({
        alertId: 'alert-1', alertType: 'wash_trade',
        masterId: 'master-1', severity: 'high', details: { accounts: 3 },
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'exchange.surveillance_alert');
      assert.equal(events[0].event_data.alert_type, 'wash_trade');
      assert.equal(events[0].event_data.accounts, 3);
    });
  });

  /* ── Licensing Events ─────────────────────────────────── */

  describe('Licensing events', () => {
    it('emits deal created event', async () => {
      await bridge.emitLicensingDealCreated({
        dealId: 'deal-1', masterId: 'master-1', licensorId: 'artist-1',
        licenseeId: 'corp-1', dealType: 'exclusive', termMonths: 12,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'licensing.deal_created');
      assert.equal(events[0].aggregate_type, 'licensing_deal');
      assert.equal(events[0].actor_id, 'artist-1');
      assert.equal(events[0].event_data.deal_type, 'exclusive');
    });

    it('emits deal signed event', async () => {
      await bridge.emitLicensingDealSigned({
        dealId: 'deal-1', masterId: 'master-1', signedBy: 'corp-1',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'licensing.deal_signed');
      assert.equal(events[0].actor_id, 'corp-1');
    });

    it('emits royalty paid event', async () => {
      await bridge.emitLicensingRoyaltyPaid({
        paymentId: 'pay-1', dealId: 'deal-1', recipientId: 'artist-1', amountUsd: 750,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'licensing.royalty_paid');
      assert.equal(events[0].event_data.amount_usd, 750);
    });

    it('emits violation detected event', async () => {
      await bridge.emitLicensingViolation({
        violationId: 'vio-1', dealId: 'deal-1', masterId: 'master-1',
        violationType: 'unauthorized_reproduction', detectedBy: 'system',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'licensing.violation_detected');
      assert.equal(events[0].event_data.violation_type, 'unauthorized_reproduction');
    });
  });

  /* ── Community Events ─────────────────────────────────── */

  describe('Community events', () => {
    it('emits post created event', async () => {
      await bridge.emitPostCreated({
        postId: 'post-1', authorId: 'user-1', postType: 'discussion', title: 'Hello ARC',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'community.post_created');
      assert.equal(events[0].aggregate_type, 'community_post');
      assert.equal(events[0].actor_id, 'user-1');
      assert.equal(events[0].event_data.title, 'Hello ARC');
    });

    it('emits reaction added event', async () => {
      await bridge.emitReactionAdded({
        targetId: 'post-1', targetType: 'community_post', reactionType: 'fire', actorId: 'user-2',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'community.reaction_added');
      assert.equal(events[0].event_data.reaction_type, 'fire');
    });

    it('emits follow created event', async () => {
      await bridge.emitFollowCreated({ followerId: 'user-2', followeeId: 'user-1' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'community.follow_created');
      assert.equal(events[0].aggregate_type, 'person');
      assert.equal(events[0].aggregate_id, 'user-1');
      assert.equal(events[0].event_data.follower_id, 'user-2');
    });

    it('emits badge earned event', async () => {
      await bridge.emitBadgeEarned({ personId: 'user-1', badgeSlug: 'first-post', badgeName: 'First Post' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'community.badge_earned');
      assert.equal(events[0].event_data.badge_slug, 'first-post');
    });

    it('emits gallery published event', async () => {
      await bridge.emitGalleryPublished({
        galleryId: 'gal-1', curatorId: 'user-1', title: 'Spring Collection', assetCount: 12,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'community.gallery_published');
      assert.equal(events[0].event_data.asset_count, 12);
    });
  });

  /* ── Creator Events ───────────────────────────────────── */

  describe('Creator events', () => {
    it('emits work published event', async () => {
      await bridge.emitWorkPublished({
        masterId: 'master-1', creatorId: 'artist-1', title: 'Sunset', medium: 'oil',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'creator.work_published');
      assert.equal(events[0].aggregate_type, 'master_asset');
      assert.equal(events[0].event_data.title, 'Sunset');
    });

    it('emits creator verified event', async () => {
      await bridge.emitCreatorVerified({ personId: 'artist-1', verificationType: 'identity' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'creator.verification_completed');
      assert.equal(events[0].aggregate_type, 'person');
    });

    it('emits creator payout event', async () => {
      await bridge.emitCreatorPayout({
        payoutId: 'pay-1', creatorId: 'artist-1', amountUsd: 3200, source: 'licensing',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'creator.payout_initiated');
      assert.equal(events[0].event_data.amount_usd, 3200);
      assert.equal(events[0].event_data.source, 'licensing');
    });
  });

  /* ── EFOS Events ──────────────────────────────────────── */

  describe('EFOS events', () => {
    it('emits job submitted event', async () => {
      await bridge.emitEfosJobSubmitted({
        jobId: 'job-1', masterId: 'master-1', submittedBy: 'artist-1', substrate: 'aluminum',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'efos.job_submitted');
      assert.equal(events[0].aggregate_type, 'efos_job');
      assert.equal(events[0].event_data.substrate, 'aluminum');
    });

    it('emits calibration passed event', async () => {
      await bridge.emitEfosCalibration({ jobId: 'job-1', passed: true, deltaE: 1.2 });
      const events = getEvents();
      assert.equal(events[0].event_type, 'efos.calibration_passed');
      assert.equal(events[0].event_data.delta_e, 1.2);
    });

    it('emits calibration failed event', async () => {
      await bridge.emitEfosCalibration({ jobId: 'job-1', passed: false, deltaE: 4.8 });
      const events = getEvents();
      assert.equal(events[0].event_type, 'efos.calibration_failed');
    });

    it('emits sublimation completed event', async () => {
      await bridge.emitSublimationCompleted({
        jobId: 'job-1', masterId: 'master-1', nodeId: 'node-5', durationSeconds: 320,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'efos.sublimation_completed');
      assert.equal(events[0].event_data.duration_seconds, 320);
    });

    it('emits watermark applied event', async () => {
      await bridge.emitWatermarkApplied({ masterId: 'master-1', watermarkId: 'wm-1', method: 'spectral' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'efos.watermark_applied');
      assert.equal(events[0].aggregate_type, 'master_asset');
    });
  });

  /* ── Trust / Moderation Events ────────────────────────── */

  describe('Trust events', () => {
    it('emits scan approved event', async () => {
      await bridge.emitTrustScanCompleted({
        scanId: 'scan-1', masterId: 'master-1', result: 'approved', scanType: 'content', confidence: 0.98,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.scan_approved');
      assert.equal(events[0].event_data.confidence, 0.98);
    });

    it('emits scan blocked event', async () => {
      await bridge.emitTrustScanCompleted({
        scanId: 'scan-2', masterId: 'master-1', result: 'blocked', scanType: 'copyright', confidence: 0.95,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.scan_blocked');
    });

    it('emits scan review event', async () => {
      await bridge.emitTrustScanCompleted({
        scanId: 'scan-3', masterId: 'master-1', result: 'review', scanType: 'nsfw', confidence: 0.6,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.scan_completed');
    });

    it('emits risk scored event', async () => {
      await bridge.emitRiskScored({
        masterId: 'master-1', riskScore: 0.35, riskLevel: 'medium',
        factors: { duplicate_probability: 0.2, style_anomaly: 0.4 },
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.risk_scored');
      assert.equal(events[0].event_data.risk_score, 0.35);
    });

    it('emits certificate issued event', async () => {
      await bridge.emitCertificateIssued({
        certificateId: 'cert-1', masterId: 'master-1', artistId: 'artist-1', certificateType: 'authorship',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.certificate_issued');
      assert.equal(events[0].aggregate_type, 'trust_certificate');
      assert.equal(events[0].actor_id, 'artist-1');
    });

    it('emits artwork registered event', async () => {
      await bridge.emitArtworkRegistered({
        registrationId: 'reg-1', masterId: 'master-1', artistId: 'artist-1', registryType: 'global',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.artwork_registered');
      assert.equal(events[0].event_data.registry_type, 'global');
    });

    it('emits provenance logged event', async () => {
      await bridge.emitProvenanceLogged({
        masterId: 'master-1', action: 'ownership_transfer', actorId: 'user-1',
        details: { from: 'seller-1', to: 'buyer-1' },
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'trust.provenance_logged');
      assert.equal(events[0].event_data.action, 'ownership_transfer');
      assert.equal(events[0].actor_id, 'user-1');
    });
  });

  /* ── Raw / Generic ────────────────────────────────────── */

  describe('Raw event emission', () => {
    it('emits arbitrary event via emitRaw', async () => {
      const id = await bridge.emitRaw('custom.event', 'custom_entity', 'ent-1', { foo: 'bar' });
      assert.ok(id);
      const events = getEvents();
      assert.equal(events[0].event_type, 'custom.event');
      assert.equal(events[0].event_data.foo, 'bar');
    });
  });

  /* ── Query Passthrough ────────────────────────────────── */

  describe('Query passthrough', () => {
    it('returns recent events', async () => {
      await bridge.emitRaw('test.event', 'test', 't1', { n: 1 });
      await bridge.emitRaw('test.event', 'test', 't2', { n: 2 });
      const events = bridge.getRecentEvents(10);
      assert.equal(events.length, 2);
    });

    it('returns event counts', async () => {
      await bridge.emitRaw('type.a', 'test', 't1', {});
      await bridge.emitRaw('type.a', 'test', 't2', {});
      await bridge.emitRaw('type.b', 'test', 't3', {});
      const counts = bridge.getEventCounts();
      assert.equal(counts['type.a'], 2);
      assert.equal(counts['type.b'], 1);
    });
  });
});
