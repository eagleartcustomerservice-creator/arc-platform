/**
 * EagleButton — Button matching Chroma design system
 *
 * Primary uses text-black on orange bg (high contrast per Chroma).
 */

import Link from 'next/link';

interface EagleButtonProps {
  href?: string;
  onClick?: () => void;
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}

const sizeClasses = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-sm',
};

const variantClasses = {
  primary:
    'bg-[#f77f00] hover:bg-[#f99d2a] text-black font-medium transition-colors',
  secondary:
    'border border-arc-border-2 text-arc-text-2 hover:text-arc-text-1 hover:border-[#f77f00]/20 font-medium transition-all',
  ghost:
    'text-arc-text-2 hover:text-[#f77f00] hover:bg-[#f77f00]/5 transition-colors',
};

export function EagleButton({
  href,
  onClick,
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  disabled,
}: EagleButtonProps) {
  const classes = `inline-flex items-center justify-center gap-2 rounded-lg ${sizeClasses[size]} ${variantClasses[variant]} ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`;

  if (href) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <button type={type} onClick={onClick} disabled={disabled} className={classes}>
      {children}
    </button>
  );
}
