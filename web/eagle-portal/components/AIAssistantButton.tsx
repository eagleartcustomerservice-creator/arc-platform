'use client';

/**
 * AI Assistant Button — Eagle Portal
 *
 * Trigger button for the AI assistant with visual indicator
 */

import { useState } from 'react';

export function AIAssistantButton() {
  const [isPulsing] = useState(true);

  const openAIPalette = () => {
    // Trigger the keyboard event to open AI palette
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      shiftKey: true,
      bubbles: true,
    });
    window.dispatchEvent(event);
  };

  return (
    <button
      onClick={openAIPalette}
      className="relative flex items-center gap-2 px-3 py-1.5 bg-gradient-to-r from-[#f77f00] to-[#d62828] text-white rounded-[var(--arc-radius-button)] hover:from-[#f77f00]/90 hover:to-[#d62828]/90 font-semibold text-sm transition-all group"
    >
      {/* Pulsing indicator */}
      {isPulsing && (
        <span className="absolute -top-1 -right-1 flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-arc-success opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-arc-success"></span>
        </span>
      )}

      <svg className="w-4 h-4 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z" />
      </svg>
      <span className="hidden sm:inline">AI Assistant</span>
      <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-arc-bg-2/20 rounded border border-white/30">
        ⌘⇧K
      </kbd>
    </button>
  );
}
