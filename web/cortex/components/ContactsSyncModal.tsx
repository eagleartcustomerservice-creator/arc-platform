'use client';

import { useState, useEffect } from 'react';
import { SyncPreview, SyncApplyResult } from '@/lib/personalAI/contactsClient';
import { UseContactsReturn } from '@/lib/personalAI/useContacts';

interface Props {
  getSyncPreview: UseContactsReturn['getSyncPreview'];
  applySync: UseContactsReturn['applySync'];
  onClose: () => void;
}

export function ContactsSyncModal({ getSyncPreview, applySync, onClose }: Props) {
  const [preview, setPreview] = useState<SyncPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importNew, setImportNew] = useState(true);
  const [applyUpdates, setApplyUpdates] = useState(true);
  // keyed by local contact id → 'merge' | 'skip'
  const [mergeDecisions, setMergeDecisions] = useState<Record<string, 'merge' | 'skip'>>({});
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<SyncApplyResult | null>(null);

  useEffect(() => {
    getSyncPreview()
      .then(setPreview)
      .catch(e => setLoadError(e instanceof Error ? e.message : String(e)));
  }, [getSyncPreview]);

  const allDuplicatesResolved =
    preview !== null &&
    preview.duplicates.every(d => mergeDecisions[d.local.id] !== undefined);

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    try {
      const mergeIds: [string, string][] = preview.duplicates
        .filter(d => mergeDecisions[d.local.id] === 'merge')
        .filter(d => d.google.google_resource_name)
        .map(d => [d.local.id, d.google.google_resource_name!]);
      const res = await applySync({ import_new: importNew, apply_updates: applyUpdates, merge_ids: mergeIds });
      setResult(res);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60">
      <div className="w-[480px] bg-[#14151a] border border-white/10 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <span className="text-sm font-semibold text-white/80">Sync with Google Contacts</span>
          <button onClick={onClose} className="text-white/30 hover:text-white/60 text-lg leading-none">×</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!preview && !loadError && (
            <p className="text-white/40 text-sm text-center py-6">Loading preview…</p>
          )}
          {loadError && (
            <p className="text-red-400 text-sm">{loadError}</p>
          )}
          {result && (
            <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/20 px-4 py-3 text-sm text-cyan-300">
              Done — {result.imported} imported, {result.updated} updated, {result.merged} merged.
            </div>
          )}
          {preview && !result && (
            <>
              {/* Summary counts */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { count: preview.new.length, label: 'New', color: 'text-cyan-400 border-cyan-500/30 bg-cyan-500/8' },
                  { count: preview.updated.length, label: 'Updated', color: 'text-amber-400 border-amber-500/30 bg-amber-500/8' },
                  { count: preview.duplicates.length, label: 'Duplicate', color: 'text-rose-400 border-rose-500/30 bg-rose-500/8' },
                  { count: preview.unchanged_count, label: 'No change', color: 'text-white/25 border-white/8 bg-white/3' },
                ].map(({ count, label, color }) => (
                  <div key={label} className={`rounded-lg border ${color} p-3 text-center`}>
                    <div className="text-xl font-semibold">{count}</div>
                    <div className="text-[11px] text-white/40 mt-0.5">{label}</div>
                  </div>
                ))}
              </div>

              {/* Toggles */}
              <div className="space-y-2">
                {[
                  { label: 'Import new contacts', value: importNew, set: setImportNew },
                  { label: 'Apply updates to existing', value: applyUpdates, set: setApplyUpdates },
                ].map(({ label, value, set }) => (
                  <div key={label} className="flex items-center justify-between bg-white/3 border border-white/8 rounded-lg px-4 py-2.5">
                    <span className="text-sm text-white/60">{label}</span>
                    <button
                      onClick={() => set(!value)}
                      className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                        value
                          ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400'
                          : 'bg-white/5 border-white/10 text-white/30'
                      }`}
                    >
                      {value ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ))}
                {preview.duplicates.length > 0 && (
                  <div className="flex items-center justify-between bg-white/3 border border-white/8 rounded-lg px-4 py-2.5">
                    <span className="text-sm text-white/60">Review duplicates manually</span>
                    <span className={`text-xs px-3 py-1 rounded-full border ${
                      allDuplicatesResolved
                        ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                    }`}>
                      {allDuplicatesResolved ? 'Resolved' : `${preview.duplicates.filter(d => !mergeDecisions[d.local.id]).length} pending`}
                    </span>
                  </div>
                )}
              </div>

              {/* Duplicate pairs */}
              {preview.duplicates.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-white/30 uppercase tracking-wide">Duplicate review</p>
                  {preview.duplicates.map(d => (
                    <div key={d.local.id} className="bg-rose-500/5 border border-rose-500/20 rounded-lg px-4 py-3">
                      <div className="text-xs text-white/60 mb-1">
                        <span className="text-white/40">Local:</span> {d.local.name} · {d.local.emails[0]?.value ?? '—'}
                      </div>
                      <div className="text-xs text-white/60 mb-2">
                        <span className="text-white/40">Google:</span> {d.google.name} · {d.google.emails[0]?.value ?? '—'}
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setMergeDecisions(prev => ({ ...prev, [d.local.id]: 'merge' }))}
                          className={`text-xs px-3 py-1 rounded border transition-colors ${
                            mergeDecisions[d.local.id] === 'merge'
                              ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                              : 'border-white/15 text-white/40 hover:text-cyan-400 hover:border-cyan-500/30'
                          }`}
                        >
                          Merge
                        </button>
                        <button
                          onClick={() => setMergeDecisions(prev => ({ ...prev, [d.local.id]: 'skip' }))}
                          className={`text-xs px-3 py-1 rounded border transition-colors ${
                            mergeDecisions[d.local.id] === 'skip'
                              ? 'bg-white/10 border-white/20 text-white/50'
                              : 'border-white/15 text-white/40 hover:text-white/60'
                          }`}
                        >
                          Skip
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-white/10">
          <button onClick={onClose} className="text-sm text-white/40 hover:text-white/60 px-4 py-2">
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && (
            <button
              onClick={handleApply}
              disabled={applying || !preview || !allDuplicatesResolved}
              className="text-sm px-4 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {applying ? 'Applying…' : 'Apply'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
