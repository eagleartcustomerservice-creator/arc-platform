'use client';

import type { HTMLAttributes, ReactNode } from 'react';

/**
 * ARC Card — Dark surface with subtle top gradient + 1px border
 *
 * Surfaces:
 *   default — bg-2 panel surface
 *   vault   — deeper black + gold outline for archive/cert areas
 */

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hover?: boolean;
  vault?: boolean;
}

const paddingClasses: Record<string, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-[var(--arc-card-padding)]',
  lg: 'p-6',
};

export function Card({ children, padding = 'md', hover = false, vault = false, className = '', ...props }: CardProps) {
  const base = vault
    ? 'bg-arc-black border border-arc-gold-border shadow-[inset_0_1px_0_rgba(214,177,94,0.06)]'
    : 'bg-arc-bg-2 border border-arc-border-1 shadow-card arc-surface';

  return (
    <div
      className={[
        base,
        'rounded-[var(--arc-radius-card)]',
        hover ? 'hover:shadow-card-hover hover:border-arc-border-2 transition-all duration-[var(--arc-transition-base)] cursor-pointer' : '',
        paddingClasses[padding],
        className,
      ].join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`border-b border-arc-border-1 pb-4 mb-4 ${className}`}>
      {children}
    </div>
  );
}

export function CardTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <h3 className={`text-[1rem] font-semibold text-arc-text-1 leading-tight ${className}`}>
      {children}
    </h3>
  );
}

export function CardDescription({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-[0.8125rem] text-arc-text-2 mt-1 ${className}`}>
      {children}
    </p>
  );
}

export default Card;
