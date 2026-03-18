/**
 * AI Cost Control Service Tests
 *
 * Tests budget enforcement, usage tracking, confidence gating,
 * and usage statistics aggregation:
 * - checkBudget allows when under limit and auto-creates budget row
 * - checkBudget denies when monthly budget exhausted
 * - Monthly budget resets when a new month rolls over
 * - recordUsage inserts log entries and increments spend
 * - enforceConfidence passes/fails based on threshold
 * - getUsageStats aggregates cost, calls, by_service, by_model
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  AI_MONTHLY_BUDGET_DEFAULT,
  CONFIDENCE_THRESHOLD,
  checkBudget,
  recordUsage,
  enforceConfidence,
  getUsageStats,
} from '../../dist-app/services/aiCostControl.js';

describe('AI Cost Control', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  // ── checkBudget ──────────────────────────────────────────────

  describe('checkBudget', () => {
    it('allows when under limit for a new user', () => {
      const personId = randomUUID();
      const result = checkBudget(db, personId);

      assert.strictEqual(result.allowed, true);
      assert.strictEqual(result.remaining_usd, AI_MONTHLY_BUDGET_DEFAULT);
      assert.strictEqual(result.current_spend_usd, 0);
      assert.strictEqual(result.monthly_budget_usd, AI_MONTHLY_BUDGET_DEFAULT);
      assert.strictEqual(result.reason, undefined);
    });

    it('creates a budget row on first use', () => {
      const personId = randomUUID();
      checkBudget(db, personId);

      const row = db.prepare('SELECT * FROM ai_budgets WHERE person_id = ?').get(personId);
      assert.ok(row, 'ai_budgets row should exist after first checkBudget call');
      assert.strictEqual(row.person_id, personId);
      assert.strictEqual(row.monthly_budget_usd, AI_MONTHLY_BUDGET_DEFAULT);
      assert.strictEqual(row.current_month_spend_usd, 0);
      assert.ok(row.budget_reset_at, 'budget_reset_at should be set');
    });

    it('denies when monthly budget is exhausted', () => {
      const personId = randomUUID();
      const currentMonth = new Date().toISOString().slice(0, 7);

      // Pre-insert a budget row that has spent the full budget
      db.prepare(
        'INSERT INTO ai_budgets (person_id, monthly_budget_usd, current_month_spend_usd, budget_reset_at) VALUES (?, ?, ?, ?)'
      ).run(personId, 5.0, 5.0, currentMonth);

      const result = checkBudget(db, personId);

      assert.strictEqual(result.allowed, false);
      assert.strictEqual(result.remaining_usd, 0);
      assert.strictEqual(result.current_spend_usd, 5.0);
      assert.ok(result.reason, 'reason should be provided when denied');
      assert.ok(result.reason!.includes('exhausted'), `reason should contain "exhausted", got: ${result.reason}`);
    });

    it('resets spend when a new month rolls over', () => {
      const personId = randomUUID();

      // Insert a budget row with an old month (fully spent)
      db.prepare(
        'INSERT INTO ai_budgets (person_id, monthly_budget_usd, current_month_spend_usd, budget_reset_at) VALUES (?, ?, ?, ?)'
      ).run(personId, 5.0, 5.0, '2020-01');

      const result = checkBudget(db, personId);

      assert.strictEqual(result.allowed, true);
      assert.strictEqual(result.current_spend_usd, 0);
      assert.strictEqual(result.remaining_usd, 5.0);

      // Verify the DB row was actually reset
      const row = db.prepare('SELECT * FROM ai_budgets WHERE person_id = ?').get(personId);
      assert.strictEqual(row.current_month_spend_usd, 0);
      const currentMonth = new Date().toISOString().slice(0, 7);
      assert.strictEqual(row.budget_reset_at, currentMonth);
    });
  });

  // ── recordUsage ──────────────────────────────────────────────

  describe('recordUsage', () => {
    it('inserts a log entry and returns a usage ID starting with ai_', () => {
      const personId = randomUUID();

      const usageId = recordUsage(db, {
        personId,
        service: 'vision',
        model: 'gpt-4o',
        costUsd: 0.02,
      });

      assert.ok(typeof usageId === 'string');
      assert.ok(usageId.startsWith('ai_'), `usageId should start with "ai_", got: ${usageId}`);

      const row = db.prepare('SELECT * FROM ai_usage_log WHERE usage_id = ?').get(usageId);
      assert.ok(row, 'ai_usage_log row should exist');
      assert.strictEqual(row.person_id, personId);
      assert.strictEqual(row.service, 'vision');
      assert.strictEqual(row.model, 'gpt-4o');
      assert.strictEqual(row.cost_usd, 0.02);
      assert.ok(row.created_at, 'created_at should be set');
    });

    it('increments current_month_spend_usd across multiple calls', () => {
      const personId = randomUUID();

      recordUsage(db, { personId, service: 'ocr', costUsd: 0.02 });
      recordUsage(db, { personId, service: 'embedding', costUsd: 0.02 });

      const row = db.prepare('SELECT * FROM ai_budgets WHERE person_id = ?').get(personId);
      assert.ok(row, 'ai_budgets row should exist after recordUsage');
      // Use approximate comparison for floating point
      assert.ok(
        Math.abs(row.current_month_spend_usd - 0.04) < 0.0001,
        `Expected current_month_spend_usd ~0.04, got ${row.current_month_spend_usd}`
      );
    });
  });

  // ── enforceConfidence ────────────────────────────────────────

  describe('enforceConfidence', () => {
    it('passes when all scores are above the threshold', () => {
      const result = enforceConfidence({ clarity: 0.9, composition: 0.8 });

      assert.strictEqual(result.passed, true);
      assert.deepStrictEqual(result.failures, []);
      assert.strictEqual(result.threshold, CONFIDENCE_THRESHOLD);
    });

    it('fails with specific field names below threshold', () => {
      const result = enforceConfidence({ clarity: 0.9, composition: 0.3 });

      assert.strictEqual(result.passed, false);
      assert.deepStrictEqual(result.failures, ['composition']);
      assert.strictEqual(result.threshold, CONFIDENCE_THRESHOLD);
    });

    it('handles multiple failures correctly', () => {
      const result = enforceConfidence({ clarity: 0.1, composition: 0.2, sharpness: 0.9 });

      assert.strictEqual(result.passed, false);
      assert.ok(result.failures.includes('clarity'), 'failures should contain "clarity"');
      assert.ok(result.failures.includes('composition'), 'failures should contain "composition"');
      assert.ok(!result.failures.includes('sharpness'), 'failures should not contain "sharpness"');
      assert.strictEqual(result.failures.length, 2);
    });
  });

  // ── getUsageStats ────────────────────────────────────────────

  describe('getUsageStats', () => {
    it('aggregates cost, calls, by_service, and by_model correctly', () => {
      const personId = randomUUID();

      // Insert several usage entries with different services and models
      recordUsage(db, { personId, service: 'vision', model: 'gpt-4o', costUsd: 0.05 });
      recordUsage(db, { personId, service: 'vision', model: 'gpt-4o', costUsd: 0.03 });
      recordUsage(db, { personId, service: 'embedding', model: 'ada-002', costUsd: 0.01 });
      recordUsage(db, { personId, service: 'ocr', model: 'gpt-4o', costUsd: 0.02 });

      const stats = getUsageStats(db, personId, 30);

      assert.strictEqual(stats.period_days, 30);
      assert.ok(
        Math.abs(stats.total_cost - 0.11) < 0.001,
        `Expected total_cost ~0.11, got ${stats.total_cost}`
      );
      assert.strictEqual(stats.total_calls, 4);

      // by_service checks
      assert.ok(Array.isArray(stats.by_service), 'by_service should be an array');
      const visionSvc = stats.by_service.find((s: any) => s.service === 'vision');
      assert.ok(visionSvc, 'by_service should include vision');
      assert.strictEqual(visionSvc.call_count, 2);
      assert.ok(
        Math.abs(visionSvc.total_cost - 0.08) < 0.001,
        `Expected vision total_cost ~0.08, got ${visionSvc.total_cost}`
      );

      const embeddingSvc = stats.by_service.find((s: any) => s.service === 'embedding');
      assert.ok(embeddingSvc, 'by_service should include embedding');
      assert.strictEqual(embeddingSvc.call_count, 1);

      // by_model checks
      assert.ok(Array.isArray(stats.by_model), 'by_model should be an array');
      const gpt4oModel = stats.by_model.find((m: any) => m.model === 'gpt-4o');
      assert.ok(gpt4oModel, 'by_model should include gpt-4o');
      assert.strictEqual(gpt4oModel.call_count, 3);
      assert.ok(
        Math.abs(gpt4oModel.total_cost - 0.10) < 0.001,
        `Expected gpt-4o total_cost ~0.10, got ${gpt4oModel.total_cost}`
      );

      const adaModel = stats.by_model.find((m: any) => m.model === 'ada-002');
      assert.ok(adaModel, 'by_model should include ada-002');
      assert.strictEqual(adaModel.call_count, 1);
    });
  });
});
