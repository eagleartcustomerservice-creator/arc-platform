/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/BrushPresetPicker.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrushPresetPicker } from '../components/editor/BrushPresetPicker';

const MOCK_PRESETS = [
  { preset_id: 'bp_1', name: 'Hard Pencil', category: 'pencils', tip_shape: 'circle', params: '{}', is_builtin: 1 },
  { preset_id: 'bp_2', name: 'Soft Round',  category: 'painting', tip_shape: 'circle', params: '{}', is_builtin: 1 },
];

describe('BrushPresetPicker', () => {
  it('renders preset names', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Hard Pencil')).toBeInTheDocument();
    expect(screen.getByText('Soft Round')).toBeInTheDocument();
  });

  it('groups presets by category', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('pencils')).toBeInTheDocument();
    expect(screen.getByText('painting')).toBeInTheDocument();
  });

  it('calls onSelect when a preset is clicked', () => {
    const onSelect = vi.fn();
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Hard Pencil'));
    expect(onSelect).toHaveBeenCalledWith(MOCK_PRESETS[0]);
  });

  it('marks the active preset', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId="bp_2" onSelect={vi.fn()} onClose={vi.fn()} />);
    const softRoundBtn = screen.getByText('Soft Round').closest('button');
    expect(softRoundBtn?.className).toMatch(/ring|border|active/);
  });
});
