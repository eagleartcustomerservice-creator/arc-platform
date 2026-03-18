'use client';

import { useCallback, useEffect, useState } from 'react';
import type { EfosMediaSubstrate } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, Spinner, TablePanel,
  InlineFormPanel, FormField, inputCls, btnPrimary,
} from './shared';

interface MediaTabProps {
  onError: (msg: string) => void;
}

export default function MediaTab({ onError }: MediaTabProps) {
  const [media, setMedia] = useState<EfosMediaSubstrate[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Register form
  const [showRegister, setShowRegister] = useState(false);
  const [form, setForm] = useState({ brand: '', name: '', surface: 'matte', thickness_mm: 0.3, weight_gsm: 0, width_mm: 0 });

  // Catalog upsert
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalogJson, setCatalogJson] = useState('[\n  { "media_sku": "FAM-SMOOTH", "display_name": "Fine Art Matte Smooth", "category": "fine_art" }\n]');

  // Aliases upsert
  const [showAliases, setShowAliases] = useState(false);
  const [aliasesJson, setAliasesJson] = useState('[\n  { "alias": "ENHANCED_MATTE", "canonical_sku": "FAM-SMOOTH" }\n]');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.efosRip.listMedia();
      setMedia(result.media);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load media');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { load(); }, [load]);

  const handleRegister = async () => {
    if (!form.brand.trim() || !form.name.trim()) return;
    setSubmitting(true);
    try {
      await api.efosRip.registerMedia({
        brand: form.brand.trim(),
        name: form.name.trim(),
        surface: form.surface,
        thickness_mm: form.thickness_mm,
        weight_gsm: form.weight_gsm || undefined,
        width_mm: form.width_mm || undefined,
      });
      setForm({ brand: '', name: '', surface: 'matte', thickness_mm: 0.3, weight_gsm: 0, width_mm: 0 });
      setShowRegister(false);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register media');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCatalogUpsert = async () => {
    setSubmitting(true);
    try {
      const items = JSON.parse(catalogJson);
      const result = await api.adminEagle.upsertMediaCatalog(items);
      onError(`Catalog upserted: ${result.count} items`); // reuse error banner as notice
      setShowCatalog(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upsert media catalog');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAliasesUpsert = async () => {
    setSubmitting(true);
    try {
      const items = JSON.parse(aliasesJson);
      const result = await api.adminEagle.upsertMediaAliases(items);
      onError(`Aliases upserted: ${result.count} items`);
      setShowAliases(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upsert media aliases');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      {/* Register Physical Media */}
      <InlineFormPanel title="Register Physical Media" open={showRegister} onToggle={() => setShowRegister(!showRegister)}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FormField label="Brand">
            <input className={inputCls} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Epson" />
          </FormField>
          <FormField label="Name">
            <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Enhanced Matte" />
          </FormField>
          <FormField label="Surface">
            <select className={inputCls} value={form.surface} onChange={(e) => setForm({ ...form, surface: e.target.value })}>
              <option value="matte">Matte</option>
              <option value="luster">Luster</option>
              <option value="glossy">Glossy</option>
              <option value="satin">Satin</option>
              <option value="canvas">Canvas</option>
              <option value="baryta">Baryta</option>
            </select>
          </FormField>
          <FormField label="Thickness (mm)">
            <input type="number" step="0.01" className={inputCls} value={form.thickness_mm} onChange={(e) => setForm({ ...form, thickness_mm: Number(e.target.value) })} />
          </FormField>
          <FormField label="Weight (gsm)">
            <input type="number" className={inputCls} value={form.weight_gsm} onChange={(e) => setForm({ ...form, weight_gsm: Number(e.target.value) })} placeholder="Optional" />
          </FormField>
          <FormField label="Width (mm)">
            <input type="number" className={inputCls} value={form.width_mm} onChange={(e) => setForm({ ...form, width_mm: Number(e.target.value) })} placeholder="Optional" />
          </FormField>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={handleRegister} disabled={submitting || !form.brand.trim() || !form.name.trim()} className={btnPrimary}>
            {submitting ? 'Registering\u2026' : 'Register Media'}
          </button>
        </div>
      </InlineFormPanel>

      {/* Physical Media Table */}
      <TablePanel title="Physical Media" count={media.length} rightContent={<button onClick={load} className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">Refresh</button>}>
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Media ID', 'Brand', 'Name', 'Surface', 'Thickness', 'Weight', 'Width', 'Status'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {media.length === 0 ? <EmptyRow colSpan={8} message="No physical media registered." /> : media.map((m, i) => (
              <tr key={m.media_id} className={rowCls(i)}>
                <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{m.media_id}</td>
                <td className={`${TD} text-arc-text-2`}>{m.brand}</td>
                <td className={`${TD} text-arc-text-2`}>{m.name}</td>
                <td className={`${TD} text-arc-text-2`}>{m.surface}</td>
                <td className={`${TD} text-arc-text-2 tabular-nums`}>{m.thickness_mm}mm</td>
                <td className={`${TD} text-arc-text-2 tabular-nums`}>{m.weight_gsm ? `${m.weight_gsm}gsm` : '\u2014'}</td>
                <td className={`${TD} text-arc-text-2 tabular-nums`}>{m.width_mm ? `${m.width_mm}mm` : '\u2014'}</td>
                <td className={TD}><StatusBadge status={m.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>

      {/* Eagle Media Catalog */}
      <InlineFormPanel title="Eagle Media Catalog (Bulk Upsert)" open={showCatalog} onToggle={() => setShowCatalog(!showCatalog)}>
        <FormField label="Catalog Items JSON">
          <textarea className={`${inputCls} h-32 font-mono text-xs`} value={catalogJson} onChange={(e) => setCatalogJson(e.target.value)} />
        </FormField>
        <div className="flex justify-end pt-2">
          <button onClick={handleCatalogUpsert} disabled={submitting} className={btnPrimary}>
            {submitting ? 'Upserting\u2026' : 'Upsert Catalog'}
          </button>
        </div>
      </InlineFormPanel>

      {/* Eagle Media Aliases */}
      <InlineFormPanel title="Eagle Media Aliases (Bulk Upsert)" open={showAliases} onToggle={() => setShowAliases(!showAliases)}>
        <FormField label="Aliases JSON">
          <textarea className={`${inputCls} h-32 font-mono text-xs`} value={aliasesJson} onChange={(e) => setAliasesJson(e.target.value)} />
        </FormField>
        <div className="flex justify-end pt-2">
          <button onClick={handleAliasesUpsert} disabled={submitting} className={btnPrimary}>
            {submitting ? 'Upserting\u2026' : 'Upsert Aliases'}
          </button>
        </div>
      </InlineFormPanel>
    </div>
  );
}
