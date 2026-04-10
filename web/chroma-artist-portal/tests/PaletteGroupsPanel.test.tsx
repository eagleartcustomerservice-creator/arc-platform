/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/PaletteGroupsPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaletteGroupsPanel } from '../components/editor/PaletteGroupsPanel';

const MOCK_GROUPS = [
  {
    group_id: 'pg_1',
    name: 'Warm Tones',
    swatches: [
      { swatch_id: 'sw_1', hex: '#ff6600', name: 'Orange', sort_order: 0 },
      { swatch_id: 'sw_2', hex: '#ff0000', name: 'Red', sort_order: 1 },
    ],
  },
  {
    group_id: 'pg_2',
    name: 'Cool Tones',
    swatches: [
      { swatch_id: 'sw_3', hex: '#0066ff', name: 'Blue', sort_order: 0 },
    ],
  },
];

describe('PaletteGroupsPanel', () => {
  it('renders group names', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByText('Warm Tones')).toBeInTheDocument();
    expect(screen.getByText('Cool Tones')).toBeInTheDocument();
  });

  it('renders swatches for each group', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('#ff6600')).toBeInTheDocument();
    expect(screen.getByTitle('#0066ff')).toBeInTheDocument();
  });

  it('calls onSelectColor with hex when swatch clicked', () => {
    const onSelectColor = vi.fn();
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={onSelectColor} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('#ff6600'));
    expect(onSelectColor).toHaveBeenCalledWith('#ff6600');
  });

  it('renders Add Group button', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('New palette group')).toBeInTheDocument();
  });

  it('calls onAddGroup when Add Group button clicked', () => {
    const onAddGroup = vi.fn();
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={onAddGroup} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('New palette group'));
    expect(onAddGroup).toHaveBeenCalledOnce();
  });
});
