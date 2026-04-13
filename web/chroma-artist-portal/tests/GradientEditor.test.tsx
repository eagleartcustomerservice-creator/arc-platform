/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/GradientEditor.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GradientEditor, rasterizeGradient } from '../components/editor/GradientEditor';

describe('rasterizeGradient', () => {
  it('returns a Uint8Array of correct size', () => {
    const result = rasterizeGradient({
      width: 4, height: 4,
      startX: 0, startY: 0,
      endX: 4, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 0, 255, 255],
    });
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBe(4 * 4 * 4);
  });

  it('first pixel is near colorA for horizontal gradient', () => {
    const result = rasterizeGradient({
      width: 10, height: 1,
      startX: 0, startY: 0,
      endX: 10, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 255, 0, 255],
    });
    // First pixel (t=0) should be red
    expect(result[0]).toBe(255); // R
    expect(result[1]).toBe(0);   // G
  });

  it('last pixel is near colorB for horizontal gradient', () => {
    const result = rasterizeGradient({
      width: 10, height: 1,
      startX: 0, startY: 0,
      endX: 10, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 255, 0, 255],
    });
    // Last pixel (t≈1) should be green
    const lastIdx = (10 - 1) * 4;
    expect(result[lastIdx]).toBeLessThan(50);      // R near 0
    expect(result[lastIdx + 1]).toBeGreaterThan(200); // G near 255
  });
});

describe('GradientEditor', () => {
  it('renders color stop inputs', () => {
    render(<GradientEditor width={100} height={100} onRasterize={vi.fn()} />);
    const colorInputs = screen.getAllByTitle(/color stop/i);
    expect(colorInputs.length).toBeGreaterThanOrEqual(2);
  });

  it('renders Apply button', () => {
    render(<GradientEditor width={100} height={100} onRasterize={vi.fn()} />);
    expect(screen.getByRole('button', { name: /apply/i })).toBeInTheDocument();
  });

  it('calls onRasterize with Uint8Array when Apply clicked', () => {
    const onRasterize = vi.fn();
    render(<GradientEditor width={4} height={4} onRasterize={onRasterize} />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onRasterize).toHaveBeenCalledOnce();
    const [pixels] = onRasterize.mock.calls[0];
    expect(pixels).toBeInstanceOf(Uint8Array);
    expect(pixels.length).toBe(4 * 4 * 4);
  });
});
