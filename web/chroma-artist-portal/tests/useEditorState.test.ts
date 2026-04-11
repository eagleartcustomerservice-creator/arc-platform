// web/chroma-artist-portal/tests/useEditorState.test.ts
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../hooks/useEditorState';
import type { AdjustmentType } from '@arc/chroma-engine';

describe('useEditorState', () => {
  it('initialises with brush tool active', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    expect(result.current.activeTool).toBe('brush');
  });

  it('setActiveTool changes the active tool', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    act(() => result.current.setActiveTool('eraser'));
    expect(result.current.activeTool).toBe('eraser');
  });

  it('undo returns null when stack is empty', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    let undone: any;
    act(() => { undone = result.current.undo(); });
    expect(undone).toBeNull();
  });

  it('pushUndo then undo returns the pushed entry', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    const entry = { layerId: 'layer-1', pixels: new Uint8Array([1, 2, 3, 4]) };
    act(() => result.current.pushUndo(entry));
    let restored: any;
    act(() => { restored = result.current.undo(); });
    expect(restored).toEqual(entry);
  });

  it('undo clears redo; redo restores', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    const entry = { layerId: 'layer-1', pixels: new Uint8Array(4) };
    act(() => result.current.pushUndo(entry));
    act(() => result.current.undo());
    let redone: any;
    act(() => { redone = result.current.redo(); });
    expect(redone).toEqual(entry);
  });

  it('undo stack capped at 50 for small docs (< 4M px)', () => {
    const { result } = renderHook(() => useEditorState(100, 100)); // 10000 px
    act(() => {
      for (let i = 0; i < 51; i++) {
        result.current.pushUndo({ layerId: 'layer-1', pixels: new Uint8Array(4) });
      }
    });
    expect(result.current.undoStack.length).toBe(50);
  });

  it('undo stack capped at 20 for large docs (> 4M px)', () => {
    const { result } = renderHook(() => useEditorState(4800, 3600)); // 17.28M px
    act(() => {
      for (let i = 0; i < 21; i++) {
        result.current.pushUndo({ layerId: 'layer-1', pixels: new Uint8Array(4) });
      }
    });
    expect(result.current.undoStack.length).toBe(20);
  });

  it('addLayer creates a new layer with unique id', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addLayer());
    expect(result.current.layers.length).toBe(2);
    expect(result.current.layers[1].id).not.toBe(result.current.layers[0].id);
  });

  it('deleteLayer removes the layer (minimum 1 kept)', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    const originalId = result.current.layers[0].id;
    act(() => result.current.addLayer());
    act(() => result.current.deleteLayer(originalId));
    expect(result.current.layers.length).toBe(1);
    expect(result.current.layers[0].id).not.toBe(originalId);
  });

  it('setActiveLayerId changes active layer', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addLayer());
    const newId = result.current.layers[1].id;
    act(() => result.current.setActiveLayerId(newId));
    expect(result.current.activeLayerId).toBe(newId);
  });

  it('addSwatch appends hex; removeSwatch removes by index', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    const initialLen = result.current.swatches.length;
    act(() => result.current.addSwatch('#ff0000'));
    expect(result.current.swatches.length).toBe(initialLen + 1);
    act(() => result.current.removeSwatch(initialLen));
    expect(result.current.swatches.length).toBe(initialLen);
  });
});

describe('useEditorState adjustment layers', () => {
  it('addAdjustmentLayer adds a layer with layerType adjustment', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addAdjustmentLayer('hue_sat', { hue: 0, saturation: 0, lightness: 0 }));
    const adjLayer = result.current.layers.find(l => l.layerType === 'adjustment');
    expect(adjLayer).toBeTruthy();
    expect(adjLayer?.adjustmentType).toBe('hue_sat');
    expect(adjLayer?.adjustmentParams).toEqual({ hue: 0, saturation: 0, lightness: 0 });
  });

  it('addAdjustmentLayer inserts above the currently selected layer', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    const baseId = result.current.layers[0].id;
    act(() => result.current.addAdjustmentLayer('levels', { blackPoint: 0, whitePoint: 255, gamma: 1.0 }));
    const ids = result.current.layers.map(l => l.id);
    const baseIdx = ids.indexOf(baseId);
    const adjIdx = ids.findIndex(id => result.current.layers.find(l => l.id === id)?.layerType === 'adjustment');
    expect(adjIdx).toBeGreaterThan(baseIdx);
  });

  it('updateAdjustmentParams updates the params on the layer', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addAdjustmentLayer('hue_sat', { hue: 0, saturation: 0, lightness: 0 }));
    const adjLayer = result.current.layers.find(l => l.layerType === 'adjustment')!;
    act(() => result.current.updateAdjustmentParams(adjLayer.id, { hue: 45, saturation: 20, lightness: 0 }));
    const updated = result.current.layers.find(l => l.id === adjLayer.id)!;
    expect(updated.adjustmentParams).toEqual({ hue: 45, saturation: 20, lightness: 0 });
  });
});
