'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';

/**
 * ARC Button — Black/Gold design system
 *
 * Variants:
 *   primary    — Gold fill, black text, glint on hover (high-trust actions)
 *   secondary  — Charcoal fill, gold border
 *   danger     — Dark red border + muted fill (no bright red)
 *   ghost      — Transparent, text-2 → text-1 on hover
 */

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

const variantClasses: Record<string, string> = {
  primary: [
    'bg-arc-gold-1 text-arc-black font-semibold',
    'hover:bg-arc-gold-2 active:bg-arc-gold-3',
    'shadow-[0_0_0_0_rgba(214,177,94,0)] hover:shadow-gold-glow',
    'arc-glint',
  ].join(' '),
  secondary: [
    'bg-arc-bg-2 text-arc-text-1 border border-arc-gold-border',
    'hover:border-arc-gold-1 hover:text-arc-gold-1',
    'active:bg-arc-bg-3',
  ].join(' '),
  danger: [
    'bg-arc-danger-dim text-arc-danger border border-arc-danger/30',
    'hover:bg-arc-danger/20 hover:border-arc-danger/50',
    'active:bg-arc-danger/25',
  ].join(' '),
  ghost: [
    'bg-transparent text-arc-text-2',
    'hover:bg-arc-bg-3 hover:text-arc-text-1',
    'active:bg-arc-border-1',
  ].join(' '),
};

const sizeClasses: Record<string, string> = {
  sm: 'px-3 py-1.5 text-[0.8125rem] gap-1.5',
  md: 'px-4 py-2 text-sm gap-2',
  lg: 'px-6 py-2.5 text-[0.9375rem] gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', isLoading, className = '', children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={[
          'inline-flex items-center justify-center font-medium',
          'rounded-[var(--arc-radius-button)]',
          'transition-all duration-[var(--arc-transition-fast)]',
          'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-2',
          'disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(' ')}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading && (
          <svg className="animate-spin h-4 w-4 shrink-0" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
export default Button;
