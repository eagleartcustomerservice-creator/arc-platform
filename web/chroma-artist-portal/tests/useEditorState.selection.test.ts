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

  it('setSelection overwrites existing selection', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 0, y: 0, w: 50, h: 50 });
    });
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 10, y: 10, w: 20, h: 20 });
    });
    expect(result.current.selection).toEqual({ kind: 'rect', x: 10, y: 10, w: 20, h: 20 });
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
    expect(result.current.clipboard).toEqual(clip);
  });

  it('setSelection stores polygon variant', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const points: [number, number][] = [[0, 0], [10, 0], [5, 10]];
    act(() => {
      result.current.setSelection({ kind: 'polygon', points });
    });
    expect(result.current.selection).toEqual({ kind: 'polygon', points });
  });

  it('setSelection stores inverted flag', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 0, y: 0, w: 10, h: 10, inverted: true });
    });
    const sel = result.current.selection;
    expect(sel).not.toBeNull();
    if (sel?.kind === 'rect') {
      expect(sel.inverted).toBe(true);
    }
  });
});
