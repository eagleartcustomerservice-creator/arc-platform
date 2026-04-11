// web/chroma-artist-portal/components/editor/LayersPanel.tsx
'use client';
import { useRef, useState } from 'react';
import type { Layer, BlendMode } from '@/hooks/useEditorState';
import type { AdjustmentType } from '@arc/chroma-engine';

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal',      label: 'Normal' },
  { value: 'multiply',    label: 'Multiply' },
  { value: 'screen',      label: 'Screen' },
  { value: 'overlay',     label: 'Overlay' },
  { value: 'soft-light',  label: 'Soft Light' },
  { value: 'hard-light',  label: 'Hard Light' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn',  label: 'Color Burn' },
  { value: 'darken',      label: 'Darken' },
  { value: 'lighten',     label: 'Lighten' },
  { value: 'difference',  label: 'Difference' },
  { value: 'exclusion',   label: 'Exclusion' },
];

const ADJUSTMENT_TYPES: { type: AdjustmentType; label: string }[] = [
  { type: 'levels',              label: 'Levels' },
  { type: 'hue_sat',             label: 'Hue / Sat' },
  { type: 'brightness_contrast', label: 'Brightness / Contrast' },
  { type: 'color_balance',       label: 'Color Balance' },
  { type: 'vibrance',            label: 'Vibrance' },
  { type: 'curves',              label: 'Curves' },
];

interface Props {
  layers: Layer[];
  activeLayerId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onAddAdjustment?: (type: AdjustmentType) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, newIndex: number) => void;
  onOpacityChange: (id: string, opacity: number) => void;
  onBlendModeChange: (id: string, mode: BlendMode) => void;
  onVisibilityToggle: (id: string) => void;
  onRename: (id: string, name: string) => void;
  getLayerTexture: (id: string) => WebGLTexture | null;
  onAddTextureLayer?: () => void;
}

function LayerRow({ layer, isActive, onSelect, onDelete, onOpacityChange, onBlendModeChange, onVisibilityToggle, onRename, canDelete }: {
  layer: Layer;
  isActive: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onOpacityChange: (v: number) => void;
  onBlendModeChange: (mode: BlendMode) => void;
  onVisibilityToggle: () => void;
  onRename: (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const isAdj = layer.layerType === 'adjustment';

  return (
    <div
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={[
        'px-2 py-1.5 cursor-pointer transition-colors',
        isActive ? 'bg-[#67e8f9]/10 border-l-2 border-[#67e8f9]/50' : 'hover:bg-arc-bg-2 border-l-2 border-transparent',
      ].join(' ')}
    >
      <div className="flex items-center gap-1.5">
        {/* Visibility */}
        <button
          title="Toggle visibility"
          onClick={e => { e.stopPropagation(); onVisibilityToggle(); }}
          className="text-arc-text-3 hover:text-arc-text-1 shrink-0"
        >
          <svg className={['w-3.5 h-3.5', !layer.visible && 'opacity-30'].filter(Boolean).join(' ')}
            fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>

        {/* Adjustment badge OR thumbnail */}
        {isAdj ? (
          <div className="w-7 h-7 bg-[#f0a030]/20 border border-[#f0a030]/40 rounded-sm shrink-0 flex items-center justify-center">
            <span className="text-[8px] text-[#f0a030] font-bold">fx</span>
          </div>
        ) : (
          <div className="w-7 h-7 bg-white rounded-sm border border-arc-border-1 shrink-0 overflow-hidden" />
        )}

        {/* Name */}
        <div className="flex-1 min-w-0">
          {editing ? (
            <input
              autoFocus
              defaultValue={layer.name}
              onBlur={e => { onRename(e.target.value); setEditing(false); }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              onClick={e => e.stopPropagation()}
              className="w-full bg-arc-bg-2 border border-[#67e8f9]/50 rounded px-1 text-[0.65rem] text-arc-text-1 focus:outline-none"
            />
          ) : (
            <span
              onDoubleClick={e => { e.stopPropagation(); setEditing(true); }}
              className={`text-[0.65rem] truncate block ${isAdj ? 'text-[#f0a030]' : 'text-arc-text-1'}`}
            >
              {layer.name}
            </span>
          )}
        </div>

        {/* Delete (hover + active + canDelete) */}
        {hovered && isActive && canDelete && (
          <button
            title="Delete layer"
            onClick={e => { e.stopPropagation(); onDelete(); }}
            className="text-arc-text-3 hover:text-red-400 shrink-0"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Opacity + Blend mode (raster only) */}
      {!isAdj && (
        <div className="flex items-center gap-1.5 mt-1 ml-5">
          <input
            type="number" min={0} max={100} value={layer.opacity}
            onClick={e => e.stopPropagation()}
            onChange={e => onOpacityChange(Math.max(0, Math.min(100, Number(e.target.value))))}
            className="w-10 bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-[0.6rem] text-arc-text-2 text-right focus:outline-none"
          />
          <span className="text-[0.55rem] text-arc-text-3">%</span>
          <select
            value={layer.blendMode}
            onClick={e => e.stopPropagation()}
            onChange={e => onBlendModeChange(e.target.value as BlendMode)}
            className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-[0.6rem] text-arc-text-2 focus:outline-none"
          >
            {BLEND_MODES.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

type AddMenuState = 'closed' | 'type-select' | 'adj-picker';

export function LayersPanel({ layers, activeLayerId, onSelect, onAdd, onAddAdjustment, onDelete, onReorder, onOpacityChange, onBlendModeChange, onVisibilityToggle, onRename, getLayerTexture, onAddTextureLayer }: Props) {
  const dragId = useRef<string | null>(null);
  const [addMenu, setAddMenu] = useState<AddMenuState>('closed');

  function handleAddRaster() {
    onAdd();
    setAddMenu('closed');
  }

  function handleAddAdjType(type: AdjustmentType) {
    onAddAdjustment?.(type);
    setAddMenu('closed');
  }

  return (
    <div className="flex flex-col relative">
      <div className="flex items-center justify-between px-3 py-2 border-b border-arc-border-1">
        <span className="text-[0.6rem] font-semibold text-arc-text-2 uppercase tracking-wide">Layers</span>
        <div className="flex items-center gap-1.5">
          {onAddTextureLayer && (
            <button
              title="Add texture layer"
              onClick={onAddTextureLayer}
              className="text-[0.55rem] text-arc-text-3 hover:text-arc-text-1 border border-arc-border-1 rounded px-1.5 py-0.5 transition-colors"
            >
              + Texture
            </button>
          )}
          <button
            title="Add layer"
            onClick={() => setAddMenu(m => m === 'closed' ? 'type-select' : 'closed')}
            className="text-[#67e8f9] hover:text-[#a5f3fc] text-sm leading-none"
          >
            +
          </button>
        </div>
      </div>

      {/* Add layer menu */}
      {addMenu !== 'closed' && (
        <div className="absolute top-9 right-2 z-20 bg-[#252525] border border-[#444] rounded shadow-xl min-w-[160px]">
          {addMenu === 'type-select' && (
            <>
              <button
                onClick={handleAddRaster}
                className="w-full text-left px-3 py-2 text-[10px] text-arc-text-1 hover:bg-white/10 flex items-center gap-2"
              >
                <span className="text-[#67e8f9] text-xs">▪</span> Raster layer
              </button>
              <button
                onClick={() => setAddMenu('adj-picker')}
                className="w-full text-left px-3 py-2 text-[10px] text-[#f0a030] hover:bg-white/10 flex items-center gap-2"
              >
                <span className="text-xs">fx</span> Adjustment layer
              </button>
            </>
          )}
          {addMenu === 'adj-picker' && (
            <>
              <div className="px-3 py-1.5 text-[9px] text-arc-text-3 border-b border-white/10">
                Pick type
              </div>
              {ADJUSTMENT_TYPES.map(({ type, label }) => (
                <button
                  key={type}
                  onClick={() => handleAddAdjType(type)}
                  className="w-full text-left px-3 py-2 text-[10px] text-arc-text-1 hover:bg-white/10"
                >
                  {label}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Click-away to close menu */}
      {addMenu !== 'closed' && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setAddMenu('closed')}
        />
      )}

      <div className="overflow-y-auto">
        {[...layers].reverse().map((layer, reverseIdx) => {
          const realIdx = layers.length - 1 - reverseIdx;
          return (
            <div
              key={layer.id}
              draggable
              onDragStart={() => { dragId.current = layer.id; }}
              onDragOver={e => e.preventDefault()}
              onDrop={() => {
                if (dragId.current && dragId.current !== layer.id) {
                  onReorder(dragId.current, realIdx);
                }
                dragId.current = null;
              }}
            >
              <LayerRow
                layer={layer}
                isActive={layer.id === activeLayerId}
                canDelete={layers.length > 1}
                onSelect={() => onSelect(layer.id)}
                onDelete={() => onDelete(layer.id)}
                onOpacityChange={v => onOpacityChange(layer.id, v)}
                onBlendModeChange={m => onBlendModeChange(layer.id, m)}
                onVisibilityToggle={() => onVisibilityToggle(layer.id)}
                onRename={name => onRename(layer.id, name)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
