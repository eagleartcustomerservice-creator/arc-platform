'use client';

import Link from 'next/link';

/* ── Team Management (Org Members) ───────────────────────────────── */

const MOCK_MEMBERS = [
  { name: 'Jane Director', email: 'jane@museum.org', role: 'owner', joined: '2023-08-15', active: true },
  { name: 'Carlos Curator', email: 'carlos@museum.org', role: 'admin', joined: '2023-09-02', active: true },
  { name: 'Sara Designer', email: 'sara@museum.org', role: 'member', joined: '2023-10-14', active: true },
  { name: 'Mike Intern', email: 'mike@museum.org', role: 'viewer', joined: '2024-01-03', active: false },
];

const ROLE_COLORS: Record<string, string> = {
  owner:  'text-[#f77f00] bg-[#f77f00]/20',
  admin:  'text-purple-400 bg-purple-500/20',
  member: 'text-blue-400 bg-blue-500/20',
  viewer: 'text-arc-text-3 bg-arc-bg-3',
};

export default function TeamPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/account" className="text-sm text-arc-text-3 hover:text-arc-text-2">← Account</Link>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Team</h1>
          <p className="text-sm text-arc-text-3 mt-1">
            Manage who can access your organization&apos;s Eagle Print account.
          </p>
        </div>
        <button className="px-4 py-2 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-medium transition-colors">
          Invite Member
        </button>
      </div>

      {/* Roles legend */}
      <div className="flex gap-4 text-xs">
        {['owner', 'admin', 'member', 'viewer'].map((r) => (
          <span key={r} className={`px-2 py-0.5 rounded-full ${ROLE_COLORS[r]} text-[10px] font-medium capitalize`}>
            {r}
          </span>
        ))}
      </div>

      {/* Members table */}
      <div className="rounded-xl border border-arc-border-1 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-arc-border-1 text-left text-[11px] text-arc-text-3 uppercase tracking-wider">
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Joined</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arc-border-1">
            {MOCK_MEMBERS.map((m) => (
              <tr key={m.email} className="hover:bg-arc-bg-2 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-arc-bg-2 flex items-center justify-center text-xs text-arc-text-3">
                      {m.name.split(' ').map(w => w[0]).join('')}
                    </div>
                    <div>
                      <div className="text-arc-text-1">{m.name}</div>
                      <div className="text-xs text-arc-text-3">{m.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full capitalize ${ROLE_COLORS[m.role]}`}>
                    {m.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-arc-text-3">{m.joined}</td>
                <td className="px-4 py-3">
                  {m.active ? (
                    <span className="text-emerald-400 text-xs">Active</span>
                  ) : (
                    <span className="text-arc-text-3 text-xs">Inactive</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {m.role !== 'owner' && (
                    <button className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">
                      Edit
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Permissions info */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 text-xs text-arc-text-3 space-y-2">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-2">Role Permissions</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="text-[#f77f00] font-medium">Owner</span>
            <p>Full access — billing, team, orders, quotes, settings</p>
          </div>
          <div>
            <span className="text-purple-400 font-medium">Admin</span>
            <p>All permissions except billing and team management</p>
          </div>
          <div>
            <span className="text-blue-400 font-medium">Member</span>
            <p>Create orders, quotes, upload assets, approve proofs</p>
          </div>
          <div>
            <span className="text-arc-text-3 font-medium">Viewer</span>
            <p>View-only access — no create or approve actions</p>
          </div>
        </div>
      </div>
    </div>
  );
}
