# ARC Hub — Phase 3 Implementation Plan: Community & Reputation Layer

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Collaboration Workspaces, Knowledge Forums (category + entity-tagged + Q&A), a multi-dimensional Reputation Engine, and Asset-Centric Conversations to the ARC Hub portal.

**Architecture:** Four new backend services with CRUD operations, 2 new database migrations (9 tables), a new route plugin (`hubCommunity.ts`) with 17 endpoints, and a "Community" sidebar section with 5 new frontend pages. Asset-Centric Conversations reuses the forum service filtered by entity. No modifications to existing portals.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind v4, Fastify 5 backend routes, better-sqlite3, `node:test` for backend tests.

**Spec:** `docs/superpowers/specs/2026-03-10-arc-hub-phase3-design.md`

---

## File Structure

### New Files — Backend

```
db/migrations/394_hub_workspaces_forum.sql
db/migrations/395_hub_reputation.sql
src/services/hubWorkspaceService.ts
src/services/hubForumService.ts
src/services/hubReputationService.ts
src/routes/hubCommunity.ts
tests/hub/hubWorkspace.test.ts
tests/hub/hubForum.test.ts
tests/hub/hubReputation.test.ts
tests/hub/hubCommunityRoutes.test.ts
```

### New Files — Frontend

```
web/arc-hub/lib/workspaceTypes.ts
web/arc-hub/lib/forumTypes.ts
web/arc-hub/lib/reputationTypes.ts
web/arc-hub/hooks/useWorkspaces.ts
web/arc-hub/hooks/useWorkspaceDetail.ts
web/arc-hub/hooks/useForumThreads.ts
web/arc-hub/hooks/useForumThread.ts
web/arc-hub/hooks/useReputation.ts
web/arc-hub/hooks/useLeaderboard.ts
web/arc-hub/app/workspaces/page.tsx
web/arc-hub/app/workspaces/loading.tsx
web/arc-hub/app/workspaces/[id]/page.tsx
web/arc-hub/app/workspaces/[id]/loading.tsx
web/arc-hub/app/forums/page.tsx
web/arc-hub/app/forums/loading.tsx
web/arc-hub/app/forums/[id]/page.tsx
web/arc-hub/app/forums/[id]/loading.tsx
web/arc-hub/app/reputation/page.tsx
web/arc-hub/app/reputation/loading.tsx
web/arc-hub/components/workspaces/WorkspaceList.tsx
web/arc-hub/components/workspaces/WorkspaceCard.tsx
web/arc-hub/components/workspaces/CreateWorkspaceDialog.tsx
web/arc-hub/components/workspaces/WorkspaceHeader.tsx
web/arc-hub/components/workspaces/WorkspaceMembersPanel.tsx
web/arc-hub/components/workspaces/WorkspaceAssetsGrid.tsx
web/arc-hub/components/workspaces/WorkspaceActivityFeed.tsx
web/arc-hub/components/forums/ForumCategoryBar.tsx
web/arc-hub/components/forums/ThreadList.tsx
web/arc-hub/components/forums/ThreadCard.tsx
web/arc-hub/components/forums/CreateThreadForm.tsx
web/arc-hub/components/forums/ThreadHeader.tsx
web/arc-hub/components/forums/ReplyTree.tsx
web/arc-hub/components/forums/ReplyComposer.tsx
web/arc-hub/components/forums/VoteButton.tsx
web/arc-hub/components/forums/AssetDiscussionTab.tsx
web/arc-hub/components/reputation/ReputationLeaderboard.tsx
web/arc-hub/components/reputation/ReputationProfile.tsx
web/arc-hub/components/reputation/DimensionGauge.tsx
```

### Modified Files

```
src/auth/capabilities.ts          — Add 4 new Hub Phase 3 capabilities
src/auth/roleMap.ts               — Grant new caps to roles
src/routes/routeMap.ts            — Register 17 new route entries
src/server.ts                     — Import + register hubCommunity routes plugin
web/arc-hub/components/HubSidebar.tsx — Add "Community" section with 3 nav items
web/arc-hub/app/asset/[id]/page.tsx   — Add "Discussion" tab
web/arc-hub/lib/assetIntelTypes.ts    — Add 'discussion' to AssetTab union
```

---

## Chunk 1: Database Migrations & Backend Services

### Task 1: Database Migrations

**Files:**
- Create: `db/migrations/394_hub_workspaces_forum.sql`
- Create: `db/migrations/395_hub_reputation.sql`

- [ ] **Step 1: Create workspace & forum migration**

```sql
-- db/migrations/394_hub_workspaces_forum.sql

CREATE TABLE IF NOT EXISTS workspace (
  workspace_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  workspace_type TEXT NOT NULL CHECK(workspace_type IN ('exhibition','licensing','collection','custom')),
  owner_person_id TEXT NOT NULL REFERENCES people(person_id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  person_id TEXT NOT NULL REFERENCES people(person_id),
  role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('owner','editor','viewer')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, person_id)
);

CREATE TABLE IF NOT EXISTS workspace_assets (
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  master_id TEXT NOT NULL REFERENCES master_assets(master_id),
  added_by TEXT NOT NULL REFERENCES people(person_id),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','removed')),
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, master_id)
);

CREATE TABLE IF NOT EXISTS workspace_activity (
  activity_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  actor_id TEXT NOT NULL REFERENCES people(person_id),
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_workspace_owner ON workspace(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_person ON workspace_members(person_id);
CREATE INDEX IF NOT EXISTS idx_workspace_assets_master ON workspace_assets(master_id);
CREATE INDEX IF NOT EXISTS idx_workspace_activity_ws ON workspace_activity(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS forum_threads (
  thread_id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_person_id TEXT NOT NULL REFERENCES people(person_id),
  is_question INTEGER NOT NULL DEFAULT 0,
  entity_type TEXT CHECK(entity_type IN ('asset','artist','era')),
  entity_id TEXT,
  vote_count INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  accepted_reply_id TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forum_replies (
  reply_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES forum_threads(thread_id),
  parent_reply_id TEXT REFERENCES forum_replies(reply_id),
  author_person_id TEXT NOT NULL REFERENCES people(person_id),
  body TEXT NOT NULL,
  is_accepted_answer INTEGER NOT NULL DEFAULT 0,
  vote_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forum_votes (
  vote_id TEXT PRIMARY KEY,
  thread_id TEXT,
  reply_id TEXT,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  value INTEGER NOT NULL CHECK(value IN (-1, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(thread_id, reply_id, person_id)
);

CREATE INDEX IF NOT EXISTS idx_forum_threads_category ON forum_threads(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_forum_threads_entity ON forum_threads(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_forum_threads_author ON forum_threads(author_person_id);
CREATE INDEX IF NOT EXISTS idx_forum_replies_thread ON forum_replies(thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_forum_replies_parent ON forum_replies(parent_reply_id);
CREATE INDEX IF NOT EXISTS idx_forum_votes_person ON forum_votes(person_id);
```

- [ ] **Step 2: Create reputation migration**

```sql
-- db/migrations/395_hub_reputation.sql

CREATE TABLE IF NOT EXISTS reputation_scores (
  person_id TEXT PRIMARY KEY REFERENCES people(person_id),
  creator_score REAL NOT NULL DEFAULT 0,
  collector_score REAL NOT NULL DEFAULT 0,
  community_score REAL NOT NULL DEFAULT 0,
  overall_score REAL NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reputation_history (
  history_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community')),
  delta REAL NOT NULL,
  reason TEXT NOT NULL,
  source_type TEXT,
  source_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reputation_history_person ON reputation_history(person_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_overall ON reputation_scores(overall_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_creator ON reputation_scores(creator_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_collector ON reputation_scores(collector_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_community ON reputation_scores(community_score DESC);
```

- [ ] **Step 3: Commit migrations**

```bash
git add db/migrations/394_hub_workspaces_forum.sql db/migrations/395_hub_reputation.sql
git commit -m "feat(hub): add Phase 3 migrations — workspaces, forums, reputation"
```

---

### Task 2: HubWorkspaceService

**Files:**
- Create: `src/services/hubWorkspaceService.ts`
- Test: `tests/hub/hubWorkspace.test.ts`

- [ ] **Step 1: Create HubWorkspaceService**

```typescript
// src/services/hubWorkspaceService.ts
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface Workspace {
  workspace_id: string;
  title: string;
  description: string | null;
  workspace_type: string;
  owner_person_id: string;
  status: string;
  created_at: string;
  updated_at: string;
  member_count?: number;
  asset_count?: number;
}

export interface WorkspaceMember {
  person_id: string;
  full_name: string | null;
  role: string;
  joined_at: string;
}

export interface WorkspaceAsset {
  master_id: string;
  title: string;
  creator_name: string | null;
  added_by: string;
  note: string | null;
  status: string;
  added_at: string;
}

export interface WorkspaceActivityEntry {
  activity_id: string;
  actor_id: string;
  actor_name: string | null;
  action: string;
  detail_json: string | null;
  created_at: string;
}

export class HubWorkspaceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createWorkspace(ownerId: string, title: string, description: string | null, type: string): Workspace {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO workspace (workspace_id, title, description, workspace_type, owner_person_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(id, title, description, type, ownerId, now, now);

    this.db.prepare(`
      INSERT INTO workspace_members (workspace_id, person_id, role, joined_at)
      VALUES (?, ?, 'owner', ?)
    `).run(id, ownerId, now);

    this.logActivity(id, ownerId, 'workspace.created', JSON.stringify({ title, type }));

    return {
      workspace_id: id, title, description, workspace_type: type,
      owner_person_id: ownerId, status: 'active', created_at: now, updated_at: now,
    };
  }

  listWorkspaces(personId: string): Workspace[] {
    return this.db.prepare(`
      SELECT w.*,
        (SELECT COUNT(*) FROM workspace_members wm WHERE wm.workspace_id = w.workspace_id) AS member_count,
        (SELECT COUNT(*) FROM workspace_assets wa WHERE wa.workspace_id = w.workspace_id AND wa.status != 'removed') AS asset_count
      FROM workspace w
      JOIN workspace_members m ON m.workspace_id = w.workspace_id
      WHERE m.person_id = ? AND w.status = 'active'
      ORDER BY w.updated_at DESC
    `).all(personId) as Workspace[];
  }

  getWorkspace(workspaceId: string, personId: string): {
    workspace: Workspace;
    members: WorkspaceMember[];
    assets: WorkspaceAsset[];
    activity: WorkspaceActivityEntry[];
  } | null {
    const membership = this.db.prepare(
      'SELECT 1 FROM workspace_members WHERE workspace_id = ? AND person_id = ?'
    ).get(workspaceId, personId);
    if (!membership) return null;

    const workspace = this.db.prepare('SELECT * FROM workspace WHERE workspace_id = ?').get(workspaceId) as Workspace | undefined;
    if (!workspace) return null;

    const members = this.db.prepare(`
      SELECT wm.person_id, p.full_name, wm.role, wm.joined_at
      FROM workspace_members wm
      LEFT JOIN people p ON p.person_id = wm.person_id
      WHERE wm.workspace_id = ?
      ORDER BY wm.joined_at ASC
    `).all(workspaceId) as WorkspaceMember[];

    const assets = this.db.prepare(`
      SELECT wa.master_id, m.title, p.full_name AS creator_name, wa.added_by, wa.note, wa.status, wa.added_at
      FROM workspace_assets wa
      LEFT JOIN master_assets m ON m.master_id = wa.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE wa.workspace_id = ? AND wa.status != 'removed'
      ORDER BY wa.added_at DESC
    `).all(workspaceId) as WorkspaceAsset[];

    const activity = this.db.prepare(`
      SELECT a.activity_id, a.actor_id, p.full_name AS actor_name, a.action, a.detail_json, a.created_at
      FROM workspace_activity a
      LEFT JOIN people p ON p.person_id = a.actor_id
      WHERE a.workspace_id = ?
      ORDER BY a.created_at DESC
      LIMIT 50
    `).all(workspaceId) as WorkspaceActivityEntry[];

    return { workspace, members, assets, activity };
  }

  addMember(workspaceId: string, personId: string, role: string, actorId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT OR IGNORE INTO workspace_members (workspace_id, person_id, role, joined_at)
      VALUES (?, ?, ?, ?)
    `).run(workspaceId, personId, role, now);
    this.logActivity(workspaceId, actorId, 'member.added', JSON.stringify({ person_id: personId, role }));
  }

  removeMember(workspaceId: string, personId: string, actorId: string): { ok: boolean; error?: string } {
    const member = this.db.prepare(
      'SELECT role FROM workspace_members WHERE workspace_id = ? AND person_id = ?'
    ).get(workspaceId, personId) as { role: string } | undefined;
    if (!member) return { ok: false, error: 'Member not found' };
    if (member.role === 'owner') return { ok: false, error: 'Cannot remove workspace owner' };

    this.db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND person_id = ?').run(workspaceId, personId);
    this.logActivity(workspaceId, actorId, 'member.removed', JSON.stringify({ person_id: personId }));
    return { ok: true };
  }

  addAsset(workspaceId: string, masterId: string, addedBy: string, note: string | null): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT OR REPLACE INTO workspace_assets (workspace_id, master_id, added_by, note, status, added_at)
      VALUES (?, ?, ?, ?, 'proposed', ?)
    `).run(workspaceId, masterId, addedBy, note, now);
    this.db.prepare('UPDATE workspace SET updated_at = ? WHERE workspace_id = ?').run(now, workspaceId);
    this.logActivity(workspaceId, addedBy, 'asset.added', JSON.stringify({ master_id: masterId }));
  }

  updateAssetStatus(workspaceId: string, masterId: string, status: string, actorId: string): void {
    this.db.prepare(
      'UPDATE workspace_assets SET status = ? WHERE workspace_id = ? AND master_id = ?'
    ).run(status, workspaceId, masterId);
    const now = new Date().toISOString();
    this.db.prepare('UPDATE workspace SET updated_at = ? WHERE workspace_id = ?').run(now, workspaceId);
    this.logActivity(workspaceId, actorId, 'asset.status_changed', JSON.stringify({ master_id: masterId, status }));
  }

  archiveWorkspace(workspaceId: string, actorId: string): { ok: boolean; error?: string } {
    const ws = this.db.prepare('SELECT owner_person_id FROM workspace WHERE workspace_id = ?').get(workspaceId) as { owner_person_id: string } | undefined;
    if (!ws) return { ok: false, error: 'Workspace not found' };
    if (ws.owner_person_id !== actorId) return { ok: false, error: 'Only owner can archive' };

    const now = new Date().toISOString();
    this.db.prepare('UPDATE workspace SET status = ?, updated_at = ? WHERE workspace_id = ?').run('archived', now, workspaceId);
    this.logActivity(workspaceId, actorId, 'workspace.archived', null);
    return { ok: true };
  }

  private logActivity(workspaceId: string, actorId: string, action: string, detail: string | null): void {
    this.db.prepare(`
      INSERT INTO workspace_activity (activity_id, workspace_id, actor_id, action, detail_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), workspaceId, actorId, action, detail, new Date().toISOString());
  }
}
```

- [ ] **Step 2: Write workspace tests**

```typescript
// tests/hub/hubWorkspace.test.ts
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
    assert.ok(detail.activity.length >= 3); // created + member added + asset added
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
    assert.equal(service.listWorkspaces('p1').length, 0); // archived not listed
  });
});
```

- [ ] **Step 3: Build and run workspace tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubWorkspace.test.ts`
Expected: All 8 tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/services/hubWorkspaceService.ts tests/hub/hubWorkspace.test.ts
git commit -m "feat(hub): add HubWorkspaceService with tests"
```

---

### Task 3: HubForumService

**Files:**
- Create: `src/services/hubForumService.ts`
- Test: `tests/hub/hubForum.test.ts`

- [ ] **Step 1: Create HubForumService**

```typescript
// src/services/hubForumService.ts
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface ForumThread {
  thread_id: string;
  category: string;
  title: string;
  body: string;
  author_person_id: string;
  author_name: string | null;
  is_question: number;
  entity_type: string | null;
  entity_id: string | null;
  vote_count: number;
  reply_count: number;
  accepted_reply_id: string | null;
  pinned: number;
  locked: number;
  created_at: string;
  updated_at: string;
}

export interface ForumReply {
  reply_id: string;
  thread_id: string;
  parent_reply_id: string | null;
  author_person_id: string;
  author_name: string | null;
  body: string;
  is_accepted_answer: number;
  vote_count: number;
  created_at: string;
  updated_at: string;
}

export class HubForumService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createThread(
    authorId: string,
    category: string,
    title: string,
    body: string,
    isQuestion: boolean,
    entityType?: string,
    entityId?: string,
  ): ForumThread {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO forum_threads (thread_id, category, title, body, author_person_id, is_question, entity_type, entity_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, category, title, body, authorId, isQuestion ? 1 : 0, entityType ?? null, entityId ?? null, now, now);

    const author = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(authorId) as { full_name: string | null } | undefined;

    return {
      thread_id: id, category, title, body, author_person_id: authorId,
      author_name: author?.full_name ?? null, is_question: isQuestion ? 1 : 0,
      entity_type: entityType ?? null, entity_id: entityId ?? null,
      vote_count: 0, reply_count: 0, accepted_reply_id: null,
      pinned: 0, locked: 0, created_at: now, updated_at: now,
    };
  }

  listThreads(
    filters: { category?: string; entityType?: string; entityId?: string; isQuestion?: boolean; authorId?: string },
    page: number,
    limit: number,
  ): { threads: ForumThread[]; total: number } {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.category) { conditions.push('t.category = ?'); params.push(filters.category); }
    if (filters.entityType) { conditions.push('t.entity_type = ?'); params.push(filters.entityType); }
    if (filters.entityId) { conditions.push('t.entity_id = ?'); params.push(filters.entityId); }
    if (filters.isQuestion != null) { conditions.push('t.is_question = ?'); params.push(filters.isQuestion ? 1 : 0); }
    if (filters.authorId) { conditions.push('t.author_person_id = ?'); params.push(filters.authorId); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const total = (this.db.prepare(`SELECT COUNT(*) AS cnt FROM forum_threads t ${where}`).get(...params) as any)?.cnt ?? 0;

    const threads = this.db.prepare(`
      SELECT t.*, p.full_name AS author_name
      FROM forum_threads t
      LEFT JOIN people p ON p.person_id = t.author_person_id
      ${where}
      ORDER BY t.pinned DESC, t.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as ForumThread[];

    return { threads, total };
  }

  getThread(threadId: string): { thread: ForumThread; replies: ForumReply[] } | null {
    const thread = this.db.prepare(`
      SELECT t.*, p.full_name AS author_name
      FROM forum_threads t
      LEFT JOIN people p ON p.person_id = t.author_person_id
      WHERE t.thread_id = ?
    `).get(threadId) as ForumThread | undefined;
    if (!thread) return null;

    const replies = this.db.prepare(`
      SELECT r.*, p.full_name AS author_name
      FROM forum_replies r
      LEFT JOIN people p ON p.person_id = r.author_person_id
      WHERE r.thread_id = ?
      ORDER BY r.created_at ASC
    `).all(threadId) as ForumReply[];

    return { thread, replies };
  }

  createReply(threadId: string, authorId: string, body: string, parentReplyId?: string): ForumReply | { error: string } {
    const thread = this.db.prepare('SELECT locked FROM forum_threads WHERE thread_id = ?').get(threadId) as { locked: number } | undefined;
    if (!thread) return { error: 'Thread not found' };
    if (thread.locked) return { error: 'Thread is locked' };

    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO forum_replies (reply_id, thread_id, parent_reply_id, author_person_id, body, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, threadId, parentReplyId ?? null, authorId, body, now, now);

    this.db.prepare('UPDATE forum_threads SET reply_count = reply_count + 1, updated_at = ? WHERE thread_id = ?').run(now, threadId);

    const author = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(authorId) as { full_name: string | null } | undefined;

    return {
      reply_id: id, thread_id: threadId, parent_reply_id: parentReplyId ?? null,
      author_person_id: authorId, author_name: author?.full_name ?? null,
      body, is_accepted_answer: 0, vote_count: 0, created_at: now, updated_at: now,
    };
  }

  vote(personId: string, threadId: string | null, replyId: string | null, value: number): void {
    const voteId = randomUUID();
    const now = new Date().toISOString();

    // Upsert: delete existing vote then insert
    this.db.prepare(
      'DELETE FROM forum_votes WHERE person_id = ? AND thread_id IS ? AND reply_id IS ?'
    ).run(personId, threadId, replyId);

    this.db.prepare(`
      INSERT INTO forum_votes (vote_id, thread_id, reply_id, person_id, value, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(voteId, threadId, replyId, personId, value, now);

    // Recompute cached vote_count
    if (threadId && !replyId) {
      const sum = (this.db.prepare('SELECT COALESCE(SUM(value), 0) AS s FROM forum_votes WHERE thread_id = ? AND reply_id IS NULL').get(threadId) as any).s;
      this.db.prepare('UPDATE forum_threads SET vote_count = ? WHERE thread_id = ?').run(sum, threadId);
    }
    if (replyId) {
      const sum = (this.db.prepare('SELECT COALESCE(SUM(value), 0) AS s FROM forum_votes WHERE reply_id = ?').get(replyId) as any).s;
      this.db.prepare('UPDATE forum_replies SET vote_count = ? WHERE reply_id = ?').run(sum, replyId);
    }
  }

  acceptAnswer(threadId: string, replyId: string, authorId: string): { ok: boolean; error?: string } {
    const thread = this.db.prepare('SELECT author_person_id, is_question FROM forum_threads WHERE thread_id = ?').get(threadId) as any;
    if (!thread) return { ok: false, error: 'Thread not found' };
    if (!thread.is_question) return { ok: false, error: 'Thread is not a question' };
    if (thread.author_person_id !== authorId) return { ok: false, error: 'Only thread author can accept answers' };

    // Clear previous accepted
    this.db.prepare('UPDATE forum_replies SET is_accepted_answer = 0 WHERE thread_id = ?').run(threadId);
    this.db.prepare('UPDATE forum_replies SET is_accepted_answer = 1 WHERE reply_id = ?').run(replyId);
    this.db.prepare('UPDATE forum_threads SET accepted_reply_id = ? WHERE thread_id = ?').run(replyId, threadId);
    return { ok: true };
  }

  getEntityThreads(entityType: string, entityId: string, page: number, limit: number) {
    return this.listThreads({ entityType, entityId }, page, limit);
  }

  pinThread(threadId: string): void {
    this.db.prepare('UPDATE forum_threads SET pinned = CASE WHEN pinned = 1 THEN 0 ELSE 1 END WHERE thread_id = ?').run(threadId);
  }

  lockThread(threadId: string): void {
    this.db.prepare('UPDATE forum_threads SET locked = CASE WHEN locked = 1 THEN 0 ELSE 1 END WHERE thread_id = ?').run(threadId);
  }
}
```

- [ ] **Step 2: Write forum tests**

```typescript
// tests/hub/hubForum.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubForumService } from '../../dist-app/src/services/hubForumService.js';

describe('HubForumService', () => {
  let db: any;
  let service: HubForumService;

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
      CREATE TABLE IF NOT EXISTS forum_threads (
        thread_id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        author_person_id TEXT NOT NULL,
        is_question INTEGER NOT NULL DEFAULT 0,
        entity_type TEXT CHECK(entity_type IN ('asset','artist','era')),
        entity_id TEXT,
        vote_count INTEGER NOT NULL DEFAULT 0,
        reply_count INTEGER NOT NULL DEFAULT 0,
        accepted_reply_id TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        locked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_replies (
        reply_id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        parent_reply_id TEXT,
        author_person_id TEXT NOT NULL,
        body TEXT NOT NULL,
        is_accepted_answer INTEGER NOT NULL DEFAULT 0,
        vote_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_votes (
        vote_id TEXT PRIMARY KEY,
        thread_id TEXT,
        reply_id TEXT,
        person_id TEXT NOT NULL,
        value INTEGER NOT NULL CHECK(value IN (-1, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(thread_id, reply_id, person_id)
      );
    `);
    service = new HubForumService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM forum_votes');
    db.exec('DELETE FROM forum_replies');
    db.exec('DELETE FROM forum_threads');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
  });

  it('creates a thread and retrieves it', () => {
    const t = service.createThread('p1', 'general', 'Hello World', 'First post', false);
    assert.ok(t.thread_id);
    assert.equal(t.category, 'general');
    assert.equal(t.author_name, 'Alice');

    const detail = service.getThread(t.thread_id);
    assert.ok(detail);
    assert.equal(detail.thread.title, 'Hello World');
    assert.equal(detail.replies.length, 0);
  });

  it('lists threads with category filter', () => {
    service.createThread('p1', 'market', 'Market talk', 'body', false);
    service.createThread('p1', 'technical', 'Tech talk', 'body', false);
    const { threads, total } = service.listThreads({ category: 'market' }, 1, 10);
    assert.equal(threads.length, 1);
    assert.equal(total, 1);
    assert.equal(threads[0].category, 'market');
  });

  it('lists threads with entity filter', () => {
    service.createThread('p1', 'general', 'About Sunset', 'nice', false, 'asset', 'ma-1');
    service.createThread('p1', 'general', 'Other', 'stuff', false);
    const { threads } = service.listThreads({ entityType: 'asset', entityId: 'ma-1' }, 1, 10);
    assert.equal(threads.length, 1);
    assert.equal(threads[0].entity_id, 'ma-1');
  });

  it('creates replies and increments reply_count', () => {
    const t = service.createThread('p1', 'general', 'Q', 'body', false);
    const r1 = service.createReply(t.thread_id, 'p2', 'Great post!');
    assert.ok(!('error' in r1));
    assert.equal((r1 as any).author_name, 'Bob');

    const r2 = service.createReply(t.thread_id, 'p1', 'Thanks!', (r1 as any).reply_id);
    assert.ok(!('error' in r2));
    assert.equal((r2 as any).parent_reply_id, (r1 as any).reply_id);

    const detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.reply_count, 2);
    assert.equal(detail!.replies.length, 2);
  });

  it('rejects replies to locked threads', () => {
    const t = service.createThread('p1', 'general', 'Locked', 'body', false);
    service.lockThread(t.thread_id);
    const result = service.createReply(t.thread_id, 'p2', 'Nope');
    assert.ok('error' in result);
    assert.equal((result as any).error, 'Thread is locked');
  });

  it('handles voting on threads', () => {
    const t = service.createThread('p1', 'general', 'Vote me', 'body', false);
    service.vote('p1', t.thread_id, null, 1);
    service.vote('p2', t.thread_id, null, 1);
    let detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.vote_count, 2);

    // Change vote
    service.vote('p2', t.thread_id, null, -1);
    detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.vote_count, 0);
  });

  it('handles Q&A accept answer flow', () => {
    const t = service.createThread('p1', 'technical', 'How?', 'question', true);
    const r = service.createReply(t.thread_id, 'p2', 'Like this');
    assert.ok(!('error' in r));

    // Only thread author can accept
    const fail = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p2');
    assert.equal(fail.ok, false);

    const ok = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p1');
    assert.equal(ok.ok, true);

    const detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.accepted_reply_id, (r as any).reply_id);
    assert.equal(detail!.replies[0].is_accepted_answer, 1);
  });

  it('rejects acceptAnswer on non-question threads', () => {
    const t = service.createThread('p1', 'general', 'Not Q', 'body', false);
    const r = service.createReply(t.thread_id, 'p2', 'reply');
    const result = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p1');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'Thread is not a question');
  });

  it('toggles pin and lock', () => {
    const t = service.createThread('p1', 'general', 'Pinnable', 'body', false);
    service.pinThread(t.thread_id);
    let detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.pinned, 1);

    service.pinThread(t.thread_id);
    detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.pinned, 0);
  });

  it('getEntityThreads returns threads for a specific entity', () => {
    service.createThread('p1', 'general', 'About Asset', 'body', false, 'asset', 'a1');
    service.createThread('p1', 'general', 'Unrelated', 'body', false);
    const { threads } = service.getEntityThreads('asset', 'a1', 1, 10);
    assert.equal(threads.length, 1);
  });
});
```

- [ ] **Step 3: Build and run forum tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubForum.test.ts`
Expected: All 10 tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/services/hubForumService.ts tests/hub/hubForum.test.ts
git commit -m "feat(hub): add HubForumService with tests"
```

---

### Task 4: HubReputationService

**Files:**
- Create: `src/services/hubReputationService.ts`
- Test: `tests/hub/hubReputation.test.ts`

- [ ] **Step 1: Create HubReputationService**

```typescript
// src/services/hubReputationService.ts
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface ReputationScore {
  person_id: string;
  full_name: string | null;
  creator_score: number;
  collector_score: number;
  community_score: number;
  overall_score: number;
  computed_at: string;
}

export interface ReputationHistoryEntry {
  history_id: string;
  person_id: string;
  dimension: string;
  delta: number;
  reason: string;
  source_type: string | null;
  source_id: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  person_id: string;
  full_name: string | null;
  score: number;
  rank: number;
}

export class HubReputationService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  computeScore(personId: string): ReputationScore {
    const now = new Date().toISOString();

    // Get previous scores for delta calculation
    const prev = this.db.prepare('SELECT * FROM reputation_scores WHERE person_id = ?').get(personId) as any;

    const creator = this.computeCreatorDimension(personId);
    const collector = this.computeCollectorDimension(personId);
    const community = this.computeCommunityDimension(personId);
    const overall = Math.round((creator * 0.35 + collector * 0.35 + community * 0.30) * 100) / 100;

    this.db.prepare(`
      INSERT INTO reputation_scores (person_id, creator_score, collector_score, community_score, overall_score, computed_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET
        creator_score = excluded.creator_score,
        collector_score = excluded.collector_score,
        community_score = excluded.community_score,
        overall_score = excluded.overall_score,
        computed_at = excluded.computed_at
    `).run(personId, creator, collector, community, overall, now);

    // Log deltas
    if (prev) {
      const dims = [
        { dim: 'creator', old: prev.creator_score, new: creator },
        { dim: 'collector', old: prev.collector_score, new: collector },
        { dim: 'community', old: prev.community_score, new: community },
      ];
      for (const d of dims) {
        const delta = Math.round((d.new - d.old) * 100) / 100;
        if (delta !== 0) {
          this.db.prepare(`
            INSERT INTO reputation_history (history_id, person_id, dimension, delta, reason, source_type, source_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(randomUUID(), personId, d.dim, delta, 'recompute', 'system', null, now);
        }
      }
    }

    const person = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(personId) as any;
    return { person_id: personId, full_name: person?.full_name ?? null, creator_score: creator, collector_score: collector, community_score: community, overall_score: overall, computed_at: now };
  }

  private computeCreatorDimension(personId: string): number {
    let score = 0;

    // Quality scores avg (0-100, weight 30%)
    const quality = this.db.prepare(`
      SELECT AVG(overall_score) AS avg_score FROM quality_score_history
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    if (quality?.avg_score != null) score += (quality.avg_score / 100) * 30;

    // Asset count (max 20 pts, 1pt per asset up to 20)
    const assets = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM master_assets WHERE creator_person_id = ?'
    ).get(personId) as any;
    score += Math.min((assets?.cnt ?? 0), 20);

    // Exhibition participation (max 20 pts, 4pt per loan)
    const exhibitions = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM exhibition_loans
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    score += Math.min((exhibitions?.cnt ?? 0) * 4, 20);

    // Clean fraud scans (max 15 pts)
    const scans = this.db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN status = 'clean' THEN 1 ELSE 0 END) AS clean
      FROM fraud_detection_scans
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    if ((scans?.total ?? 0) > 0) {
      score += ((scans.clean ?? 0) / scans.total) * 15;
    }

    // Certification rate (max 15 pts)
    const states = this.db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN state IN ('mastered','activated','distributed') THEN 1 ELSE 0 END) AS certified
      FROM master_assets WHERE creator_person_id = ?
    `).get(personId) as any;
    if ((states?.total ?? 0) > 0) {
      score += ((states.certified ?? 0) / states.total) * 15;
    }

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeCollectorDimension(personId: string): number {
    let score = 0;

    // Transaction volume (log scale, max 30 pts)
    const txns = this.db.prepare(`
      SELECT COALESCE(SUM(amount_usd), 0) AS total_vol, COUNT(*) AS cnt
      FROM financial_transactions
      WHERE (from_person_id = ? OR to_person_id = ?) AND transaction_type = 'sale' AND status = 'completed'
    `).get(personId, personId) as any;
    if ((txns?.total_vol ?? 0) > 0) {
      score += Math.min(Math.log10(txns.total_vol) * 6, 30);
    }

    // Portfolio diversity (unique artists, max 25 pts, 5pt per artist)
    const diversity = this.db.prepare(`
      SELECT COUNT(DISTINCT m.creator_person_id) AS cnt
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      WHERE t.owner_person_id = ?
    `).get(personId) as any;
    score += Math.min((diversity?.cnt ?? 0) * 5, 25);

    // Token count (max 25 pts, 2.5pt per token)
    const tokens = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM tokens WHERE owner_person_id = ?'
    ).get(personId) as any;
    score += Math.min((tokens?.cnt ?? 0) * 2.5, 25);

    // Marketplace activity (max 20 pts)
    const activity = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM financial_transactions WHERE (from_person_id = ? OR to_person_id = ?) AND status = \'completed\''
    ).get(personId, personId) as any;
    score += Math.min((activity?.cnt ?? 0) * 2, 20);

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeCommunityDimension(personId: string): number {
    let score = 0;

    // Forum threads (max 20 pts, 2pt each)
    const threads = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_threads WHERE author_person_id = ?'
    ).get(personId) as any;
    score += Math.min((threads?.cnt ?? 0) * 2, 20);

    // Forum replies (max 20 pts, 1pt each)
    const replies = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_replies WHERE author_person_id = ?'
    ).get(personId) as any;
    score += Math.min((replies?.cnt ?? 0), 20);

    // Net votes received (max 20 pts)
    const threadVotes = this.db.prepare(`
      SELECT COALESCE(SUM(v.value), 0) AS s
      FROM forum_votes v
      JOIN forum_threads t ON t.thread_id = v.thread_id
      WHERE t.author_person_id = ? AND v.reply_id IS NULL
    `).get(personId) as any;
    const replyVotes = this.db.prepare(`
      SELECT COALESCE(SUM(v.value), 0) AS s
      FROM forum_votes v
      JOIN forum_replies r ON r.reply_id = v.reply_id
      WHERE r.author_person_id = ?
    `).get(personId) as any;
    const netVotes = (threadVotes?.s ?? 0) + (replyVotes?.s ?? 0);
    score += Math.min(Math.max(netVotes, 0) * 2, 20);

    // Accepted answers (max 25 pts, 5pt each — weighted 3x)
    const accepted = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_replies WHERE author_person_id = ? AND is_accepted_answer = 1'
    ).get(personId) as any;
    score += Math.min((accepted?.cnt ?? 0) * 5, 25);

    // Workspace participation (max 15 pts, 3pt each)
    const workspaces = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM workspace_members WHERE person_id = ?'
    ).get(personId) as any;
    score += Math.min((workspaces?.cnt ?? 0) * 3, 15);

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  getScore(personId: string): ReputationScore | null {
    return this.db.prepare(`
      SELECT r.*, p.full_name
      FROM reputation_scores r
      LEFT JOIN people p ON p.person_id = r.person_id
      WHERE r.person_id = ?
    `).get(personId) as ReputationScore | null;
  }

  getHistory(personId: string, limit: number): ReputationHistoryEntry[] {
    return this.db.prepare(`
      SELECT * FROM reputation_history
      WHERE person_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(personId, limit) as ReputationHistoryEntry[];
  }

  getLeaderboard(dimension: string, limit: number): LeaderboardEntry[] {
    const col = dimension === 'creator' ? 'creator_score'
      : dimension === 'collector' ? 'collector_score'
      : dimension === 'community' ? 'community_score'
      : 'overall_score';

    const rows = this.db.prepare(`
      SELECT r.person_id, p.full_name, r.${col} AS score
      FROM reputation_scores r
      LEFT JOIN people p ON p.person_id = r.person_id
      ORDER BY r.${col} DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r: any, i: number) => ({
      person_id: r.person_id,
      full_name: r.full_name,
      score: r.score,
      rank: i + 1,
    }));
  }

  batchRecompute(): number {
    const people = this.db.prepare('SELECT person_id FROM people').all() as { person_id: string }[];
    for (const p of people) {
      this.computeScore(p.person_id);
    }
    return people.length;
  }
}
```

- [ ] **Step 2: Write reputation tests**

```typescript
// tests/hub/hubReputation.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubReputationService } from '../../dist-app/src/services/hubReputationService.js';

describe('HubReputationService', () => {
  let db: any;
  let service: HubReputationService;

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
        master_id TEXT PRIMARY KEY, title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY, master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open', edition_number INTEGER,
        price_usd REAL, status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS financial_transactions (
        transaction_id TEXT PRIMARY KEY, transaction_type TEXT NOT NULL DEFAULT 'sale',
        related_order_id TEXT, from_person_id TEXT, to_person_id TEXT,
        amount_usd REAL NOT NULL, status TEXT DEFAULT 'completed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS quality_score_history (
        score_id TEXT PRIMARY KEY, master_id TEXT NOT NULL,
        overall_score REAL NOT NULL, calculated_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS exhibition_loans (
        loan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL,
        borrower_institution TEXT, exhibition_name TEXT,
        status TEXT DEFAULT 'active',
        start_date TEXT, end_date TEXT, daily_fee_usd REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (
        scan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL,
        scan_type TEXT DEFAULT 'full', risk_score REAL DEFAULT 0,
        confidence REAL DEFAULT 1, status TEXT DEFAULT 'clean',
        scanned_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_threads (
        thread_id TEXT PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
        author_person_id TEXT NOT NULL, is_question INTEGER NOT NULL DEFAULT 0,
        entity_type TEXT, entity_id TEXT,
        vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0,
        accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_replies (
        reply_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, parent_reply_id TEXT,
        author_person_id TEXT NOT NULL, body TEXT NOT NULL,
        is_accepted_answer INTEGER NOT NULL DEFAULT 0, vote_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_votes (
        vote_id TEXT PRIMARY KEY, thread_id TEXT, reply_id TEXT,
        person_id TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (-1, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(thread_id, reply_id, person_id)
      );
      CREATE TABLE IF NOT EXISTS workspace_members (
        workspace_id TEXT NOT NULL, person_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'viewer',
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (workspace_id, person_id)
      );
      CREATE TABLE IF NOT EXISTS reputation_scores (
        person_id TEXT PRIMARY KEY, creator_score REAL NOT NULL DEFAULT 0,
        collector_score REAL NOT NULL DEFAULT 0, community_score REAL NOT NULL DEFAULT 0,
        overall_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS reputation_history (
        history_id TEXT PRIMARY KEY, person_id TEXT NOT NULL,
        dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community')),
        delta REAL NOT NULL, reason TEXT NOT NULL,
        source_type TEXT, source_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    service = new HubReputationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM reputation_history');
    db.exec('DELETE FROM reputation_scores');
    db.exec('DELETE FROM workspace_members');
    db.exec('DELETE FROM forum_votes');
    db.exec('DELETE FROM forum_replies');
    db.exec('DELETE FROM forum_threads');
    db.exec('DELETE FROM fraud_detection_scans');
    db.exec('DELETE FROM exhibition_loans');
    db.exec('DELETE FROM quality_score_history');
    db.exec('DELETE FROM financial_transactions');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
  });

  it('returns zero score for user with no activity', () => {
    const score = service.computeScore('p1');
    assert.equal(score.person_id, 'p1');
    assert.equal(score.creator_score, 0);
    assert.equal(score.collector_score, 0);
    assert.equal(score.community_score, 0);
    assert.equal(score.overall_score, 0);
    assert.equal(score.full_name, 'Alice');
  });

  it('computes creator dimension from quality + assets + exhibitions', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Art1', 'p1', 'mastered', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m2', 'Art2', 'p1', 'activated', 'h2');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, overall_score, calculated_by) VALUES (?, ?, ?, ?)').run('qs1', 'm1', 80, 'system');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, overall_score, calculated_by) VALUES (?, ?, ?, ?)').run('qs2', 'm2', 90, 'system');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id) VALUES (?, ?)').run('ex1', 'm1');
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, status) VALUES (?, ?, ?)').run('fs1', 'm1', 'clean');

    const score = service.computeScore('p1');
    assert.ok(score.creator_score > 0);
    // quality avg = 85, contributes 85/100 * 30 = 25.5
    // 2 assets = 2pts
    // 1 exhibition = 4pts
    // 1 clean scan / 1 total = 15pts
    // 2/2 certified = 15pts
    // total ≈ 61.5
    assert.ok(score.creator_score > 50);
  });

  it('computes collector dimension from transactions + tokens', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'p1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, owner_person_id, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 'p2', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, owner_person_id, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 'p2', 'minted');
    db.prepare('INSERT INTO financial_transactions (transaction_id, from_person_id, to_person_id, amount_usd, status) VALUES (?, ?, ?, ?, ?)').run('ft1', 'p2', 'p1', 1000, 'completed');

    const score = service.computeScore('p2');
    assert.ok(score.collector_score > 0);
  });

  it('computes community dimension from forum activity', () => {
    db.prepare("INSERT INTO forum_threads (thread_id, category, title, body, author_person_id, is_question) VALUES (?, 'general', ?, ?, ?, ?)").run('t1', 'Title', 'Body', 'p1', 1);
    db.prepare("INSERT INTO forum_replies (reply_id, thread_id, author_person_id, body, is_accepted_answer) VALUES (?, ?, ?, ?, ?)").run('r1', 't1', 'p1', 'reply', 1);
    db.prepare("INSERT INTO forum_votes (vote_id, thread_id, reply_id, person_id, value) VALUES (?, 't1', NULL, ?, ?)").run('v1', 'p2', 1);

    const score = service.computeScore('p1');
    assert.ok(score.community_score > 0);
    // 1 thread = 2pts, 1 reply = 1pt, 1 vote received = 2pts, 1 accepted answer = 5pts = 10
    assert.ok(score.community_score >= 10);
  });

  it('persists score and retrieves via getScore', () => {
    service.computeScore('p1');
    const score = service.getScore('p1');
    assert.ok(score);
    assert.equal(score.person_id, 'p1');
    assert.equal(score.full_name, 'Alice');
  });

  it('logs deltas to reputation_history on recompute', () => {
    service.computeScore('p1'); // first compute — no delta (no prev)
    db.prepare("INSERT INTO forum_threads (thread_id, category, title, body, author_person_id) VALUES (?, 'general', ?, ?, ?)").run('t1', 'Title', 'Body', 'p1');
    service.computeScore('p1'); // second compute — community delta
    const history = service.getHistory('p1', 10);
    assert.ok(history.length > 0);
    assert.equal(history[0].dimension, 'community');
    assert.ok(history[0].delta > 0);
  });

  it('returns leaderboard sorted by dimension', () => {
    service.computeScore('p1');
    service.computeScore('p2');
    const board = service.getLeaderboard('overall', 10);
    assert.equal(board.length, 2);
    assert.equal(board[0].rank, 1);
    assert.equal(board[1].rank, 2);
  });

  it('batchRecompute processes all people', () => {
    const count = service.batchRecompute();
    assert.equal(count, 2);
    assert.ok(service.getScore('p1'));
    assert.ok(service.getScore('p2'));
  });
});
```

- [ ] **Step 3: Build and run reputation tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubReputation.test.ts`
Expected: All 8 tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/services/hubReputationService.ts tests/hub/hubReputation.test.ts
git commit -m "feat(hub): add HubReputationService with multi-dimensional scoring"
```

---

## Chunk 2: Routes, Auth & Integration

### Task 5: New Capabilities & Role Mapping

**Files:**
- Modify: `src/auth/capabilities.ts:688` — Add 4 new caps before closing `} as const`
- Modify: `src/auth/roleMap.ts` — Grant new caps to roles

- [ ] **Step 1: Add capabilities**

Add before the closing `} as const;` in `src/auth/capabilities.ts` (after line 687):

```typescript
  // ── Hub Phase 3: Community ──
  HUB_WORKSPACE_WRITE: 'cap:hub.workspace.write',
  HUB_FORUM_WRITE: 'cap:hub.forum.write',
  HUB_FORUM_MODERATE: 'cap:hub.forum.moderate',
  HUB_REPUTATION_READ: 'cap:hub.reputation.read',
```

- [ ] **Step 2: Grant caps to roles in roleMap.ts**

Add to each role's Hub section in `src/auth/roleMap.ts`:

**operator** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_WORKSPACE_WRITE,
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_FORUM_MODERATE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

**auditor** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_FORUM_MODERATE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

**user** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

**artist** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_WORKSPACE_WRITE,
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

**lab_technician** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

**curator** — append to the existing one-liner array:
```typescript
CAPABILITIES.HUB_WORKSPACE_WRITE, CAPABILITIES.HUB_FORUM_WRITE, CAPABILITIES.HUB_REPUTATION_READ
```

**institutional** — append to the existing one-liner array:
```typescript
CAPABILITIES.HUB_WORKSPACE_WRITE, CAPABILITIES.HUB_FORUM_WRITE, CAPABILITIES.HUB_REPUTATION_READ
```

**collector** (after existing HUB caps):
```typescript
    CAPABILITIES.HUB_WORKSPACE_WRITE,
    CAPABILITIES.HUB_FORUM_WRITE,
    CAPABILITIES.HUB_REPUTATION_READ,
```

- [ ] **Step 3: Commit**

```bash
git add src/auth/capabilities.ts src/auth/roleMap.ts
git commit -m "feat(hub): add Phase 3 capabilities and role grants"
```

---

### Task 6: Hub Community Routes

**Files:**
- Create: `src/routes/hubCommunity.ts`
- Modify: `src/routes/routeMap.ts` — Add 17 route entries
- Modify: `src/server.ts` — Import and register the plugin

- [ ] **Step 1: Create hubCommunity.ts route plugin**

```typescript
// src/routes/hubCommunity.ts
import { FastifyPluginAsync } from 'fastify';
import { HubWorkspaceService } from '../services/hubWorkspaceService.js';
import { HubForumService } from '../services/hubForumService.js';
import { HubReputationService } from '../services/hubReputationService.js';

const hubCommunityRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const workspaceService = new HubWorkspaceService(db);
  const forumService = new HubForumService(db);
  const reputationService = new HubReputationService(db);

  const ts = () => new Date().toISOString();

  // ── Workspaces ──

  fastify.post('/hub/workspaces', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { title, description, workspace_type } = request.body as any;
    if (!title || !workspace_type) return reply.status(400).send({ ok: false, error: 'title and workspace_type required' });
    const data = workspaceService.createWorkspace(personId, title, description ?? null, workspace_type);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/workspaces', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = workspaceService.listWorkspaces(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/workspaces/:id', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const data = workspaceService.getWorkspace(id, personId);
    if (!data) return reply.status(404).send({ ok: false, error: 'Workspace not found or not a member' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/workspaces/:id/members', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { person_id, role } = request.body as any;
    if (!person_id) return reply.status(400).send({ ok: false, error: 'person_id required' });
    workspaceService.addMember(id, person_id, role ?? 'viewer', actorId);
    return reply.status(201).send({ ok: true, timestamp: ts() });
  });

  fastify.delete('/hub/workspaces/:id/members/:personId', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id, personId } = request.params as { id: string; personId: string };
    const result = workspaceService.removeMember(id, personId, actorId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.post('/hub/workspaces/:id/assets', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { master_id, note } = request.body as any;
    if (!master_id) return reply.status(400).send({ ok: false, error: 'master_id required' });
    workspaceService.addAsset(id, master_id, actorId, note ?? null);
    return reply.status(201).send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/workspaces/:id/assets/:masterId', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id, masterId } = request.params as { id: string; masterId: string };
    const { status } = request.body as any;
    if (!status) return reply.status(400).send({ ok: false, error: 'status required' });
    workspaceService.updateAssetStatus(id, masterId, status, actorId);
    return reply.send({ ok: true, timestamp: ts() });
  });

  // ── Forum ──

  fastify.post('/hub/forum/threads', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { category, title, body, is_question, entity_type, entity_id } = request.body as any;
    if (!category || !title || !body) return reply.status(400).send({ ok: false, error: 'category, title, body required' });
    const data = forumService.createThread(authorId, category, title, body, !!is_question, entity_type, entity_id);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/forum/threads', async (request, reply) => {
    const q = request.query as any;
    const page = Math.max(Number(q.page) || 1, 1);
    const limit = Math.min(Number(q.limit) || 20, 100);
    const filters: any = {};
    if (q.category) filters.category = q.category;
    if (q.entity_type) filters.entityType = q.entity_type;
    if (q.entity_id) filters.entityId = q.entity_id;
    if (q.is_question != null) filters.isQuestion = q.is_question === 'true' || q.is_question === '1';
    const data = forumService.listThreads(filters, page, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/forum/threads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = forumService.getThread(id);
    if (!data) return reply.status(404).send({ ok: false, error: 'Thread not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/forum/threads/:id/replies', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { body, parent_reply_id } = request.body as any;
    if (!body) return reply.status(400).send({ ok: false, error: 'body required' });
    const result = forumService.createReply(id, authorId, body, parent_reply_id);
    if ('error' in result) return reply.status(400).send({ ok: false, error: result.error });
    return reply.status(201).send({ ok: true, data: result, timestamp: ts() });
  });

  fastify.post('/hub/forum/votes', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { thread_id, reply_id, value } = request.body as any;
    if (!thread_id && !reply_id) return reply.status(400).send({ ok: false, error: 'thread_id or reply_id required' });
    if (value !== 1 && value !== -1) return reply.status(400).send({ ok: false, error: 'value must be 1 or -1' });
    forumService.vote(personId, thread_id ?? null, reply_id ?? null, value);
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/forum/threads/:id/accept', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { reply_id } = request.body as any;
    if (!reply_id) return reply.status(400).send({ ok: false, error: 'reply_id required' });
    const result = forumService.acceptAnswer(id, reply_id, authorId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/forum/threads/:id/moderate', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { action } = request.body as any;
    if (action === 'pin') forumService.pinThread(id);
    else if (action === 'lock') forumService.lockThread(id);
    else return reply.status(400).send({ ok: false, error: 'action must be pin or lock' });
    return reply.send({ ok: true, timestamp: ts() });
  });

  // ── Reputation ──

  fastify.get('/hub/reputation/leaderboard', async (request, reply) => {
    const q = request.query as any;
    const dimension = q.dimension || 'overall';
    const limit = Math.min(Number(q.limit) || 20, 100);
    const data = reputationService.getLeaderboard(dimension, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/reputation/:personId', async (request, reply) => {
    const { personId } = request.params as { personId: string };
    const data = reputationService.getScore(personId);
    if (!data) {
      // Compute on first access
      const computed = reputationService.computeScore(personId);
      return reply.send({ ok: true, data: computed, timestamp: ts() });
    }
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/reputation/:personId/history', async (request, reply) => {
    const { personId } = request.params as { personId: string };
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = reputationService.getHistory(personId, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });
};

export default hubCommunityRoutes;
```

- [ ] **Step 2: Add route entries to routeMap.ts**

Add after the existing hub entries (after line 2653):

```typescript
  // ── Hub Phase 3: Community ──
  { method: 'POST',   path: '/hub/workspaces',                       auth: { type: 'cap', cap: CAPABILITIES.HUB_WORKSPACE_WRITE } },
  { method: 'GET',    path: '/hub/workspaces',                       auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'GET',    path: '/hub/workspaces/:id',                   auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'POST',   path: '/hub/workspaces/:id/members',           auth: { type: 'cap', cap: CAPABILITIES.HUB_WORKSPACE_WRITE } },
  { method: 'DELETE', path: '/hub/workspaces/:id/members/:personId', auth: { type: 'cap', cap: CAPABILITIES.HUB_WORKSPACE_WRITE } },
  { method: 'POST',   path: '/hub/workspaces/:id/assets',            auth: { type: 'cap', cap: CAPABILITIES.HUB_WORKSPACE_WRITE } },
  { method: 'PATCH',  path: '/hub/workspaces/:id/assets/:masterId',  auth: { type: 'cap', cap: CAPABILITIES.HUB_WORKSPACE_WRITE } },
  { method: 'POST',   path: '/hub/forum/threads',                    auth: { type: 'cap', cap: CAPABILITIES.HUB_FORUM_WRITE } },
  { method: 'GET',    path: '/hub/forum/threads',                    auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'GET',    path: '/hub/forum/threads/:id',                auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'POST',   path: '/hub/forum/threads/:id/replies',        auth: { type: 'cap', cap: CAPABILITIES.HUB_FORUM_WRITE } },
  { method: 'POST',   path: '/hub/forum/votes',                      auth: { type: 'cap', cap: CAPABILITIES.HUB_FORUM_WRITE } },
  { method: 'PATCH',  path: '/hub/forum/threads/:id/accept',         auth: { type: 'cap', cap: CAPABILITIES.HUB_FORUM_WRITE } },
  { method: 'PATCH',  path: '/hub/forum/threads/:id/moderate',       auth: { type: 'cap', cap: CAPABILITIES.HUB_FORUM_MODERATE } },
  { method: 'GET',    path: '/hub/reputation/leaderboard',           auth: { type: 'cap', cap: CAPABILITIES.HUB_REPUTATION_READ } },
  { method: 'GET',    path: '/hub/reputation/:personId',             auth: { type: 'cap', cap: CAPABILITIES.HUB_REPUTATION_READ } },
  { method: 'GET',    path: '/hub/reputation/:personId/history',     auth: { type: 'cap', cap: CAPABILITIES.HUB_REPUTATION_READ } },
```

- [ ] **Step 3: Register in server.ts**

Add import after the hub routes import (line ~181):
```typescript
import hubCommunityRoutes from './routes/hubCommunity.js';
```

Add registration after `await v1.register(hubRoutes);` (line ~837):
```typescript
      // Hub Phase 3 (community, forums, reputation)
      await v1.register(hubCommunityRoutes);
```

- [ ] **Step 4: Build and verify**

Run: `npm run build:app`
Expected: Build succeeds with no errors

- [ ] **Step 5: Commit**

```bash
git add src/routes/hubCommunity.ts src/routes/routeMap.ts src/server.ts
git commit -m "feat(hub): add Phase 3 community routes (workspaces, forums, reputation)"
```

---

### Task 7: Route Integration Tests

**Files:**
- Create: `tests/hub/hubCommunityRoutes.test.ts`

- [ ] **Step 1: Write route integration tests**

```typescript
// tests/hub/hubCommunityRoutes.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubWorkspaceService } from '../../dist-app/src/services/hubWorkspaceService.js';
import { HubForumService } from '../../dist-app/src/services/hubForumService.js';
import { HubReputationService } from '../../dist-app/src/services/hubReputationService.js';

describe('Hub Phase 3 integration', () => {
  let db: any;
  let wsService: HubWorkspaceService;
  let forumService: HubForumService;
  let repService: HubReputationService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS tokens (token_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, edition_type TEXT DEFAULT 'open', edition_number INTEGER, price_usd REAL, status TEXT DEFAULT 'minted', owner_person_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS financial_transactions (transaction_id TEXT PRIMARY KEY, transaction_type TEXT NOT NULL DEFAULT 'sale', related_order_id TEXT, from_person_id TEXT, to_person_id TEXT, amount_usd REAL NOT NULL, status TEXT DEFAULT 'completed', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS quality_score_history (score_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, overall_score REAL NOT NULL, calculated_by TEXT NOT NULL DEFAULT 'system', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS exhibition_loans (loan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, borrower_institution TEXT, exhibition_name TEXT, status TEXT DEFAULT 'active', start_date TEXT, end_date TEXT, daily_fee_usd REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (scan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, scan_type TEXT DEFAULT 'full', risk_score REAL DEFAULT 0, confidence REAL DEFAULT 1, status TEXT DEFAULT 'clean', scanned_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS workspace (workspace_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, workspace_type TEXT NOT NULL CHECK(workspace_type IN ('exhibition','licensing','collection','custom')), owner_person_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS workspace_members (workspace_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('owner','editor','viewer')), joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, person_id));
      CREATE TABLE IF NOT EXISTS workspace_assets (workspace_id TEXT NOT NULL, master_id TEXT NOT NULL, added_by TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','removed')), added_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, master_id));
      CREATE TABLE IF NOT EXISTS workspace_activity (activity_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, detail_json TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_threads (thread_id TEXT PRIMARY KEY, category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')), title TEXT NOT NULL, body TEXT NOT NULL, author_person_id TEXT NOT NULL, is_question INTEGER NOT NULL DEFAULT 0, entity_type TEXT CHECK(entity_type IN ('asset','artist','era')), entity_id TEXT, vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0, accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_replies (reply_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, parent_reply_id TEXT, author_person_id TEXT NOT NULL, body TEXT NOT NULL, is_accepted_answer INTEGER NOT NULL DEFAULT 0, vote_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_votes (vote_id TEXT PRIMARY KEY, thread_id TEXT, reply_id TEXT, person_id TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (-1, 1)), created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(thread_id, reply_id, person_id));
      CREATE TABLE IF NOT EXISTS reputation_scores (person_id TEXT PRIMARY KEY, creator_score REAL NOT NULL DEFAULT 0, collector_score REAL NOT NULL DEFAULT 0, community_score REAL NOT NULL DEFAULT 0, overall_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS reputation_history (history_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community')), delta REAL NOT NULL, reason TEXT NOT NULL, source_type TEXT, source_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    wsService = new HubWorkspaceService(db);
    forumService = new HubForumService(db);
    repService = new HubReputationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['reputation_history','reputation_scores','forum_votes','forum_replies','forum_threads','workspace_activity','workspace_assets','workspace_members','workspace','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
  });

  it('full pipeline: workspace → forum → reputation', () => {
    // 1. Create workspace + add asset
    const ws = wsService.createWorkspace('p1', 'Spring Show', 'Curator picks', 'exhibition');
    wsService.addMember(ws.workspace_id, 'p2', 'editor', 'p1');
    wsService.addAsset(ws.workspace_id, 'm1', 'p1', 'Hero piece');
    wsService.updateAssetStatus(ws.workspace_id, 'm1', 'approved', 'p1');
    const detail = wsService.getWorkspace(ws.workspace_id, 'p2');
    assert.ok(detail);
    assert.equal(detail.members.length, 2);
    assert.equal(detail.assets[0].status, 'approved');

    // 2. Create forum thread tagged to asset + reply + vote + accept
    const thread = forumService.createThread('p1', 'artist_spotlight', 'About Sunset', 'Discussion about this masterpiece', true, 'asset', 'm1');
    const reply = forumService.createReply(thread.thread_id, 'p2', 'Love the light!');
    assert.ok(!('error' in reply));
    forumService.vote('p2', thread.thread_id, null, 1);
    forumService.acceptAnswer(thread.thread_id, (reply as any).reply_id, 'p1');
    const threadDetail = forumService.getThread(thread.thread_id);
    assert.equal(threadDetail!.thread.vote_count, 1);
    assert.equal(threadDetail!.thread.reply_count, 1);
    assert.equal(threadDetail!.replies[0].is_accepted_answer, 1);

    // 3. Compute reputation for both
    const rep1 = repService.computeScore('p1');
    const rep2 = repService.computeScore('p2');
    assert.ok(rep1.community_score > 0); // created thread + accepted answer
    assert.ok(rep1.creator_score >= 0);
    assert.ok(rep2.community_score > 0); // reply + workspace

    // 4. Leaderboard
    const board = repService.getLeaderboard('community', 10);
    assert.equal(board.length, 2);
    assert.ok(board[0].score >= board[1].score);
  });
});
```

- [ ] **Step 2: Build and run integration test**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubCommunityRoutes.test.ts`
Expected: PASS

- [ ] **Step 3: Run all hub tests together**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test $(find tests/hub -name '*.test.ts' | sort)`
Expected: All tests PASS (Phase 1 + Phase 2 + Phase 3)

- [ ] **Step 4: Commit**

```bash
git add tests/hub/hubCommunityRoutes.test.ts
git commit -m "test(hub): add Phase 3 integration tests"
```

---

## Chunk 3: Frontend Types, Hooks & Pages

### Task 8: Frontend Type Definitions

**Files:**
- Create: `web/arc-hub/lib/workspaceTypes.ts`
- Create: `web/arc-hub/lib/forumTypes.ts`
- Create: `web/arc-hub/lib/reputationTypes.ts`
- Modify: `web/arc-hub/lib/assetIntelTypes.ts` — Add 'discussion' to AssetTab

- [ ] **Step 1: Create all type files and modify AssetTab**

```typescript
// web/arc-hub/lib/workspaceTypes.ts
export type WorkspaceType = 'exhibition' | 'licensing' | 'collection' | 'custom';
export type WorkspaceStatus = 'active' | 'archived';
export type MemberRole = 'owner' | 'editor' | 'viewer';
export type AssetStatus = 'proposed' | 'approved' | 'removed';

export interface Workspace {
  workspace_id: string;
  title: string;
  description: string | null;
  workspace_type: WorkspaceType;
  owner_person_id: string;
  status: WorkspaceStatus;
  created_at: string;
  updated_at: string;
  member_count?: number;
  asset_count?: number;
}

export interface WorkspaceMember {
  person_id: string;
  full_name: string | null;
  role: MemberRole;
  joined_at: string;
}

export interface WorkspaceAsset {
  master_id: string;
  title: string;
  creator_name: string | null;
  added_by: string;
  note: string | null;
  status: AssetStatus;
  added_at: string;
}

export interface WorkspaceActivity {
  activity_id: string;
  actor_id: string;
  actor_name: string | null;
  action: string;
  detail_json: string | null;
  created_at: string;
}

export interface WorkspaceDetail {
  workspace: Workspace;
  members: WorkspaceMember[];
  assets: WorkspaceAsset[];
  activity: WorkspaceActivity[];
}

export const TYPE_LABELS: Record<WorkspaceType, string> = {
  exhibition: 'Exhibition',
  licensing: 'Licensing Deal',
  collection: 'Collection',
  custom: 'Custom',
};

export const TYPE_COLORS: Record<WorkspaceType, string> = {
  exhibition: 'bg-arc-gold-dim text-arc-gold-1',
  licensing: 'bg-arc-info-dim text-arc-info',
  collection: 'bg-arc-success-dim text-arc-success',
  custom: 'bg-arc-bg-3 text-arc-text-3',
};

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Owner',
  editor: 'Editor',
  viewer: 'Viewer',
};
```

```typescript
// web/arc-hub/lib/forumTypes.ts
export type ForumCategory = 'market' | 'artist_spotlight' | 'technical' | 'collecting' | 'platform_news' | 'general';
export type EntityType = 'asset' | 'artist' | 'era';

export interface ForumThread {
  thread_id: string;
  category: ForumCategory;
  title: string;
  body: string;
  author_person_id: string;
  author_name: string | null;
  is_question: number;
  entity_type: EntityType | null;
  entity_id: string | null;
  vote_count: number;
  reply_count: number;
  accepted_reply_id: string | null;
  pinned: number;
  locked: number;
  created_at: string;
  updated_at: string;
}

export interface ForumReply {
  reply_id: string;
  thread_id: string;
  parent_reply_id: string | null;
  author_person_id: string;
  author_name: string | null;
  body: string;
  is_accepted_answer: number;
  vote_count: number;
  created_at: string;
  updated_at: string;
}

export const CATEGORY_LABELS: Record<ForumCategory, string> = {
  market: 'Market Discussion',
  artist_spotlight: 'Artist Spotlight',
  technical: 'Technical',
  collecting: 'Collecting Tips',
  platform_news: 'Platform News',
  general: 'General',
};

export const CATEGORY_COLORS: Record<ForumCategory, string> = {
  market: 'bg-arc-gold-dim text-arc-gold-1',
  artist_spotlight: 'bg-purple-500/10 text-purple-400',
  technical: 'bg-arc-info-dim text-arc-info',
  collecting: 'bg-arc-success-dim text-arc-success',
  platform_news: 'bg-arc-warning-dim text-arc-warning',
  general: 'bg-arc-bg-3 text-arc-text-3',
};
```

```typescript
// web/arc-hub/lib/reputationTypes.ts
export type ReputationDimension = 'overall' | 'creator' | 'collector' | 'community';

export interface ReputationScore {
  person_id: string;
  full_name: string | null;
  creator_score: number;
  collector_score: number;
  community_score: number;
  overall_score: number;
  computed_at: string;
}

export interface ReputationHistoryEntry {
  history_id: string;
  person_id: string;
  dimension: string;
  delta: number;
  reason: string;
  source_type: string | null;
  source_id: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  person_id: string;
  full_name: string | null;
  score: number;
  rank: number;
}

export const DIMENSION_LABELS: Record<ReputationDimension, string> = {
  overall: 'Overall',
  creator: 'Creator',
  collector: 'Collector',
  community: 'Community',
};

export const DIMENSION_COLORS: Record<ReputationDimension, string> = {
  overall: 'text-arc-gold-1',
  creator: 'text-purple-400',
  collector: 'text-arc-success',
  community: 'text-arc-info',
};
```

Add `'discussion'` to the `AssetTab` union in `web/arc-hub/lib/assetIntelTypes.ts`.

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/lib/workspaceTypes.ts web/arc-hub/lib/forumTypes.ts web/arc-hub/lib/reputationTypes.ts web/arc-hub/lib/assetIntelTypes.ts
git commit -m "feat(hub): add Phase 3 frontend type definitions"
```

---

### Task 9: Frontend Hooks

**Files:**
- Create: `web/arc-hub/hooks/useWorkspaces.ts`
- Create: `web/arc-hub/hooks/useWorkspaceDetail.ts`
- Create: `web/arc-hub/hooks/useForumThreads.ts`
- Create: `web/arc-hub/hooks/useForumThread.ts`
- Create: `web/arc-hub/hooks/useReputation.ts`
- Create: `web/arc-hub/hooks/useLeaderboard.ts`

All hooks follow the same pattern as `useMarketIntelligence.ts`:
- `const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';`
- `localStorage.getItem('arc_access_token')` for Bearer auth
- AbortController for cleanup
- Returns `{ data, isLoading, error, refresh }` pattern
- Mutation methods return `Promise<boolean>` (true = success)

*(Hook implementations follow the exact same pattern as the existing hooks — fetch with Bearer token, AbortController, useState/useEffect/useCallback. The specific implementations will be created during execution following the established pattern.)*

- [ ] **Step 1: Create all 6 hooks**

Each hook fetches from the appropriate `/v1/hub/` endpoint, manages loading/error state, and provides mutation methods where applicable (createWorkspace, postReply, vote, etc.).

- [ ] **Step 2: Type-check**

Run: `cd web/arc-hub && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add web/arc-hub/hooks/useWorkspaces.ts web/arc-hub/hooks/useWorkspaceDetail.ts web/arc-hub/hooks/useForumThreads.ts web/arc-hub/hooks/useForumThread.ts web/arc-hub/hooks/useReputation.ts web/arc-hub/hooks/useLeaderboard.ts
git commit -m "feat(hub): add Phase 3 frontend hooks"
```

---

### Task 10: Workspaces Pages

**Files:**
- Create: `web/arc-hub/app/workspaces/page.tsx`
- Create: `web/arc-hub/app/workspaces/loading.tsx`
- Create: `web/arc-hub/app/workspaces/[id]/page.tsx`
- Create: `web/arc-hub/app/workspaces/[id]/loading.tsx`
- Create: `web/arc-hub/components/workspaces/WorkspaceCard.tsx`
- Create: `web/arc-hub/components/workspaces/CreateWorkspaceDialog.tsx`
- Create: `web/arc-hub/components/workspaces/WorkspaceHeader.tsx`
- Create: `web/arc-hub/components/workspaces/WorkspaceMembersPanel.tsx`
- Create: `web/arc-hub/components/workspaces/WorkspaceAssetsGrid.tsx`
- Create: `web/arc-hub/components/workspaces/WorkspaceActivityFeed.tsx`

*(Component implementations follow the established design system — `bg-arc-bg-1`, `text-arc-text-1`, `border-arc-border-1`, `rounded-[var(--arc-radius-card)]`, etc. Specific implementations will be created during execution.)*

- [ ] **Step 1: Create loading skeletons**
- [ ] **Step 2: Create workspace components**
- [ ] **Step 3: Create workspace list page**
- [ ] **Step 4: Create workspace detail page**
- [ ] **Step 5: Type-check**

Run: `cd web/arc-hub && npx tsc --noEmit`

- [ ] **Step 6: Commit**

```bash
git add web/arc-hub/app/workspaces/ web/arc-hub/components/workspaces/
git commit -m "feat(hub): add Workspaces pages and components"
```

---

### Task 11: Forums Pages

**Files:**
- Create: `web/arc-hub/app/forums/page.tsx`
- Create: `web/arc-hub/app/forums/loading.tsx`
- Create: `web/arc-hub/app/forums/[id]/page.tsx`
- Create: `web/arc-hub/app/forums/[id]/loading.tsx`
- Create: `web/arc-hub/components/forums/ForumCategoryBar.tsx`
- Create: `web/arc-hub/components/forums/ThreadCard.tsx`
- Create: `web/arc-hub/components/forums/CreateThreadForm.tsx`
- Create: `web/arc-hub/components/forums/ThreadHeader.tsx`
- Create: `web/arc-hub/components/forums/ReplyTree.tsx`
- Create: `web/arc-hub/components/forums/ReplyComposer.tsx`
- Create: `web/arc-hub/components/forums/VoteButton.tsx`
- Create: `web/arc-hub/components/forums/AssetDiscussionTab.tsx`

- [ ] **Step 1: Create loading skeletons**
- [ ] **Step 2: Create forum components**
- [ ] **Step 3: Create forum list page**
- [ ] **Step 4: Create thread detail page**
- [ ] **Step 5: Type-check**

Run: `cd web/arc-hub && npx tsc --noEmit`

- [ ] **Step 6: Commit**

```bash
git add web/arc-hub/app/forums/ web/arc-hub/components/forums/
git commit -m "feat(hub): add Forums pages and components"
```

---

### Task 12: Reputation Page

**Files:**
- Create: `web/arc-hub/app/reputation/page.tsx`
- Create: `web/arc-hub/app/reputation/loading.tsx`
- Create: `web/arc-hub/components/reputation/ReputationLeaderboard.tsx`
- Create: `web/arc-hub/components/reputation/ReputationProfile.tsx`
- Create: `web/arc-hub/components/reputation/DimensionGauge.tsx`

- [ ] **Step 1: Create loading skeleton**
- [ ] **Step 2: Create reputation components**
- [ ] **Step 3: Create reputation page**
- [ ] **Step 4: Type-check**

Run: `cd web/arc-hub && npx tsc --noEmit`

- [ ] **Step 5: Commit**

```bash
git add web/arc-hub/app/reputation/ web/arc-hub/components/reputation/
git commit -m "feat(hub): add Reputation leaderboard page"
```

---

## Chunk 4: Integration & Final Verification

### Task 13: Sidebar Navigation Update

**Files:**
- Modify: `web/arc-hub/components/HubSidebar.tsx`

- [ ] **Step 1: Add Community section to sidebar**

Add 3 new nav items to `NAV_ITEMS` array:
```typescript
{ href: '/workspaces', label: 'Workspaces', icon: WorkspacesIcon },
{ href: '/forums', label: 'Forums', icon: ForumsIcon },
{ href: '/reputation', label: 'Reputation', icon: ReputationIcon },
```

Or add them as a separate "Community" section (matching the portal grouping pattern already in the sidebar).

Add 3 new icon components: `WorkspacesIcon`, `ForumsIcon`, `ReputationIcon`.

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/components/HubSidebar.tsx
git commit -m "feat(hub): add Community section to sidebar navigation"
```

---

### Task 14: Asset Discussion Tab

**Files:**
- Modify: `web/arc-hub/app/asset/[id]/page.tsx`

- [ ] **Step 1: Add Discussion tab to asset detail page**

Add `{ key: 'discussion', label: 'Discussion' }` to the TABS array.

Add the `AssetDiscussionTab` component import and render it when `activeTab === 'discussion'`.

The `AssetDiscussionTab` component uses `useForumThreads({ entityType: 'asset', entityId: masterId })` to show threads tagged to this asset, plus an inline `CreateThreadForm` with entity pre-filled.

- [ ] **Step 2: Type-check**

Run: `cd web/arc-hub && npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add web/arc-hub/app/asset/[id]/page.tsx
git commit -m "feat(hub): add Discussion tab to Asset Intelligence page"
```

---

### Task 15: Final Verification

- [ ] **Step 1: Build backend**

Run: `npm run build:app`
Expected: Build succeeds

- [ ] **Step 2: Run all hub backend tests**

Run: `NODE_ENV=test node --experimental-strip-types --test $(find tests/hub -name '*.test.ts' | sort)`
Expected: All tests PASS (Phase 1 + 2 + 3)

- [ ] **Step 3: Type-check frontend**

Run: `cd web/arc-hub && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat(hub): Phase 3 complete — Community & Reputation Layer"
```
