'use client';

import { useState } from 'react';
import Link from 'next/link';

/* ── Asset Library (Shared) ──────────────────────────────────────── */

type ViewMode = 'grid' | 'list';

const MOCK_ASSETS = [
  { id: 'east_demo1', filename: 'landscape_morning.tiff', dpi: 300, width_px: 7200, height_px: 4800, color_space: 'AdobeRGB', preflight_status: 'passed', created_at: '2024-01-15' },
  { id: 'east_demo2', filename: 'portrait_studio.tiff', dpi: 360, width_px: 4800, height_px: 6000, color_space: 'ProPhoto', preflight_status: 'passed', created_at: '2024-01-14' },
  { id: 'east_demo3', filename: 'abstract_series_01.psd', dpi: 240, width_px: 3600, height_px: 3600, color_space: 'sRGB', preflight_status: 'warnings', created_at: '2024-01-13' },
];

function PreflightBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    passed:     { bg: 'bg-emerald-500/20', text: 'text-emerald-400', label: 'Passed' },
    warnings:   { bg: 'bg-[#f77f00]/20',   text: 'text-[#f77f00]',   label: 'Warnings' },
    failed:     { bg: 'bg-red-500/20',      text: 'text-red-400',     label: 'Failed' },
    pending:    { bg: 'bg-arc-bg-3',        text: 'text-arc-text-2',    label: 'Pending' },
    processing: { bg: 'bg-blue-500/20',     text: 'text-blue-400',    label: 'Processing' },
  };
  const s = map[status] ?? map.pending;
  return (
    <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

export default function AssetsPage() {
  const [view, setView] = useState<ViewMode>('grid');
  const assets = MOCK_ASSETS;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Asset Library</h1>
          <p className="text-sm text-arc-text-3 mt-1">Your uploaded files. Preflight-checked and ready for print.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex rounded-lg border border-arc-border-2 overflow-hidden">
            <button
              onClick={() => setView('grid')}
              className={`px-3 py-1.5 text-xs ${view === 'grid' ? 'bg-arc-bg-3 text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2'}`}
            >Grid</button>
            <button
              onClick={() => setView('list')}
              className={`px-3 py-1.5 text-xs ${view === 'list' ? 'bg-arc-bg-3 text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2'}`}
            >List</button>
          </div>
          <Link
            href="/upload"
            className="px-4 py-2 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-medium transition-colors"
          >
            Upload
          </Link>
        </div>
      </div>

      {/* Grid view */}
      {view === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {assets.map((a) => (
            <Link
              key={a.id}
              href={`/assets/${a.id}`}
              className="group rounded-xl border border-arc-border-1 bg-arc-bg-2 hover:border-[#f77f00]/20 overflow-hidden transition-all"
            >
              <div className="aspect-[4/3] bg-arc-bg-2 flex items-center justify-center">
                <div className="text-3xl text-arc-text-3">🖼</div>
              </div>
              <div className="p-3 space-y-2">
                <div className="text-sm font-medium text-arc-text-1 truncate group-hover:text-[#f77f00] transition-colors">
                  {a.filename}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-arc-text-3">
                  <span>{a.width_px}×{a.height_px}</span>
                  <span>·</span>
                  <span>{a.dpi} DPI</span>
                  <span>·</span>
                  <span>{a.color_space}</span>
                </div>
                <PreflightBadge status={a.preflight_status} />
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-arc-border-1 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 text-left text-[11px] text-arc-text-3 uppercase tracking-wider">
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">Dimensions</th>
                <th className="px-4 py-3">DPI</th>
                <th className="px-4 py-3">Color</th>
                <th className="px-4 py-3">Preflight</th>
                <th className="px-4 py-3">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {assets.map((a) => (
                <tr key={a.id} className="hover:bg-arc-bg-2 transition-colors">
                  <td className="px-4 py-3">
                    <Link href={`/assets/${a.id}`} className="text-arc-text-1 hover:text-[#f77f00]">{a.filename}</Link>
                  </td>
                  <td className="px-4 py-3 text-arc-text-3">{a.width_px}×{a.height_px}</td>
                  <td className="px-4 py-3 text-arc-text-3">{a.dpi}</td>
                  <td className="px-4 py-3 text-arc-text-3">{a.color_space}</td>
                  <td className="px-4 py-3"><PreflightBadge status={a.preflight_status} /></td>
                  <td className="px-4 py-3 text-arc-text-3">{a.created_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
