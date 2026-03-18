'use client';

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

/**
 * ARC Checkbox — Gold check mark on dark backgrounds
 *
 * Features:
 *   - Custom styled checkbox with gold accent
 *   - WCAG compliant (label association, focus ring)
 *   - Supports indeterminate state
 *   - Optional description text
 */

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label?: ReactNode;
  description?: string;
  error?: string;
  size?: 'sm' | 'md';
  indeterminate?: boolean;
}

const sizeClasses: Record<string, { box: string; text: string; icon: string }> = {
  sm: { box: 'w-4 h-4', text: 'text-[0.8125rem]', icon: 'w-3 h-3' },
  md: { box: 'w-5 h-5', text: 'text-sm', icon: 'w-3.5 h-3.5' },
};

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, error, size = 'md', indeterminate, className = '', id, disabled, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const sizes = sizeClasses[size];

    return (
      <div className={`relative ${className}`}>
        <label
          htmlFor={inputId}
          className={[
            'inline-flex gap-3 cursor-pointer select-none',
            disabled ? 'opacity-40 cursor-not-allowed' : '',
          ].join(' ')}
        >
          <div className="relative flex-shrink-0 mt-0.5">
            <input
              ref={(el) => {
                if (el) el.indeterminate = !!indeterminate;
                if (typeof ref === 'function') ref(el);
                else if (ref) ref.current = el;
              }}
              type="checkbox"
              id={inputId}
              disabled={disabled}
              className="peer sr-only"
              aria-describedby={description ? `${inputId}-desc` : undefined}
              aria-invalid={!!error}
              {...props}
            />
            <div className={[
              sizes.box,
              'rounded-[var(--arc-radius-small)] border-2',
              'transition-all duration-[var(--arc-transition-fast)]',
              'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-arc-gold-1 peer-focus-visible:outline-offset-2',
              error
                ? 'border-arc-danger'
                : 'border-arc-border-2 peer-hover:border-arc-gold-border peer-checked:border-arc-gold-1 peer-checked:bg-arc-gold-1',
              'peer-checked:border-arc-gold-1 peer-checked:bg-arc-gold-1',
            ].join(' ')}>
              {/* Checkmark SVG */}
              <svg
                className={[
                  sizes.icon,
                  'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
                  'text-arc-black opacity-0 peer-checked:opacity-100',
                  'transition-opacity duration-[var(--arc-transition-fast)]',
                ].join(' ')}
                viewBox="0 0 14 14"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {indeterminate ? (
                  <path d="M3 7h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M2.5 7.5L5.5 10.5L11.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </svg>
            </div>
          </div>
          {(label || description) && (
            <div className="flex flex-col">
              {label && (
                <span className={`${sizes.text} font-medium text-arc-text-1 leading-tight`}>
                  {label}
                </span>
              )}
              {description && (
                <span id={`${inputId}-desc`} className="text-[0.75rem] text-arc-text-3 mt-0.5">
                  {description}
                </span>
              )}
            </div>
          )}
        </label>
        {error && (
          <p className="text-[0.75rem] text-arc-danger mt-1 ml-8" role="alert">{error}</p>
        )}
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';

// ── Checkbox Group ─────────────────────────────────────────────────────

export interface CheckboxGroupProps {
  label?: string;
  children: ReactNode;
  error?: string;
  orientation?: 'vertical' | 'horizontal';
  className?: string;
}

export function CheckboxGroup({ label, children, error, orientation = 'vertical', className = '' }: CheckboxGroupProps) {
  return (
    <fieldset className={className} role="group" aria-labelledby={label ? undefined : undefined}>
      {label && (
        <legend className="text-sm font-medium text-arc-text-2 mb-2">{label}</legend>
      )}
      <div className={orientation === 'vertical' ? 'space-y-2.5' : 'flex flex-wrap gap-4'}>
        {children}
      </div>
      {error && (
        <p className="text-[0.75rem] text-arc-danger mt-1.5" role="alert">{error}</p>
      )}
    </fieldset>
  );
}

export default Checkbox;
