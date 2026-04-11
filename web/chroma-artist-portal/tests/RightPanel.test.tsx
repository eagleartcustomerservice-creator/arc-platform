/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/RightPanel.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RightPanel } from '../components/editor/RightPanel';
import type { Layer, HsbColor } from '../hooks/useEditorState';

vi.mock('../components/editor/LayersPanel', () => ({
  LayersPanel: () => <div data-testid="layers-panel" />,
}));

let capturedProps: any = null;
vi.mock('../components/editor/AdjustmentPanel', () => ({
  AdjustmentPanel: (props: any) => {
    capturedProps = props;
    return (
      <div data-testid="adjustment-panel">
        <button onClick={() => props.onChange({ hue: 10 })}>trigger</button>
      </div>
    );
  },
}));
vi.mock('../components/editor/ColorPanel', () => ({
  ColorPanel: () => <div data-testid="color-panel" />,
  hsbToHex: () => '#000000',
}));

const baseColor: HsbColor = { h: 0, s: 0, b: 0, a: 100 };

const baseProps = {
  color: baseColor,
  swatches: [],
  onColorChange: vi.fn(),
  onAddSwatch: vi.fn(),
  onRemoveSwatch: vi.fn(),
  layers: [],
  activeLayerId: '',
  onLayerSelect: vi.fn(),
  onLayerAdd: vi.fn(),
  onLayerDelete: vi.fn(),
  onLayerReorder: vi.fn(),
  onLayerOpacity: vi.fn(),
  onLayerBlendMode: vi.fn(),
  onLayerVisibility: vi.fn(),
  onLayerRename: vi.fn(),
  getLayerTexture: vi.fn().mockReturnValue(null),
};

const rasterLayer: Layer = {
  id: 'r1',
  name: 'Raster Layer',
  opacity: 100,
  blendMode: 'normal',
  visible: true,
  layerType: 'raster',
};

const adjustmentLayer: Layer = {
  id: 'adj1',
  name: 'Hue/Sat',
  opacity: 100,
  blendMode: 'normal',
  visible: true,
  layerType: 'adjustment',
  adjustmentType: 'hue_sat',
  adjustmentParams: { hue: 0, saturation: 0, lightness: 0 },
};

describe('RightPanel', () => {
  beforeEach(() => {
    capturedProps = null;
  });

  it('renders Layers tab by default', () => {
    render(<RightPanel {...baseProps} />);
    expect(screen.getByTestId('layers-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('adjustment-panel')).not.toBeInTheDocument();
  });

  it('Adjust tab is disabled when no adjustment layer selected', () => {
    render(<RightPanel {...baseProps} selectedLayer={rasterLayer} />);
    const adjustTab = screen.getByRole('button', { name: /adjust/i });
    expect(adjustTab).toBeDisabled();
    expect(adjustTab).toHaveAttribute('data-disabled', 'true');
  });

  it('Adjust tab is disabled when selectedLayer is null', () => {
    render(<RightPanel {...baseProps} selectedLayer={null} />);
    const adjustTab = screen.getByRole('button', { name: /adjust/i });
    expect(adjustTab).toBeDisabled();
  });

  it('auto-switches to Adjust tab when selectedLayer is an adjustment layer', () => {
    const { rerender } = render(<RightPanel {...baseProps} selectedLayer={rasterLayer} />);
    // Initially showing layers panel
    expect(screen.getByTestId('layers-panel')).toBeInTheDocument();

    // Switch to an adjustment layer
    rerender(<RightPanel {...baseProps} selectedLayer={adjustmentLayer} />);
    expect(screen.getByTestId('adjustment-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('layers-panel')).not.toBeInTheDocument();
  });

  it('renders AdjustmentPanel with correct props when on Adjust tab with adjustment layer', () => {
    render(<RightPanel {...baseProps} selectedLayer={adjustmentLayer} />);
    expect(screen.getByTestId('adjustment-panel')).toBeInTheDocument();
    expect(capturedProps.type).toBe('hue_sat');
    expect(capturedProps.params).toEqual({ hue: 0, saturation: 0, lightness: 0 });
  });

  it('shows placeholder when on Adjust tab but no adjustment layer', () => {
    // A layer with adjustment type but missing adjustmentType/adjustmentParams
    const layerNoType: Layer = {
      id: 'adj2',
      name: 'No Type',
      opacity: 100,
      blendMode: 'normal',
      visible: true,
      layerType: 'adjustment',
      // no adjustmentType or adjustmentParams
    };
    const { getAllByRole } = render(<RightPanel {...baseProps} selectedLayer={layerNoType} />);
    // Click Adjust tab (it's enabled since layerType === 'adjustment')
    const adjustTabs = getAllByRole('button', { name: /adjust/i });
    fireEvent.click(adjustTabs[0]);
    expect(screen.getByText('Select an adjustment layer')).toBeInTheDocument();
  });

  it('onChange calls onUpdateAdjustmentParams with layer id and new params', () => {
    const onUpdateAdjustmentParams = vi.fn();
    render(
      <RightPanel
        {...baseProps}
        selectedLayer={adjustmentLayer}
        onUpdateAdjustmentParams={onUpdateAdjustmentParams}
      />
    );
    // AdjustmentPanel is shown (auto-switched); click the trigger button
    fireEvent.click(screen.getByRole('button', { name: 'trigger' }));
    expect(onUpdateAdjustmentParams).toHaveBeenCalledWith('adj1', { hue: 10 });
  });
});
