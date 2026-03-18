'use client';

import { useCallback, useEffect, useState } from 'react';
import type { EfosChannelSet, EfosCalibration, EfosColorPolicy, EfosCpc } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, Spinner, TablePanel,
  InlineFormPanel, FormField, inputCls, btnPrimary, btnSuccess, btnDanger, ActionButton, shortHash,
} from './shared';

type SubTab = 'channelsets' | 'calibrations' | 'policies' | 'cpcs';

interface ColorPipelineTabProps {
  onError: (msg: string) => void;
}

export default function ColorPipelineTab({ onError }: ColorPipelineTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('channelsets');

  // ── ChannelSets ────────────────────────────────
  const [channelSets, setChannelSets] = useState<EfosChannelSet[]>([]);
  const [csLoading, setCsLoading] = useState(true);
  const [csFormOpen, setCsFormOpen] = useState(false);
  const [csSubmitting, setCsSubmitting] = useState(false);
  const [csActionId, setCsActionId] = useState<string | null>(null);
  const [csForm, setCsForm] = useState({ name: '', printer_family: '', ink_set: '', payload_json: '' });

  const loadChannelSets = useCallback(async () => {
    setCsLoading(true);
    try {
      const res = await api.efosRip.listChannelSets();
      setChannelSets(res.channelsets);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load channel sets'); }
    finally { setCsLoading(false); }
  }, [onError]);

  // ── Calibrations ───────────────────────────────
  const [calibrations, setCalibrations] = useState<EfosCalibration[]>([]);
  const [calLoading, setCalLoading] = useState(true);
  const [calFormOpen, setCalFormOpen] = useState(false);
  const [calSubmitting, setCalSubmitting] = useState(false);
  const [calActionId, setCalActionId] = useState<string | null>(null);
  const [calForm, setCalForm] = useState({ printer_id: '', media_id: '', ink_set: '', label: '', payload_json: '' });

  const loadCalibrations = useCallback(async () => {
    setCalLoading(true);
    try {
      const res = await api.efosColor.listCalibrations();
      setCalibrations(res.calibrations);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load calibrations'); }
    finally { setCalLoading(false); }
  }, [onError]);

  // ── Policies ───────────────────────────────────
  const [policies, setPolicies] = useState<EfosColorPolicy[]>([]);
  const [polLoading, setPolLoading] = useState(true);
  const [polFormOpen, setPolFormOpen] = useState(false);
  const [polSubmitting, setPolSubmitting] = useState(false);
  const [polActionId, setPolActionId] = useState<string | null>(null);
  const [polForm, setPolForm] = useState({ name: '', description: '', drift_warning_delta_e: 2.0, drift_critical_delta_e: 4.0, auto_block: false });

  const loadPolicies = useCallback(async () => {
    setPolLoading(true);
    try {
      const res = await api.efosColor.listColorPolicies();
      setPolicies(res.policies);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load color policies'); }
    finally { setPolLoading(false); }
  }, [onError]);

  // ── CPCs ───────────────────────────────────────
  const [cpcs, setCpcs] = useState<EfosCpc[]>([]);
  const [cpcLoading, setCpcLoading] = useState(true);
  const [cpcFormOpen, setCpcFormOpen] = useState(false);
  const [cpcSubmitting, setCpcSubmitting] = useState(false);
  const [cpcActionId, setCpcActionId] = useState<string | null>(null);
  const [cpcForm, setCpcForm] = useState({ name: '', channelset_id: '', intent: 'perceptual', bpc: true });

  const loadCpcs = useCallback(async () => {
    setCpcLoading(true);
    try {
      const res = await api.efosColor.listCpcs();
      setCpcs(res.cpcs);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load CPCs'); }
    finally { setCpcLoading(false); }
  }, [onError]);

  // Lazy-load on sub-tab switch
  const [loaded, setLoaded] = useState<Set<SubTab>>(new Set());
  useEffect(() => {
    if (loaded.has(subTab)) return;
    setLoaded((prev) => new Set(prev).add(subTab));
    if (subTab === 'channelsets') loadChannelSets();
    else if (subTab === 'calibrations') loadCalibrations();
    else if (subTab === 'policies') loadPolicies();
    else if (subTab === 'cpcs') loadCpcs();
  }, [subTab, loaded, loadChannelSets, loadCalibrations, loadPolicies, loadCpcs]);

  // ── Handlers ───────────────────────────────────

  const createChannelSet = async () => {
    if (!csForm.name.trim() || !csForm.printer_family.trim() || !csForm.ink_set.trim()) return;
    setCsSubmitting(true);
    try {
      await api.efosRip.createChannelSet({ name: csForm.name.trim(), printer_family: csForm.printer_family.trim(), ink_set: csForm.ink_set.trim(), payload_json: csForm.payload_json || undefined });
      setCsForm({ name: '', printer_family: '', ink_set: '', payload_json: '' });
      setCsFormOpen(false);
      await loadChannelSets();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to create channel set'); }
    finally { setCsSubmitting(false); }
  };

  const approveCS = async (id: string) => { setCsActionId(id); try { await api.efosRip.approveChannelSet(id); await loadChannelSets(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCsActionId(null); } };
  const archiveCS = async (id: string) => { if (!window.confirm('Archive this channel set?')) return; setCsActionId(id); try { await api.efosRip.archiveChannelSet(id); await loadChannelSets(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCsActionId(null); } };

  const createCalibration = async () => {
    if (!calForm.printer_id.trim() || !calForm.media_id.trim() || !calForm.ink_set.trim()) return;
    setCalSubmitting(true);
    try {
      await api.efosColor.createCalibration({ printer_id: calForm.printer_id.trim(), media_id: calForm.media_id.trim(), ink_set: calForm.ink_set.trim(), label: calForm.label || undefined, payload_json: calForm.payload_json || undefined });
      setCalForm({ printer_id: '', media_id: '', ink_set: '', label: '', payload_json: '' });
      setCalFormOpen(false);
      await loadCalibrations();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to create calibration'); }
    finally { setCalSubmitting(false); }
  };

  const approveCal = async (id: string) => { setCalActionId(id); try { await api.efosColor.approveCalibration(id); await loadCalibrations(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCalActionId(null); } };
  const archiveCal = async (id: string) => { if (!window.confirm('Archive this calibration?')) return; setCalActionId(id); try { await api.efosColor.archiveCalibration(id); await loadCalibrations(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCalActionId(null); } };

  const createPolicy = async () => {
    if (!polForm.name.trim()) return;
    setPolSubmitting(true);
    try {
      await api.efosColor.createColorPolicy({ name: polForm.name.trim(), description: polForm.description || undefined, drift_warning_delta_e: polForm.drift_warning_delta_e, drift_critical_delta_e: polForm.drift_critical_delta_e, auto_block: polForm.auto_block });
      setPolForm({ name: '', description: '', drift_warning_delta_e: 2.0, drift_critical_delta_e: 4.0, auto_block: false });
      setPolFormOpen(false);
      await loadPolicies();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to create policy'); }
    finally { setPolSubmitting(false); }
  };

  const activatePolicy = async (id: string) => { setPolActionId(id); try { await api.efosColor.activateColorPolicy(id); await loadPolicies(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setPolActionId(null); } };
  const retirePolicy = async (id: string) => { if (!window.confirm('Retire this color policy?')) return; setPolActionId(id); try { await api.efosColor.retireColorPolicy(id); await loadPolicies(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setPolActionId(null); } };

  const createCpc = async () => {
    if (!cpcForm.name.trim() || !cpcForm.channelset_id.trim()) return;
    setCpcSubmitting(true);
    try {
      await api.efosColor.createCpc({ name: cpcForm.name.trim(), channelset_id: cpcForm.channelset_id.trim(), intent: cpcForm.intent, bpc: cpcForm.bpc });
      setCpcForm({ name: '', channelset_id: '', intent: 'perceptual', bpc: true });
      setCpcFormOpen(false);
      await loadCpcs();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to create CPC'); }
    finally { setCpcSubmitting(false); }
  };

  const approveCpc = async (id: string) => { setCpcActionId(id); try { await api.efosColor.approveCpc(id); await loadCpcs(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCpcActionId(null); } };
  const archiveCpc = async (id: string) => { if (!window.confirm('Archive this CPC?')) return; setCpcActionId(id); try { await api.efosColor.archiveCpc(id); await loadCpcs(); } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); } finally { setCpcActionId(null); } };

  // ── Sub-tab nav ────────────────────────────────

  const SUB_TABS: { key: SubTab; label: string }[] = [
    { key: 'channelsets', label: 'ChannelSets' },
    { key: 'calibrations', label: 'Calibrations' },
    { key: 'policies', label: 'Policies' },
    { key: 'cpcs', label: 'CPCs' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-1 bg-arc-bg-1 rounded-[var(--arc-radius-card)] p-1 w-fit">
        {SUB_TABS.map(({ key, label }) => (
          <button key={key} onClick={() => setSubTab(key)} className={`px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] transition-colors ${subTab === key ? 'bg-arc-bg-2 text-arc-text-1 shadow-sm' : 'text-arc-text-3 hover:text-arc-text-2'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* ChannelSets */}
      {subTab === 'channelsets' && (csLoading ? <Spinner /> : (
        <>
          <InlineFormPanel title="Create ChannelSet" open={csFormOpen} onToggle={() => setCsFormOpen(!csFormOpen)}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <FormField label="Name"><input className={inputCls} value={csForm.name} onChange={(e) => setCsForm({ ...csForm, name: e.target.value })} placeholder="CMYK-8ch-P9570" /></FormField>
              <FormField label="Printer Family"><input className={inputCls} value={csForm.printer_family} onChange={(e) => setCsForm({ ...csForm, printer_family: e.target.value })} placeholder="Epson P9570" /></FormField>
              <FormField label="Ink Set"><input className={inputCls} value={csForm.ink_set} onChange={(e) => setCsForm({ ...csForm, ink_set: e.target.value })} placeholder="CMYK+LcLmLkLlk" /></FormField>
            </div>
            <FormField label="Payload JSON (optional)">
              <textarea className={`${inputCls} h-20 font-mono text-xs`} value={csForm.payload_json} onChange={(e) => setCsForm({ ...csForm, payload_json: e.target.value })} />
            </FormField>
            <div className="flex justify-end pt-2">
              <button onClick={createChannelSet} disabled={csSubmitting} className={btnPrimary}>{csSubmitting ? 'Creating\u2026' : 'Create ChannelSet'}</button>
            </div>
          </InlineFormPanel>

          <TablePanel title="ChannelSets" count={channelSets.length}>
            <table className="min-w-full">
              <thead><tr className="border-b border-arc-border-1">
                {['ID', 'Name', 'Printer Family', 'Ink Set', 'SHA256', 'Status', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr></thead>
              <tbody>
                {channelSets.length === 0 ? <EmptyRow colSpan={7} message="No channel sets." /> : channelSets.map((cs, i) => (
                  <tr key={cs.channelset_id} className={rowCls(i)}>
                    <td className={`${TD} font-mono text-xs text-arc-text-1`}>{cs.channelset_id}</td>
                    <td className={`${TD} text-arc-text-2`}>{cs.name}</td>
                    <td className={`${TD} text-arc-text-2`}>{cs.printer_family}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{cs.ink_set}</td>
                    <td className={`${TD} font-mono text-xs text-arc-text-3`}>{shortHash(cs.channelset_sha256 ?? '')}</td>
                    <td className={TD}><StatusBadge status={cs.status} /></td>
                    <td className={`${TD} space-x-1`}>
                      {cs.status === 'draft' && <ActionButton label="Approve" submitting={csActionId === cs.channelset_id} onClick={() => approveCS(cs.channelset_id)} className={btnSuccess} />}
                      {cs.status !== 'archived' && <ActionButton label="Archive" submitting={csActionId === cs.channelset_id} onClick={() => archiveCS(cs.channelset_id)} className={btnDanger} confirm="Archive this channel set?" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      ))}

      {/* Calibrations */}
      {subTab === 'calibrations' && (calLoading ? <Spinner /> : (
        <>
          <InlineFormPanel title="Create Calibration" open={calFormOpen} onToggle={() => setCalFormOpen(!calFormOpen)}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <FormField label="Printer ID"><input className={inputCls} value={calForm.printer_id} onChange={(e) => setCalForm({ ...calForm, printer_id: e.target.value })} placeholder="P_AQ64_01" /></FormField>
              <FormField label="Media ID"><input className={inputCls} value={calForm.media_id} onChange={(e) => setCalForm({ ...calForm, media_id: e.target.value })} placeholder="media-uuid" /></FormField>
              <FormField label="Ink Set"><input className={inputCls} value={calForm.ink_set} onChange={(e) => setCalForm({ ...calForm, ink_set: e.target.value })} placeholder="CMYK+LcLmLkLlk" /></FormField>
              <FormField label="Label"><input className={inputCls} value={calForm.label} onChange={(e) => setCalForm({ ...calForm, label: e.target.value })} placeholder="Optional label" /></FormField>
            </div>
            <FormField label="Payload JSON (optional)">
              <textarea className={`${inputCls} h-20 font-mono text-xs`} value={calForm.payload_json} onChange={(e) => setCalForm({ ...calForm, payload_json: e.target.value })} />
            </FormField>
            <div className="flex justify-end pt-2">
              <button onClick={createCalibration} disabled={calSubmitting} className={btnPrimary}>{calSubmitting ? 'Creating\u2026' : 'Create Calibration'}</button>
            </div>
          </InlineFormPanel>

          <TablePanel title="Calibrations" count={calibrations.length}>
            <table className="min-w-full">
              <thead><tr className="border-b border-arc-border-1">
                {['ID', 'Printer', 'Media', 'Ink Set', 'Label', 'SHA256', 'Status', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr></thead>
              <tbody>
                {calibrations.length === 0 ? <EmptyRow colSpan={8} message="No calibrations." /> : calibrations.map((c, i) => (
                  <tr key={c.calibration_id} className={rowCls(i)}>
                    <td className={`${TD} font-mono text-xs text-arc-text-1`}>{c.calibration_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{c.printer_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{c.media_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{c.ink_set}</td>
                    <td className={`${TD} text-arc-text-2`}>{c.label ?? '\u2014'}</td>
                    <td className={`${TD} font-mono text-xs text-arc-text-3`}>{shortHash(c.calibration_sha256 ?? '')}</td>
                    <td className={TD}><StatusBadge status={c.status} /></td>
                    <td className={`${TD} space-x-1`}>
                      {c.status === 'draft' && <ActionButton label="Approve" submitting={calActionId === c.calibration_id} onClick={() => approveCal(c.calibration_id)} className={btnSuccess} />}
                      {c.status !== 'archived' && <ActionButton label="Archive" submitting={calActionId === c.calibration_id} onClick={() => archiveCal(c.calibration_id)} className={btnDanger} confirm="Archive this calibration?" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      ))}

      {/* Policies */}
      {subTab === 'policies' && (polLoading ? <Spinner /> : (
        <>
          <InlineFormPanel title="Create Color Policy" open={polFormOpen} onToggle={() => setPolFormOpen(!polFormOpen)}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <FormField label="Name"><input className={inputCls} value={polForm.name} onChange={(e) => setPolForm({ ...polForm, name: e.target.value })} placeholder="Standard QA Policy" /></FormField>
              <FormField label="Drift Warning \u0394E"><input type="number" step="0.1" className={inputCls} value={polForm.drift_warning_delta_e} onChange={(e) => setPolForm({ ...polForm, drift_warning_delta_e: Number(e.target.value) })} /></FormField>
              <FormField label="Drift Critical \u0394E"><input type="number" step="0.1" className={inputCls} value={polForm.drift_critical_delta_e} onChange={(e) => setPolForm({ ...polForm, drift_critical_delta_e: Number(e.target.value) })} /></FormField>
              <FormField label="Description"><input className={inputCls} value={polForm.description} onChange={(e) => setPolForm({ ...polForm, description: e.target.value })} placeholder="Optional" /></FormField>
              <FormField label="Auto-Block">
                <label className="flex items-center gap-2 mt-1">
                  <input type="checkbox" checked={polForm.auto_block} onChange={(e) => setPolForm({ ...polForm, auto_block: e.target.checked })} className="accent-arc-gold-1" />
                  <span className="text-sm text-arc-text-2">Block printer when critical</span>
                </label>
              </FormField>
            </div>
            <div className="flex justify-end pt-2">
              <button onClick={createPolicy} disabled={polSubmitting} className={btnPrimary}>{polSubmitting ? 'Creating\u2026' : 'Create Policy'}</button>
            </div>
          </InlineFormPanel>

          <TablePanel title="Color Policies" count={policies.length}>
            <table className="min-w-full">
              <thead><tr className="border-b border-arc-border-1">
                {['ID', 'Name', 'Warning \u0394E', 'Critical \u0394E', 'Auto-Block', 'Status', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr></thead>
              <tbody>
                {policies.length === 0 ? <EmptyRow colSpan={7} message="No color policies." /> : policies.map((p, i) => (
                  <tr key={p.policy_id} className={rowCls(i)}>
                    <td className={`${TD} font-mono text-xs text-arc-text-1`}>{p.policy_id}</td>
                    <td className={`${TD} text-arc-text-2`}>{p.name}</td>
                    <td className={`${TD} text-arc-text-2 tabular-nums`}>{p.drift_warning_delta_e}</td>
                    <td className={`${TD} text-arc-text-2 tabular-nums`}>{p.drift_critical_delta_e}</td>
                    <td className={TD}>{p.auto_block ? <span className="text-arc-danger text-xs font-semibold">YES</span> : <span className="text-arc-text-3 text-xs">no</span>}</td>
                    <td className={TD}><StatusBadge status={p.status} /></td>
                    <td className={`${TD} space-x-1`}>
                      {p.status === 'draft' && <ActionButton label="Activate" submitting={polActionId === p.policy_id} onClick={() => activatePolicy(p.policy_id)} className={btnSuccess} />}
                      {p.status === 'active' && <ActionButton label="Retire" submitting={polActionId === p.policy_id} onClick={() => retirePolicy(p.policy_id)} className={btnDanger} confirm="Retire this color policy?" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      ))}

      {/* CPCs */}
      {subTab === 'cpcs' && (cpcLoading ? <Spinner /> : (
        <>
          <InlineFormPanel title="Create CPC" open={cpcFormOpen} onToggle={() => setCpcFormOpen(!cpcFormOpen)}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <FormField label="Name"><input className={inputCls} value={cpcForm.name} onChange={(e) => setCpcForm({ ...cpcForm, name: e.target.value })} placeholder="P9570-Perceptual-BPC" /></FormField>
              <FormField label="ChannelSet ID"><input className={inputCls} value={cpcForm.channelset_id} onChange={(e) => setCpcForm({ ...cpcForm, channelset_id: e.target.value })} placeholder="channelset-uuid" /></FormField>
              <FormField label="Intent">
                <select className={inputCls} value={cpcForm.intent} onChange={(e) => setCpcForm({ ...cpcForm, intent: e.target.value })}>
                  <option value="perceptual">Perceptual</option>
                  <option value="relative_colorimetric">Relative Colorimetric</option>
                  <option value="absolute_colorimetric">Absolute Colorimetric</option>
                  <option value="saturation">Saturation</option>
                </select>
              </FormField>
              <FormField label="Black Point Compensation">
                <label className="flex items-center gap-2 mt-1">
                  <input type="checkbox" checked={cpcForm.bpc} onChange={(e) => setCpcForm({ ...cpcForm, bpc: e.target.checked })} className="accent-arc-gold-1" />
                  <span className="text-sm text-arc-text-2">Enable BPC</span>
                </label>
              </FormField>
            </div>
            <div className="flex justify-end pt-2">
              <button onClick={createCpc} disabled={cpcSubmitting} className={btnPrimary}>{cpcSubmitting ? 'Creating\u2026' : 'Create CPC'}</button>
            </div>
          </InlineFormPanel>

          <TablePanel title="Color Pipeline Configurations" count={cpcs.length}>
            <table className="min-w-full">
              <thead><tr className="border-b border-arc-border-1">
                {['ID', 'Name', 'ChannelSet', 'Intent', 'BPC', 'SHA256', 'Status', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr></thead>
              <tbody>
                {cpcs.length === 0 ? <EmptyRow colSpan={8} message="No CPCs." /> : cpcs.map((c, i) => (
                  <tr key={c.cpc_id} className={rowCls(i)}>
                    <td className={`${TD} font-mono text-xs text-arc-text-1`}>{c.cpc_id}</td>
                    <td className={`${TD} text-arc-text-2`}>{c.name}</td>
                    <td className={`${TD} font-mono text-xs text-arc-text-3`}>{c.channelset_id}</td>
                    <td className={`${TD} text-arc-text-2`}>{c.intent}</td>
                    <td className={TD}>{c.bpc ? <span className="text-arc-success text-xs">Yes</span> : <span className="text-arc-text-3 text-xs">No</span>}</td>
                    <td className={`${TD} font-mono text-xs text-arc-text-3`}>{shortHash(c.cpc_sha256 ?? '')}</td>
                    <td className={TD}><StatusBadge status={c.status} /></td>
                    <td className={`${TD} space-x-1`}>
                      {c.status === 'draft' && <ActionButton label="Approve" submitting={cpcActionId === c.cpc_id} onClick={() => approveCpc(c.cpc_id)} className={btnSuccess} />}
                      {c.status !== 'archived' && <ActionButton label="Archive" submitting={cpcActionId === c.cpc_id} onClick={() => archiveCpc(c.cpc_id)} className={btnDanger} confirm="Archive this CPC?" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      ))}
    </div>
  );
}
