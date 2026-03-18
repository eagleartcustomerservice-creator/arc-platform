'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, Spinner, TablePanel, PillFilter,
  InlineFormPanel, FormField, inputCls, btnPrimary, btnSuccess, btnDanger, ActionButton,
} from './shared';

interface IccProfile {
  profile_id: string;
  name: string;
  role: string;
  approval_status: string;
}

type RoleFilter = 'all' | 'device' | 'reference' | 'simulation';

const ROLE_COLORS: Record<string, string> = {
  device: 'bg-arc-info/15 text-arc-info border-arc-info/30',
  reference: 'bg-[#b17ce3]/15 text-[#b17ce3] border-[#b17ce3]/30',
  simulation: 'bg-arc-warning/15 text-arc-warning border-arc-warning/30',
};

interface IccProfilesTabProps {
  onError: (msg: string) => void;
}

export default function IccProfilesTab({ onError }: IccProfilesTabProps) {
  const [profiles, setProfiles] = useState<IccProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<RoleFilter>('all');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', role: 'device', description: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.efosRip.listIccProfiles();
      setProfiles(result.profiles);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load ICC profiles');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { load(); }, [load]);

  const filtered = filter === 'all' ? profiles : profiles.filter((p) => p.role === filter);

  const handleRegister = async () => {
    if (!form.name.trim()) return;
    setSubmitting(true);
    try {
      await api.efosRip.registerIccProfile({
        name: form.name.trim(),
        role: form.role,
        description: form.description || undefined,
      });
      setForm({ name: '', role: 'device', description: '' });
      setShowForm(false);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register ICC profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string) => {
    setActionId(id);
    try {
      await api.efosRip.approveIccProfile(id);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to approve ICC profile');
    } finally {
      setActionId(null);
    }
  };

  const handleDisable = async (id: string) => {
    if (!window.confirm('Disable this ICC profile? It will no longer be available for new transport profiles.')) return;
    setActionId(id);
    try {
      await api.efosRip.disableIccProfile(id);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to disable ICC profile');
    } finally {
      setActionId(null);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <PillFilter label="Role" options={['all', 'device', 'reference', 'simulation'] as RoleFilter[]} value={filter} onChange={setFilter} />

      <InlineFormPanel title="Register ICC Profile" open={showForm} onToggle={() => setShowForm(!showForm)}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FormField label="Name">
            <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Epson P9570 Enhanced Matte" />
          </FormField>
          <FormField label="Role">
            <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="device">Device</option>
              <option value="reference">Reference</option>
              <option value="simulation">Simulation</option>
            </select>
          </FormField>
          <FormField label="Description">
            <input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional description" />
          </FormField>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={handleRegister} disabled={submitting || !form.name.trim()} className={btnPrimary}>
            {submitting ? 'Registering\u2026' : 'Register Profile'}
          </button>
        </div>
      </InlineFormPanel>

      <TablePanel
        title="ICC Profiles"
        count={filtered.length}
        rightContent={<button onClick={load} className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">Refresh</button>}
      >
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Profile ID', 'Name', 'Role', 'Approval Status', 'Actions'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? <EmptyRow colSpan={5} message="No ICC profiles found." /> : filtered.map((p, i) => (
              <tr key={p.profile_id} className={rowCls(i)}>
                <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{p.profile_id}</td>
                <td className={`${TD} text-arc-text-2`}>{p.name}</td>
                <td className={TD}>
                  <span className={`inline-flex items-center rounded-[var(--arc-radius-pill)] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${ROLE_COLORS[p.role] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2'}`}>
                    {p.role}
                  </span>
                </td>
                <td className={TD}><StatusBadge status={p.approval_status} /></td>
                <td className={`${TD} space-x-1`}>
                  {p.approval_status === 'pending' && (
                    <ActionButton label="Approve" submitting={actionId === p.profile_id} onClick={() => handleApprove(p.profile_id)} className={btnSuccess} />
                  )}
                  {p.approval_status === 'approved' && (
                    <ActionButton label="Disable" submitting={actionId === p.profile_id} onClick={() => handleDisable(p.profile_id)} className={btnDanger} confirm="Disable this ICC profile?" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>
    </div>
  );
}
