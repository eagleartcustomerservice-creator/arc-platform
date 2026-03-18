/**
 * SectionHeading — Consistent section title + subtitle for marketing pages
 */

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  centered?: boolean;
}

export function SectionHeading({ title, subtitle, centered = true }: SectionHeadingProps) {
  return (
    <div className={centered ? 'text-center' : ''}>
      <h2 className="text-3xl font-bold tracking-tight text-arc-text-1 sm:text-4xl font-display">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-3 max-w-2xl text-lg text-arc-text-2 mx-auto">
          {subtitle}
        </p>
      )}
    </div>
  );
}
