/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/CurvesEditor.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CurvesEditor } from '../components/editor/CurvesEditor';
import type { CurvesParams } from '@arc/chroma-engine';

const defaultParams: CurvesParams = {
  composite: [[0, 0], [255, 255]],
  r: [[0, 0], [255, 255]],
  g: [[0, 0], [255, 255]],
  b: [[0, 0], [255, 255]],
};

// Mock getBoundingClientRect for canvas (jsdom returns zeros by default)
function mockCanvasBCR() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 200, height: 200,
    right: 200, bottom: 200, x: 0, y: 0,
    toJSON: () => ({}),
  });
}

describe('CurvesEditor', () => {
  beforeEach(() => {
    mockCanvasBCR();
    // Stub getContext to avoid errors in jsdom
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    // jsdom doesn't implement PointerEvent — polyfill with MouseEvent so clientX/Y are preserved
    if (typeof window.PointerEvent === 'undefined') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).PointerEvent = class extends MouseEvent {
        pointerId: number;
        constructor(type: string, init: PointerEventInit & MouseEventInit = {}) {
          super(type, init);
          this.pointerId = (init as PointerEventInit).pointerId ?? 0;
        }
      };
    }
    // jsdom doesn't implement setPointerCapture — define a no-op stub
    if (!HTMLElement.prototype.setPointerCapture) {
      HTMLElement.prototype.setPointerCapture = () => {};
    }
  });

  it('renders channel tabs RGB, R, G, B', () => {
    render(<CurvesEditor params={defaultParams} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'RGB' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'R' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'G' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'B' })).toBeInTheDocument();
  });

  it('renders canvas with data-testid="curves-canvas"', () => {
    render(<CurvesEditor params={defaultParams} onChange={vi.fn()} />);
    expect(screen.getByTestId('curves-canvas')).toBeInTheDocument();
  });

  it('channel switch — clicking R tab sets it to active (data-active="true")', () => {
    render(<CurvesEditor params={defaultParams} onChange={vi.fn()} />);
    const rgbTab = screen.getByRole('button', { name: 'RGB' });
    const rTab = screen.getByRole('button', { name: 'R' });

    // Initially RGB is active
    expect(rgbTab).toHaveAttribute('data-active', 'true');
    expect(rTab).toHaveAttribute('data-active', 'false');

    // Click R tab
    fireEvent.click(rTab);

    expect(rTab).toHaveAttribute('data-active', 'true');
    expect(rgbTab).toHaveAttribute('data-active', 'false');
  });

  it('add point on click — pointerdown near polyline calls onChange with extra point', () => {
    const onChange = vi.fn();
    render(<CurvesEditor params={defaultParams} onChange={onChange} />);
    const canvas = screen.getByTestId('curves-canvas');

    // The default curve goes from (0, 200) to (200, 0) in pixel space (size=200).
    // Click in the middle area, near the diagonal polyline.
    // clientX=100, clientY=100 maps exactly to the center of the identity line.
    fireEvent.pointerDown(canvas, {
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });

    expect(onChange).toHaveBeenCalled();
    const called = onChange.mock.calls[0][0] as CurvesParams;
    // The composite channel should now have more than 2 points
    expect(called.composite.length).toBeGreaterThan(2);
  });

  it('reset button — click Reset calls onChange with identity curve for active channel', () => {
    const onChange = vi.fn();
    // Start with a modified curve
    const modifiedParams: CurvesParams = {
      ...defaultParams,
      composite: [[0, 0], [128, 200], [255, 255]],
    };
    render(<CurvesEditor params={modifiedParams} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /reset curve/i }));

    expect(onChange).toHaveBeenCalledOnce();
    const called = onChange.mock.calls[0][0] as CurvesParams;
    expect(called.composite).toEqual([[0, 0], [255, 255]]);
  });

  it('renders histogram bars when histogram prop provided', () => {
    // We can't assert canvas drawing in jsdom, but we can verify the component
    // accepts and renders without error when histogram prop is provided
    const uniform = new Array(256).fill(0.5);
    render(<CurvesEditor params={defaultParams} onChange={vi.fn()} histogram={uniform} />);
    expect(screen.getByTestId('curves-canvas')).toBeInTheDocument();
  });

  it('delete point — select a non-endpoint point then press Delete removes it', () => {
    const onChange = vi.fn();
    // Params with an extra mid-point at input=128
    const paramsWithMid: CurvesParams = {
      ...defaultParams,
      composite: [[0, 0], [128, 180], [255, 255]],
    };
    render(<CurvesEditor params={paramsWithMid} onChange={onChange} />);
    const canvas = screen.getByTestId('curves-canvas');

    // In pixel space (size=200): input=128 → x=100.4, output=180 → y=200-(180/255)*200≈58.8
    // Click near the mid-point to select it
    fireEvent.pointerDown(canvas, {
      clientX: 100,
      clientY: 59,
      pointerId: 1,
    });

    // pointerDown on an existing point just selects it (no onChange call).
    // Press Delete key on the container div to delete the selected point.
    const container = canvas.closest('[data-testid="curves-editor"]')!;
    fireEvent.keyDown(container, { key: 'Delete' });

    // onChange should have been called with the mid-point removed
    const calls = onChange.mock.calls;
    const lastCall = calls[calls.length - 1][0] as CurvesParams;
    expect(lastCall.composite).toHaveLength(2);
    expect(lastCall.composite).toEqual([[0, 0], [255, 255]]);
  });
});
