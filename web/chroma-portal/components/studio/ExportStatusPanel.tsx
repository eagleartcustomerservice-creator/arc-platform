'use client';

import type { CmsRender, CmsManifest } from '@arc/shared/lib/types';

interface ExportStatusPanelProps {
  isExporting: boolean;
  exportDone: boolean;
  render: CmsRender | null;
  manifest: CmsManifest | null;
  onDismiss: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function ExportStatusPanel({
  isExporting,
  exportDone,
  render,
  manifest,
  onDismiss,
}: ExportStatusPanelProps) {
  return (
    <div className="fixed inset-y-0 right-0 z-40 w-80 border-l border-arc-border-1 bg-arc-bg-1 shadow-xl flex flex-col">
      {/* Header */}
      <div className="flex h-11 items-center justify-between border-b border-arc-border-1 px-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-2">
          {exportDone ? 'Master Created' : 'Exporting Master'}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
          aria-label="Dismiss"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {isExporting && (
          <div className="flex flex-col items-center gap-4 pt-8">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
            <p className="text-sm text-arc-text-2">Rendering master TIFF16...</p>
            <p className="text-xs text-arc-text-3">This may take a few minutes for large files.</p>
          </div>
        )}

        {exportDone && render && (
          <div className="space-y-4">
            {/* Success badge */}
            <div className="flex items-center gap-2 rounded-[var(--arc-radius-card)] border border-arc-success/30 bg-arc-success/10 px-3 py-2">
              <svg className="h-4 w-4 text-arc-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-xs font-medium text-arc-success">Export complete</span>
            </div>

            {/* Render details */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                Output Details
              </h3>
              <div className="space-y-1.5">
                {render.output_width && render.output_height && (
                  <DetailRow label="Dimensions" value={`${render.output_width} \u00D7 ${render.output_height} px`} />
                )}
                {render.output_dpi && <DetailRow label="DPI" value={String(render.output_dpi)} />}
                {render.output_size_bytes && (
                  <DetailRow label="File Size" value={formatBytes(render.output_size_bytes)} />
                )}
                {render.output_sha256 && (
                  <DetailRow label="SHA-256" value={render.output_sha256.slice(0, 16) + '...'} mono />
                )}
              </div>
            </div>

            {/* Manifest details */}
            {manifest && (
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Manifest
                </h3>
                <div className="space-y-1.5">
                  <DetailRow label="Manifest ID" value={manifest.manifest_id.slice(0, 12) + '...'} mono />
                  <DetailRow label="SHA-256" value={manifest.manifest_sha256.slice(0, 16) + '...'} mono />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {exportDone && (
        <div className="border-t border-arc-border-1 px-4 py-3">
          <button
            type="button"
            onClick={onDismiss}
            className="w-full rounded-[var(--arc-radius-button)] bg-arc-bg-3 py-2 text-xs font-medium text-arc-text-2 hover:bg-arc-bg-2 transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[11px] text-arc-text-3">{label}</span>
      <span className={`text-[11px] text-arc-text-2 ${mono ? 'font-mono' : 'tabular-nums'}`}>
        {value}
      </span>
    </div>
  );
}
