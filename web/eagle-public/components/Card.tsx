/**
 * Card — Reusable card wrapper matching Chroma design system
 */

interface CardProps {
  children: React.ReactNode;
  highlight?: boolean;
  hover?: boolean;
  className?: string;
}

export function Card({ children, highlight, hover, className = '' }: CardProps) {
  const base = 'rounded-xl border bg-arc-bg-2 p-5';
  const border = highlight ? 'border-[#f77f00]/20 bg-[#f77f00]/5' : 'border-arc-border-1';
  const hoverClass = hover ? 'hover:bg-arc-bg-3 hover:border-[#f77f00]/20 transition-all cursor-pointer' : '';

  return (
    <div className={`${base} ${border} ${hoverClass} ${className}`}>
      {children}
    </div>
  );
}
