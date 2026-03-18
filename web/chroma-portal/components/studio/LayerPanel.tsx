'use client';

import { useState, useRef, useCallback } from 'react';
import type { Layer, LayerBlendMode, AdjustmentPreset } from '../../lib/layers/LayerStack';
import { BLEND_MODE_V2_LABELS } from '../../lib/layers/LayerStack';
import type { LayerBlendModeV2 } from '../../lib/layers/LayerStack';
import type { LayerLutState } from './StudioShell';
import { LutBadges } from './LutBadges';

/* ── Props ───────────────────────────────────────────────── */

interface LayerPanelProps {
  layers: Layer[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onToggleVisibility: (index: number) => void;
  onToggleLock: (index: number) => void;
  onOpacityChange: (index: number, opacity: number) => void;
  onBlendModeChange: (index: number, mode: LayerBlendMode) => void;
  onAddLayerPreset: (preset: AdjustmentPreset) => void;
  onDeleteLayer: (index: number) => void;
  onMoveLayer: (from: number, to: number) => void;
  onRenameLayer: (index: number, name: string) => void;
  onToggleMaskVisible: (index: number) => void;
  onToggleSolo: (index: number) => void;
  onToggleMute: (index: number) => void;
  onClearSolos: () => void;
  onMergeDown?: () => void;
  onFlatten?: () => void;
  onAddMask?: (index: number) => void;
  /** Map of layer.id → 64×64 mask thumbnail data URL */
  maskThumbnails?: Map<string, string>;
  /** Per-layer LUT readiness states */
  lutStates?: Record<string, LayerLutState>;
  /** Per-layer fallback flags (client-baked preview when pinned not loaded) */
  fallbackFlags?: Map<string, { curvesFallback: boolean; hslFallback: boolean }>;
  /** One-click bake for a layer's curves op */
  onBakeCurves?: (layerId: string) => void;
  /** One-click bake for a layer's HSL op (draft 17) */
  onBakeHsl17?: (layerId: string) => void;
  /** One-click bake for a layer's HSL op (final 33) */
  onBakeHsl33?: (layerId: string) => void;
  /** Bake all missing LUTs across all layers */
  onBakeAllMissing?: () => void;
  /** Whether a bake-all operation is in progress */
  bakeAllBusy?: boolean;
  /** Progress of the current bake-all operation */
  bakeAllProgress?: { done: number; total: number } | null;
  /** Auto-bake toggle */
  autoBake?: boolean;
  onAutoBakeChange?: (enabled: boolean) => void;
  /** When true, hide presets that are not backend parity-safe. */
  backendSafeOnly?: boolean;
}

const PRESET_OPTIONS: Array<{ value: AdjustmentPreset; label: string }> = [
  { value: 'exposure', label: 'Exposure' },
  { value: 'levels', label: 'Levels' },
  { value: 'curves', label: 'Curves' },
  { value: 'hsl', label: 'HSL' },
  { value: 'vibrance', label: 'Vibrance' },
  { value: 'color_grading', label: 'Color Grading' },
  { value: 'split_toning', label: 'Split Toning' },
  { value: 'vignette', label: 'Vignette' },
  { value: 'grain', label: 'Grain' },
  { value: 'empty', label: 'Empty' },
];

const BACKEND_UNSAFE_PRESETS = new Set<AdjustmentPreset>([
  'vibrance',
  'color_grading',
  'split_toning',
  'vignette',
  'grain',
]);

export function LayerPanel({
  layers, activeIndex, onSelect, onToggleVisibility, onToggleLock,
  onOpacityChange, onBlendModeChange, onAddLayerPreset, onDeleteLayer,
  onMoveLayer, onRenameLayer, onToggleMaskVisible, onToggleSolo,
  onToggleMute, onClearSolos, onMergeDown, onFlatten, onAddMask,
  maskThumbnails, lutStates, onBakeCurves, onBakeHsl17, onBakeHsl33, onBakeAllMissing,
  bakeAllBusy, bakeAllProgress, autoBake, onAutoBakeChange,
  backendSafeOnly = false,
}: LayerPanelProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const dragIdxRef = useRef<number | null>(null);

  const handleDoubleClick = useCallback((index: number, name: string) => {
    setEditingIdx(index);
    setEditingName(name);
  }, []);

  const commitRename = useCallback(() => {
    if (editingIdx !== null && editingName.trim()) {
      onRenameLayer(editingIdx, editingName.trim());
    }
    setEditingIdx(null);
  }, [editingIdx, editingName, onRenameLayer]);

  // Determine if any layer has missing/error/stale LUT status
  const hasAnyActionable = lutStates && Object.values(lutStates).some((s) => {
    const actionable = new Set(['missing', 'error', 'stale']);
    if (s.curves && actionable.has(s.curves.status)) return true;
    if (s.hsl17 && actionable.has(s.hsl17.status)) return true;
    if (s.hsl33 && actionable.has(s.hsl33.status)) return true;
    return false;
  });

  return (
    <div className="border-t border-arc-border-1">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-arc-border-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">Layers</span>
        <div className="flex gap-1 relative">
          {layers.some((l) => l.solo) && (
            <button
              type="button"
              onClick={onClearSolos}
              className="text-[9px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30"
              title="Clear all solos"
            >
              Clear Solo
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="h-5 w-5 flex items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            title="New Layer"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
          </button>
          {showAddMenu && (
            <div className="absolute top-6 right-0 z-50 bg-arc-bg-2 border border-arc-border-1 rounded shadow-lg py-1 min-w-[100px]">
              {PRESET_OPTIONS
                .filter((p) => !backendSafeOnly || !BACKEND_UNSAFE_PRESETS.has(p.value))
                .map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => { onAddLayerPreset(p.value); setShowAddMenu(false); }}
                  className="w-full text-left px-3 py-1 text-[10px] text-arc-text-2 hover:bg-arc-bg-3 transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onDeleteLayer(activeIndex)}
            disabled={layers.length <= 1}
            className="h-5 w-5 flex items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-30"
            title="Delete Layer"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Blend mode + opacity for active layer */}
      {layers[activeIndex] && (
        <div className="flex items-center gap-2 px-3 py-1 border-b border-arc-border-1">
          <select
            value={layers[activeIndex].blendMode}
            onChange={(e) => onBlendModeChange(activeIndex, e.target.value as LayerBlendMode)}
            className="flex-1 bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-[10px] text-arc-text-1"
          >
            {(Object.entries(BLEND_MODE_V2_LABELS) as Array<[LayerBlendModeV2, string]>).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(layers[activeIndex].opacity * 100)}
              onChange={(e) => onOpacityChange(activeIndex, Number(e.target.value) / 100)}
              className="w-14 h-1 accent-[var(--arc-gold-1)]"
            />
            <span className="w-7 text-right tabular-nums">{Math.round(layers[activeIndex].opacity * 100)}%</span>
          </label>
        </div>
      )}

      {/* Layer list (top-to-bottom = front-to-back) */}
      <div className="max-h-[200px] overflow-y-auto">
        {[...layers].reverse().map((layer, ri) => {
          const i = layers.length - 1 - ri;
          const st = lutStates?.[layer.id];
          const hasCurvesOp = layer.ops.some((o) => o.op === 'curves_v2');
          const hasHslOp = layer.ops.some((o) => o.op === 'hsl');

          return (
            <div
              key={layer.id}
              onClick={() => onSelect(i)}
              draggable
              onDragStart={(e) => {
                dragIdxRef.current = i;
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdxRef.current !== null && dragIdxRef.current !== i) {
                  onMoveLayer(dragIdxRef.current, i);
                }
                dragIdxRef.current = null;
              }}
              className={`px-3 py-1.5 cursor-pointer transition-colors ${
                i === activeIndex ? 'bg-arc-gold-1/10' : 'hover:bg-arc-bg-3'
              }`}
            >
              <div className="flex items-center gap-2">
                {/* Visibility */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onToggleVisibility(i); }}
                  className={`h-4 w-4 flex items-center justify-center text-[10px] ${
                    layer.visible ? 'text-arc-text-2' : 'text-arc-text-3 opacity-30'
                  }`}
                  title={layer.visible ? 'Hide' : 'Show'}
                >
                  {layer.visible ? '\u{1F441}' : '\u25CB'}
                </button>

                {/* Solo */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onToggleSolo(i); }}
                  className={`h-4 w-4 flex items-center justify-center text-[9px] font-bold rounded ${
                    layer.solo ? 'bg-yellow-500/30 text-yellow-400' : 'text-arc-text-3 opacity-40 hover:opacity-100'
                  }`}
                  title={layer.solo ? 'Unsolo' : 'Solo'}
                >
                  S
                </button>

                {/* Mute */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onToggleMute(i); }}
                  className={`h-4 w-4 flex items-center justify-center text-[9px] font-bold rounded ${
                    layer.muted ? 'bg-red-500/30 text-red-400' : 'text-arc-text-3 opacity-40 hover:opacity-100'
                  }`}
                  title={layer.muted ? 'Unmute' : 'Mute'}
                >
                  M
                </button>

                {/* Layer info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    {editingIdx === i ? (
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setEditingIdx(null);
                        }}
                        autoFocus
                        className="text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded px-1 w-full text-arc-text-1"
                      />
                    ) : (
                      <span
                        onDoubleClick={() => handleDoubleClick(i, layer.name)}
                        className={`text-[10px] font-medium truncate ${
                          i === activeIndex ? 'text-arc-gold-1' : 'text-arc-text-2'
                        }`}
                      >
                        {layer.name}
                      </span>
                    )}
                    {layer.type === 'adjustment' && (
                      <span className="text-[8px] bg-arc-bg-3 text-arc-text-3 px-1 rounded">ADJ</span>
                    )}
                    {layer.locked && (
                      <span className="text-[8px] text-arc-text-3">{'\u{1F512}'}</span>
                    )}
                  </div>
                </div>

                {/* Mask thumbnail + toggle */}
                {layer.mask && (
                  <div className="flex items-center gap-0.5">
                    {maskThumbnails?.get(layer.id) && (
                      <img
                        src={maskThumbnails.get(layer.id)}
                        alt="Mask"
                        className="w-5 h-5 rounded border border-arc-border-1 object-cover"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onToggleMaskVisible(i); }}
                      className={`text-[9px] px-1 rounded ${
                        layer.maskVisible ? 'bg-arc-gold-1/20 text-arc-gold-1' : 'text-arc-text-3'
                      }`}
                      title={layer.maskVisible ? 'Hide Mask' : 'View Mask'}
                    >
                      M
                    </button>
                  </div>
                )}

                {/* Lock toggle */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onToggleLock(i); }}
                  className="text-[10px] text-arc-text-3 hover:text-arc-text-1"
                  title={layer.locked ? 'Unlock' : 'Lock'}
                >
                  {layer.locked ? '\u{1F512}' : '\u{1F513}'}
                </button>
              </div>

              {/* LUT Status Badges */}
              {(hasCurvesOp || hasHslOp) && st && (
                <LutBadges
                  curves={hasCurvesOp ? st.curves : undefined}
                  hsl17={hasHslOp ? st.hsl17 : undefined}
                  hsl33={hasHslOp ? st.hsl33 : undefined}
                  onBakeCurves={() => onBakeCurves?.(layer.id)}
                  onBakeHsl17={() => onBakeHsl17?.(layer.id)}
                  onBakeHsl33={() => onBakeHsl33?.(layer.id)}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Footer actions */}
      <div className="flex items-center gap-1 px-3 py-1 border-t border-arc-border-1">
        {onAddMask && (
          <button
            type="button"
            onClick={() => onAddMask(activeIndex)}
            disabled={!!layers[activeIndex]?.mask}
            className="text-[9px] px-1.5 py-0.5 rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-30"
            title="Add Mask to Layer"
          >
            + Mask
          </button>
        )}
        {onMergeDown && (
          <button
            type="button"
            onClick={onMergeDown}
            disabled={activeIndex <= 0}
            className="text-[9px] px-1.5 py-0.5 rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-30"
            title="Merge Down"
          >
            Merge
          </button>
        )}
        {onFlatten && (
          <button
            type="button"
            onClick={onFlatten}
            disabled={layers.length <= 1}
            className="text-[9px] px-1.5 py-0.5 rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-30"
            title="Flatten All Layers"
          >
            Flatten
          </button>
        )}
        {hasAnyActionable && onBakeAllMissing && (
          <button
            type="button"
            onClick={onBakeAllMissing}
            disabled={bakeAllBusy}
            className={`text-[9px] px-1.5 py-0.5 rounded transition-colors ml-auto ${
              bakeAllBusy
                ? 'bg-amber-500/20 text-amber-400 animate-pulse cursor-wait'
                : 'bg-orange-500/20 text-orange-400 hover:bg-orange-500/30'
            }`}
            title="Bake all missing/stale LUTs"
          >
            {bakeAllBusy && bakeAllProgress
              ? `Baking\u2026 ${bakeAllProgress.done}/${bakeAllProgress.total}`
              : 'Bake All Missing'}
          </button>
        )}
      </div>

      {/* Auto-bake toggle */}
      {onAutoBakeChange && (
        <div className="flex items-center gap-2 px-3 py-1 border-t border-arc-border-1">
          <label className="flex items-center gap-1.5 text-[9px] text-arc-text-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBake ?? true}
              onChange={(e) => onAutoBakeChange(e.target.checked)}
              className="h-3 w-3 rounded accent-[var(--arc-gold-1)]"
            />
            Auto-bake LUTs
          </label>
        </div>
      )}
    </div>
  );
}
