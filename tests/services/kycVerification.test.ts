/**
 * KYC Verification Service Tests
 *
 * Tests for identity verification, transaction limits, and compliance checks.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { KycVerificationService } from '../../dist-app/services/kycVerificationService.js';

describe('KycVerificationService', () => {
  let db: any;
  let service: KycVerificationService;
  let testPersonId: string;

  const mockLogger = { info: () => {}, error: () => {}, warn: () => {} };

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new KycVerificationService(db, mockLogger);

    // Create test person
    testPersonId = randomUUID();
    db.prepare(
      'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
    ).run(testPersonId, 'Test User', 'collector');
  });

  after(() => {
    db.close();
  });

  describe('Verification Lifecycle', () => {
    it('should initiate a new verification', async () => {
      const verification = await service.initiateVerification({
        person_id: testPersonId,
        verification_type: 'full_kyc',
        verification_level: 'standard',
        ip_address: '192.168.1.1',
      });

      assert.ok(verification.verification_id);
      assert.strictEqual(verification.person_id, testPersonId);
      assert.strictEqual(verification.status, 'pending');
      assert.strictEqual(verification.verification_level, 'standard');
      assert.strictEqual(verification.provider, 'persona');
    });

    it('should prevent duplicate verification initiation', async () => {
      // Create person first
      const person2Id = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person2Id, 'Test User 2', 'collector');

      // Initiate and approve first verification
      const verification = await service.initiateVerification({
        person_id: person2Id,
        verification_type: 'full_kyc',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
      });

      // Try to initiate another
      await assert.rejects(
        async () => {
          await service.initiateVerification({
            person_id: person2Id,
            verification_type: 'full_kyc',
          });
        },
        { message: 'Person already has valid KYC verification' }
      );
    });

    it('should update verification status to approved', async () => {
      const person3 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person3, 'Test User 3', 'collector');

      const verification = await service.initiateVerification({
        person_id: person3,
        verification_type: 'identity',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
        document_verified: true,
        risk_score: 15,
        risk_level: 'low',
        extracted_data: {
          full_name: 'Test User 3',
          document_type: 'passport',
          document_country: 'US',
        },
      });

      const updated = service.getVerification(verification.verification_id);
      assert.ok(updated);
      assert.strictEqual(updated.status, 'approved');
      assert.strictEqual((updated as any).identity_verified, 1);
      assert.strictEqual((updated as any).risk_score, 15);
      assert.strictEqual((updated as any).extracted_document_type, 'passport');
    });
  });

  describe('Transaction Limits', () => {
    it('should return default limits for unverified users', () => {
      const person3 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person3, 'Unverified User', 'collector');

      const limits = service.getTransactionLimits(person3);

      assert.strictEqual(limits.max_single_purchase_usd, 500); // None tier
      assert.strictEqual(limits.max_daily_purchase_usd, 1000);
      assert.strictEqual(limits.can_trade_marketplace, false);
      assert.strictEqual(limits.can_purchase_fractional, false);
    });

    it('should return standard limits for verified users', async () => {
      const person4 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person4, 'Verified User', 'collector');

      const verification = await service.initiateVerification({
        person_id: person4,
        verification_level: 'standard',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
      });

      const limits = service.getTransactionLimits(person4);

      assert.strictEqual(limits.max_single_purchase_usd, 10000); // Standard tier
      assert.strictEqual(limits.max_daily_purchase_usd, 25000);
      assert.strictEqual(limits.can_trade_marketplace, true);
      assert.strictEqual(limits.can_purchase_fractional, true);
      assert.strictEqual(limits.can_withdraw_funds, true);
    });

    it('should return enhanced limits for enhanced verification', async () => {
      const person5 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person5, 'Enhanced User', 'collector');

      const verification = await service.initiateVerification({
        person_id: person5,
        verification_level: 'enhanced',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
        address_verified: true,
      });

      const limits = service.getTransactionLimits(person5);

      assert.strictEqual(limits.max_single_purchase_usd, 100000); // Enhanced tier
      assert.strictEqual(limits.max_daily_purchase_usd, 250000);
    });
  });

  describe('Transaction Validation', () => {
    it('should allow transaction within limits', async () => {
      const person6 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person6, 'Allowed User', 'collector');

      const verification = await service.initiateVerification({
        person_id: person6,
        verification_level: 'standard',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
      });

      const result = await service.checkTransactionAllowed({
        person_id: person6,
        transaction_type: 'purchase',
        amount_usd: 5000, // Within $10k limit
      });

      assert.strictEqual(result.allowed, true);
      assert.strictEqual(result.reason, undefined);
    });

    it('should reject transaction exceeding single limit', async () => {
      const person7 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person7, 'Limited User', 'collector');

      const verification = await service.initiateVerification({
        person_id: person7,
        verification_level: 'basic',
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
        identity_verified: true,
      });

      const result = await service.checkTransactionAllowed({
        person_id: person7,
        transaction_type: 'purchase',
        amount_usd: 5000, // Exceeds $2k basic limit
      });

      assert.strictEqual(result.allowed, false);
      assert.ok(result.reason?.includes('single transaction limit'));
    });

    it('should reject unverified users from purchasing fractional shares', async () => {
      const person8 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person8, 'Unverified Buyer', 'collector');

      const result = await service.checkTransactionAllowed({
        person_id: person8,
        transaction_type: 'purchase',
        amount_usd: 100,
      });

      assert.strictEqual(result.allowed, false);
      assert.ok(result.reason?.includes('verification required'));
    });
  });

  describe('Webhook Processing', () => {
    it('should store webhook payload', () => {
      const webhook_id = service.storeWebhook({
        provider: 'persona',
        provider_event_type: 'inquiry.completed',
        provider_event_id: 'evt_123',
        raw_payload: { type: 'inquiry.completed', data: { id: 'inq_123' } },
        signature: 'sig_abc',
        signature_verified: true,
        ip_address: '1.2.3.4',
      });

      assert.ok(webhook_id);

      const webhook: any = db
        .prepare('SELECT * FROM kyc_provider_webhooks WHERE webhook_id = ?')
        .get(webhook_id);

      assert.strictEqual(webhook.provider, 'persona');
      assert.strictEqual(webhook.provider_event_type, 'inquiry.completed');
      assert.strictEqual(webhook.processing_status, 'pending');
      assert.strictEqual(webhook.signature_verified, 1);
    });

    it('should mark webhook as processed', () => {
      const webhook_id = service.storeWebhook({
        provider: 'persona',
        provider_event_type: 'test.event',
        raw_payload: { test: true },
        signature_verified: false,
      });

      service.markWebhookProcessed(webhook_id);

      const webhook: any = db
        .prepare('SELECT * FROM kyc_provider_webhooks WHERE webhook_id = ?')
        .get(webhook_id);

      assert.strictEqual(webhook.processing_status, 'processed');
      assert.ok(webhook.processed_at);
    });
  });

  describe('Audit Logging', () => {
    it('should create audit log entries for verification lifecycle', async () => {
      const person9 = randomUUID();
      db.prepare(
        'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
      ).run(person9, 'Audit Test', 'collector');

      const verification = await service.initiateVerification({
        person_id: person9,
      });

      service.updateVerificationStatus({
        verification_id: verification.verification_id,
        status: 'approved',
      });

      const auditLogs = db
        .prepare('SELECT * FROM kyc_audit_log WHERE verification_id = ? ORDER BY triggered_at ASC')
        .all(verification.verification_id);

      // Should have at least 2 events: initiated, approved
      assert.ok(auditLogs.length >= 2);

      const initiated = auditLogs.find((log: any) => log.event_type === 'verification_initiated');
      const approved = auditLogs.find((log: any) => log.event_type === 'verification_approved');

      assert.ok(initiated);
      assert.ok(approved);
      assert.strictEqual(approved.old_status, 'pending');
      assert.strictEqual(approved.new_status, 'approved');
    });
  });
});
