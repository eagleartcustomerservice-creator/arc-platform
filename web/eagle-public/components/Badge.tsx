/**
 * Badge — Small status/tag badge matching Chroma design system
 */

type BadgeColor = 'orange' | 'purple' | 'green' | 'blue' | 'default';

interface BadgeProps {
  children: React.ReactNode;
  color?: BadgeColor;
}

const COLOR_MAP: Record<BadgeColor, string> = {
  orange: 'bg-[#f77f00]/20 text-[#f77f00]',
  purple: 'bg-[#8B5CF6]/20 text-[#8B5CF6]',
  green: 'bg-emerald-500/20 text-emerald-400',
  blue: 'bg-blue-500/20 text-blue-400',
  default: 'bg-arc-bg-3 text-arc-text-2',
};

export function Badge({ children, color = 'default' }: BadgeProps) {
  return (
    <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full ${COLOR_MAP[color]}`}>
      {children}
    </span>
  );
}
