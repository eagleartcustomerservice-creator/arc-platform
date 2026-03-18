/**
 * Teams — licensing team management
 */

'use client';

const TEAM_MEMBERS = [
  { name: 'Maya Chen', role: 'Account Owner', email: 'maya@arccreator.com', status: 'Active' },
  { name: 'James Wright', role: 'Rights Manager', email: 'james.w@arccreator.com', status: 'Active' },
  { name: 'Sarah Kim', role: 'Legal Counsel', email: 'sarah.k@arccreator.com', status: 'Active' },
  { name: 'David Park', role: 'Finance', email: 'david.p@arccreator.com', status: 'Invited' },
];

const ROLES = [
  { role: 'Account Owner', desc: 'Full access to all licensing features, settings, and team management.' },
  { role: 'Rights Manager', desc: 'Manage catalog, create deals, negotiate terms, attach assets.' },
  { role: 'Legal Counsel', desc: 'Review and approve contracts, manage compliance settings.' },
  { role: 'Finance', desc: 'View invoices, usage reports, and revenue analytics.' },
  { role: 'Viewer', desc: 'Read-only access to deals, contracts, and reports.' },
];

export default function TeamsPage() {
  return (
    <div className="p-10 max-w-4xl">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Teams</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Team Management</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Manage team members and their roles within the licensing portal.
        </p>
      </div>

      {/* Members */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden mb-10">
        <div className="px-5 py-3 border-b border-arc-border-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-arc-text-1">Team Members ({TEAM_MEMBERS.length})</h3>
          <button className="px-3 py-1 bg-arc-gold-1 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)]">
            + Invite
          </button>
        </div>
        {TEAM_MEMBERS.map((m) => (
          <div key={m.email} className="px-5 py-4 border-b border-arc-border-1 last:border-0 flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-arc-purple-1/10 border border-arc-purple-border/30 flex items-center justify-center text-xs font-bold text-arc-purple-1">
              {m.name.split(' ').map((n) => n[0]).join('')}
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium text-arc-text-1">{m.name}</div>
              <div className="text-xs text-arc-text-3">{m.email}</div>
            </div>
            <div className="text-xs text-arc-text-2">{m.role}</div>
            <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-[var(--arc-radius-pill)] ${m.status === 'Active' ? 'bg-arc-success/10 text-arc-success' : 'bg-arc-text-3/10 text-arc-text-3'}`}>
              {m.status}
            </span>
          </div>
        ))}
      </div>

      {/* Roles */}
      <h3 className="text-lg font-semibold text-arc-text-1 mb-4">Available Roles</h3>
      <div className="space-y-3">
        {ROLES.map((r) => (
          <div key={r.role} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
            <div className="text-sm font-semibold text-arc-text-1">{r.role}</div>
            <div className="text-xs text-arc-text-2 mt-1">{r.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
