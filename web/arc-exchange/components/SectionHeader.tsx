import Link from 'next/link';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  viewAllHref?: string;
  viewAllLabel?: string;
}

export function SectionHeader({ title, subtitle, viewAllHref, viewAllLabel = 'View All' }: SectionHeaderProps) {
  return (
    <div className="flex items-start justify-between mb-4">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">{title}</h2>
        {subtitle && (
          <p className="text-sm text-arc-text-2 mt-1 max-w-2xl">{subtitle}</p>
        )}
      </div>
      {viewAllHref && (
        <Link href={viewAllHref} className="text-xs text-[var(--exchange-accent)] hover:underline whitespace-nowrap ml-4">
          {viewAllLabel}
        </Link>
      )}
    </div>
  );
}
