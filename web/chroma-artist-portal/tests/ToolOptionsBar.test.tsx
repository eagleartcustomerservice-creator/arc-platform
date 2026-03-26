/// <reference types="@testing-library/jest-dom" />
// web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToolOptionsBar } from '../components/editor/ToolOptionsBar';

const brushSettings = { size: 30, opacity: 100, hardness: 80, flow: 100 };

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

  it('shows no-options message for text tool', () => {
    render(<ToolOptionsBar activeTool="text" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/no options/i)).toBeInTheDocument();
  });
});
