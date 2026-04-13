// web/chroma-artist-portal/components/editor/PaletteGroupsPanel.tsx
'use client';
import { useState } from 'react';

export interface PaletteSwatchItem {
  swatch_id: string;
  hex: string;
  name: string | null;
  sort_order: number;
}

export interface PaletteGroupItem {
  group_id: string;
  name: string;
  swatches: PaletteSwatchItem[];
}

interface Props {
  groups: PaletteGroupItem[];
  onSelectColor: (hex: string) => void;
  onAddGroup: () => void;
  onRemoveSwatch: (groupId: string, swatchId: string) => void;
}

export function PaletteGroupsPanel({ groups, onSelectColor, onAddGroup, onRemoveSwatch }: Props) {
  const [openGroups, setOpenGroups] = useState<Set<string>>(
    () => new Set(groups.map(g => g.group_id))
  );

  const toggleGroup = (id: string) => {
    setOpenGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-1 mb-1">
        <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide">Palettes</p>
        <button
          title="New palette group"
          onClick={onAddGroup}
          className="w-5 h-5 rounded border border-dashed border-arc-border-2 flex items-center justify-center text-arc-text-3 hover:text-arc-text-1 hover:border-arc-border-1 text-xs transition-colors"
        >
          +
        </button>
      </div>

      {groups.map(group => (
        <div key={group.group_id}>
          <button
            onClick={() => toggleGroup(group.group_id)}
            className="w-full flex items-center gap-1 px-1 py-0.5 text-[0.65rem] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            <span className="text-[0.5rem]">{openGroups.has(group.group_id) ? '▾' : '▸'}</span>
            {group.name}
          </button>

          {openGroups.has(group.group_id) && (
            <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
              {group.swatches.map(sw => (
                <button
                  key={sw.swatch_id}
                  title={sw.hex}
                  onClick={() => onSelectColor(sw.hex)}
                  onContextMenu={e => { e.preventDefault(); onRemoveSwatch(group.group_id, sw.swatch_id); }}
                  className="w-5 h-5 rounded border border-arc-border-1 hover:scale-110 transition-transform"
                  style={{ background: sw.hex }}
                />
              ))}
            </div>
          )}
        </div>
      ))}

      {groups.length === 0 && (
        <p className="text-[0.6rem] text-arc-text-3 px-2 py-2 text-center">No palette groups yet.</p>
      )}
    </div>
  );
}
