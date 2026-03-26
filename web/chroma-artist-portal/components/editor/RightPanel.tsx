'use client';
import { ColorPanel, hsbToHex } from './ColorPanel';
import { LayersPanel } from './LayersPanel';
import type { HsbColor, Layer, BlendMode } from '@/hooks/useEditorState';

interface Props {
  // Color
  color: HsbColor;
  swatches: string[];
  onColorChange: (c: HsbColor) => void;
  onAddSwatch: () => void;
  onRemoveSwatch: (i: number) => void;
  // Layers
  layers: Layer[];
  activeLayerId: string;
  onLayerSelect: (id: string) => void;
  onLayerAdd: () => void;
  onLayerDelete: (id: string) => void;
  onLayerReorder: (id: string, newIndex: number) => void;
  onLayerOpacity: (id: string, opacity: number) => void;
  onLayerBlendMode: (id: string, mode: BlendMode) => void;
  onLayerVisibility: (id: string) => void;
  onLayerRename: (id: string, name: string) => void;
  getLayerTexture: (id: string) => WebGLTexture | null;
}

export function RightPanel(props: Props) {
  const {
    color, swatches, onColorChange, onAddSwatch, onRemoveSwatch,
    layers, activeLayerId, onLayerSelect, onLayerAdd, onLayerDelete,
    onLayerReorder, onLayerOpacity, onLayerBlendMode, onLayerVisibility,
    onLayerRename, getLayerTexture,
  } = props;

  return (
    <div className="w-56 bg-arc-bg-1 border-l border-arc-border-1 shrink-0 flex flex-col overflow-hidden">
      {/* Color section */}
      <div className="flex-1 overflow-y-auto border-b border-arc-border-1 min-h-0">
        <div className="sticky top-0 bg-arc-bg-1 z-10 px-3 py-2 border-b border-arc-border-1">
          <p className="text-[0.6rem] font-semibold text-arc-text-2 uppercase tracking-wide">Color</p>
        </div>
        <ColorPanel
          color={color}
          swatches={swatches}
          onChange={onColorChange}
          onAddSwatch={onAddSwatch}
          onRemoveSwatch={onRemoveSwatch}
        />
      </div>

      {/* Layers section */}
      <div className="h-56 overflow-hidden flex flex-col">
        <LayersPanel
          layers={layers}
          activeLayerId={activeLayerId}
          onSelect={onLayerSelect}
          onAdd={onLayerAdd}
          onDelete={onLayerDelete}
          onReorder={onLayerReorder}
          onOpacityChange={onLayerOpacity}
          onBlendModeChange={onLayerBlendMode}
          onVisibilityToggle={onLayerVisibility}
          onRename={onLayerRename}
          getLayerTexture={getLayerTexture}
        />
      </div>
    </div>
  );
}
