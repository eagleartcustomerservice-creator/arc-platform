'use client';

import { useRef } from 'react';
import { useStudioMode } from './StudioModeContext';
import { StudioShell } from './StudioShell';
import { putImage } from '../../lib/persistence/studioIndexedDb';

/**
 * Renders the StudioShell inside a fixed full-screen overlay.
 * Stays mounted across route navigation so WebGL state, edit graph,
 * and undo history are preserved.
 *
 * Uses `key={activeTabId}` to force remount when switching tabs,
 * so each tab gets its own independent StudioShell instance.
 *
 * When all tabs are closed, shows an empty editor with a file picker.
 */
export function PersistentStudio() {
  const { activeTabId, isFocused, addTab, minimizeStudio } = useStudioMode();
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isFocused) return null;

  // No active tab — show empty editor ready for a new file
  if (!activeTabId) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-arc-black">
        {/* Minimal toolbar */}
        <div className="flex h-11 shrink-0 items-center border-b border-arc-border-1 bg-arc-bg-1 px-4 gap-3">
          <button
            type="button"
            onClick={minimizeStudio}
            className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            title="Return to portal"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <span className="h-4 w-px bg-arc-border-2" />
          <span className="text-xs font-bold tracking-widest text-arc-gold-1 font-display">
            CHROMA MASTER STUDIO
          </span>
        </div>

        {/* Empty state — drop zone */}
        <div className="flex-1 flex items-center justify-center">
          <div
            className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-arc-border-2 px-16 py-12 transition-colors hover:border-arc-gold-1/40"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file && (file.type.startsWith('image/') || /\.tiff?$/i.test(file.name))) {
                openFile(file);
              }
            }}
          >
            <svg className="h-16 w-16 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={0.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
            </svg>
            <p className="text-sm font-medium text-arc-text-2">Drop an image here to start editing</p>
            <p className="text-xs text-arc-text-3">or</p>
            <label className="cursor-pointer rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-4 py-2 text-sm font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors">
              Choose File
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/tiff,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) openFile(file);
                  e.target.value = '';
                }}
              />
            </label>
            <p className="text-[11px] text-arc-text-3 mt-2">JPEG, PNG, TIFF, WebP supported</p>
          </div>
        </div>
      </div>
    );
  }

  function openFile(file: File) {
    const newId = crypto.randomUUID();
    const label = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Untitled';
    putImage(newId, file, { filename: file.name, mime: file.type || 'application/octet-stream' })
      .then(() => addTab({ sessionId: newId, label, kind: 'local' }))
      .catch(() => addTab({ sessionId: newId, label, kind: 'local' }));
  }

  return (
    <div className="fixed inset-0 z-50">
      <StudioShell key={activeTabId} sessionId={activeTabId} />
    </div>
  );
}
