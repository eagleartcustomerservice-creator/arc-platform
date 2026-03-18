'use client';

import { useCallback, useEffect, useState } from 'react';
import type { EfosTransportProfile, EfosPreflightResult } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, Spinner, TablePanel, PillFilter,
  InlineFormPanel, FormField, inputCls, btnPrimary, btnSuccess, btnDanger, ActionButton,
} from './shared';

type Filter = 'all' | 'active' | 'draft' | 'deprecated';

interface TransportTabProps {
  onError: (msg: string) => void;
}

export default function TransportTab({ onError }: TransportTabProps) {
  const [profiles, setProfiles] = useState<EfosTransportProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [preflightResult, setPreflightResult] = useState<EfosPreflightResult | null>(null);

  const [form, setForm] = useState({
    printer_model: '',
    driver: 'cups',
    connection: 'network',
    media_key: '',
    dpi_x: 720,
    dpi_y: 720,
    raster_format: 'rgb16',
    description: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.efosRip.listTransportProfiles();
      setProfiles(result.profiles);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load transport profiles');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { load(); }, [load]);

  const filtered = filter === 'all' ? profiles : profiles.filter((p) => p.status === filter);

  const handleCreate = async () => {
    if (!form.printer_model.trim() || !form.media_key.trim()) return;
    setSubmitting(true);
    try {
      await api.efosRip.createTransportProfile({
        printer_model: form.printer_model.trim(),
        driver: form.driver,
        connection: form.connection,
        media_key: form.media_key.trim(),
        dpi_x: form.dpi_x,
        dpi_y: form.dpi_y,
        raster_format: form.raster_format,
        description: form.description || undefined,
      });
      setForm({ printer_model: '', driver: 'cups', connection: 'network', media_key: '', dpi_x: 720, dpi_y: 720, raster_format: 'rgb16', description: '' });
      setShowForm(false);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create transport profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async (id: string) => {
    setActionId(id);
    try {
      await api.efosRip.activateProfile(id);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to activate profile');
    } finally {
      setActionId(null);
    }
  };

  const handleDeprecate = async (id: string) => {
    if (!window.confirm('Deprecate this transport profile? Active print jobs using it will be unaffected.')) return;
    setActionId(id);
    try {
      await api.efosRip.deprecateProfile(id);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to deprecate profile');
    } finally {
      setActionId(null);
    }
  };

  const handlePreflight = async (id: string) => {
    setActionId(id);
    setPreflightResult(null);
    try {
      const result = await api.efosRip.preflightProfile(id);
      setPreflightResult(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Preflight check failed');
    } finally {
      setActionId(null);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <PillFilter label="Filter" options={['all', 'active', 'draft', 'deprecated'] as Filter[]} value={filter} onChange={setFilter} />

      <InlineFormPanel title="Create Transport Profile" open={showForm} onToggle={() => setShowForm(!showForm)}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FormField label="Printer Model">
            <input className={inputCls} value={form.printer_model} onChange={(e) => setForm({ ...form, printer_model: e.target.value })} placeholder="Epson P9570" />
          </FormField>
          <FormField label="Driver">
            <select className={inputCls} value={form.driver} onChange={(e) => setForm({ ...form, driver: e.target.value })}>
              <option value="cups">CUPS</option>
              <option value="epson_sdk">Epson SDK</option>
              <option value="direct">Direct</option>
            </select>
          </FormField>
          <FormField label="Connection">
            <select className={inputCls} value={form.connection} onChange={(e) => setForm({ ...form, connection: e.target.value })}>
              <option value="network">Network</option>
              <option value="usb">USB</option>
              <option value="serial">Serial</option>
            </select>
          </FormField>
          <FormField label="Media Key">
            <input className={inputCls} value={form.media_key} onChange={(e) => setForm({ ...form, media_key: e.target.value })} placeholder="FAM-SMOOTH" />
          </FormField>
          <FormField label="DPI X">
            <input type="number" className={inputCls} value={form.dpi_x} onChange={(e) => setForm({ ...form, dpi_x: Number(e.target.value) })} />
          </FormField>
          <FormField label="DPI Y">
            <input type="number" className={inputCls} value={form.dpi_y} onChange={(e) => setForm({ ...form, dpi_y: Number(e.target.value) })} />
          </FormField>
          <FormField label="Raster Format">
            <select className={inputCls} value={form.raster_format} onChange={(e) => setForm({ ...form, raster_format: e.target.value })}>
              <option value="rgb16">RGB 16-bit</option>
              <option value="rgb8">RGB 8-bit</option>
              <option value="cmyk8">CMYK 8-bit</option>
            </select>
          </FormField>
          <FormField label="Description">
            <input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional" />
          </FormField>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={handleCreate} disabled={submitting || !form.printer_model.trim() || !form.media_key.trim()} className={btnPrimary}>
            {submitting ? 'Creating\u2026' : 'Create Profile'}
          </button>
        </div>
      </InlineFormPanel>

      {/* Preflight result */}
      {preflightResult && (
        <div className={`rounded-[var(--arc-radius-card)] border p-4 text-sm ${preflightResult.all_passed ? 'border-arc-success/30 bg-arc-success-dim' : 'border-arc-danger/30 bg-arc-danger-dim'}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold">{preflightResult.all_passed ? 'All gates passed' : 'Preflight failed'}</span>
            <button onClick={() => setPreflightResult(null)} className="text-xs underline hover:no-underline">dismiss</button>
          </div>
          <div className="space-y-1">
            {preflightResult.gates.map((g, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className={g.pass ? 'text-arc-success' : 'text-arc-danger'}>{g.pass ? '\u2713' : '\u2717'}</span>
                <span className="font-mono">{g.gate}</span>
                <span className="text-arc-text-3">{g.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <TablePanel
        title="Transport Profiles"
        count={filtered.length}
        rightContent={<button onClick={load} className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">Refresh</button>}
      >
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Profile ID', 'Printer Model', 'Driver', 'Connection', 'Media Key', 'DPI', 'Format', 'ICC Profile', 'Status', 'Actions'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? <EmptyRow colSpan={10} message="No transport profiles found." /> : filtered.map((p, i) => (
              <tr key={p.transport_profile_id} className={rowCls(i)}>
                <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{p.transport_profile_id}</td>
                <td className={`${TD} text-arc-text-2`}>{p.printer_model}</td>
                <td className={`${TD} text-arc-text-2 text-xs`}>{p.driver}</td>
                <td className={`${TD} text-arc-text-2`}>
                  <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 ${p.connection === 'network' ? 'bg-arc-info' : p.connection === 'usb' ? 'bg-arc-warning' : 'bg-arc-text-3'}`} />
                  {p.connection}
                </td>
                <td className={`${TD} text-arc-text-2 text-xs`}>{p.media_key}</td>
                <td className={`${TD} text-arc-text-2 tabular-nums`}>{p.dpi_x}x{p.dpi_y}</td>
                <td className={`${TD} text-arc-text-2 text-xs font-mono`}>{p.raster_format}</td>
                <td className={`${TD} text-arc-text-2 text-xs`}>{p.media_icc_profile_id ?? '\u2014'}</td>
                <td className={TD}><StatusBadge status={p.status} /></td>
                <td className={`${TD} space-x-1`}>
                  {p.status === 'draft' && (
                    <ActionButton label="Activate" submitting={actionId === p.transport_profile_id} onClick={() => handleActivate(p.transport_profile_id)} className={btnSuccess} />
                  )}
                  {p.status === 'active' && (
                    <ActionButton label="Deprecate" submitting={actionId === p.transport_profile_id} onClick={() => handleDeprecate(p.transport_profile_id)} className={btnDanger} confirm="Deprecate this transport profile?" />
                  )}
                  <button onClick={() => handlePreflight(p.transport_profile_id)} disabled={actionId === p.transport_profile_id} className="px-3 py-1 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-info/10 text-arc-info border border-arc-info/30 hover:bg-arc-info/20 transition-colors">
                    Preflight
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>
    </div>
  );
}
