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
