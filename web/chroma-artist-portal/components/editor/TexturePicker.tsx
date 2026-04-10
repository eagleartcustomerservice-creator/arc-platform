// web/chroma-artist-portal/components/editor/TexturePicker.tsx
'use client';

export interface TextureAssetItem {
  asset_id: string;
  name: string;
  category: string;
  file_path: string;
}

interface Props {
  textures: TextureAssetItem[];
  onSelect: (asset: TextureAssetItem) => void;
  onClose: () => void;
}

export function TexturePicker({ textures, onSelect, onClose }: Props) {
  const byCategory = textures.reduce<Record<string, TextureAssetItem[]>>((acc, t) => {
    if (!acc[t.category]) acc[t.category] = [];
    acc[t.category].push(t);
    return acc;
  }, {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg shadow-2xl w-80 max-h-[70vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1 shrink-0">
          <h3 className="text-sm font-medium text-arc-text-1">Choose Texture</h3>
          <button
            title="Close"
            onClick={onClose}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors text-lg leading-none"
          >
            ×
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-2 space-y-3">
          {Object.entries(byCategory).map(([category, items]) => (
            <div key={category}>
              <p className="text-[0.55rem] text-arc-text-3 uppercase tracking-widest px-1 pb-1">
                {category}
              </p>
              <div className="space-y-0.5">
                {items.map(t => (
                  <button
                    key={t.asset_id}
                    onClick={() => { onSelect(t); onClose(); }}
                    className="w-full text-left px-3 py-2 text-xs text-arc-text-1 rounded hover:bg-arc-bg-2 transition-colors flex items-center gap-2"
                  >
                    <div className="w-8 h-8 bg-arc-bg-2 rounded border border-arc-border-1 shrink-0" />
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          ))}

          {textures.length === 0 && (
            <p className="text-xs text-arc-text-3 text-center py-4">No textures available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
