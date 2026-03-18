/**
 * ChromaButton — Cyan-themed CTA button
 *
 * Wraps a standard button/link with Chroma's cyan brand gradient.
 */

import Link from 'next/link';

interface ChromaButtonProps {
  href?: string;
  onClick?: () => void;
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3 text-base',
};

export function ChromaButton({
  href,
  onClick,
  children,
  variant = 'primary',
  size = 'md',
  className = '',
}: ChromaButtonProps) {
  const base = `inline-flex items-center justify-center gap-2 font-semibold rounded-[var(--arc-radius-button)] transition-all ${sizeClasses[size]}`;

  const variants = {
    primary:
      'bg-gradient-to-r from-[#00b4d8] to-[#0077b6] text-white shadow-sm hover:from-[#0096b7] hover:to-[#006399] hover:shadow-md',
    secondary:
      'border border-[#00b4d8]/30 text-[#00b4d8] bg-[#00b4d8]/5 hover:bg-[#00b4d8]/10 hover:border-[#00b4d8]/50',
    ghost:
      'text-arc-text-2 hover:text-[#00b4d8] hover:bg-[#00b4d8]/5',
  };

  const classes = `${base} ${variants[variant]} ${className}`;

  if (href) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <button onClick={onClick} className={classes}>
      {children}
    </button>
  );
}
