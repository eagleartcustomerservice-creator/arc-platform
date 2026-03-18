/** Undo/redo stack with visual history */

import type { CmsEditGraph, CmsAnyGraph } from '@arc/shared/lib/types';

export interface HistoryEntry {
  id: number;
  editGraph: CmsAnyGraph;
  label: string;
  timestamp: number;
}

export type HistoryChangeHandler = (entry: HistoryEntry, entries: HistoryEntry[], currentIndex: number) => void;

export class HistoryManager {
  private entries: HistoryEntry[] = [];
  private currentIndex = -1;
  private maxEntries: number;
  private nextId = 1;
  private onChange: HistoryChangeHandler | null = null;

  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
  }

  setChangeHandler(handler: HistoryChangeHandler): void {
    this.onChange = handler;
  }

  /** Push a new state onto the history stack */
  push(editGraph: CmsAnyGraph, label: string): void {
    // Truncate any redo entries
    this.entries = this.entries.slice(0, this.currentIndex + 1);

    const entry: HistoryEntry = {
      id: this.nextId++,
      editGraph: structuredClone(editGraph),
      label,
      timestamp: Date.now(),
    };

    this.entries.push(entry);
    this.currentIndex = this.entries.length - 1;

    // Trim oldest entries if exceeding max
    if (this.entries.length > this.maxEntries) {
      const excess = this.entries.length - this.maxEntries;
      this.entries = this.entries.slice(excess);
      this.currentIndex -= excess;
    }

    this.notify();
  }

  /** Undo: move back one step */
  undo(): HistoryEntry | null {
    if (this.currentIndex <= 0) return null;
    this.currentIndex--;
    this.notify();
    return this.entries[this.currentIndex];
  }

  /** Redo: move forward one step */
  redo(): HistoryEntry | null {
    if (this.currentIndex >= this.entries.length - 1) return null;
    this.currentIndex++;
    this.notify();
    return this.entries[this.currentIndex];
  }

  /** Jump to a specific history entry by index */
  jumpTo(index: number): HistoryEntry | null {
    if (index < 0 || index >= this.entries.length) return null;
    this.currentIndex = index;
    this.notify();
    return this.entries[this.currentIndex];
  }

  getCurrent(): HistoryEntry | null {
    if (this.currentIndex < 0) return null;
    return this.entries[this.currentIndex];
  }

  getEntries(): HistoryEntry[] {
    return this.entries;
  }

  getCurrentIndex(): number {
    return this.currentIndex;
  }

  canUndo(): boolean {
    return this.currentIndex > 0;
  }

  canRedo(): boolean {
    return this.currentIndex < this.entries.length - 1;
  }

  clear(): void {
    this.entries = [];
    this.currentIndex = -1;
    this.nextId = 1;
  }

  private notify(): void {
    if (this.onChange && this.currentIndex >= 0) {
      this.onChange(this.entries[this.currentIndex], this.entries, this.currentIndex);
    }
  }
}
