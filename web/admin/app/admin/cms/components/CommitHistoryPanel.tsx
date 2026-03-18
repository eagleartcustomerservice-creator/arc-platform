'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../../lib/api';

type CommittedRecipe = {
  id: string;
  session_id: string;
  graph_id: string;
  graph_sha256: string;
  recipe_json?: string;
  recipe_hash?: string;
  status: 'draft' | 'committed';
  committed_at: string | null;
  committed_by: string | null;
  commit_message: string | null;
  pipeline_version: string | null;
  adjust_lut_registry_sha256: string | null;
  adjust_lut_registry_json?: string | null;
  created_by: string;
  created_at: string;
};

interface CommitHistoryPanelProps {
  sessionId: string;
  activeRecipeId: string | null;
  onActiveRecipeChange: (recipeId: string) => void;
  onProofEnqueued?: () => void;
}

function shortSha(sha: string | null | undefined, len = 12): string {
  if (!sha) return '—';
  return sha.slice(0, len);
}

function parseOps(recipeJson?: string): Array<{ op: string; params: Record<string, unknown> }> {
  if (!recipeJson) return [];
  try {
    const parsed = JSON.parse(recipeJson);
    return Array.isArray(parsed?.ops) ? parsed.ops : [];
  } catch {
    return [];
  }
}

function parseRegistry(registryJson?: string | null): Array<{ lut_key: string; sha256: string }> {
  if (!registryJson) return [];
  try {
    const parsed = JSON.parse(registryJson);
    return Array.isArray(parsed?.luts) ? parsed.luts : [];
  } catch {
    return [];
  }
}

type DiffResult = {
  added: Array<{ lut_key: string; sha256: string }>;
  removed: Array<{ lut_key: string; sha256: string }>;
  changed: Array<{ lut_key: string; sha256_a: string; sha256_b: string }>;
};

function diffRegistries(a: CommittedRecipe, b: CommittedRecipe): DiffResult {
  const lutsA = parseRegistry(a.adjust_lut_registry_json);
  const lutsB = parseRegistry(b.adjust_lut_registry_json);
  const mapA = new Map(lutsA.map((l) => [l.lut_key, l.sha256]));
  const mapB = new Map(lutsB.map((l) => [l.lut_key, l.sha256]));

  const added: DiffResult['added'] = [];
  const removed: DiffResult['removed'] = [];
  const changed: DiffResult['changed'] = [];

  for (const [key, sha] of mapB) {
    if (!mapA.has(key)) added.push({ lut_key: key, sha256: sha });
    else if (mapA.get(key) !== sha) changed.push({ lut_key: key, sha256_a: mapA.get(key)!, sha256_b: sha });
  }
  for (const [key, sha] of mapA) {
    if (!mapB.has(key)) removed.push({ lut_key: key, sha256: sha });
  }

  return { added, removed, changed };
}

function diffOps(a: CommittedRecipe, b: CommittedRecipe) {
  const opsA = parseOps(a.recipe_json);
  const opsB = parseOps(b.recipe_json);
  const setA = new Set(opsA.map((o) => o.op));
  const setB = new Set(opsB.map((o) => o.op));

  const added = opsB.filter((o) => !setA.has(o.op));
  const removed = opsA.filter((o) => !setB.has(o.op));
  const shared: Array<{ op: string; paramsA: Record<string, unknown>; paramsB: Record<string, unknown> }> = [];
  for (const ob of opsB) {
    const oa = opsA.find((x) => x.op === ob.op);
    if (oa && JSON.stringify(oa.params) !== JSON.stringify(ob.params)) {
      shared.push({ op: ob.op, paramsA: oa.params, paramsB: ob.params });
    }
  }

  return { added, removed, paramChanges: shared };
}

export function CommitHistoryPanel({ sessionId, activeRecipeId, onActiveRecipeChange, onProofEnqueued }: CommitHistoryPanelProps) {
  const [recipes, setRecipes] = useState<CommittedRecipe[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareA, setCompareA] = useState<string | null>(null);
  const [compareB, setCompareB] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fetchRecipes = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/committed-recipes?limit=200`);
      const list = raw?.data?.recipes ?? raw?.recipes ?? [];
      setRecipes(list);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchRecipes();
  }, [fetchRecipes]);

  // Auto-refresh when a commit happens (fired by CommitRecipeModal)
  useEffect(() => {
    const handler = () => { fetchRecipes(); };
    window.addEventListener('cms:committed', handler);
    return () => window.removeEventListener('cms:committed', handler);
  }, [fetchRecipes]);

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(t);
    }
  }, [toast]);

  const selected = useMemo(() => recipes.find((r) => r.id === selectedId) ?? null, [recipes, selectedId]);
  const recipeA = useMemo(() => recipes.find((r) => r.id === compareA) ?? null, [recipes, compareA]);
  const recipeB = useMemo(() => recipes.find((r) => r.id === compareB) ?? null, [recipes, compareB]);

  const activeRecipe = useMemo(() => recipes.find((r) => r.id === activeRecipeId) ?? null, [recipes, activeRecipeId]);

  async function handleSetActive(recipeId: string) {
    setBusy('set-active');
    try {
      await apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/active-recipe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe_id: recipeId }),
      });
      onActiveRecipeChange(recipeId);
      setToast(`Active recipe set to ${recipeId.slice(0, 12)}`);
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : 'Failed to set active recipe');
    } finally {
      setBusy(null);
    }
  }

  async function handleProofEnqueue(recipeId: string) {
    setBusy('proof');
    try {
      await apiFetch<any>('/v1/admin/cms/renders/proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, recipe_id: recipeId }),
      });
      setToast('Proof render enqueued');
      onProofEnqueued?.();
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : 'Failed to enqueue proof');
    } finally {
      setBusy(null);
    }
  }

  function handleRowClick(recipeId: string) {
    if (compareMode) {
      if (!compareA) {
        setCompareA(recipeId);
      } else if (!compareB && recipeId !== compareA) {
        setCompareB(recipeId);
      } else {
        setCompareA(recipeId);
        setCompareB(null);
      }
    } else {
      setSelectedId(selectedId === recipeId ? null : recipeId);
    }
  }

  function toggleCompare() {
    if (compareMode) {
      setCompareMode(false);
      setCompareA(null);
      setCompareB(null);
    } else {
      setCompareMode(true);
      setSelectedId(null);
    }
  }

  const registryDiff = useMemo(() => {
    if (!recipeA || !recipeB) return null;
    return diffRegistries(recipeA, recipeB);
  }, [recipeA, recipeB]);

  const opsDiff = useMemo(() => {
    if (!recipeA || !recipeB) return null;
    return diffOps(recipeA, recipeB);
  }, [recipeA, recipeB]);

  return (
    <div className="rounded-2xl border p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold">Commit History</div>
        <div className="flex gap-2">
          <button
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${compareMode ? 'bg-indigo-50 text-indigo-700 border-indigo-300' : ''}`}
            onClick={toggleCompare}
          >
            {compareMode ? 'Exit Compare' : 'Compare'}
          </button>
          <button
            className="rounded-lg border px-3 py-1.5 text-xs font-medium"
            onClick={() => fetchRecipes()}
            disabled={loading}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Active recipe banner */}
      {activeRecipe && (
        <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-3 py-2">
          <div className="text-xs">
            <span className="font-semibold text-green-700">Active:</span>{' '}
            <span className="font-mono">{shortSha(activeRecipe.id)}</span>
            {activeRecipe.commit_message && (
              <span className="ml-2 text-gray-600">— {activeRecipe.commit_message}</span>
            )}
            <span className="ml-2 text-gray-400">{activeRecipe.committed_at}</span>
          </div>
          <button
            className="rounded-lg border border-green-300 bg-white px-3 py-1 text-xs font-medium text-green-700"
            disabled={busy === 'proof'}
            onClick={() => handleProofEnqueue(activeRecipe.id)}
          >
            {busy === 'proof' ? 'Enqueuing…' : 'Enqueue Proof (Active)'}
          </button>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="rounded-lg border px-4 py-2 text-xs bg-gray-50">{toast}</div>
      )}

      {compareMode && (
        <div className="text-xs text-gray-500">
          {!compareA ? 'Click a commit to select as A' :
           !compareB ? `A: ${shortSha(compareA)} — click another commit for B` :
           `A: ${shortSha(compareA)} → B: ${shortSha(compareB)}`}
        </div>
      )}

      {/* Commit list table */}
      {recipes.length === 0 && !loading && (
        <div className="text-sm text-gray-600">No committed recipes yet.</div>
      )}

      {recipes.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 text-left">
                <th className="px-3 py-2 font-medium">Committed</th>
                <th className="px-3 py-2 font-medium">Message</th>
                <th className="px-3 py-2 font-medium">Registry SHA</th>
                <th className="px-3 py-2 font-medium">Pipeline</th>
              </tr>
            </thead>
            <tbody>
              {recipes.map((r) => {
                const isActive = r.id === activeRecipeId;
                const isSelected = selectedId === r.id;
                const isCompareSelected = r.id === compareA || r.id === compareB;
                let rowCls = 'cursor-pointer border-t hover:bg-gray-50';
                if (isActive) rowCls += ' bg-green-50/50';
                if (isSelected) rowCls += ' ring-2 ring-inset ring-indigo-300';
                if (isCompareSelected) rowCls += ' ring-2 ring-inset ring-amber-400';
                return (
                  <tr key={r.id} className={rowCls} onClick={() => handleRowClick(r.id)}>
                    <td className="px-3 py-2 font-mono whitespace-nowrap">
                      {r.committed_at ?? '—'}
                      {isActive && <span className="ml-1 text-green-600 font-semibold">●</span>}
                    </td>
                    <td className="px-3 py-2 max-w-[200px] truncate">{r.commit_message ?? '—'}</td>
                    <td className="px-3 py-2 font-mono">{shortSha(r.adjust_lut_registry_sha256)}</td>
                    <td className="px-3 py-2 font-mono">{r.pipeline_version ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail block (non-compare) */}
      {!compareMode && selected && (
        <div className="rounded-lg border p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold">Commit Detail: <span className="font-mono">{shortSha(selected.id)}</span></div>
            <div className="flex gap-2">
              {selected.id !== activeRecipeId && (
                <button
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                  disabled={busy === 'set-active'}
                  onClick={() => handleSetActive(selected.id)}
                >
                  {busy === 'set-active' ? 'Setting…' : 'Set Active'}
                </button>
              )}
              <button
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                disabled={busy === 'proof'}
                onClick={() => handleProofEnqueue(selected.id)}
              >
                {busy === 'proof' ? 'Enqueuing…' : 'Enqueue Proof'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-gray-500">Graph SHA:</span> <span className="font-mono">{shortSha(selected.graph_sha256, 16)}</span></div>
            <div><span className="text-gray-500">Recipe Hash:</span> <span className="font-mono">{shortSha(selected.recipe_hash, 16)}</span></div>
            <div><span className="text-gray-500">Pipeline:</span> <span className="font-mono">{selected.pipeline_version ?? '—'}</span></div>
            <div><span className="text-gray-500">Registry SHA:</span> <span className="font-mono">{shortSha(selected.adjust_lut_registry_sha256, 16)}</span></div>
            <div><span className="text-gray-500">Committed by:</span> {selected.committed_by ?? '—'}</div>
            <div><span className="text-gray-500">Committed at:</span> {selected.committed_at ?? '—'}</div>
          </div>

          {/* Registry LUTs summary */}
          {(() => {
            const luts = parseRegistry(selected.adjust_lut_registry_json);
            if (luts.length === 0) return <div className="text-xs text-gray-400">No registry LUTs</div>;
            return (
              <details className="text-xs">
                <summary className="cursor-pointer text-gray-500">Registry LUTs ({luts.length})</summary>
                <ul className="mt-1 space-y-0.5 font-mono">
                  {luts.map((l, i) => (
                    <li key={i}>{l.lut_key} → {shortSha(l.sha256)}</li>
                  ))}
                </ul>
              </details>
            );
          })()}

          {/* Ops summary */}
          {(() => {
            const ops = parseOps(selected.recipe_json);
            if (ops.length === 0) return <div className="text-xs text-gray-400">No ops in recipe</div>;
            return (
              <details className="text-xs">
                <summary className="cursor-pointer text-gray-500">Ops ({ops.length})</summary>
                <ul className="mt-1 space-y-0.5">
                  {ops.map((o, i) => (
                    <li key={i} className="font-mono">{o.op}: {JSON.stringify(o.params)}</li>
                  ))}
                </ul>
              </details>
            );
          })()}
        </div>
      )}

      {/* Compare mode diff */}
      {compareMode && recipeA && recipeB && (
        <div className="rounded-lg border p-3 space-y-3">
          <div className="text-xs font-semibold">
            Compare: <span className="font-mono">{shortSha(compareA)}</span> → <span className="font-mono">{shortSha(compareB)}</span>
          </div>

          {/* Registry diff */}
          <div className="text-xs space-y-1">
            <div className="font-semibold text-gray-600">Registry Diff</div>
            {registryDiff && registryDiff.added.length === 0 && registryDiff.removed.length === 0 && registryDiff.changed.length === 0 && (
              <div className="text-gray-400">No registry changes</div>
            )}
            {registryDiff?.added.map((l, i) => (
              <div key={`a-${i}`} className="font-mono text-green-700">+ {l.lut_key} → {shortSha(l.sha256)}</div>
            ))}
            {registryDiff?.removed.map((l, i) => (
              <div key={`r-${i}`} className="font-mono text-red-700">- {l.lut_key} → {shortSha(l.sha256)}</div>
            ))}
            {registryDiff?.changed.map((l, i) => (
              <div key={`c-${i}`} className="font-mono text-amber-700">~ {l.lut_key}: {shortSha(l.sha256_a)} → {shortSha(l.sha256_b)}</div>
            ))}
          </div>

          {/* Ops diff */}
          <div className="text-xs space-y-1">
            <div className="font-semibold text-gray-600">Ops Diff</div>
            {opsDiff && opsDiff.added.length === 0 && opsDiff.removed.length === 0 && opsDiff.paramChanges.length === 0 && (
              <div className="text-gray-400">No op changes</div>
            )}
            {opsDiff?.added.map((o, i) => (
              <div key={`oa-${i}`} className="font-mono text-green-700">+ {o.op}: {JSON.stringify(o.params)}</div>
            ))}
            {opsDiff?.removed.map((o, i) => (
              <div key={`or-${i}`} className="font-mono text-red-700">- {o.op}: {JSON.stringify(o.params)}</div>
            ))}
            {opsDiff?.paramChanges.map((o, i) => (
              <div key={`op-${i}`} className="font-mono text-amber-700">
                ~ {o.op}: {JSON.stringify(o.paramsA)} → {JSON.stringify(o.paramsB)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
