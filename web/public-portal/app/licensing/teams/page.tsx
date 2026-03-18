'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  manager: 'Manager',
  negotiator: 'Negotiator',
  viewer: 'Viewer',
  compliance_officer: 'Compliance Officer',
  finance: 'Finance',
};

interface Team {
  id: string;
  org_id: string;
  name: string;
  description: string;
  created_at: string;
  member_count?: number;
}

interface TeamMember {
  id: string;
  team_id: string;
  user_id: string;
  user_name?: string;
  user_email?: string;
  role: string;
  added_at: string;
}

export default function LicensingTeamsPage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [creating, setCreating] = useState(false);

  const [teamForm, setTeamForm] = useState({ name: '', description: '' });
  const [memberForm, setMemberForm] = useState({ user_id: '', role: 'viewer' });

  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const fetchTeams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/teams`, { headers });
      const data = await res.json();
      if (data.ok) setTeams(data.data || []);
    } catch { /* */ }
    finally { setLoading(false); }
  }, []);

  const fetchMembers = useCallback(async (teamId: string) => {
    setMembersLoading(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/teams/${teamId}/members`, { headers });
      const data = await res.json();
      if (data.ok) setMembers(data.data || []);
    } catch { /* */ }
    finally { setMembersLoading(false); }
  }, []);

  useEffect(() => { fetchTeams(); }, [fetchTeams]);

  useEffect(() => {
    if (selectedTeam) fetchMembers(selectedTeam);
  }, [selectedTeam, fetchMembers]);

  async function createTeam(e: FormEvent) {
    e.preventDefault();
    if (!teamForm.name) return;
    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/teams`, {
        method: 'POST', headers,
        body: JSON.stringify(teamForm),
      });
      const data = await res.json();
      if (data.ok) {
        setShowCreateTeam(false);
        setTeamForm({ name: '', description: '' });
        fetchTeams();
      }
    } catch { /* */ }
    finally { setCreating(false); }
  }

  async function addMember(e: FormEvent) {
    e.preventDefault();
    if (!memberForm.user_id || !selectedTeam) return;
    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/teams/${selectedTeam}/members`, {
        method: 'POST', headers,
        body: JSON.stringify(memberForm),
      });
      const data = await res.json();
      if (data.ok) {
        setShowAddMember(false);
        setMemberForm({ user_id: '', role: 'viewer' });
        fetchMembers(selectedTeam);
      }
    } catch { /* */ }
    finally { setCreating(false); }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
          <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Teams</h1>
          <p className="mt-2 text-base text-arc-text-2">Manage licensing teams and role-based access.</p>
        </div>
        <button onClick={() => setShowCreateTeam(true)} className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]">
          + Create Team
        </button>
      </div>

      {/* Create team modal */}
      {showCreateTeam && (
        <form onSubmit={createTeam} className="rounded-[var(--arc-radius-panel)] border border-arc-gold-border bg-arc-bg-2 p-6 mb-8 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">New Team</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Team Name *</label>
              <input type="text" required value={teamForm.name} onChange={(e) => setTeamForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Licensing Team A" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Description</label>
              <input type="text" value={teamForm.description} onChange={(e) => setTeamForm((f) => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Handles museum licensing" />
            </div>
          </div>
          <div className="flex gap-3">
            <button type="submit" disabled={creating} className="px-5 py-2 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-colors">Create</button>
            <button type="button" onClick={() => setShowCreateTeam(false)} className="px-5 py-2 text-sm text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">Cancel</button>
          </div>
        </form>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Teams list */}
        <div className="lg:col-span-1">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-20 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
              ))}
            </div>
          ) : teams.length === 0 ? (
            <div className="text-center py-16 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2">
              <p className="text-sm text-arc-text-2">No teams yet</p>
              <p className="text-xs text-arc-text-3 mt-1">Create your first team to begin</p>
            </div>
          ) : (
            <div className="space-y-2">
              {teams.map((team) => (
                <button
                  key={team.id}
                  onClick={() => setSelectedTeam(team.id)}
                  className={`w-full text-left p-4 rounded-[var(--arc-radius-card)] border transition-colors ${selectedTeam === team.id ? 'border-arc-gold-1 bg-arc-gold-1/5' : 'border-arc-border-1 bg-arc-bg-2 hover:border-arc-gold-border'}`}
                >
                  <h3 className="text-sm font-semibold text-arc-text-1">{team.name}</h3>
                  {team.description && <p className="text-xs text-arc-text-3 mt-0.5 truncate">{team.description}</p>}
                  <p className="text-[10px] text-arc-text-3 mt-2">{team.member_count ?? '—'} members</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Members */}
        <div className="lg:col-span-2">
          {selectedTeam ? (
            <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-sm font-semibold text-arc-text-1">Team Members</h2>
                <button onClick={() => setShowAddMember(!showAddMember)} className="text-xs font-semibold text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
                  {showAddMember ? 'Cancel' : '+ Add Member'}
                </button>
              </div>

              {showAddMember && (
                <form onSubmit={addMember} className="flex gap-3 mb-6 p-4 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1">
                  <input type="text" required placeholder="User ID or email" value={memberForm.user_id} onChange={(e) => setMemberForm((f) => ({ ...f, user_id: e.target.value }))} className="flex-1 px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" />
                  <select value={memberForm.role} onChange={(e) => setMemberForm((f) => ({ ...f, role: e.target.value }))} className="px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
                    {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button type="submit" disabled={creating} className="px-4 py-2 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-colors">Add</button>
                </form>
              )}

              {membersLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-14 rounded bg-arc-bg-3 animate-pulse" />
                  ))}
                </div>
              ) : members.length === 0 ? (
                <p className="text-xs text-arc-text-3 text-center py-8">No members yet. Add someone to get started.</p>
              ) : (
                <div className="divide-y divide-arc-border-1">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center gap-3 py-3">
                      <div className="w-8 h-8 rounded-full bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center text-xs font-bold text-arc-text-2">
                        {(m.user_name || m.user_id).charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-arc-text-1 truncate">{m.user_name || m.user_id}</p>
                        {m.user_email && <p className="text-xs text-arc-text-3 truncate">{m.user_email}</p>}
                      </div>
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-arc-bg-3 border border-arc-border-1 text-arc-text-2">
                        {ROLE_LABELS[m.role] || m.role}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 text-center py-20">
              <p className="text-sm text-arc-text-2">Select a team to view members</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
