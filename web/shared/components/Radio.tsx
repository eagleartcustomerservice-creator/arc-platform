'use client';

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

/**
 * ARC Radio — Gold selection indicator on dark backgrounds
 *
 * Features:
 *   - Custom styled radio button with gold accent
 *   - WCAG compliant (fieldset/legend, focus ring, Arrow key nav)
 *   - Optional description text per option
 *   - RadioGroup for managing related radios
 */

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label?: ReactNode;
  description?: string;
  error?: string;
  size?: 'sm' | 'md';
}

const sizeClasses: Record<string, { circle: string; text: string; dot: string }> = {
  sm: { circle: 'w-4 h-4', text: 'text-[0.8125rem]', dot: 'w-1.5 h-1.5' },
  md: { circle: 'w-5 h-5', text: 'text-sm', dot: 'w-2 h-2' },
};

export const Radio = forwardRef<HTMLInputElement, RadioProps>(
  ({ label, description, error, size = 'md', className = '', id, disabled, ...props }, ref) => {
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
              ref={ref}
              type="radio"
              id={inputId}
              disabled={disabled}
              className="peer sr-only"
              aria-describedby={description ? `${inputId}-desc` : undefined}
              aria-invalid={!!error}
              {...props}
            />
            <div className={[
              sizes.circle,
              'rounded-full border-2',
              'transition-all duration-[var(--arc-transition-fast)]',
              'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-arc-gold-1 peer-focus-visible:outline-offset-2',
              'flex items-center justify-center',
              error
                ? 'border-arc-danger'
                : 'border-arc-border-2 peer-hover:border-arc-gold-border peer-checked:border-arc-gold-1',
            ].join(' ')}>
              {/* Gold dot indicator */}
              <div className={[
                sizes.dot,
                'rounded-full bg-arc-gold-1',
                'scale-0 peer-checked:scale-100',
                'transition-transform duration-[var(--arc-transition-fast)]',
              ].join(' ')} />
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

Radio.displayName = 'Radio';

// ── Radio Group ─────────────────────────────────────────────────────────

export interface RadioGroupProps {
  label?: string;
  name: string;
  value?: string;
  onChange?: (value: string) => void;
  children: ReactNode;
  error?: string;
  orientation?: 'vertical' | 'horizontal';
  className?: string;
}

export function RadioGroup({
  label,
  name,
  value,
  onChange,
  children,
  error,
  orientation = 'vertical',
  className = '',
}: RadioGroupProps) {
  return (
    <fieldset
      className={className}
      role="radiogroup"
      aria-label={label}
    >
      {label && (
        <legend className="text-sm font-medium text-arc-text-2 mb-2">{label}</legend>
      )}
      <div
        className={orientation === 'vertical' ? 'space-y-2.5' : 'flex flex-wrap gap-4'}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          if (e.target.type === 'radio') onChange?.(e.target.value);
        }}
      >
        {children}
      </div>
      {error && (
        <p className="text-[0.75rem] text-arc-danger mt-1.5" role="alert">{error}</p>
      )}
    </fieldset>
  );
}

export default Radio;
