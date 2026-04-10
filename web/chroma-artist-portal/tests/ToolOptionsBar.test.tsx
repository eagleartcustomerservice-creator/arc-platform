/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToolOptionsBar } from '../components/editor/ToolOptionsBar';

const brushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle' as const, tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  presetId: null,
};

describe('ToolOptionsBar', () => {
  it('shows brush controls when brush tool is active', () => {
    render(<ToolOptionsBar activeTool="brush" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/size/i)).toBeInTheDocument();
    expect(screen.getByText(/opacity/i)).toBeInTheDocument();
    expect(screen.getByText(/hardness/i)).toBeInTheDocument();
    expect(screen.getByText(/flow/i)).toBeInTheDocument();
  });

  it('shows brush controls when eraser tool is active', () => {
    render(<ToolOptionsBar activeTool="eraser" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/size/i)).toBeInTheDocument();
  });

  it('shows size control for text tool', () => {
    render(<ToolOptionsBar activeTool="text" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/size/i)).toBeInTheDocument();
  });
});

describe('ToolOptionsBar gradient tool', () => {
  const bs = {
    size: 30, opacity: 100, hardness: 80, flow: 100,
    tipShape: 'circle' as const, tipAspect: 1.0, tipAngle: 0,
    scatter: 0, spacing: 0.25, angleJitter: 0,
    grainAssetId: null, grainScale: 1.0, grainDepth: 0,
    presetId: null,
  };

  it('renders Apply Gradient button when gradient tool is active', () => {
    render(
      <ToolOptionsBar
        activeTool="gradient"
        brushSettings={bs}
        onBrushChange={vi.fn()}
        docWidth={1000}
        docHeight={1000}
        onGradientApply={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /apply gradient/i })).toBeInTheDocument();
  });

  it('does not render Apply Gradient button for brush tool', () => {
    render(
      <ToolOptionsBar
        activeTool="brush"
        brushSettings={bs}
        onBrushChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /apply gradient/i })).not.toBeInTheDocument();
  });

  it('does not render Apply Gradient button for fill tool', () => {
    render(
      <ToolOptionsBar
        activeTool="fill"
        brushSettings={bs}
        onBrushChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /apply gradient/i })).not.toBeInTheDocument();
  });
});
