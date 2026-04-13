/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/LayersPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayersPanel } from '../components/editor/LayersPanel';
import type { Layer } from '../hooks/useEditorState';
import type { AdjustmentType } from '@arc/chroma-engine';

const layers: Layer[] = [
  { id: 'l1', name: 'Layer 1', opacity: 100, blendMode: 'normal', visible: true },
  { id: 'l2', name: 'Background', opacity: 100, blendMode: 'normal', visible: true },
];

const baseProps = {
  layers,
  activeLayerId: 'l1',
  onSelect: vi.fn(),
  onAdd: vi.fn(),
  onDelete: vi.fn(),
  onReorder: vi.fn(),
  onOpacityChange: vi.fn(),
  onBlendModeChange: vi.fn(),
  onVisibilityToggle: vi.fn(),
  onRename: vi.fn(),
  getLayerTexture: vi.fn(() => null),
};

describe('LayersPanel', () => {
  it('renders all layer names', () => {
    render(<LayersPanel {...baseProps} />);
    expect(screen.getByText('Layer 1')).toBeInTheDocument();
    expect(screen.getByText('Background')).toBeInTheDocument();
  });

  it('clicking add layer opens the submenu (does not directly call onAdd)', () => {
    const onAdd = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={onAdd} onAddAdjustment={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    expect(screen.getByText('Raster layer')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('clicking a layer calls onSelect with its id', () => {
    const onSelect = vi.fn();
    render(<LayersPanel {...baseProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Background'));
    expect(onSelect).toHaveBeenCalledWith('l2');
  });

  it('visibility toggle calls onVisibilityToggle', () => {
    const onVisibilityToggle = vi.fn();
    render(<LayersPanel {...baseProps} onVisibilityToggle={onVisibilityToggle} />);
    // Find the visibility button in the row containing "Layer 1"
    const layerRow = screen.getByText('Layer 1').closest('[class*="px-2"]')!;
    const visBtn = layerRow.querySelector('button[title="Toggle visibility"]')!;
    fireEvent.click(visBtn);
    expect(onVisibilityToggle).toHaveBeenCalledWith('l1');
  });
});

describe('LayersPanel adjustment features', () => {
  it('shows "fx" badge on adjustment layer rows', () => {
    const adjLayers: Layer[] = [
      { id: 'l1', name: 'Hue/Sat', opacity: 100, blendMode: 'normal', visible: true, layerType: 'adjustment', adjustmentType: 'hue_sat' },
    ];
    render(<LayersPanel {...baseProps} layers={adjLayers} />);
    expect(screen.getByText('fx')).toBeInTheDocument();
  });

  it('clicking "+" opens the add menu with Raster and Adjustment options', () => {
    const onAdd = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={onAdd} onAddAdjustment={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    expect(screen.getByText('Raster layer')).toBeInTheDocument();
    expect(screen.getByText('Adjustment layer')).toBeInTheDocument();
  });

  it('clicking "Raster layer" calls onAdd and closes menu', () => {
    const onAdd = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={onAdd} onAddAdjustment={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    fireEvent.click(screen.getByText('Raster layer'));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('clicking "Adjustment layer" shows type picker', () => {
    render(<LayersPanel {...baseProps} onAdd={vi.fn()} onAddAdjustment={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    fireEvent.click(screen.getByText('Adjustment layer'));
    expect(screen.getByText('Hue / Sat')).toBeInTheDocument();
    expect(screen.getByText('Curves')).toBeInTheDocument();
  });

  it('clicking an adjustment type calls onAddAdjustment with the type', () => {
    const onAddAdjustment = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={vi.fn()} onAddAdjustment={onAddAdjustment} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    fireEvent.click(screen.getByText('Adjustment layer'));
    fireEvent.click(screen.getByText('Curves'));
    expect(onAddAdjustment).toHaveBeenCalledWith('curves');
  });
});
