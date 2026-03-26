/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/LayersPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayersPanel } from '../components/editor/LayersPanel';
import type { Layer } from '../hooks/useEditorState';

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

  it('clicking add layer calls onAdd', () => {
    const onAdd = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={onAdd} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    expect(onAdd).toHaveBeenCalledOnce();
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
