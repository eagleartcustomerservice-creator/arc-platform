'use client';
import { useState, useEffect } from 'react';
import { ColorPanel, hsbToHex } from './ColorPanel';
import { LayersPanel } from './LayersPanel';
import { AdjustmentPanel } from './AdjustmentPanel';
import type { HsbColor, Layer, BlendMode } from '@/hooks/useEditorState';
import type { AdjustmentType } from '@arc/chroma-engine';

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
  // Adjustment
  selectedLayer?: Layer | null;
  onUpdateAdjustmentParams?: (layerId: string, params: Record<string, unknown>) => void;
  onAddAdjustment?: (type: AdjustmentType) => void;
}

export function RightPanel(props: Props) {
  const {
    color, swatches, onColorChange, onAddSwatch, onRemoveSwatch,
    layers, activeLayerId, onLayerSelect, onLayerAdd, onLayerDelete,
    onLayerReorder, onLayerOpacity, onLayerBlendMode, onLayerVisibility,
    onLayerRename, getLayerTexture,
    selectedLayer, onUpdateAdjustmentParams, onAddAdjustment,
  } = props;

  const [activeTab, setActiveTab] = useState<'layers' | 'adjust'>('layers');

  useEffect(() => {
    if (selectedLayer?.layerType === 'adjustment') setActiveTab('adjust');
  }, [selectedLayer]);

  const isAdjustmentSelected = selectedLayer?.layerType === 'adjustment';
  const adjustDisabled = !isAdjustmentSelected;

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

      {/* Layers/Adjust section */}
      <div className="h-56 overflow-hidden flex flex-col">
        {/* Tab bar */}
        <div
          className="flex shrink-0 border-b border-arc-border-1"
          style={{ background: '#1a1a1a' }}
        >
          <button
            className="flex-1 py-1.5 text-[0.6rem] font-semibold uppercase tracking-wide transition-colors"
            style={
              activeTab === 'layers'
                ? { borderBottom: '2px solid #67e8f9', background: '#222', color: '#67e8f9' }
                : { borderBottom: '2px solid transparent', color: '#888' }
            }
            onClick={() => setActiveTab('layers')}
          >
            Layers
          </button>
          <button
            className="flex-1 py-1.5 text-[0.6rem] font-semibold uppercase tracking-wide transition-colors"
            style={
              adjustDisabled
                ? { borderBottom: '2px solid transparent', color: '#555', cursor: 'not-allowed' }
                : activeTab === 'adjust'
                ? { borderBottom: '2px solid #67e8f9', background: '#222', color: '#67e8f9' }
                : { borderBottom: '2px solid transparent', color: '#888' }
            }
            disabled={adjustDisabled}
            data-disabled={adjustDisabled ? 'true' : undefined}
            onClick={() => { if (!adjustDisabled) setActiveTab('adjust'); }}
          >
            Adjust
          </button>
        </div>

        {/* Tab content */}
        {activeTab === 'layers' ? (
          <LayersPanel
            layers={layers}
            activeLayerId={activeLayerId}
            onSelect={onLayerSelect}
            onAdd={onLayerAdd}
            onAddAdjustment={onAddAdjustment}
            onDelete={onLayerDelete}
            onReorder={onLayerReorder}
            onOpacityChange={onLayerOpacity}
            onBlendModeChange={onLayerBlendMode}
            onVisibilityToggle={onLayerVisibility}
            onRename={onLayerRename}
            getLayerTexture={getLayerTexture}
          />
        ) : (
          <div className="flex-1 overflow-y-auto">
            {selectedLayer?.adjustmentType && selectedLayer?.adjustmentParams != null ? (
              <AdjustmentPanel
                type={selectedLayer.adjustmentType}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                params={selectedLayer.adjustmentParams as any}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onChange={(newParams: any) => onUpdateAdjustmentParams?.(selectedLayer.id, newParams)}
              />
            ) : (
              <p className="text-[0.65rem] text-arc-text-3 px-3 py-4">Select an adjustment layer</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
