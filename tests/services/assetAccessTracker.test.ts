/**
 * Asset Access Tracker Tests
 *
 * Tests token lifecycle tracking: issuance logging, download counting,
 * revocation, expiry detection, and audit trail.
 */
import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { AssetAccessTracker } from '../../dist-app/services/assetAccessTracker.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ============================================================================
// STATIC METHOD TESTS — no DB needed
// ============================================================================

describe('AssetAccessTracker.hashToken', () => {
  it('hashes tokens deterministically using SHA-256', () => {
    const token = 'test-token-12345';
    const hash1 = AssetAccessTracker.hashToken(token);
    const hash2 = AssetAccessTracker.hashToken(token);
    const expected = createHash('sha256').update(token).digest('hex');

    assert.equal(hash1, hash2, 'hash should be deterministic');
    assert.equal(hash1, expected, 'should match direct SHA-256');
    assert.match(hash1, /^[a-f0-9]{64}$/, 'should be valid SHA-256 hex');
  });

  it('produces different hashes for different tokens', () => {
    const hash1 = AssetAccessTracker.hashToken('token-a');
    const hash2 = AssetAccessTracker.hashToken('token-b');
    assert.notEqual(hash1, hash2, 'different tokens should produce different hashes');
  });
});

// ============================================================================
// ISSUANCE + RETRIEVAL TESTS — fresh DB per test
// ============================================================================

describe('AssetAccessTracker Issuance', () => {
  let db: any;
  let tracker: InstanceType<typeof AssetAccessTracker>;
  const now = new Date().toISOString();

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tracker = new AssetAccessTracker(db, silentLogger);
  });

  it('logs token issuance and retrieves by access_id', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-issue-test';

    const entry = tracker.logIssuance({
      token,
      orderId: 'aat-order-1',
      masterId: 'aat-master-1',
      partnerId: 'partner_efa_master',
      scope: 'print_file',
      maxDownloads: 3,
      expiresAt: futureExpiry,
      issuedBy: 'test-actor',
    });

    assert.ok(entry.access_id.startsWith('AAL-'), 'access_id should start with AAL-');
    assert.equal(entry.order_id, 'aat-order-1');
    assert.equal(entry.master_id, 'aat-master-1');
    assert.equal(entry.partner_id, 'partner_efa_master');
    assert.equal(entry.scope, 'print_file');
    assert.equal(entry.max_downloads, 3);
    assert.equal(entry.download_count, 0);
    assert.equal(entry.status, 'issued');
    assert.equal(entry.issued_by, 'test-actor');

    // Token hash should be stored, not raw token
    const expectedHash = AssetAccessTracker.hashToken(token);
    assert.equal(entry.token_hash, expectedHash);

    // Retrieve by access_id
    const retrieved = tracker.getByAccessId(entry.access_id);
    assert.ok(retrieved);
    assert.equal(retrieved!.access_id, entry.access_id);
  });

  it('retrieves by raw token and by token hash', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-retrieval';

    const entry = tracker.logIssuance({
      token,
      orderId: 'aat-order-r',
      masterId: 'aat-master-r',
      partnerId: 'partner-r',
      maxDownloads: 5,
      expiresAt: futureExpiry,
    });

    // By raw token
    const byToken = tracker.getByToken(token);
    assert.ok(byToken);
    assert.equal(byToken!.access_id, entry.access_id);

    // By hash
    const hash = AssetAccessTracker.hashToken(token);
    const byHash = tracker.getByTokenHash(hash);
    assert.ok(byHash);
    assert.equal(byHash!.access_id, entry.access_id);
  });

  it('defaults scope to print_file when not specified', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    const entry = tracker.logIssuance({
      token: 'aat-token-default-scope',
      orderId: 'aat-order-ds',
      masterId: 'aat-master-ds',
      partnerId: 'partner-ds',
      maxDownloads: 1,
      expiresAt: futureExpiry,
    });

    assert.equal(entry.scope, 'print_file');
  });

  it('supports proof_file scope', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    const entry = tracker.logIssuance({
      token: 'aat-token-proof-scope',
      orderId: 'aat-order-ps',
      masterId: 'aat-master-ps',
      partnerId: 'partner-ps',
      scope: 'proof_file',
      maxDownloads: 2,
      expiresAt: futureExpiry,
    });

    assert.equal(entry.scope, 'proof_file');
  });

  it('returns null for nonexistent access_id', () => {
    const result = tracker.getByAccessId('AAL-nonexistent');
    assert.equal(result, null);
  });

  it('returns null for nonexistent token', () => {
    const result = tracker.getByToken('nonexistent-token');
    assert.equal(result, null);
  });
});

// ============================================================================
// FETCH / DOWNLOAD COUNTER TESTS
// ============================================================================

describe('AssetAccessTracker Fetch', () => {
  let db: any;
  let tracker: InstanceType<typeof AssetAccessTracker>;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tracker = new AssetAccessTracker(db, silentLogger);
  });

  it('records fetches and enforces download counter', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-counter-test';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-fc',
      masterId: 'aat-master-fc',
      partnerId: 'partner-fc',
      maxDownloads: 3,
      expiresAt: futureExpiry,
    });

    // Fetch 1 — should succeed
    const fetch1 = tracker.recordFetch(token, {
      filePath: '/path/to/derivative.tiff',
      fileSizeBytes: 50_000_000,
      contentHashSha256: 'a'.repeat(64),
    });
    assert.equal(fetch1.allowed, true);
    assert.equal(fetch1.download_count, 1);
    assert.equal(fetch1.remaining_downloads, 2);

    // Fetch 2 — should succeed
    const fetch2 = tracker.recordFetch(token);
    assert.equal(fetch2.allowed, true);
    assert.equal(fetch2.download_count, 2);
    assert.equal(fetch2.remaining_downloads, 1);

    // Fetch 3 — should succeed (last allowed)
    const fetch3 = tracker.recordFetch(token);
    assert.equal(fetch3.allowed, true);
    assert.equal(fetch3.download_count, 3);
    assert.equal(fetch3.remaining_downloads, 0);

    // Fetch 4 — should be denied (counter exhausted)
    const fetch4 = tracker.recordFetch(token);
    assert.equal(fetch4.allowed, false);
    assert.ok(fetch4.reason?.includes('limit'), 'reason should mention limit');

    // Verify status is 'exhausted'
    const entry = tracker.getByToken(token);
    assert.equal(entry!.status, 'exhausted');
    assert.ok(entry!.first_fetched_at, 'should have first_fetched_at');
    assert.ok(entry!.last_fetched_at, 'should have last_fetched_at');
    assert.equal(entry!.file_path, '/path/to/derivative.tiff');
    assert.equal(entry!.file_size_bytes, 50_000_000);
  });

  it('records file details only on first fetch', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-filedetails';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-fd',
      masterId: 'aat-master-fd',
      partnerId: 'partner-fd',
      maxDownloads: 5,
      expiresAt: futureExpiry,
    });

    // First fetch with file details
    tracker.recordFetch(token, {
      filePath: '/first/path.tiff',
      fileSizeBytes: 10_000,
      contentHashSha256: 'b'.repeat(64),
    });

    // Second fetch with different file details — should NOT overwrite
    tracker.recordFetch(token, {
      filePath: '/second/path.tiff',
      fileSizeBytes: 99_999,
      contentHashSha256: 'c'.repeat(64),
    });

    const entry = tracker.getByToken(token);
    assert.equal(entry!.file_path, '/first/path.tiff', 'file_path should be from first fetch');
    assert.equal(entry!.file_size_bytes, 10_000, 'file_size should be from first fetch');
    assert.equal(entry!.content_hash_sha256, 'b'.repeat(64), 'content hash should be from first fetch');
  });

  it('returns not-found for unknown token fetch', () => {
    const result = tracker.recordFetch('unknown-token');
    assert.equal(result.allowed, false);
    assert.ok(result.reason?.includes('not found'));
    assert.equal(result.access_id, '');
  });

  it('transitions from issued to active on first fetch', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-status-transition';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-st',
      masterId: 'aat-master-st',
      partnerId: 'partner-st',
      maxDownloads: 3,
      expiresAt: futureExpiry,
    });

    // Before fetch
    let entry = tracker.getByToken(token);
    assert.equal(entry!.status, 'issued');

    // After first fetch
    tracker.recordFetch(token);
    entry = tracker.getByToken(token);
    assert.equal(entry!.status, 'active');
  });
});

// ============================================================================
// REVOCATION TESTS
// ============================================================================

describe('AssetAccessTracker Revocation', () => {
  let db: any;
  let tracker: InstanceType<typeof AssetAccessTracker>;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tracker = new AssetAccessTracker(db, silentLogger);
  });

  it('revokes tokens and blocks further fetches', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-revoke-test';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-rev',
      masterId: 'aat-master-rev',
      partnerId: 'partner-rev',
      maxDownloads: 5,
      expiresAt: futureExpiry,
    });

    // First fetch should work
    const fetch1 = tracker.recordFetch(token);
    assert.equal(fetch1.allowed, true);

    // Revoke
    const revoked = tracker.revoke(token, 'admin', 'Security audit');
    assert.equal(revoked, true);

    // Second fetch should be blocked
    const fetch2 = tracker.recordFetch(token);
    assert.equal(fetch2.allowed, false);
    assert.ok(fetch2.reason?.includes('revoked'));

    // Verify entry state
    const entry = tracker.getByToken(token);
    assert.equal(entry!.status, 'revoked');
    assert.ok(entry!.revoked_at);
    assert.equal(entry!.revoked_by, 'admin');
    assert.equal(entry!.revoke_reason, 'Security audit');
  });

  it('revokes by hash when raw token unavailable', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-revoke-by-hash';
    const hash = AssetAccessTracker.hashToken(token);

    tracker.logIssuance({
      token,
      orderId: 'aat-order-rbh',
      masterId: 'aat-master-rbh',
      partnerId: 'partner-rbh',
      maxDownloads: 3,
      expiresAt: futureExpiry,
    });

    const revoked = tracker.revokeByHash(hash, 'system', 'Auto-revoke');
    assert.equal(revoked, true);

    const entry = tracker.getByTokenHash(hash);
    assert.equal(entry!.status, 'revoked');
    assert.equal(entry!.revoked_by, 'system');
    assert.equal(entry!.revoke_reason, 'Auto-revoke');
  });

  it('returns false when revoking already-revoked token', () => {
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const token = 'aat-token-double-revoke';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-dr',
      masterId: 'aat-master-dr',
      partnerId: 'partner-dr',
      maxDownloads: 3,
      expiresAt: futureExpiry,
    });

    const first = tracker.revoke(token, 'admin', 'First revoke');
    assert.equal(first, true);

    const second = tracker.revoke(token, 'admin', 'Second revoke');
    assert.equal(second, false, 'Double revoke should return false');
  });

  it('returns false when revoking nonexistent token', () => {
    const result = tracker.revoke('completely-unknown-token');
    assert.equal(result, false);
  });
});

// ============================================================================
// EXPIRY TESTS
// ============================================================================

describe('AssetAccessTracker Expiry', () => {
  let db: any;
  let tracker: InstanceType<typeof AssetAccessTracker>;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tracker = new AssetAccessTracker(db, silentLogger);
  });

  it('blocks fetch for expired token', () => {
    // Use a past expiry to simulate already-expired token
    const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();
    const token = 'aat-token-expired';

    tracker.logIssuance({
      token,
      orderId: 'aat-order-exp',
      masterId: 'aat-master-exp',
      partnerId: 'partner-exp',
      maxDownloads: 5,
      expiresAt: pastExpiry,
    });

    const result = tracker.recordFetch(token);
    assert.equal(result.allowed, false);
    assert.ok(result.reason?.includes('expired'));

    // Verify status updated
    const entry = tracker.getByToken(token);
    assert.equal(entry!.status, 'expired');
  });

  it('expires stale tokens in bulk', () => {
    const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();
    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    // Two expired tokens
    tracker.logIssuance({
      token: 'stale-1', orderId: 'order-s1', masterId: 'm-s1',
      partnerId: 'partner-s1', maxDownloads: 3, expiresAt: pastExpiry,
    });
    tracker.logIssuance({
      token: 'stale-2', orderId: 'order-s2', masterId: 'm-s2',
      partnerId: 'partner-s2', maxDownloads: 3, expiresAt: pastExpiry,
    });
    // One non-expired token
    tracker.logIssuance({
      token: 'fresh-1', orderId: 'order-f1', masterId: 'm-f1',
      partnerId: 'partner-f1', maxDownloads: 3, expiresAt: futureExpiry,
    });

    const expiredCount = tracker.expireStaleTokens();
    assert.equal(expiredCount, 2, 'Should expire exactly 2 stale tokens');

    // Verify statuses
    assert.equal(tracker.getByToken('stale-1')!.status, 'expired');
    assert.equal(tracker.getByToken('stale-2')!.status, 'expired');
    assert.equal(tracker.getByToken('fresh-1')!.status, 'issued');
  });

  it('does not expire already revoked tokens', () => {
    const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();

    tracker.logIssuance({
      token: 'revoked-before-expire', orderId: 'order-rbe', masterId: 'm-rbe',
      partnerId: 'partner-rbe', maxDownloads: 3, expiresAt: pastExpiry,
    });
    tracker.revoke('revoked-before-expire', 'admin', 'Pre-revoked');

    const expiredCount = tracker.expireStaleTokens();
    assert.equal(expiredCount, 0, 'Already-revoked token should not be re-expired');
    assert.equal(tracker.getByToken('revoked-before-expire')!.status, 'revoked');
  });
});

// ============================================================================
// QUERY / AUDIT TESTS
// ============================================================================

describe('AssetAccessTracker Queries', () => {
  let db: any;
  let tracker: InstanceType<typeof AssetAccessTracker>;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tracker = new AssetAccessTracker(db, silentLogger);

    const futureExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    // Seed some tokens for query tests
    tracker.logIssuance({
      token: 'q-token-1', orderId: 'q-order-1', masterId: 'q-master',
      partnerId: 'q-partner', maxDownloads: 3, expiresAt: futureExpiry,
    });
    tracker.logIssuance({
      token: 'q-token-2', orderId: 'q-order-1', masterId: 'q-master',
      partnerId: 'q-partner', scope: 'proof_file', maxDownloads: 2, expiresAt: futureExpiry,
    });
    tracker.logIssuance({
      token: 'q-token-3', orderId: 'q-order-2', masterId: 'q-master',
      partnerId: 'q-partner', maxDownloads: 5, expiresAt: futureExpiry,
    });

    // Fetch q-token-1 once
    tracker.recordFetch('q-token-1');
    // Revoke q-token-2
    tracker.revoke('q-token-2', 'admin', 'Test revoke');
  });

  it('gets all entries by order ID', () => {
    const entries = tracker.getByOrderId('q-order-1');
    assert.equal(entries.length, 2, 'Should have 2 entries for order q-order-1');
    assert.ok(entries.every((e: any) => e.order_id === 'q-order-1'));
  });

  it('gets all entries by partner ID', () => {
    const entries = tracker.getByPartnerId('q-partner');
    assert.equal(entries.length, 3, 'Should have 3 entries for q-partner');
  });

  it('filters partner entries by status', () => {
    const revokedEntries = tracker.getByPartnerId('q-partner', 'revoked');
    assert.equal(revokedEntries.length, 1, 'Should have 1 revoked entry');
    assert.equal(revokedEntries[0].status, 'revoked');

    const activeEntries = tracker.getByPartnerId('q-partner', 'active');
    assert.equal(activeEntries.length, 1, 'Should have 1 active entry');
  });

  it('returns empty array for unknown order', () => {
    const entries = tracker.getByOrderId('nonexistent-order');
    assert.ok(Array.isArray(entries));
    assert.equal(entries.length, 0);
  });

  it('returns audit summary for an order', () => {
    const summary = tracker.getAuditSummary('q-order-1');

    assert.equal(summary.total_tokens, 2);
    assert.equal(summary.total_downloads, 1, '1 fetch on q-token-1');
    assert.equal(summary.active_tokens, 1, 'q-token-1 is active');
    assert.equal(summary.revoked_tokens, 1, 'q-token-2 is revoked');
    assert.equal(summary.entries.length, 2);
  });

  it('returns empty audit summary for unknown order', () => {
    const summary = tracker.getAuditSummary('nonexistent');
    assert.equal(summary.total_tokens, 0);
    assert.equal(summary.total_downloads, 0);
    assert.equal(summary.active_tokens, 0);
    assert.equal(summary.revoked_tokens, 0);
    assert.equal(summary.entries.length, 0);
  });
});
