/**
 * Rights Table Component
 *
 * Table of effective rights grants for an asset.
 */

'use client';

import type { AssetPassportDTO } from '../../../shared/lib/types';

interface RightsTableProps {
  rights: AssetPassportDTO['rights'];
}

export function RightsTable({ rights }: RightsTableProps) {
  const { effective_rights, availability } = rights;

  return (
    <div>
      {/* Availability Quick View */}
      <div className="flex gap-3 mb-4">
        <span className={`px-3 py-1 text-xs font-bold rounded-[var(--arc-radius-pill)] ${availability.can_print ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
          {availability.can_print ? 'Can Print' : 'No Print'}
        </span>
        <span className={`px-3 py-1 text-xs font-bold rounded-[var(--arc-radius-pill)] ${availability.can_license ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
          {availability.can_license ? 'Can License' : 'No License'}
        </span>
        <span className={`px-3 py-1 text-xs font-bold rounded-[var(--arc-radius-pill)] ${availability.can_mint ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
          {availability.can_mint ? 'Can Mint' : 'No Mint'}
        </span>
      </div>

      {/* Rights Table */}
      {effective_rights.length === 0 ? (
        <div className="text-center py-6 text-sm text-arc-text-3">No active rights grants</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-arc-bg-3 text-left">
              <tr>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Scope</th>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Status</th>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Grantee</th>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Territory</th>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Valid</th>
                <th className="px-4 py-2 text-xs font-semibold text-arc-text-2">Editions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-2">
              {effective_rights.map((r) => (
                <tr key={r.grant_id} className="hover:bg-arc-bg-3 duration-[var(--arc-transition-fast)]">
                  <td className="px-4 py-2 font-semibold text-arc-text-1">{r.scope}</td>
                  <td className="px-4 py-2">
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${
                      r.status === 'active' ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-xs text-arc-text-2">
                    {r.grantee_type}: {r.grantee_id.slice(0, 16)}...
                  </td>
                  <td className="px-4 py-2 text-arc-text-1">{r.territory}</td>
                  <td className="px-4 py-2 text-xs text-arc-text-3">
                    {r.valid_from ? new Date(r.valid_from).toLocaleDateString() : '--'}
                    {' \u2192 '}
                    {r.valid_until ? new Date(r.valid_until).toLocaleDateString() : 'open'}
                  </td>
                  <td className="px-4 py-2 text-center text-arc-text-1">{r.max_editions ?? '\u221E'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
