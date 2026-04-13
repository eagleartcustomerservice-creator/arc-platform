// web/chroma-artist-portal/components/editor/BrushPresetPicker.tsx
'use client';

export interface PresetItem {
  preset_id: string;
  name: string;
  category: string;
  tip_shape: string;
  params: string;
  is_builtin: number;
  grain_asset_id?: string | null;
}

interface Props {
  presets: PresetItem[];
  activePresetId: string | null;
  onSelect: (preset: PresetItem) => void;
  onClose: () => void;
}

export function BrushPresetPicker({ presets, activePresetId, onSelect, onClose }: Props) {
  const byCategory = presets.reduce<Record<string, PresetItem[]>>((acc, p) => {
    if (!acc[p.category]) acc[p.category] = [];
    acc[p.category].push(p);
    return acc;
  }, {});

  return (
    <div
      className="absolute z-50 top-10 left-0 w-56 bg-arc-bg-1 border border-arc-border-1 rounded shadow-xl overflow-y-auto max-h-80"
      onMouseLeave={onClose}
    >
      {Object.entries(byCategory).map(([category, items]) => (
        <div key={category}>
          <p className="px-3 pt-2 pb-0.5 text-[0.55rem] text-arc-text-3 uppercase tracking-widest">
            {category}
          </p>
          {items.map(p => (
            <button
              key={p.preset_id}
              onClick={() => { onSelect(p); onClose(); }}
              className={[
                'w-full text-left px-3 py-1.5 text-xs text-arc-text-1 hover:bg-arc-bg-2 transition-colors',
                p.preset_id === activePresetId ? 'ring-1 ring-inset ring-[#67e8f9]/40 bg-[#67e8f9]/5' : '',
              ].join(' ')}
            >
              {p.name}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
