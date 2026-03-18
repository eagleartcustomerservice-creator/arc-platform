/**
 * Availability Management — Ops CRUD for rules + blackout windows
 *
 * Lists current availability rules and blackout windows, with forms
 * to add new ones. Operators manage when resources are bookable.
 */

'use client';

import { useState, useCallback } from 'react';
import { useApi } from '@arc/shared/hooks/useApi';
import { request, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface AvailabilityRule {
  rule_id: string;
  resource_id: string;
  resource_name?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  effective_from?: string;
  effective_until?: string;
}

interface BlackoutWindow {
  blackout_id: string;
  resource_id: string | null;
  resource_name?: string;
  start_date: string;
  end_date: string;
  reason?: string;
}

interface Resource {
  resource_id: string;
  name: string;
  resource_type: string;
  status: string;
}

export default function AvailabilityManagementPage() {
  const [activeTab, setActiveTab] = useState<'rules' | 'blackouts'>('rules');
  const [showAddRule, setShowAddRule] = useState(false);
  const [showAddBlackout, setShowAddBlackout] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Rule form state
  const [ruleForm, setRuleForm] = useState({
    resource_id: '',
    day_of_week: '1',
    start_time: '09:00',
    end_time: '17:00',
  });

  // Blackout form state
  const [blackoutForm, setBlackoutForm] = useState({
    resource_id: '',
    start_date: '',
    end_date: '',
    reason: '',
  });

  // Fetch resources for select dropdowns
  const { data: resourcesData } = useApi(
    () => request<{ ok: boolean; data: Resource[] }>('/chroma/booking/resources').then((r) => r.data ?? []).catch(() => []),
    [],
  );
  const resources: Resource[] = Array.isArray(resourcesData) ? resourcesData : [];

  // Fetch rules
  const { data: rulesData, isLoading: rulesLoading } = useApi(
    () => request<{ ok: boolean; data: AvailabilityRule[] }>('/chroma/booking/availability/rules')
      .then((r) => r.data ?? []).catch(() => []),
    [refreshKey],
  );
  const rules: AvailabilityRule[] = Array.isArray(rulesData) ? rulesData : [];

  // Fetch blackouts
  const { data: blackoutsData, isLoading: blackoutsLoading } = useApi(
    () => request<{ ok: boolean; data: BlackoutWindow[] }>('/chroma/booking/availability/blackouts')
      .then((r) => r.data ?? []).catch(() => []),
    [refreshKey],
  );
  const blackouts: BlackoutWindow[] = Array.isArray(blackoutsData) ? blackoutsData : [];

  const handleAddRule = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.resource_id) { setActionError('Select a resource'); return; }
    setSubmitting(true);
    setActionError(null);

    try {
      const res = await request<{ ok: boolean; error?: string }>('/chroma/booking/availability/rules', {
        method: 'POST',
        body: {
          resource_id: ruleForm.resource_id,
          day_of_week: Number(ruleForm.day_of_week),
          start_time: ruleForm.start_time,
          end_time: ruleForm.end_time,
        },
      });

      if (res.ok) {
        setShowAddRule(false);
        setRuleForm({ resource_id: '', day_of_week: '1', start_time: '09:00', end_time: '17:00' });
        setRefreshKey((k) => k + 1);
      } else {
        setActionError(res.error || 'Failed to create rule');
      }
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [ruleForm]);

  const handleAddBlackout = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blackoutForm.start_date || !blackoutForm.end_date) { setActionError('Select date range'); return; }
    setSubmitting(true);
    setActionError(null);

    try {
      const res = await request<{ ok: boolean; error?: string }>('/chroma/booking/availability/blackouts', {
        method: 'POST',
        body: {
          resource_id: blackoutForm.resource_id || undefined,
          start_date: blackoutForm.start_date,
          end_date: blackoutForm.end_date,
          reason: blackoutForm.reason || undefined,
        },
      });

      if (res.ok) {
        setShowAddBlackout(false);
        setBlackoutForm({ resource_id: '', start_date: '', end_date: '', reason: '' });
        setRefreshKey((k) => k + 1);
      } else {
        setActionError(res.error || 'Failed to create blackout');
      }
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [blackoutForm]);

  const handleDeleteRule = useCallback(async (ruleId: string) => {
    try {
      await request(`/chroma/booking/availability/rules/${ruleId}`, { method: 'DELETE' });
      setRefreshKey((k) => k + 1);
    } catch (err: any) {
      setActionError(err.message);
    }
  }, []);

  const handleDeleteBlackout = useCallback(async (blackoutId: string) => {
    try {
      await request(`/chroma/booking/availability/blackouts/${blackoutId}`, { method: 'DELETE' });
      setRefreshKey((k) => k + 1);
    } catch (err: any) {
      setActionError(err.message);
    }
  }, []);

  const inputClass = 'w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 focus:outline-none focus:border-[#00b4d8] transition-colors';

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Availability
        </h1>
        <p className="text-sm text-arc-text-3 mt-0.5">Manage booking availability rules and blackout windows</p>
      </header>

      {actionError && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {actionError}
          <button onClick={() => setActionError(null)} className="float-right text-arc-danger/60 hover:text-arc-danger">&times;</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5">
        {(['rules', 'blackouts'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium transition-colors border ${
              activeTab === tab
                ? 'bg-[#00b4d8] text-white border-[#00b4d8]'
                : 'bg-arc-bg-2 text-arc-text-2 border-arc-border-1 hover:border-arc-border-2'
            }`}
          >
            {tab === 'rules' ? 'Availability Rules' : 'Blackout Windows'}
          </button>
        ))}
      </div>

      {/* Rules Tab */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-arc-text-2">{rules.length} availability rules</p>
            <button
              onClick={() => setShowAddRule(true)}
              className="px-4 py-2 rounded-[var(--arc-radius-button)] text-xs font-semibold bg-[#00b4d8] text-white hover:bg-[#0096b7] transition-colors"
            >
              + Add Rule
            </button>
          </div>

          {/* Add Rule Form */}
          {showAddRule && (
            <form onSubmit={handleAddRule} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
              <h3 className="text-sm font-semibold text-arc-text-1">New Availability Rule</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Resource</label>
                  <select
                    value={ruleForm.resource_id}
                    onChange={(e) => setRuleForm((f) => ({ ...f, resource_id: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="">Select resource...</option>
                    {resources.map((r) => (
                      <option key={r.resource_id} value={r.resource_id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Day of Week</label>
                  <select
                    value={ruleForm.day_of_week}
                    onChange={(e) => setRuleForm((f) => ({ ...f, day_of_week: e.target.value }))}
                    className={inputClass}
                  >
                    {DAY_NAMES.map((name, i) => (
                      <option key={i} value={i}>{name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={ruleForm.start_time}
                    onChange={(e) => setRuleForm((f) => ({ ...f, start_time: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">End Time</label>
                  <input
                    type="time"
                    value={ruleForm.end_time}
                    onChange={(e) => setRuleForm((f) => ({ ...f, end_time: e.target.value }))}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setShowAddRule(false)} className="px-4 py-2 text-xs text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold bg-[#00b4d8] text-white rounded-[var(--arc-radius-button)] hover:bg-[#0096b7] disabled:opacity-50">
                  {submitting ? 'Creating...' : 'Create Rule'}
                </button>
              </div>
            </form>
          )}

          {/* Rules list */}
          {rulesLoading ? (
            <div className="space-y-2">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-14 bg-arc-bg-3 rounded-[var(--arc-radius-card)] animate-pulse" />
              ))}
            </div>
          ) : rules.length === 0 ? (
            <div className="text-center py-12 text-sm text-arc-text-3">
              No availability rules configured. Add rules to enable booking.
            </div>
          ) : (
            <div className="divide-y divide-arc-border-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
              {rules.map((rule) => (
                <div key={rule.rule_id} className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                  <div className="flex-1">
                    <p className="text-sm text-arc-text-1 font-medium">
                      {DAY_NAMES[rule.day_of_week]} &middot; {rule.start_time} &ndash; {rule.end_time}
                    </p>
                    <p className="text-xs text-arc-text-3">
                      {rule.resource_name || rule.resource_id.slice(0, 8)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteRule(rule.rule_id)}
                    className="text-xs text-arc-danger/60 hover:text-arc-danger transition-colors"
                    title="Delete rule"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Blackouts Tab */}
      {activeTab === 'blackouts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-arc-text-2">{blackouts.length} blackout windows</p>
            <button
              onClick={() => setShowAddBlackout(true)}
              className="px-4 py-2 rounded-[var(--arc-radius-button)] text-xs font-semibold bg-[#00b4d8] text-white hover:bg-[#0096b7] transition-colors"
            >
              + Add Blackout
            </button>
          </div>

          {/* Add Blackout Form */}
          {showAddBlackout && (
            <form onSubmit={handleAddBlackout} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
              <h3 className="text-sm font-semibold text-arc-text-1">New Blackout Window</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Resource (optional)</label>
                  <select
                    value={blackoutForm.resource_id}
                    onChange={(e) => setBlackoutForm((f) => ({ ...f, resource_id: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="">All resources</option>
                    {resources.map((r) => (
                      <option key={r.resource_id} value={r.resource_id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Reason</label>
                  <input
                    type="text"
                    value={blackoutForm.reason}
                    onChange={(e) => setBlackoutForm((f) => ({ ...f, reason: e.target.value }))}
                    placeholder="e.g. Holiday, Maintenance"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={blackoutForm.start_date}
                    onChange={(e) => setBlackoutForm((f) => ({ ...f, start_date: e.target.value }))}
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-arc-text-3 mb-1">End Date</label>
                  <input
                    type="date"
                    value={blackoutForm.end_date}
                    onChange={(e) => setBlackoutForm((f) => ({ ...f, end_date: e.target.value }))}
                    className={inputClass}
                    required
                  />
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setShowAddBlackout(false)} className="px-4 py-2 text-xs text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold bg-[#00b4d8] text-white rounded-[var(--arc-radius-button)] hover:bg-[#0096b7] disabled:opacity-50">
                  {submitting ? 'Creating...' : 'Create Blackout'}
                </button>
              </div>
            </form>
          )}

          {/* Blackouts list */}
          {blackoutsLoading ? (
            <div className="space-y-2">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-14 bg-arc-bg-3 rounded-[var(--arc-radius-card)] animate-pulse" />
              ))}
            </div>
          ) : blackouts.length === 0 ? (
            <div className="text-center py-12 text-sm text-arc-text-3">
              No blackout windows configured.
            </div>
          ) : (
            <div className="divide-y divide-arc-border-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
              {blackouts.map((b) => (
                <div key={b.blackout_id} className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                  <div className="flex-1">
                    <p className="text-sm text-arc-text-1 font-medium">
                      {new Date(b.start_date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      {' '}&ndash;{' '}
                      {new Date(b.end_date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                    <p className="text-xs text-arc-text-3">
                      {b.reason || 'No reason'} &middot; {b.resource_name || (b.resource_id ? b.resource_id.slice(0, 8) : 'All resources')}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteBlackout(b.blackout_id)}
                    className="text-xs text-arc-danger/60 hover:text-arc-danger transition-colors"
                    title="Delete blackout"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
