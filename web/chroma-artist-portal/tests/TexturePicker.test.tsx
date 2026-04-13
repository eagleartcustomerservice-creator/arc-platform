/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/TexturePicker.test.tsx
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TexturePicker } from '../components/editor/TexturePicker';

const MOCK_TEXTURES = [
  { asset_id: 'ta_1', name: 'Rough Paper', category: 'paper', file_path: 'builtin/textures/rough_paper.png' },
  { asset_id: 'ta_2', name: 'Coarse Canvas', category: 'canvas', file_path: 'builtin/textures/canvas_coarse.png' },
  { asset_id: 'ta_3', name: 'Linen', category: 'fabric', file_path: 'builtin/textures/linen.png' },
];

describe('TexturePicker', () => {
  it('renders texture names', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Rough Paper')).toBeInTheDocument();
    expect(screen.getByText('Coarse Canvas')).toBeInTheDocument();
  });

  it('groups textures by category', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('paper')).toBeInTheDocument();
    expect(screen.getByText('canvas')).toBeInTheDocument();
  });

  it('calls onSelect with the texture asset when clicked', () => {
    const onSelect = vi.fn();
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Rough Paper'));
    expect(onSelect).toHaveBeenCalledWith(MOCK_TEXTURES[0]);
  });

  it('renders close button', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTitle('Close')).toBeInTheDocument();
  });

  it('calls onClose when close button clicked', () => {
    const onClose = vi.fn();
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByTitle('Close'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
