'use client';

import { useStudioMode } from './StudioModeContext';

/**
 * Floating button that appears when the studio is open but minimized.
 * Lets the user jump back to the editor without losing work.
 */
export function StudioReturnButton() {
  const { sessionId, isFocused, focusStudio, closeStudio } = useStudioMode();

  // Only show when a session exists and the studio is minimized
  if (!sessionId || isFocused) return null;

  return (
    <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2">
      <button
        type="button"
        onClick={focusStudio}
        className="flex items-center gap-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-4 py-2.5 text-sm font-semibold text-arc-black shadow-lg shadow-arc-gold-1/20 transition-all hover:bg-arc-gold-2 hover:shadow-xl hover:shadow-arc-gold-1/30"
      >
        {/* Editor icon */}
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        Return to Editor
      </button>

      <button
        type="button"
        onClick={closeStudio}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-arc-text-3 shadow-lg transition-colors hover:bg-arc-bg-3 hover:text-arc-text-1"
        title="Close editor session"
      >
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
