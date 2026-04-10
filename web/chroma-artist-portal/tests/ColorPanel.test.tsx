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

// append to tests/ColorPanel.test.tsx

describe('ColorPanel CMYK mode', () => {
  const color = { h: 0, s: 100, b: 100, a: 100 }; // pure red

  it('renders HSB tab button', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByRole('button', { name: /hsb/i })).toBeInTheDocument();
  });

  it('renders CMYK tab button', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByRole('button', { name: /cmyk/i })).toBeInTheDocument();
  });

  it('switches to CMYK mode and shows C M Y K sliders', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /cmyk/i }));
    expect(screen.getByTitle('Cyan')).toBeInTheDocument();
    expect(screen.getByTitle('Magenta')).toBeInTheDocument();
    expect(screen.getByTitle('Yellow')).toBeInTheDocument();
    expect(screen.getByTitle('Key (Black)')).toBeInTheDocument();
  });

  it('CMYK sliders are absent in HSB mode', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.queryByTitle('Cyan')).not.toBeInTheDocument();
  });
});

// append to tests/ColorPanel.test.tsx

import { generateHarmony } from '../components/editor/ColorPanel';

describe('generateHarmony', () => {
  it('complementary returns 2 colors', () => {
    const result = generateHarmony(0, 80, 90, 'complementary');
    expect(result.length).toBe(2);
    expect(result[0].h).toBe(0);
    expect(result[1].h).toBe(180);
  });

  it('triadic returns 3 colors 120° apart', () => {
    const result = generateHarmony(0, 80, 90, 'triadic');
    expect(result.length).toBe(3);
    expect(result[1].h).toBe(120);
    expect(result[2].h).toBe(240);
  });

  it('analogous returns 5 colors', () => {
    const result = generateHarmony(0, 80, 90, 'analogous');
    expect(result.length).toBe(5);
  });

  it('split-complementary returns 3 colors', () => {
    const result = generateHarmony(0, 80, 90, 'split-complementary');
    expect(result.length).toBe(3);
  });

  it('square returns 4 colors', () => {
    const result = generateHarmony(0, 80, 90, 'square');
    expect(result.length).toBe(4);
  });
});

describe('ColorPanel harmony + soft-proof UI', () => {
  const color = { h: 0, s: 80, b: 90, a: 100 };

  it('renders harmony section label', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByText(/harmony/i)).toBeInTheDocument();
  });

  it('renders soft proof button when onToggleSoftProof provided', () => {
    render(
      <ColorPanel
        color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()}
        isSoftProof={false} onToggleSoftProof={vi.fn()}
      />
    );
    expect(screen.getByTitle(/soft.?proof/i)).toBeInTheDocument();
  });

  it('does not render soft proof button without onToggleSoftProof', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.queryByTitle(/soft.?proof/i)).not.toBeInTheDocument();
  });
});

import { rgbaToHsb } from '../components/editor/ColorPanel';

describe('rgbaToHsb', () => {
  it('[0,0,0] → [0,0,0] (black)', () =>
    expect(rgbaToHsb(0, 0, 0)).toEqual([0, 0, 0]));
  it('[255,255,255] → [0,0,100] (white)', () =>
    expect(rgbaToHsb(255, 255, 255)).toEqual([0, 0, 100]));
  it('[255,0,0] → [0,100,100] (red)', () =>
    expect(rgbaToHsb(255, 0, 0)).toEqual([0, 100, 100]));
  it('[0,255,0] → [120,100,100] (green)', () =>
    expect(rgbaToHsb(0, 255, 0)).toEqual([120, 100, 100]));
  it('[0,0,255] → [240,100,100] (blue)', () =>
    expect(rgbaToHsb(0, 0, 255)).toEqual([240, 100, 100]));
});
