'use client';

import { forwardRef, type InputHTMLAttributes } from 'react';

/**
 * ARC Input — Dark surface inputs with gold focus ring
 */

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = '', id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');
    const errorId = error && inputId ? `${inputId}-error` : undefined;
    const hintId = hint && !error && inputId ? `${inputId}-hint` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

    return (
      <div className="space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-[0.8125rem] font-medium text-arc-text-2"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-label={!label ? props.placeholder : undefined}
          className={[
            'w-full px-3 py-2 text-sm',
            'bg-arc-bg-3 border rounded-[var(--arc-radius-button)]',
            'text-arc-text-1 placeholder:text-arc-text-3',
            'transition-colors duration-[var(--arc-transition-fast)]',
            'focus:outline-none',
            error
              ? 'border-arc-danger focus:border-arc-danger'
              : 'border-arc-border-1 focus:border-arc-gold-1 hover:border-arc-border-2',
            'disabled:opacity-40 disabled:cursor-not-allowed',
            className,
          ].join(' ')}
          {...props}
        />
        {error && (
          <p id={errorId} className="text-[0.75rem] text-arc-danger" role="alert">{error}</p>
        )}
        {hint && !error && (
          <p id={hintId} className="text-[0.75rem] text-arc-text-3">{hint}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
export default Input;
