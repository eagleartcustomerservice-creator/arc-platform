'use client';

import { ShortcutManager, type ShortcutBinding } from '../../lib/shortcuts/ShortcutManager';

interface ShortcutOverlayProps {
  bindings: ShortcutBinding[];
  onClose: () => void;
}

export function ShortcutOverlay({ bindings, onClose }: ShortcutOverlayProps) {
  const byCategory = new Map<string, ShortcutBinding[]>();
  for (const b of bindings) {
    const list = byCategory.get(b.category) ?? [];
    list.push(b);
    byCategory.set(b.category, list);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="max-h-[80vh] w-[560px] overflow-y-auto rounded-lg border border-arc-border-1 bg-arc-bg-1 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-arc-border-1 px-5 py-3">
          <h2 className="text-sm font-semibold text-arc-text-1">Keyboard Shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {Array.from(byCategory.entries()).map(([category, items]) => (
            <div key={category}>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-arc-text-3">
                {category}
              </h3>
              <div className="space-y-1">
                {items.map((b) => (
                  <div key={b.action} className="flex items-center justify-between py-0.5">
                    <span className="text-xs text-arc-text-2">{b.label}</span>
                    <kbd className="rounded bg-arc-bg-3 px-2 py-0.5 text-[10px] font-mono text-arc-text-1">
                      {ShortcutManager.formatBinding(b)}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
