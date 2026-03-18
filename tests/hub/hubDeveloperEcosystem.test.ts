import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubDeveloperEcosystemService } from '../../dist-app/src/services/hubDeveloperEcosystemService.js';

describe('HubDeveloperEcosystemService', () => {
  let db: any;
  let service: HubDeveloperEcosystemService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS developer_accounts (developer_id TEXT PRIMARY KEY, company_name TEXT, account_tier TEXT NOT NULL DEFAULT 'free', status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS api_keys (key_id TEXT PRIMARY KEY, developer_id TEXT NOT NULL, key_type TEXT NOT NULL DEFAULT 'live', revoked_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS api_request_logs (log_id TEXT PRIMARY KEY, api_key_id TEXT, endpoint TEXT, method TEXT, status_code INTEGER, response_time_ms REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS api_usage_monthly (usage_id TEXT PRIMARY KEY, api_key_id TEXT, billing_month TEXT, total_requests INTEGER DEFAULT 0, successful_requests INTEGER DEFAULT 0, failed_requests INTEGER DEFAULT 0, avg_response_time_ms REAL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS webhook_endpoints (endpoint_id TEXT PRIMARY KEY, developer_id TEXT, url TEXT, status TEXT NOT NULL DEFAULT 'active', failure_count INTEGER DEFAULT 0, last_triggered_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS webhook_deliveries (delivery_id TEXT PRIMARY KEY, endpoint_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS webhook_event_types (event_type TEXT PRIMARY KEY, category TEXT, description TEXT);
      CREATE TABLE IF NOT EXISTS sdk_downloads (download_id TEXT PRIMARY KEY, sdk_name TEXT, version TEXT, platform TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubDeveloperEcosystemService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['sdk_downloads','webhook_event_types','webhook_deliveries','webhook_endpoints','api_usage_monthly','api_request_logs','api_keys','developer_accounts']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO developer_accounts (developer_id, company_name, account_tier, status) VALUES (?, ?, ?, ?)').run('dev1', 'Acme Corp', 'professional', 'active');
    db.prepare('INSERT INTO developer_accounts (developer_id, company_name, account_tier, status) VALUES (?, ?, ?, ?)').run('dev2', 'Widget Inc', 'starter', 'active');
    db.prepare('INSERT INTO api_keys (key_id, developer_id, key_type) VALUES (?, ?, ?)').run('key1', 'dev1', 'live');
    db.prepare('INSERT INTO api_keys (key_id, developer_id, key_type) VALUES (?, ?, ?)').run('key2', 'dev1', 'test');
  });

  it('returns developer stats', () => {
    const stats = service.getDeveloperStats();
    assert.equal(stats.total_accounts, 2);
    assert.equal(stats.active_accounts, 2);
    assert.equal(stats.total_api_keys, 2);
    assert.equal(stats.live_api_keys, 1);
  });

  it('returns recent API activity', () => {
    db.prepare('INSERT INTO api_request_logs (log_id, api_key_id, endpoint, method, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?, ?)').run('log1', 'key1', '/v1/assets', 'GET', 200, 45.5);
    const activity = service.getRecentActivity(10);
    assert.equal(activity.length, 1);
    assert.equal((activity[0] as any).company_name, 'Acme Corp');
  });

  it('returns usage summary', () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    db.prepare('INSERT INTO api_usage_monthly (usage_id, api_key_id, billing_month, total_requests, successful_requests, failed_requests, avg_response_time_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run('u1', 'key1', month, 1000, 950, 50, 42.3);
    const usage = service.getUsageSummary();
    assert.equal(usage.total_requests, 1000);
    assert.equal(usage.successful_requests, 950);
  });

  it('returns top developers', () => {
    const month = new Date().toISOString().slice(0, 7);
    db.prepare('INSERT INTO api_usage_monthly (usage_id, api_key_id, billing_month, total_requests, successful_requests, failed_requests, avg_response_time_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run('u1', 'key1', month, 5000, 4900, 100, 40);
    const top = service.getTopDevelopers(5);
    assert.ok(top.length > 0);
    assert.equal((top[0] as any).company_name, 'Acme Corp');
  });

  it('returns webhook health', () => {
    db.prepare('INSERT INTO webhook_endpoints (endpoint_id, developer_id, url, status, failure_count) VALUES (?, ?, ?, ?, ?)').run('wh1', 'dev1', 'https://example.com/hook', 'active', 3);
    db.prepare('INSERT INTO webhook_deliveries (delivery_id, endpoint_id, status) VALUES (?, ?, ?)').run('wd1', 'wh1', 'success');
    const health = service.getWebhookHealth();
    assert.equal(health.endpoints.length, 1);
    assert.ok(health.delivery_stats);
  });

  it('returns event types', () => {
    db.prepare('INSERT INTO webhook_event_types (event_type, category, description) VALUES (?, ?, ?)').run('artwork.created', 'artwork', 'Fired when artwork is created');
    const types = service.getEventTypes();
    assert.equal(types.length, 1);
  });

  it('returns SDK downloads', () => {
    db.prepare('INSERT INTO sdk_downloads (download_id, sdk_name, version, platform) VALUES (?, ?, ?, ?)').run('dl1', 'arc-sdk-js', '1.0.0', 'npm');
    db.prepare('INSERT INTO sdk_downloads (download_id, sdk_name, version, platform) VALUES (?, ?, ?, ?)').run('dl2', 'arc-sdk-js', '1.0.0', 'npm');
    const downloads = service.getSdkDownloads(10);
    assert.equal(downloads.length, 1);
    assert.equal((downloads[0] as any).download_count, 2);
  });
});
