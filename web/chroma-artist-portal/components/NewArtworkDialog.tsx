// web/chroma-artist-portal/components/NewArtworkDialog.tsx
'use client';
import { useState } from 'react';
import { api } from '@arc/shared/lib/api-client';
import type { CmaDocument } from '@arc/shared/lib/types';

interface Preset {
  label: string;
  subLabel: string;
  width: number;
  height: number;
  dpi: number;
}

const PRESETS: Preset[] = [
  { label: 'Landscape 16×12"', subLabel: '4800 × 3600 · 300 DPI', width: 4800, height: 3600, dpi: 300 },
  { label: 'Landscape 24×18"', subLabel: '7200 × 5400 · 300 DPI', width: 7200, height: 5400, dpi: 300 },
  { label: 'Portrait 12×16"',  subLabel: '3600 × 4800 · 300 DPI', width: 3600, height: 4800, dpi: 300 },
  { label: 'Square 12×12"',    subLabel: '3600 × 3600 · 300 DPI', width: 3600, height: 3600, dpi: 300 },
  { label: 'Custom',           subLabel: 'Set your own dimensions', width: 0, height: 0, dpi: 300 },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (docId: string) => void;
}

export function NewArtworkDialog({ open, onClose, onCreated }: Props) {
  const [title, setTitle] = useState('Untitled Artwork');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [customW, setCustomW] = useState(3000);
  const [customH, setCustomH] = useState(2000);
  const [customDpi, setCustomDpi] = useState(300);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const preset = PRESETS[selectedIndex];
  const isCustom = selectedIndex === PRESETS.length - 1;
  const finalW = isCustom ? customW : preset.width;
  const finalH = isCustom ? customH : preset.height;
  const finalDpi = isCustom ? customDpi : preset.dpi;

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const doc = await api.cma.createDocument({
        title: title.trim() || 'Untitled Artwork',
        canvas_width_px: finalW,
        canvas_height_px: finalH,
        canvas_dpi: finalDpi,
      }) as CmaDocument;
      onCreated(doc.doc_id);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to create artwork');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl shadow-2xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-arc-border-1">
          <h2 className="text-base font-semibold text-arc-text-1">New Artwork</h2>
          <p className="text-xs text-arc-text-3 mt-0.5">Choose a canvas size to get started</p>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4">
          {/* Title */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-arc-text-3 uppercase tracking-wide mb-1.5">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60"
            />
          </div>

          {/* Preset grid */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-arc-text-3 uppercase tracking-wide mb-1.5">
              Canvas Size
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p, i) => (
                <button
                  key={p.label}
                  onClick={() => setSelectedIndex(i)}
                  className={[
                    'flex flex-col text-left px-3 py-2.5 rounded-lg border transition-colors text-xs',
                    selectedIndex === i
                      ? 'border-[#67e8f9]/60 bg-[#67e8f9]/8 text-arc-text-1'
                      : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-2 hover:border-arc-border-2',
                  ].join(' ')}
                >
                  <span className="font-medium">{p.label}</span>
                  <span className="text-[0.6rem] text-arc-text-3 mt-0.5">{p.subLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom inputs */}
          {isCustom && (
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Width (px)', value: customW, onChange: setCustomW },
                { label: 'Height (px)', value: customH, onChange: setCustomH },
                { label: 'DPI', value: customDpi, onChange: setCustomDpi },
              ].map(({ label, value, onChange }) => (
                <div key={label}>
                  <label className="block text-[0.6rem] text-arc-text-3 mb-1">{label}</label>
                  <input
                    type="number"
                    min={1}
                    value={value}
                    onChange={e => onChange(Number(e.target.value))}
                    className="w-full bg-arc-bg-2 border border-arc-border-1 rounded px-2 py-1.5 text-xs text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60"
                  />
                </div>
              ))}
            </div>
          )}

          {error && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-3 py-2">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-arc-border-1 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-4 py-2 bg-[#67e8f9] text-arc-black text-sm font-semibold rounded-lg hover:bg-[#a5f3fc] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {creating && (
              <span className="w-3.5 h-3.5 border-2 border-arc-black/30 border-t-arc-black rounded-full animate-spin" />
            )}
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
