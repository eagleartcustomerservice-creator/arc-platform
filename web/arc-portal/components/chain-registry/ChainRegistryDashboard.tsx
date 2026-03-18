'use client';

/**
 * ChainRegistryDashboard — Admin CRUD for efos_chain_network_registry
 *
 * Split layout:
 *   - Left: table of all chains/networks (enabled + disabled)
 *   - Right: editor panel (create or edit mode)
 *
 * Governance constraint: DELETE is blocked server-side when attestations
 * reference the chain/network. The correct action is disable, not delete.
 */

import { useState, useEffect, useMemo, useCallback } from 'react';

// -- Types --

interface RegistryRow {
  id: string;
  chain: string;
  network: string;
  tx_hash_kind: 'evm' | 'solana' | 'bitcoin';
  is_enabled: 0 | 1;
  explorer_tx_url_template: string | null;
  created_at: string;
  updated_at: string;
}

// -- Status Badge --

function StatusBadge({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-full border ${
        enabled
          ? 'border-green-800 bg-green-950 text-green-400'
          : 'border-red-800 bg-red-950 text-red-400'
      }`}
    >
      {enabled ? 'Enabled' : 'Disabled'}
    </span>
  );
}

// -- Main Component --

interface ChainRegistryDashboardProps {
  className?: string;
}

export default function ChainRegistryDashboard({ className }: ChainRegistryDashboardProps) {
  const [rows, setRows] = useState<RegistryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Editor state
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [chain, setChain] = useState('');
  const [network, setNetwork] = useState('');
  const [kind, setKind] = useState<RegistryRow['tx_hash_kind']>('evm');
  const [enabled, setEnabled] = useState<0 | 1>(1);
  const [explorer, setExplorer] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const apiRoot = useMemo(() => {
    const raw = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
    return raw.endsWith('/v1') ? raw : `${raw}/v1`;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiRoot}/admin/efos/chain-networks`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const json = await res.json();
      if (json.ok) {
        setRows(json.rows ?? []);
      } else {
        setError(`${json.error ?? 'error'}: ${json.reason ?? 'Failed to load registry'}`);
      }
    } catch (e: unknown) {
      setError((e as Error).message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, [apiRoot]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selected = useMemo(() => {
    if (!selectedKey) return null;
    const [c, n] = selectedKey.split('|');
    return rows.find((r) => r.chain === c && r.network === n) ?? null;
  }, [selectedKey, rows]);

  function resetCreate() {
    setMode('create');
    setSelectedKey(null);
    setChain('');
    setNetwork('');
    setKind('evm');
    setEnabled(1);
    setExplorer('');
    setMsg(null);
  }

  function loadEdit(r: RegistryRow) {
    setMode('edit');
    setSelectedKey(`${r.chain}|${r.network}`);
    setChain(r.chain);
    setNetwork(r.network);
    setKind(r.tx_hash_kind);
    setEnabled(r.is_enabled);
    setExplorer(r.explorer_tx_url_template ?? '');
    setMsg(null);
  }

  const handleCreate = useCallback(async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`${apiRoot}/admin/efos/chain-networks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          chain: chain.trim().toLowerCase(),
          network: network.trim().toLowerCase(),
          tx_hash_kind: kind,
          is_enabled: enabled,
          explorer_tx_url_template: explorer || null,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setMsg('Created.');
        await refresh();
        if (json.row) loadEdit(json.row);
      } else {
        setMsg(`${json.error ?? 'error'}: ${json.reason ?? 'Create failed'}`);
      }
    } catch (e: unknown) {
      setMsg((e as Error).message || 'Network error');
    } finally {
      setSaving(false);
    }
  }, [apiRoot, chain, network, kind, enabled, explorer, refresh]);

  const handlePatch = useCallback(async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(
        `${apiRoot}/admin/efos/chain-networks/${encodeURIComponent(chain)}/${encodeURIComponent(network)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            tx_hash_kind: kind,
            is_enabled: enabled,
            explorer_tx_url_template: explorer || null,
          }),
        },
      );
      const json = await res.json();
      if (json.ok) {
        setMsg('Saved.');
        await refresh();
        if (json.row) loadEdit(json.row);
      } else {
        setMsg(`${json.error ?? 'error'}: ${json.reason ?? 'Save failed'}`);
      }
    } catch (e: unknown) {
      setMsg((e as Error).message || 'Network error');
    } finally {
      setSaving(false);
    }
  }, [apiRoot, chain, network, kind, enabled, explorer, refresh]);

  const handleDelete = useCallback(async () => {
    if (!selected) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(
        `${apiRoot}/admin/efos/chain-networks/${encodeURIComponent(selected.chain)}/${encodeURIComponent(selected.network)}`,
        {
          method: 'DELETE',
          headers: { Accept: 'application/json' },
        },
      );
      const json = await res.json();
      if (json.ok) {
        setMsg('Deleted.');
        await refresh();
        resetCreate();
      } else {
        setMsg(`${json.error ?? 'error'}: ${json.reason ?? 'Delete failed'}`);
      }
    } catch (e: unknown) {
      setMsg((e as Error).message || 'Network error');
    } finally {
      setSaving(false);
    }
  }, [apiRoot, selected, refresh]);

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 ${className ?? ''}`}>
      {/* Left: table */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
        {/* Table header */}
        <div className="flex items-center justify-between px-5 py-3 bg-arc-bg-1 border-b border-arc-border-1">
          <div>
            <div className="font-semibold text-arc-text-1">Chain/Network Registry</div>
            <div className="text-xs text-arc-text-3 mt-0.5">
              {loading ? 'Loading\u2026' : `${rows.length} entries`}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={refresh}
              className="px-3 py-1.5 text-xs bg-arc-bg-2 border border-arc-border-1 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:text-arc-text-1 hover:border-arc-gold-1 transition-colors"
            >
              Refresh
            </button>
            <button
              onClick={resetCreate}
              className="px-3 py-1.5 text-xs bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors"
            >
              New
            </button>
          </div>
        </div>

        {error && (
          <div className="px-5 py-3 bg-arc-danger-dim border-b border-arc-danger text-xs text-arc-danger">
            {error}
          </div>
        )}

        {/* Table */}
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-arc-text-3 uppercase tracking-wider">
                <th className="px-5 py-3 border-b border-arc-border-1">Status</th>
                <th className="px-5 py-3 border-b border-arc-border-1">Chain</th>
                <th className="px-5 py-3 border-b border-arc-border-1">Network</th>
                <th className="px-5 py-3 border-b border-arc-border-1">Kind</th>
                <th className="px-5 py-3 border-b border-arc-border-1">Explorer</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const key = `${r.chain}|${r.network}`;
                const active = key === selectedKey;
                return (
                  <tr
                    key={key}
                    onClick={() => loadEdit(r)}
                    className={`cursor-pointer border-t border-arc-border-1 transition-colors hover:bg-arc-bg-1 ${
                      active ? 'bg-arc-bg-1' : ''
                    }`}
                  >
                    <td className="px-5 py-3">
                      <StatusBadge enabled={r.is_enabled === 1} />
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-arc-text-1">
                      {r.chain}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-arc-text-1">
                      {r.network}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-arc-text-2">
                      {r.tx_hash_kind}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-arc-text-3 truncate max-w-[200px]">
                      {r.explorer_tx_url_template ?? '\u2014'}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-sm text-arc-text-3">
                    No registry entries.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: editor */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="font-semibold text-arc-text-1">
              {mode === 'create' ? 'Create entry' : 'Edit entry'}
            </div>
            <div className="text-xs text-arc-text-3 mt-0.5">
              {mode === 'edit' ? `${chain}/${network}` : 'Define a new chain/network pair'}
            </div>
          </div>
          {mode === 'edit' && selected && (
            <button
              onClick={handleDelete}
              disabled={saving}
              className="px-3 py-1.5 text-xs border border-red-800 bg-red-950 text-red-400 rounded-[var(--arc-radius-button)] hover:bg-red-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Delete
            </button>
          )}
        </div>

        <div className="space-y-4">
          {/* Chain */}
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Chain</label>
            <input
              value={chain}
              onChange={(e) => setChain(e.target.value.trim().toLowerCase())}
              disabled={mode === 'edit'}
              placeholder="e.g. polygon"
              className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          {/* Network */}
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Network</label>
            <input
              value={network}
              onChange={(e) => setNetwork(e.target.value.trim().toLowerCase())}
              disabled={mode === 'edit'}
              placeholder="e.g. mainnet"
              className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          {/* TX hash kind */}
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">TX hash kind</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as RegistryRow['tx_hash_kind'])}
              className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
            >
              <option value="evm">evm</option>
              <option value="solana">solana</option>
              <option value="bitcoin">bitcoin</option>
            </select>
          </div>

          {/* Enabled */}
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Enabled</label>
            <select
              value={String(enabled)}
              onChange={(e) => setEnabled(e.target.value === '1' ? 1 : 0)}
              className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
            >
              <option value="1">Enabled</option>
              <option value="0">Disabled</option>
            </select>
          </div>

          {/* Explorer URL template */}
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">
              Explorer TX URL template (use {'{tx}'})
            </label>
            <input
              value={explorer}
              onChange={(e) => setExplorer(e.target.value)}
              placeholder="https://polygonscan.com/tx/{tx}"
              className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            {mode === 'create' ? (
              <button
                onClick={handleCreate}
                disabled={saving || !chain || !network}
                className="px-4 py-2 text-sm bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Creating\u2026' : 'Create'}
              </button>
            ) : (
              <button
                onClick={handlePatch}
                disabled={saving}
                className="px-4 py-2 text-sm bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Saving\u2026' : 'Save'}
              </button>
            )}
            {msg && <div className="text-xs text-arc-text-2">{msg}</div>}
          </div>

          {/* Timestamps in edit mode */}
          {mode === 'edit' && selected && (
            <div className="pt-3 border-t border-arc-border-1 text-xs text-arc-text-3">
              <div>Created: <span className="font-mono">{selected.created_at}</span></div>
              <div>Updated: <span className="font-mono">{selected.updated_at}</span></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
