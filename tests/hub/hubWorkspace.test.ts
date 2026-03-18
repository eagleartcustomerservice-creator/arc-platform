import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubWorkspaceService } from '../../dist-app/src/services/hubWorkspaceService.js';

describe('HubWorkspaceService', () => {
  let db: any;
  let service: HubWorkspaceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS workspace (
        workspace_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        workspace_type TEXT NOT NULL CHECK(workspace_type IN ('exhibition','licensing','collection','custom')),
        owner_person_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS workspace_members (
        workspace_id TEXT NOT NULL,
        person_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('owner','editor','viewer')),
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (workspace_id, person_id)
      );
      CREATE TABLE IF NOT EXISTS workspace_assets (
        workspace_id TEXT NOT NULL,
        master_id TEXT NOT NULL,
        added_by TEXT NOT NULL,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','removed')),
        added_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (workspace_id, master_id)
      );
      CREATE TABLE IF NOT EXISTS workspace_activity (
        activity_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        detail_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    service = new HubWorkspaceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM workspace_activity');
    db.exec('DELETE FROM workspace_assets');
    db.exec('DELETE FROM workspace_members');
    db.exec('DELETE FROM workspace');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
  });

  it('creates a workspace and adds owner as member', () => {
    const ws = service.createWorkspace('p1', 'Exhibition 2026', 'Spring show', 'exhibition');
    assert.ok(ws.workspace_id);
    assert.equal(ws.title, 'Exhibition 2026');
    assert.equal(ws.workspace_type, 'exhibition');
    assert.equal(ws.owner_person_id, 'p1');
    const list = service.listWorkspaces('p1');
    assert.equal(list.length, 1);
    assert.equal(list[0].member_count, 1);
  });

  it('lists only workspaces user is a member of', () => {
    service.createWorkspace('p1', 'WS1', null, 'custom');
    service.createWorkspace('p2', 'WS2', null, 'collection');
    assert.equal(service.listWorkspaces('p1').length, 1);
    assert.equal(service.listWorkspaces('p2').length, 1);
  });

  it('returns full workspace detail for members', () => {
    const ws = service.createWorkspace('p1', 'Test WS', null, 'exhibition');
    service.addMember(ws.workspace_id, 'p2', 'editor', 'p1');
    service.addAsset(ws.workspace_id, 'm1', 'p1', 'Great piece');
    const detail = service.getWorkspace(ws.workspace_id, 'p1');
    assert.ok(detail);
    assert.equal(detail.members.length, 2);
    assert.equal(detail.assets.length, 1);
    assert.equal(detail.assets[0].note, 'Great piece');
    assert.ok(detail.activity.length >= 3);
  });

  it('returns null for non-members', () => {
    const ws = service.createWorkspace('p1', 'Private', null, 'custom');
    assert.equal(service.getWorkspace(ws.workspace_id, 'p2'), null);
  });

  it('adds and removes members', () => {
    const ws = service.createWorkspace('p1', 'Test', null, 'custom');
    service.addMember(ws.workspace_id, 'p2', 'viewer', 'p1');
    let detail = service.getWorkspace(ws.workspace_id, 'p2');
    assert.ok(detail);
    assert.equal(detail.members.length, 2);

    const result = service.removeMember(ws.workspace_id, 'p2', 'p1');
    assert.equal(result.ok, true);
    assert.equal(service.getWorkspace(ws.workspace_id, 'p2'), null);
  });

  it('prevents removing workspace owner', () => {
    const ws = service.createWorkspace('p1', 'Test', null, 'custom');
    const result = service.removeMember(ws.workspace_id, 'p1', 'p1');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'Cannot remove workspace owner');
  });

  it('updates asset status', () => {
    const ws = service.createWorkspace('p1', 'Test', null, 'exhibition');
    service.addAsset(ws.workspace_id, 'm1', 'p1', null);
    service.updateAssetStatus(ws.workspace_id, 'm1', 'approved', 'p1');
    const detail = service.getWorkspace(ws.workspace_id, 'p1');
    assert.equal(detail!.assets[0].status, 'approved');
  });

  it('archives workspace (owner only)', () => {
    const ws = service.createWorkspace('p1', 'Test', null, 'custom');
    service.addMember(ws.workspace_id, 'p2', 'editor', 'p1');

    const fail = service.archiveWorkspace(ws.workspace_id, 'p2');
    assert.equal(fail.ok, false);

    const ok = service.archiveWorkspace(ws.workspace_id, 'p1');
    assert.equal(ok.ok, true);
    assert.equal(service.listWorkspaces('p1').length, 0);
  });
});
