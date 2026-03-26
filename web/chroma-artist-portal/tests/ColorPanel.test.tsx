/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/ColorPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ColorPanel, hsbToHex, hexToHsb } from '../components/editor/ColorPanel';

describe('hsbToHex', () => {
  it('black → #000000', () => expect(hsbToHex(0, 0, 0)).toBe('#000000'));
  it('white → #ffffff', () => expect(hsbToHex(0, 0, 100)).toBe('#ffffff'));
  it('pure red → #ff0000', () => expect(hsbToHex(0, 100, 100)).toBe('#ff0000'));
});

describe('hexToHsb', () => {
  it('#000000 → [0,0,0]', () => expect(hexToHsb('#000000')).toEqual([0, 0, 0]));
  it('#ffffff → [0,0,100]', () => expect(hexToHsb('#ffffff')).toEqual([0, 0, 100]));
  it('#ff0000 → [0,100,100]', () => expect(hexToHsb('#ff0000')).toEqual([0, 100, 100]));
});

describe('ColorPanel', () => {
  const color = { h: 0, s: 0, b: 0, a: 100 };

  it('renders sliders for H, S, B, A', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('Hue')).toBeInTheDocument();
    expect(screen.getByTitle('Saturation')).toBeInTheDocument();
    expect(screen.getByTitle('Brightness')).toBeInTheDocument();
    expect(screen.getByTitle('Alpha')).toBeInTheDocument();
  });

  it('renders swatch add button', () => {
    render(<ColorPanel color={color} swatches={['#ff0000']} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('Add current color')).toBeInTheDocument();
  });

  it('clicking add swatch calls onAddSwatch', () => {
    const onAddSwatch = vi.fn();
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={onAddSwatch} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add current color'));
    expect(onAddSwatch).toHaveBeenCalledOnce();
  });
});
