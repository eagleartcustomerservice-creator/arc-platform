'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { RefObject } from 'react';
import type { DesignCanvasHandle, DesignLayer } from '../../lib/designCanvas';
import UploadTab from './UploadTab';
import TextTab from './TextTab';
import LayersTab from './LayersTab';
import PropertiesTab from './PropertiesTab';
import TemplatesTab from './TemplatesTab';

type TabKey = 'upload' | 'text' | 'layers' | 'properties' | 'templates';

interface DesignSidebarProps {
  canvasHandle: RefObject<DesignCanvasHandle | null>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedObject: any | null;
  pixelsPerInch: number;
  productType?: string;
  geometryType?: string;
  onApplyTemplate?: (designJson: string) => void;
}

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  {
    key: 'upload',
    label: 'Upload',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z"
        />
      </svg>
    ),
  },
  {
    key: 'text',
    label: 'Text',
    icon: <span className="text-sm font-bold leading-none">Aa</span>,
  },
  {
    key: 'layers',
    label: 'Layers',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M6.429 9.75 2.25 12l4.179 2.25m0-4.5 5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L12 12.75 6.429 9.75m11.142 0 4.179 2.25-9.75 5.25-9.75-5.25 4.179-2.25"
        />
      </svg>
    ),
  },
  {
    key: 'properties',
    label: 'Properties',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75"
        />
      </svg>
    ),
  },
  {
    key: 'templates',
    label: 'Templates',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.75 6A2.25 2.25 0 0 1 6 3.75h3a2.25 2.25 0 0 1 2.25 2.25v3A2.25 2.25 0 0 1 9 11.25H6A2.25 2.25 0 0 1 3.75 9v-3ZM12.75 6A2.25 2.25 0 0 1 15 3.75h3a2.25 2.25 0 0 1 2.25 2.25v3A2.25 2.25 0 0 1 18 11.25h-3A2.25 2.25 0 0 1 12.75 9v-3ZM3.75 15A2.25 2.25 0 0 1 6 12.75h3a2.25 2.25 0 0 1 2.25 2.25v3A2.25 2.25 0 0 1 9 20.25H6A2.25 2.25 0 0 1 3.75 18v-3ZM12.75 15A2.25 2.25 0 0 1 15 12.75h3a2.25 2.25 0 0 1 2.25 2.25v3A2.25 2.25 0 0 1 18 20.25h-3a2.25 2.25 0 0 1-2.25-2.25v-3Z"
        />
      </svg>
    ),
  },
];

export default function DesignSidebar({
  canvasHandle,
  selectedObject,
  pixelsPerInch,
  productType,
  geometryType,
  onApplyTemplate,
}: DesignSidebarProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('upload');
  const prevTabRef = useRef<TabKey>('upload');
  const wasSelectedRef = useRef(false);

  // Auto-switch to 'properties' when an object is selected, revert when cleared
  useEffect(() => {
    const hasSelection = selectedObject != null;
    if (hasSelection && !wasSelectedRef.current) {
      // Object just selected — switch to properties, remember previous tab
      prevTabRef.current = activeTab;
      setActiveTab('properties');
    } else if (!hasSelection && wasSelectedRef.current) {
      // Object just deselected — revert
      setActiveTab(prevTabRef.current);
    }
    wasSelectedRef.current = hasSelection;
    // We intentionally exclude activeTab to avoid re-running when we change it ourselves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedObject]);

  /* ── Layers data (polled from canvas handle) ─────────────── */
  const [layers, setLayers] = useState<DesignLayer[]>([]);

  // Refresh layers whenever the tab is 'layers' or on selection change
  const refreshLayers = useCallback(() => {
    if (canvasHandle.current) {
      setLayers(canvasHandle.current.getLayers());
    }
  }, [canvasHandle]);

  useEffect(() => {
    refreshLayers();
  }, [selectedObject, activeTab, refreshLayers]);

  /* ── Callbacks ───────────────────────────────────────────── */
  const handleAddImage = useCallback(
    (file: File) => {
      canvasHandle.current?.addImage(file);
      setTimeout(refreshLayers, 100);
    },
    [canvasHandle, refreshLayers],
  );

  const handleAddText = useCallback(() => {
    canvasHandle.current?.addText();
    setTimeout(refreshLayers, 100);
  }, [canvasHandle, refreshLayers]);

  const handleUpdateSelected = useCallback(
    (props: Record<string, unknown>) => {
      canvasHandle.current?.updateSelected(props);
    },
    [canvasHandle],
  );

  const handleDeleteSelected = useCallback(() => {
    canvasHandle.current?.deleteSelected();
    setTimeout(refreshLayers, 100);
  }, [canvasHandle, refreshLayers]);

  const handleSelectLayer = useCallback(
    (_id: string) => {
      // Selection is handled by canvas events; just refresh
      refreshLayers();
    },
    [refreshLayers],
  );

  const handleMoveLayer = useCallback(
    (id: string, dir: 'up' | 'down') => {
      canvasHandle.current?.moveLayer(id, dir);
      setTimeout(refreshLayers, 50);
    },
    [canvasHandle, refreshLayers],
  );

  const handleToggleVisibility = useCallback(
    (id: string) => {
      const layer = layers.find((l) => l.layerId === id);
      if (layer) {
        canvasHandle.current?.setLayerVisibility(id, !layer.visible);
        setTimeout(refreshLayers, 50);
      }
    },
    [canvasHandle, layers, refreshLayers],
  );

  const handleDeleteLayer = useCallback(
    (_id: string) => {
      // For simplicity, delete the selected object (user should select then delete)
      canvasHandle.current?.deleteSelected();
      setTimeout(refreshLayers, 100);
    },
    [canvasHandle, refreshLayers],
  );

  /* ── Map DesignLayer[] to LayersTab shape ────────────────── */
  const layerItems = layers.map((l) => ({
    id: l.layerId,
    type: l.type,
    name: l.layerName,
    visible: l.visible,
  }));

  return (
    <div className="bg-arc-bg-1 border-l border-arc-border-1 h-full overflow-y-auto flex flex-col">
      {/* Tab bar */}
      <div className="flex border-b border-arc-border-1 flex-shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 flex flex-col items-center gap-1 py-3 text-xs font-medium transition-colors ${
              activeTab === tab.key
                ? 'border-b-2 border-[#f77f00] text-[#f77f00] bg-[#f77f00]/5'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 p-4 overflow-y-auto">
        {activeTab === 'upload' && <UploadTab onAddImage={handleAddImage} />}
        {activeTab === 'text' && (
          <TextTab
            onAddText={handleAddText}
            selectedObject={selectedObject}
            onUpdateSelected={handleUpdateSelected}
          />
        )}
        {activeTab === 'layers' && (
          <LayersTab
            layers={layerItems}
            onSelect={handleSelectLayer}
            onMoveLayer={handleMoveLayer}
            onToggleVisibility={handleToggleVisibility}
            onDeleteLayer={handleDeleteLayer}
          />
        )}
        {activeTab === 'properties' && (
          <PropertiesTab
            selectedObject={selectedObject}
            pixelsPerInch={pixelsPerInch}
            onUpdateSelected={handleUpdateSelected}
            onDeleteSelected={handleDeleteSelected}
          />
        )}
        {activeTab === 'templates' && (
          <TemplatesTab
            productType={productType ?? ''}
            geometryType={geometryType ?? 'flat'}
            onApplyTemplate={onApplyTemplate ?? (() => {})}
          />
        )}
      </div>
    </div>
  );
}
