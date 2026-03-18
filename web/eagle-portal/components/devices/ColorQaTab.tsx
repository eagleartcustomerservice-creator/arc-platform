'use client';

import { useCallback, useEffect, useState } from 'react';
import type { EfosQaRun, EfosDriftState } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, Spinner, TablePanel,
  InlineFormPanel, FormField, inputCls, btnPrimary, btnSuccess, btnDanger, ActionButton,
} from './shared';

type SubTab = 'qa_runs' | 'drift';

interface ColorQaTabProps {
  onError: (msg: string) => void;
}

export default function ColorQaTab({ onError }: ColorQaTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('qa_runs');

  // ── QA Runs ────────────────────────────────────
  const [qaRuns, setQaRuns] = useState<EfosQaRun[]>([]);
  const [qaLoading, setQaLoading] = useState(true);
  const [qaFormOpen, setQaFormOpen] = useState(false);
  const [qaSubmitting, setQaSubmitting] = useState(false);
  const [qaActionId, setQaActionId] = useState<string | null>(null);
  const [qaForm, setQaForm] = useState({ printer_device_id: '', media_sku: '', profile_id: '', pass_threshold: 3.0 });
  const [completeForm, setCompleteForm] = useState({ qa_run_id: '', delta_e_mean: 0, delta_e_max: 0 });

  const loadQaRuns = useCallback(async () => {
    setQaLoading(true);
    try {
      const res = await api.efosColor.listQaRuns();
      setQaRuns(res.qa_runs);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load QA runs'); }
    finally { setQaLoading(false); }
  }, [onError]);

  // ── Drift ──────────────────────────────────────
  const [driftStates, setDriftStates] = useState<EfosDriftState[]>([]);
  const [driftLoading, setDriftLoading] = useState(true);
  const [driftActionKey, setDriftActionKey] = useState<string | null>(null);

  const loadDrift = useCallback(async () => {
    setDriftLoading(true);
    try {
      const res = await api.efosColor.listDrift();
      setDriftStates(res.drift_states);
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to load drift states'); }
    finally { setDriftLoading(false); }
  }, [onError]);

  // Lazy-load
  const [loaded, setLoaded] = useState<Set<SubTab>>(new Set());
  useEffect(() => {
    if (loaded.has(subTab)) return;
    setLoaded((prev) => new Set(prev).add(subTab));
    if (subTab === 'qa_runs') loadQaRuns();
    else if (subTab === 'drift') loadDrift();
  }, [subTab, loaded, loadQaRuns, loadDrift]);

  // ── QA Handlers ────────────────────────────────

  const createQaRun = async () => {
    if (!qaForm.printer_device_id.trim() || !qaForm.media_sku.trim()) return;
    setQaSubmitting(true);
    try {
      await api.efosColor.createQaRun({
        printer_device_id: qaForm.printer_device_id.trim(),
        media_sku: qaForm.media_sku.trim(),
        profile_id: qaForm.profile_id || undefined,
        pass_threshold: qaForm.pass_threshold,
      });
      setQaForm({ printer_device_id: '', media_sku: '', profile_id: '', pass_threshold: 3.0 });
      setQaFormOpen(false);
      await loadQaRuns();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to create QA run'); }
    finally { setQaSubmitting(false); }
  };

  const handleComplete = async () => {
    if (!completeForm.qa_run_id) return;
    setQaActionId(completeForm.qa_run_id);
    try {
      await api.efosColor.completeQaRun(completeForm.qa_run_id, {
        delta_e_mean: completeForm.delta_e_mean,
        delta_e_max: completeForm.delta_e_max,
      });
      setCompleteForm({ qa_run_id: '', delta_e_mean: 0, delta_e_max: 0 });
      await loadQaRuns();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to complete QA run'); }
    finally { setQaActionId(null); }
  };

  const handleFail = async (id: string) => {
    const reason = window.prompt('Reason for failure:');
    if (reason === null) return;
    setQaActionId(id);
    try {
      await api.efosColor.failQaRun(id, reason || undefined);
      await loadQaRuns();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to fail QA run'); }
    finally { setQaActionId(null); }
  };

  const handleResetDrift = async (deviceId: string, mediaSku: string) => {
    const reason = window.prompt('Reason for reset:');
    if (reason === null) return;
    const key = `${deviceId}:${mediaSku}`;
    setDriftActionKey(key);
    try {
      await api.efosColor.resetDrift(deviceId, mediaSku, reason || undefined);
      await loadDrift();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed to reset drift'); }
    finally { setDriftActionKey(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 bg-arc-bg-1 rounded-[var(--arc-radius-card)] p-1 w-fit">
        {([{ key: 'qa_runs' as SubTab, label: 'QA Runs' }, { key: 'drift' as SubTab, label: 'Drift Monitoring' }]).map(({ key, label }) => (
          <button key={key} onClick={() => setSubTab(key)} className={`px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] transition-colors ${subTab === key ? 'bg-arc-bg-2 text-arc-text-1 shadow-sm' : 'text-arc-text-3 hover:text-arc-text-2'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* QA Runs */}
      {subTab === 'qa_runs' && (qaLoading ? <Spinner /> : (
        <>
          <InlineFormPanel title="Create QA Run" open={qaFormOpen} onToggle={() => setQaFormOpen(!qaFormOpen)}>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <FormField label="Device ID"><input className={inputCls} value={qaForm.printer_device_id} onChange={(e) => setQaForm({ ...qaForm, printer_device_id: e.target.value })} placeholder="P_AQ64_01" /></FormField>
              <FormField label="Media SKU"><input className={inputCls} value={qaForm.media_sku} onChange={(e) => setQaForm({ ...qaForm, media_sku: e.target.value })} placeholder="FAM-SMOOTH" /></FormField>
              <FormField label="Profile ID"><input className={inputCls} value={qaForm.profile_id} onChange={(e) => setQaForm({ ...qaForm, profile_id: e.target.value })} placeholder="Optional" /></FormField>
              <FormField label="Pass Threshold (\u0394E)"><input type="number" step="0.1" className={inputCls} value={qaForm.pass_threshold} onChange={(e) => setQaForm({ ...qaForm, pass_threshold: Number(e.target.value) })} /></FormField>
            </div>
            <div className="flex justify-end pt-2">
              <button onClick={createQaRun} disabled={qaSubmitting} className={btnPrimary}>{qaSubmitting ? 'Creating\u2026' : 'Create QA Run'}</button>
            </div>
          </InlineFormPanel>

          {/* Complete form (inline) */}
          {completeForm.qa_run_id && (
            <div className="bg-arc-bg-2 border border-arc-info/30 rounded-[var(--arc-radius-card)] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-arc-text-1">Complete QA Run: <span className="font-mono text-xs">{completeForm.qa_run_id}</span></h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FormField label="Mean \u0394E"><input type="number" step="0.01" className={inputCls} value={completeForm.delta_e_mean} onChange={(e) => setCompleteForm({ ...completeForm, delta_e_mean: Number(e.target.value) })} /></FormField>
                <FormField label="Max \u0394E"><input type="number" step="0.01" className={inputCls} value={completeForm.delta_e_max} onChange={(e) => setCompleteForm({ ...completeForm, delta_e_max: Number(e.target.value) })} /></FormField>
              </div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setCompleteForm({ qa_run_id: '', delta_e_mean: 0, delta_e_max: 0 })} className="px-3 py-1.5 text-xs text-arc-text-3 hover:text-arc-text-2">Cancel</button>
                <button onClick={handleComplete} disabled={qaActionId === completeForm.qa_run_id} className={btnPrimary}>
                  {qaActionId === completeForm.qa_run_id ? 'Submitting\u2026' : 'Submit Measurements'}
                </button>
              </div>
            </div>
          )}

          <TablePanel title="QA Runs" count={qaRuns.length} rightContent={<button onClick={loadQaRuns} className="text-xs text-arc-text-3 hover:text-arc-text-2">Refresh</button>}>
            <table className="min-w-full">
              <thead><tr className="border-b border-arc-border-1">
                {['Run ID', 'Device', 'Media SKU', 'Threshold', 'Mean \u0394E', 'Max \u0394E', 'Passed', 'Status', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr></thead>
              <tbody>
                {qaRuns.length === 0 ? <EmptyRow colSpan={9} message="No QA runs." /> : qaRuns.map((r, i) => (
                  <tr key={r.qa_run_id} className={rowCls(i)}>
                    <td className={`${TD} font-mono text-xs text-arc-text-1`}>{r.qa_run_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{r.printer_device_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{r.media_sku}</td>
                    <td className={`${TD} tabular-nums text-arc-text-2`}>{r.pass_threshold}</td>
                    <td className={`${TD} tabular-nums text-arc-text-2`}>{r.delta_e_mean ?? '\u2014'}</td>
                    <td className={`${TD} tabular-nums text-arc-text-2`}>{r.delta_e_max ?? '\u2014'}</td>
                    <td className={TD}>{r.passed_policy == null ? '\u2014' : r.passed_policy ? <span className="text-arc-success text-xs font-semibold">PASS</span> : <span className="text-arc-danger text-xs font-semibold">FAIL</span>}</td>
                    <td className={TD}><StatusBadge status={r.status} /></td>
                    <td className={`${TD} space-x-1`}>
                      {(r.status === 'pending' || r.status === 'running') && (
                        <>
                          <button onClick={() => setCompleteForm({ qa_run_id: r.qa_run_id, delta_e_mean: 0, delta_e_max: 0 })} className={btnSuccess}>Complete</button>
                          <ActionButton label="Fail" submitting={qaActionId === r.qa_run_id} onClick={() => handleFail(r.qa_run_id)} className={btnDanger} />
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      ))}

      {/* Drift */}
      {subTab === 'drift' && (driftLoading ? <Spinner /> : (
        <TablePanel title="Drift States" count={driftStates.length} rightContent={<button onClick={loadDrift} className="text-xs text-arc-text-3 hover:text-arc-text-2">Refresh</button>}>
          <table className="min-w-full">
            <thead><tr className="border-b border-arc-border-1">
              {['Device', 'Media SKU', 'Status', 'Rolling Mean \u0394E', 'Last QA Run', 'Last Checked', 'Actions'].map((h) => <th key={h} className={TH}>{h}</th>)}
            </tr></thead>
            <tbody>
              {driftStates.length === 0 ? <EmptyRow colSpan={7} message="No drift data." /> : driftStates.map((d, i) => {
                const key = `${d.printer_device_id}:${d.media_sku}`;
                return (
                  <tr key={d.drift_state_id} className={rowCls(i)}>
                    <td className={`${TD} text-arc-text-2 text-xs font-mono`}>{d.printer_device_id}</td>
                    <td className={`${TD} text-arc-text-2 text-xs`}>{d.media_sku}</td>
                    <td className={TD}><StatusBadge status={d.drift_status} /></td>
                    <td className={`${TD} tabular-nums text-arc-text-2`}>{d.rolling_mean_delta_e.toFixed(2)}</td>
                    <td className={`${TD} font-mono text-xs text-arc-text-3`}>{d.last_qa_run_id ?? '\u2014'}</td>
                    <td className={`${TD} text-xs text-arc-text-3`}>{d.last_checked_at ? new Date(d.last_checked_at).toLocaleString() : '\u2014'}</td>
                    <td className={TD}>
                      {(d.drift_status === 'warning' || d.drift_status === 'critical' || d.drift_status === 'blocked') && (
                        <ActionButton label="Reset" submitting={driftActionKey === key} onClick={() => handleResetDrift(d.printer_device_id, d.media_sku)} className={btnSuccess} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TablePanel>
      ))}
    </div>
  );
}
