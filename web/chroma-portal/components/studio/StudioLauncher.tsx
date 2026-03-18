'use client';

import { useEffect } from 'react';
import { useStudioMode } from './StudioModeContext';

/**
 * Placed on studio route pages to open the persistent studio overlay.
 * Renders a minimal placeholder underneath (visible only when minimized).
 */
export function StudioLauncher({ sessionId }: { sessionId: string }) {
  const { openStudio, sessionId: activeSession, isFocused, focusStudio } = useStudioMode();

  useEffect(() => {
    if (activeSession === sessionId) {
      // Same session — just re-focus if minimized
      if (!isFocused) focusStudio();
    } else {
      // New or different session — open it
      openStudio(sessionId);
    }
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-[60vh] items-center justify-center">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-arc-gold-1/10 border border-arc-gold-1/20">
          <svg className="h-6 w-6 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <p className="text-sm font-medium text-arc-text-2">Studio is running in the background</p>
        <p className="mt-1 text-xs text-arc-text-3">
          Use the <span className="text-arc-gold-1 font-medium">Return to Editor</span> button to resume
        </p>
      </div>
    </div>
  );
}
