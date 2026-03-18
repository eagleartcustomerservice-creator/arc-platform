# ARC Hub — Phase 3 Design: Community & Reputation Layer

**Status:** Approved
**Date:** 2026-03-10
**Phases:** 1 ✅ (Intelligence Feed, Atlas, Command Bar) → 2 ✅ (Market, Discovery, Asset Intel, Collector) → **3 (this)** → 4 → 5

---

## Goal

Add collaborative and social features to the ARC Hub: Collaboration Workspaces, Knowledge Forums (category-based + entity-tagged + Q&A), a multi-dimensional Reputation Engine, and Asset-Centric Conversations — transforming the Hub from a read-only intelligence console into an active community platform.

## Architecture

Phase 3 introduces **write operations and new database tables** — a shift from Phases 1-2 which were purely read-only over existing data. Four backend services handle workspace management, forum CRUD with nested replies and voting, reputation computation from weighted signals, and entity-tagged conversations. A new route plugin (`hubCommunity.ts`) keeps Phase 3 routes separate from the existing intelligence routes in `hub.ts`. The frontend adds a "Community" sidebar section with three new pages plus a Discussion tab on the existing asset detail page.

## Constraints

- Do NOT modify any existing portal code
- Follow all established patterns (auth, shell, theme, service class constructor taking `db`)
- Backend tests use `node:test` + in-memory SQLite
- Forum entity-tagged threads double as Asset-Centric Conversations (one data model, multiple views)

---

## Database Schema

### Migration 394 — Workspaces & Forum

```sql
-- Collaboration Workspaces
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

CREATE INDEX idx_workspace_owner ON workspace(owner_person_id);
CREATE INDEX idx_workspace_members_person ON workspace_members(person_id);
CREATE INDEX idx_workspace_assets_master ON workspace_assets(master_id);
CREATE INDEX idx_workspace_activity_ws ON workspace_activity(workspace_id, created_at DESC);

-- Knowledge Forums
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

CREATE INDEX idx_forum_threads_category ON forum_threads(category, created_at DESC);
CREATE INDEX idx_forum_threads_entity ON forum_threads(entity_type, entity_id);
CREATE INDEX idx_forum_threads_author ON forum_threads(author_person_id);
CREATE INDEX idx_forum_replies_thread ON forum_replies(thread_id, created_at);
CREATE INDEX idx_forum_replies_parent ON forum_replies(parent_reply_id);
CREATE INDEX idx_forum_votes_person ON forum_votes(person_id);
```

### Migration 395 — Reputation

```sql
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

CREATE INDEX idx_reputation_history_person ON reputation_history(person_id, created_at DESC);
CREATE INDEX idx_reputation_scores_overall ON reputation_scores(overall_score DESC);
CREATE INDEX idx_reputation_scores_creator ON reputation_scores(creator_score DESC);
CREATE INDEX idx_reputation_scores_collector ON reputation_scores(collector_score DESC);
CREATE INDEX idx_reputation_scores_community ON reputation_scores(community_score DESC);
```

---

## Backend Services

### HubWorkspaceService

Constructor: `(db: Database.Database)`

| Method | Description |
|--------|-------------|
| `createWorkspace(ownerId, title, description, type)` | Insert workspace + add owner as member with role 'owner' + log activity |
| `listWorkspaces(personId)` | All workspaces user is a member of, with member count and asset count |
| `getWorkspace(workspaceId, personId)` | Full detail: workspace + members + assets + recent activity. Verifies membership. |
| `addMember(workspaceId, personId, role, actorId)` | Add member + log activity. Actor must be owner/editor. |
| `removeMember(workspaceId, personId, actorId)` | Remove member + log activity. Cannot remove owner. |
| `addAsset(workspaceId, masterId, addedBy, note)` | Add asset as 'proposed' + log activity |
| `updateAssetStatus(workspaceId, masterId, status, actorId)` | Update asset status + log activity. Editor/owner only. |
| `archiveWorkspace(workspaceId, actorId)` | Set status='archived' + log activity. Owner only. |

### HubForumService

Constructor: `(db: Database.Database)`

| Method | Description |
|--------|-------------|
| `createThread(authorId, category, title, body, isQuestion, entityType?, entityId?)` | Insert thread, return thread_id |
| `listThreads(filters, page, limit)` | Paginated threads. Filters: category, entityType, entityId, isQuestion, authorId. Sorted by pinned DESC, updated_at DESC. Returns threads with author name. |
| `getThread(threadId)` | Thread + flat list of replies (client builds tree from parent_reply_id). Includes author names. |
| `createReply(threadId, authorId, body, parentReplyId?)` | Insert reply, increment thread reply_count, update thread updated_at. Rejects if thread locked. |
| `vote(personId, threadId?, replyId?, value)` | Upsert vote (INSERT OR REPLACE), recompute cached vote_count on target. |
| `acceptAnswer(threadId, replyId, authorId)` | Set accepted_reply_id on thread, is_accepted_answer on reply. Only thread author can accept. Thread must be is_question. |
| `getEntityThreads(entityType, entityId, page, limit)` | Alias for listThreads with entity filter. Used by Asset-Centric Conversations. |
| `pinThread(threadId)` / `lockThread(threadId)` | Toggle pin/lock flags. Moderation only. |

### HubReputationService

Constructor: `(db: Database.Database)`

| Method | Description |
|--------|-------------|
| `computeScore(personId)` | Pull all signals, compute 3 dimensions (0-100 each), overall = weighted average (creator 0.35, collector 0.35, community 0.30). Upsert reputation_scores, log deltas to reputation_history. |
| `getScore(personId)` | Current reputation_scores row |
| `getHistory(personId, limit)` | Recent reputation_history entries |
| `getLeaderboard(dimension, limit)` | Top N by dimension, joined with people for display name |
| `batchRecompute()` | Recompute all active users (for scheduled job) |

**Creator dimension signals:**
- Average quality score across owned assets (0-100 scale)
- Exhibition loan count (normalized)
- Clean fraud scan ratio
- Total asset count (normalized, capped)
- Certification rate (mastered/activated assets ÷ total)

**Collector dimension signals:**
- Transaction volume (normalized, log scale)
- Portfolio diversity (unique artists held)
- Average holding duration
- Marketplace activity (bids, purchases)

**Community dimension signals:**
- Forum threads created
- Forum replies posted
- Net votes received (upvotes - downvotes)
- Accepted answers count (weighted 3x)
- Workspace participation count

### Asset-Centric Conversations

Not a separate service. The existing asset intelligence page calls `hubForumService.getEntityThreads('asset', masterId)` to show discussions tagged to that asset. Thread creation pre-fills `entityType='asset'` and `entityId=masterId`.

---

## API Routes

New route plugin: `src/routes/hubCommunity.ts`

### Capabilities

```typescript
HUB_WORKSPACE_WRITE: 'cap:hub.workspace.write'
HUB_FORUM_WRITE: 'cap:hub.forum.write'
HUB_FORUM_MODERATE: 'cap:hub.forum.moderate'
HUB_REPUTATION_READ: 'cap:hub.reputation.read'
```

### Role Grants

- `workspace.write` → operator, artist, curator, collector, institutional
- `forum.write` → operator, auditor, user, artist, lab_technician, curator, institutional, collector
- `forum.moderate` → operator, auditor
- `reputation.read` → operator, auditor, user, artist, lab_technician, curator, institutional, collector

### Route Table

| Method | Path | Cap | Service Method |
|--------|------|-----|---------------|
| POST | `/v1/hub/workspaces` | workspace.write | createWorkspace |
| GET | `/v1/hub/workspaces` | feed.read | listWorkspaces |
| GET | `/v1/hub/workspaces/:id` | feed.read | getWorkspace |
| POST | `/v1/hub/workspaces/:id/members` | workspace.write | addMember |
| DELETE | `/v1/hub/workspaces/:id/members/:personId` | workspace.write | removeMember |
| POST | `/v1/hub/workspaces/:id/assets` | workspace.write | addAsset |
| PATCH | `/v1/hub/workspaces/:id/assets/:masterId` | workspace.write | updateAssetStatus |
| POST | `/v1/hub/forum/threads` | forum.write | createThread |
| GET | `/v1/hub/forum/threads` | feed.read | listThreads |
| GET | `/v1/hub/forum/threads/:id` | feed.read | getThread |
| POST | `/v1/hub/forum/threads/:id/replies` | forum.write | createReply |
| POST | `/v1/hub/forum/votes` | forum.write | vote |
| PATCH | `/v1/hub/forum/threads/:id/accept` | forum.write | acceptAnswer |
| PATCH | `/v1/hub/forum/threads/:id/moderate` | forum.moderate | pinThread/lockThread |
| GET | `/v1/hub/reputation/:personId` | reputation.read | getScore |
| GET | `/v1/hub/reputation/leaderboard` | reputation.read | getLeaderboard |
| GET | `/v1/hub/reputation/:personId/history` | reputation.read | getHistory |

All responses use standard `{ ok: true, data: {...}, timestamp: ISO }` envelope.

---

## Frontend

### Sidebar

New "Community" section header in HubSidebar.tsx with 3 items:
- Workspaces (`/workspaces`) — WorkspacesIcon
- Forums (`/forums`) — ForumsIcon
- Reputation (`/reputation`) — ReputationIcon

### Pages

**`/workspaces`** — Workspace list page
- `WorkspaceList` — grid of workspace cards (title, type badge, member/asset counts, status)
- `CreateWorkspaceDialog` — modal form (title, description, type select)
- Loading skeleton

**`/workspaces/[id]`** — Workspace detail page
- `WorkspaceHeader` — title, type, description, member avatars, archive button (owner only)
- `WorkspaceMembersPanel` — member list with role badges, add/remove controls
- `WorkspaceAssetsGrid` — asset cards with status badges, add asset form, notes
- `WorkspaceActivityFeed` — chronological activity log

**`/forums`** — Forum listing page
- `ForumCategoryBar` — horizontal tabs for categories + "Questions" toggle
- `ThreadList` — paginated thread cards (title, author, category, entity tag badge, vote/reply counts, Q&A indicator, pinned/locked badges)
- `CreateThreadForm` — modal (category select, title, body textarea, isQuestion toggle, optional entity autocomplete)

**`/forums/[id]`** — Thread detail page
- `ThreadHeader` — title, author, category badge, entity link, vote up/down, pin/lock indicators
- `ReplyTree` — nested replies with indentation, vote buttons, accepted answer highlight (green border)
- `ReplyComposer` — textarea with reply-to context, submit button

**`/reputation`** — Reputation leaderboard page
- `ReputationLeaderboard` — tabbed by dimension (Overall/Creator/Collector/Community), ranked list with scores and badges
- Click a person → `ReputationProfile` panel: 3 dimension gauges (SVG arcs), overall score, recent history timeline
- `ReputationBreakdown` — visual bars showing contributing signal weights

**Asset Discussion tab** (on existing `/asset/[id]` page)
- New "Discussion" tab added to the existing asset tab bar
- `AssetDiscussionTab` — thread list filtered by entity_type='asset', entity_id=masterId
- Inline `CreateThreadForm` with entity pre-filled
- Reuses `ThreadList` component

### Hooks

| Hook | Params | Returns |
|------|--------|---------|
| `useWorkspaces()` | none | workspaces[], isLoading, error, refresh, createWorkspace() |
| `useWorkspaceDetail(id)` | workspaceId | workspace, members, assets, activity, isLoading, error, mutation methods |
| `useForumThreads(filters)` | category?, entityType?, entityId?, isQuestion? | threads[], total, page, isLoading, error, loadMore |
| `useForumThread(id)` | threadId | thread, replies[], isLoading, error, postReply(), vote(), acceptAnswer() |
| `useReputation(personId?)` | optional personId | scores, history, isLoading, error |
| `useLeaderboard(dimension)` | 'overall'\|'creator'\|'collector'\|'community' | entries[], isLoading, error |

### Types

**`lib/workspaceTypes.ts`:**
- Workspace, WorkspaceMember, WorkspaceAsset, WorkspaceActivity
- WorkspaceType: 'exhibition' | 'licensing' | 'collection' | 'custom'
- WorkspaceStatus, MemberRole, AssetStatus

**`lib/forumTypes.ts`:**
- ForumThread, ForumReply, ForumVote
- ForumCategory (union type), EntityTag
- CATEGORY_LABELS, CATEGORY_ICONS map

**`lib/reputationTypes.ts`:**
- ReputationScore, ReputationHistoryEntry
- ReputationDimension, LeaderboardEntry
- DIMENSION_LABELS, DIMENSION_COLORS map

---

## Test Strategy

**Backend tests (node:test + in-memory SQLite):**
- `tests/hub/hubWorkspace.test.ts` — CRUD, membership, asset management, activity logging, authorization
- `tests/hub/hubForum.test.ts` — Thread CRUD, replies, nested replies, voting, Q&A accept, entity filtering, pin/lock
- `tests/hub/hubReputation.test.ts` — Score computation, dimension weighting, history logging, leaderboard ordering
- `tests/hub/hubCommunityRoutes.test.ts` — Route integration tests for all 17 endpoints

**Frontend type-check:** `cd web/arc-hub && npx tsc --noEmit`
