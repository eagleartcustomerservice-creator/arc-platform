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
