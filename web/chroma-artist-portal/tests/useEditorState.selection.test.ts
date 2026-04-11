import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../hooks/useEditorState';
import type { SelectionShape, ClipboardData } from '../hooks/useEditorState';

describe('useEditorState — selection + clipboard', () => {
  it('initialises selection as null', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.selection).toBeNull();
  });

  it('setSelection updates selection state', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 10, y: 20, w: 100, h: 80 });
    });
    expect(result.current.selection).toEqual({ kind: 'rect', x: 10, y: 20, w: 100, h: 80 });
  });

  it('setSelection(null) clears selection', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 0, y: 0, w: 50, h: 50 });
    });
    act(() => { result.current.setSelection(null); });
    expect(result.current.selection).toBeNull();
  });

  it('initialises clipboard as null', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.clipboard).toBeNull();
  });

  it('setClipboard stores clipboard data', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const clip: ClipboardData = {
      pixels: new Uint8Array(16),
      w: 2, h: 2, originX: 5, originY: 10,
    };
    act(() => { result.current.setClipboard(clip); });
    expect(result.current.clipboard).toBe(clip);
  });

  it('SelectionShape polygon variant accepted by type', () => {
    const shape: SelectionShape = {
      kind: 'polygon',
      points: [[0, 0], [10, 0], [5, 10]],
    };
    expect(shape).not.toBeNull();
  });

  it('SelectionShape inverted flag accepted', () => {
    const shape: SelectionShape = { kind: 'rect', x: 0, y: 0, w: 10, h: 10, inverted: true };
    expect((shape as any).inverted).toBe(true);
  });
});
