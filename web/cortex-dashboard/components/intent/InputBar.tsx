'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { IntentPhase } from './useIntentEngine';

interface InputBarProps {
  phase: IntentPhase;
  onSubmit: (text: string) => void;
}

export function InputBar({ phase, onSubmit }: InputBarProps) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed || phase === 'parsing' || phase === 'deploying') return;
    onSubmit(trimmed);
    setValue('');
  }, [value, phase, onSubmit]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }, [handleSubmit]);

  useEffect(() => {
    if (phase === 'idle') inputRef.current?.focus();
  }, [phase]);

  const isDisabled = phase === 'parsing' || phase === 'deploying' || phase === 'executing';

  return (
    <div className="border-t border-arc-border-1 p-3">
      <div className="flex gap-2">
        <textarea
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={phase === 'idle' ? 'Describe your intent...' : 'Refine your strategy...'}
          disabled={isDisabled}
          rows={2}
          className="flex-1 resize-none rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none disabled:opacity-50"
        />
        <button
          onClick={handleSubmit}
          disabled={isDisabled || !value.trim()}
          className="self-end shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-4 py-2 text-xs font-semibold text-arc-gold-1 transition-colors hover:bg-arc-gold-1 hover:text-arc-bg-1 disabled:opacity-40 disabled:pointer-events-none"
        >
          {phase === 'parsing' ? 'Parsing...' : 'Submit'}
        </button>
      </div>
    </div>
  );
}
