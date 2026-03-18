'use client';

import { useRef, useState } from 'react';
import type { StudioMode } from './StudioShell';
import { useStudioMode } from './StudioModeContext';

export type ParityStatus = {
  parity: 'ok' | 'preview_only';
  ops: { proofable: string[]; preview_only: string[]; unknown: string[] };
  blockers: string[];
} | null;

interface StudioToolbarProps {
  mode: StudioMode;
  onModeChange: (mode: StudioMode) => void;
  onCreateDerivative: () => void;
  onTransferAssets: () => void;
  onCommitProof?: () => void;
  isRendering: boolean;
  isExporting: boolean;
  isCommitting?: boolean;
  /** Whether a bake-all remediation is in progress before commit */
  isBaking?: boolean;
  exportDone: boolean;
  sessionId: string;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  parityStatus?: ParityStatus;
  proofRenderId?: string | null;
  proofStatus?: string | null;
  isDemo?: boolean;
  /** Whether the active tab is a derivative (enables Transfer Assets) */
  isDerivativeTab?: boolean;
  /** Toggle NL command bar */
  onToggleNlBar?: () => void;
  /** Whether NL bar is visible */
  nlBarOpen?: boolean;
  /** Open a local image file into the current session */
  onOpenFile?: (file: File) => void;
  /** Active working space label for the badge */
  workingSpace?: string;
  /** Toggle proof engine panel */
  onGenerateProof?: () => void;
  /** Whether proof panel is open */
  proofPanelOpen?: boolean;
  /** Export current canvas image */
  onExportImage?: (format: 'png' | 'jpeg' | 'tiff' | 'webp') => void;
  /** Toggle photomerge panel */
  onTogglePhotomerge?: () => void;
  /** Whether photomerge panel is open */
  photomergeOpen?: boolean;
}

export function StudioToolbar({
  mode,
  onModeChange,
  onCreateDerivative,
  onTransferAssets,
  onCommitProof,
  isRendering,
  isExporting,
  isCommitting = false,
  isBaking = false,
  exportDone,
  sessionId,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  parityStatus,
  proofStatus,
  isDemo = false,
  isDerivativeTab = false,
  onToggleNlBar,
  nlBarOpen = false,
  onOpenFile,
  workingSpace = 'AdobeRGB1998',
  onGenerateProof,
  proofPanelOpen = false,
  onExportImage,
  onTogglePhotomerge,
  photomergeOpen = false,
}: StudioToolbarProps) {
  const { minimizeStudio, closeTab } = useStudioMode();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = useState(false);

  return (
    <div className="flex h-11 shrink-0 items-center justify-between border-b border-arc-border-1 bg-arc-bg-1 px-4">
      {/* Left — minimize + brand + mode toggle */}
      <div className="flex items-center gap-3">
        {/* Minimize — return to portal */}
        <button
          type="button"
          onClick={minimizeStudio}
          className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
          title="Minimize editor (return to portal)"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <span className="h-4 w-px bg-arc-border-2" />
        <span className="text-xs font-bold tracking-widest text-arc-gold-1 font-display">
          CHROMA MASTER STUDIO
        </span>
        <span className="h-4 w-px bg-arc-border-2" />

        {/* Capture / Edit toggle */}
        <div className="flex rounded-[var(--arc-radius-pill)] bg-arc-bg-3 p-0.5">
          {(['capture', 'edit'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={`px-3 py-1 text-[10px] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-pill)] transition-colors ${
                mode === m
                  ? 'bg-arc-bg-1 text-arc-text-1 shadow-sm'
                  : 'text-arc-text-3 hover:text-arc-text-2'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <span className="h-4 w-px bg-arc-border-2" />

        {/* Open / Close file */}
        <div className="flex gap-0.5">
          {onOpenFile && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
                title="Open image (Cmd+O)"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                </svg>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/tiff,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onOpenFile(file);
                  e.target.value = '';
                }}
              />
            </>
          )}
          <button
            type="button"
            onClick={() => closeTab(sessionId)}
            className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            title="Close image"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Undo/Redo */}
        <span className="h-4 w-px bg-arc-border-2" />
        <div className="flex gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 disabled:opacity-30 transition-colors"
            title="Undo (Cmd+Z)"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 disabled:opacity-30 transition-colors"
            title="Redo (Cmd+Shift+Z)"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3" />
            </svg>
          </button>
        </div>

        {/* Parity Badge */}
        {!isDemo && parityStatus && (
          <>
            <span className="h-4 w-px bg-arc-border-2" />
            <ParityBadge status={parityStatus} />
          </>
        )}

        {/* Working Space Badge */}
        <span className="h-4 w-px bg-arc-border-2" />
        <div className="flex items-center gap-1 rounded-full bg-arc-bg-3 px-2 py-0.5 text-[10px] font-medium text-arc-text-3">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400" />
          {formatWorkingSpace(workingSpace)}
        </div>
      </div>

      {/* Right — actions (all buttons h-7 for uniform height) */}
      <div className="flex items-center gap-1.5">
        {/* AI Edit toggle */}
        {onToggleNlBar && (
          <button
            type="button"
            onClick={onToggleNlBar}
            className={[
              'flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] border px-2.5 text-[10px] font-medium transition-colors',
              nlBarOpen
                ? 'border-arc-gold-1 bg-arc-gold-dim text-arc-gold-1'
                : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3',
            ].join(' ')}
            title="AI Edit (Cmd+/)"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
            AI Edit
          </button>
        )}

        {/* Export */}
        {onExportImage && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen(!exportOpen)}
              className="flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-2.5 text-[10px] font-medium text-arc-text-2 transition-colors hover:bg-arc-bg-3"
              title="Export image"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Export
              <svg className="h-3 w-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {exportOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 rounded-lg border border-arc-border-1 bg-arc-bg-1 shadow-xl overflow-hidden min-w-[120px]">
                {(['png', 'jpeg', 'tiff', 'webp'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => { onExportImage(fmt); setExportOpen(false); }}
                    className="w-full text-left px-3 py-2 text-[11px] font-medium text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Photomerge button */}
        {onTogglePhotomerge && (
          <button
            type="button"
            onClick={onTogglePhotomerge}
            className={`flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] border px-2.5 text-[10px] font-medium transition-colors ${
              photomergeOpen
                ? 'border-arc-gold-1/60 bg-arc-gold-1/10 text-arc-gold-1'
                : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
            title="Photomerge — stitch multi-capture images"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <rect x="2" y="4" width="8" height="12" rx="1" strokeLinecap="round" />
              <rect x="14" y="4" width="8" height="12" rx="1" strokeLinecap="round" />
              <path d="M10 10h4" strokeLinecap="round" />
            </svg>
            Photomerge
          </button>
        )}

        {/* Create Derivative button */}
        <button
          type="button"
          onClick={onCreateDerivative}
          disabled={isRendering || isExporting || isCommitting}
          className="flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-2.5 text-[10px] font-medium text-arc-text-2 transition-colors hover:bg-arc-bg-3 disabled:opacity-40"
          title="Duplicate current image into a new derivative session"
        >
          {/* Fork/branch icon */}
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 7V3m0 4a4 4 0 004 4h2a4 4 0 004-4V3m-5 8v6m0 0a2 2 0 100 4 2 2 0 000-4z" />
          </svg>
          Create Derivative
        </button>

        {/* Transfer Assets button — only enabled on derivative tabs */}
        <button
          type="button"
          onClick={onTransferAssets}
          disabled={!isDerivativeTab || isExporting || isRendering || isCommitting}
          title={
            !isDerivativeTab
              ? 'Switch to a derivative tab to transfer assets'
              : 'Send derivative to asset intake'
          }
          className="flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] px-2.5 text-[10px] font-semibold transition-colors bg-arc-gold-1 text-arc-black hover:bg-arc-gold-2 disabled:opacity-50"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-4 4m4-4l4 4M5 21h14" />
          </svg>
          Transfer Assets
        </button>

        {/* Generate Proof */}
        {onGenerateProof && (
          <button
            type="button"
            onClick={onGenerateProof}
            className={[
              'flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] px-2.5 text-[10px] font-semibold transition-colors',
              proofPanelOpen
                ? 'border border-[#00b4d8] bg-[#00b4d8]/10 text-[#00b4d8]'
                : 'bg-[#00b4d8] text-arc-black hover:bg-[#48cae4]',
            ].join(' ')}
            title="Open proof engine panel (Cmd+Shift+P)"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
            </svg>
            Generate Proof
          </button>
        )}

        {/* Commit for Proof button — only in backend mode */}
        {!isDemo && onCommitProof && (
          <button
            type="button"
            onClick={onCommitProof}
            disabled={
              isCommitting ||
              isBaking ||
              isExporting ||
              isRendering ||
              (parityStatus?.parity === 'preview_only')
            }
            className={`flex items-center gap-1 h-7 rounded-[var(--arc-radius-button)] px-2.5 text-[10px] font-semibold transition-colors ${
              proofStatus === 'succeeded'
                ? 'bg-arc-success/20 text-arc-success border border-arc-success/30'
                : proofStatus === 'failed'
                ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                : isBaking
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 animate-pulse'
                : 'bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40'
            }`}
            title={
              parityStatus?.parity === 'preview_only'
                ? `Cannot proof: ${parityStatus.blockers.join(', ')}`
                : 'Commit recipe and render server proof'
            }
          >
            {(isCommitting || isBaking) && (
              <div className="h-3 w-3 animate-spin rounded-full border border-white/30 border-t-white" />
            )}
            {proofStatus === 'succeeded'
              ? 'Proof OK'
              : proofStatus === 'failed'
              ? 'Proof Failed'
              : isBaking
              ? 'Baking\u2026'
              : isCommitting
              ? 'Proofing\u2026'
              : 'Commit for Proof'}
          </button>
        )}
      </div>
    </div>
  );
}

function ParityBadge({ status }: { status: NonNullable<ParityStatus> }) {
  const isOk = status.parity === 'ok';
  const previewCount = status.ops.preview_only.length + status.ops.unknown.length;

  return (
    <div className="group relative">
      <div
        className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
          isOk
            ? 'bg-emerald-500/15 text-emerald-400'
            : 'bg-amber-500/15 text-amber-400'
        }`}
      >
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${
            isOk ? 'bg-emerald-400' : 'bg-amber-400'
          }`}
        />
        {isOk ? 'Proof Parity' : `${previewCount} Preview-Only`}
      </div>

      {/* Tooltip on hover */}
      {!isOk && (
        <div className="absolute left-0 top-full z-50 mt-1.5 hidden w-64 rounded-lg border border-arc-border-1 bg-arc-bg-2 p-3 shadow-xl group-hover:block">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
            Preview-only ops
          </p>
          <ul className="space-y-0.5">
            {status.blockers.map((b) => (
              <li key={b} className="text-[11px] text-arc-text-3">
                {b}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-arc-text-3">
            These ops will not be included in the server proof render.
          </p>
        </div>
      )}
    </div>
  );
}

function formatWorkingSpace(ws: string): string {
  const map: Record<string, string> = {
    AdobeRGB1998: 'Adobe RGB (1998)',
    sRGB: 'sRGB',
    ProPhotoRGB: 'ProPhoto RGB',
  };
  return map[ws] ?? ws;
}
