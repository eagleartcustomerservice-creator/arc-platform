'use client';

import { useState } from 'react';
import type { EagleEfosPresetBundle } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, TablePanel, PillFilter,
  InlineFormPanel, FormField, inputCls, btnPrimary, shortHash, parseAllowedMedia,
} from './shared';

type Filter = 'all' | 'active';

interface PresetsTabProps {
  bundles: EagleEfosPresetBundle[];
  onRefresh: () => void;
  onError: (msg: string) => void;
}

export default function PresetsTab({ bundles, onRefresh, onError }: PresetsTabProps) {
  const [filter, setFilter] = useState<Filter>('active');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    preset_id: '',
    lane: 'AQ',
    printer_class: 'AQ64',
    version: 1,
    allowed_media_skus: '',
  });

  const filtered = filter === 'all' ? bundles : bundles.filter((b) => b.status === filter);

  const handlePublish = async () => {
    if (!form.preset_id.trim()) return;
    setSubmitting(true);
    try {
      const skus = form.allowed_media_skus
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.adminEagle.publishPresetBundle({
        preset_id: form.preset_id.trim(),
        lane: form.lane,
        printer_class: form.printer_class,
        version: form.version,
        allowed_media_skus: skus.length > 0 ? skus : undefined,
      });
      setForm({ preset_id: '', lane: 'AQ', printer_class: 'AQ64', version: 1, allowed_media_skus: '' });
      setShowForm(false);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to publish preset bundle');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PillFilter label="Filter" options={['all', 'active'] as Filter[]} value={filter} onChange={setFilter} />

      <InlineFormPanel title="Publish Preset Bundle" open={showForm} onToggle={() => setShowForm(!showForm)}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FormField label="Preset ID">
            <input className={inputCls} value={form.preset_id} onChange={(e) => setForm({ ...form, preset_id: e.target.value })} placeholder="AQ64_PRESET_BUNDLE_STD" />
          </FormField>
          <FormField label="Lane">
            <select className={inputCls} value={form.lane} onChange={(e) => setForm({ ...form, lane: e.target.value })}>
              <option value="AQ">AQ</option>
              <option value="LF">LF</option>
            </select>
          </FormField>
          <FormField label="Printer Class">
            <select className={inputCls} value={form.printer_class} onChange={(e) => setForm({ ...form, printer_class: e.target.value })}>
              <option value="AQ64">AQ64</option>
              <option value="LF44">LF44</option>
              <option value="LF64">LF64</option>
            </select>
          </FormField>
          <FormField label="Version">
            <input type="number" className={inputCls} value={form.version} min={1} onChange={(e) => setForm({ ...form, version: Number(e.target.value) })} />
          </FormField>
          <FormField label="Allowed Media SKUs (comma-separated)">
            <input className={inputCls} value={form.allowed_media_skus} onChange={(e) => setForm({ ...form, allowed_media_skus: e.target.value })} placeholder="AQ_MEDIA_EPSON_ENHANCED_MATTE, AQ_MEDIA_MOAB_LUSTER" />
          </FormField>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={handlePublish} disabled={submitting || !form.preset_id.trim()} className={btnPrimary}>
            {submitting ? 'Publishing\u2026' : 'Publish Bundle'}
          </button>
        </div>
      </InlineFormPanel>

      <TablePanel title="Preset Bundles" count={filtered.length}>
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Preset ID', 'Lane', 'Printer Class', 'Version', 'Allowed Media', 'Bundle Hash', 'Status', 'Created'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? <EmptyRow colSpan={8} message="No preset bundles found." /> : filtered.map((b, i) => {
              const media = parseAllowedMedia(b.allowed_media_skus_json);
              return (
                <tr key={`${b.preset_id}_${b.version}`} className={rowCls(i)}>
                  <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{b.preset_id}</td>
                  <td className={`${TD} text-arc-text-2`}>
                    <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${b.lane === 'AQ' ? 'bg-arc-info' : 'bg-arc-warning'}`} />
                    {b.lane}
                  </td>
                  <td className={`${TD} text-arc-text-2`}>{b.printer_class}</td>
                  <td className={`${TD} text-arc-text-2 tabular-nums`}>v{b.version}</td>
                  <td className={TD}>
                    <div className="flex flex-wrap gap-1">
                      {media.length === 0
                        ? <span className="text-arc-text-3 text-xs">none</span>
                        : media.map((sku) => (
                          <span key={sku} className="inline-flex items-center rounded bg-arc-bg-3 px-1.5 py-0.5 text-[10px] font-mono text-arc-text-2">
                            {sku}
                          </span>
                        ))
                      }
                    </div>
                  </td>
                  <td className={`${TD} text-arc-text-2 font-mono text-xs`}>{shortHash(b.bundle_hash)}</td>
                  <td className={TD}><StatusBadge status={b.status} /></td>
                  <td className={`${TD} text-xs text-arc-text-3`}>{new Date(b.created_at).toLocaleDateString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TablePanel>
    </div>
  );
}
