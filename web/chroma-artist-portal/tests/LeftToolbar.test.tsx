// web/chroma-artist-portal/tests/LeftToolbar.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeftToolbar } from '../components/editor/LeftToolbar';

describe('LeftToolbar', () => {
  const defaultProps = {
    activeTool: 'brush' as const,
    onToolChange: vi.fn(),
    onBrushSizeChange: vi.fn(),
    isPanningRef: { current: false },
  };

  it('renders all 10 tool buttons', () => {
    render(<LeftToolbar {...defaultProps} />);
    expect(screen.getAllByRole('button').length).toBe(10);
  });

  it('clicking a tool calls onToolChange', () => {
    const onToolChange = vi.fn();
    render(<LeftToolbar {...defaultProps} onToolChange={onToolChange} />);
    fireEvent.click(screen.getByTitle(/eraser/i));
    expect(onToolChange).toHaveBeenCalledWith('eraser');
  });

  it('active tool button has aria-pressed=true', () => {
    render(<LeftToolbar {...defaultProps} activeTool="brush" />);
    expect(screen.getByTitle(/brush/i)).toHaveAttribute('aria-pressed', 'true');
  });
});
