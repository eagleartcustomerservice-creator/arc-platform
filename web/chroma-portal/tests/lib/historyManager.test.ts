// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { HistoryManager } from '../../lib/history/HistoryManager';
import type { CmsEditGraph } from '@arc/shared/lib/types';

function makeGraph(opCount: number): CmsEditGraph {
  return {
    working_space: 'AdobeRGB1998',
    ops: Array.from({ length: opCount }, (_, i) => ({
      op: 'exposure' as const,
      params: { ev: i * 0.1 },
    })),
  };
}

describe('HistoryManager', () => {
  it('starts with no entries and cannot undo/redo', () => {
    const hm = new HistoryManager();
    expect(hm.canUndo()).toBe(false);
    expect(hm.canRedo()).toBe(false);
    expect(hm.getCurrent()).toBeNull();
    expect(hm.getEntries()).toEqual([]);
    expect(hm.getCurrentIndex()).toBe(-1);
  });

  it('push adds an entry', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    expect(hm.getEntries().length).toBe(1);
    expect(hm.getCurrentIndex()).toBe(0);
    expect(hm.getCurrent()?.label).toBe('First');
  });

  it('push deep-clones the graph', () => {
    const hm = new HistoryManager();
    const graph = makeGraph(1);
    hm.push(graph, 'Original');
    // Mutate the original
    graph.ops[0].params.ev = 999;
    // History entry should be unaffected
    expect((hm.getCurrent()?.editGraph as CmsEditGraph).ops[0].params.ev).toBe(0);
  });

  it('undo moves back and returns previous entry', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    hm.push(makeGraph(2), 'Second');
    expect(hm.canUndo()).toBe(true);

    const entry = hm.undo();
    expect(entry?.label).toBe('First');
    expect(hm.getCurrentIndex()).toBe(0);
  });

  it('undo returns null when at beginning', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    expect(hm.undo()).toBeNull();
    expect(hm.getCurrentIndex()).toBe(0);
  });

  it('redo moves forward and returns next entry', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    hm.push(makeGraph(2), 'Second');
    hm.undo();
    expect(hm.canRedo()).toBe(true);

    const entry = hm.redo();
    expect(entry?.label).toBe('Second');
    expect(hm.getCurrentIndex()).toBe(1);
  });

  it('redo returns null when at end', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    expect(hm.canRedo()).toBe(false);
    expect(hm.redo()).toBeNull();
  });

  it('push after undo truncates redo entries', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'First');
    hm.push(makeGraph(2), 'Second');
    hm.push(makeGraph(3), 'Third');
    hm.undo(); // at Second
    hm.undo(); // at First
    hm.push(makeGraph(4), 'Branch');
    expect(hm.getEntries().length).toBe(2);
    expect(hm.getCurrent()?.label).toBe('Branch');
    expect(hm.canRedo()).toBe(false);
  });

  it('jumpTo navigates to any index', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'A');
    hm.push(makeGraph(2), 'B');
    hm.push(makeGraph(3), 'C');

    const entry = hm.jumpTo(0);
    expect(entry?.label).toBe('A');
    expect(hm.getCurrentIndex()).toBe(0);
  });

  it('jumpTo returns null for out-of-range index', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'A');
    expect(hm.jumpTo(-1)).toBeNull();
    expect(hm.jumpTo(5)).toBeNull();
  });

  it('respects maxEntries limit', () => {
    const hm = new HistoryManager(3);
    hm.push(makeGraph(1), 'A');
    hm.push(makeGraph(2), 'B');
    hm.push(makeGraph(3), 'C');
    hm.push(makeGraph(4), 'D'); // A should be trimmed
    expect(hm.getEntries().length).toBe(3);
    expect(hm.getEntries()[0].label).toBe('B');
    expect(hm.getCurrent()?.label).toBe('D');
  });

  it('clear resets all state', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'A');
    hm.push(makeGraph(2), 'B');
    hm.clear();
    expect(hm.getEntries()).toEqual([]);
    expect(hm.getCurrentIndex()).toBe(-1);
    expect(hm.canUndo()).toBe(false);
    expect(hm.canRedo()).toBe(false);
  });

  it('fires change handler on push/undo/redo', () => {
    const hm = new HistoryManager();
    const handler = vi.fn();
    hm.setChangeHandler(handler);

    hm.push(makeGraph(1), 'A');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].label).toBe('A');

    hm.push(makeGraph(2), 'B');
    expect(handler).toHaveBeenCalledTimes(2);

    hm.undo();
    expect(handler).toHaveBeenCalledTimes(3);
    expect(handler.mock.calls[2][2]).toBe(0); // currentIndex

    hm.redo();
    expect(handler).toHaveBeenCalledTimes(4);
    expect(handler.mock.calls[3][2]).toBe(1); // currentIndex
  });

  it('entries have incrementing ids', () => {
    const hm = new HistoryManager();
    hm.push(makeGraph(1), 'A');
    hm.push(makeGraph(2), 'B');
    const entries = hm.getEntries();
    expect(entries[0].id).toBe(1);
    expect(entries[1].id).toBe(2);
  });

  it('entries have timestamps', () => {
    const hm = new HistoryManager();
    const before = Date.now();
    hm.push(makeGraph(1), 'A');
    const after = Date.now();
    const entry = hm.getCurrent()!;
    expect(entry.timestamp).toBeGreaterThanOrEqual(before);
    expect(entry.timestamp).toBeLessThanOrEqual(after);
  });
});
