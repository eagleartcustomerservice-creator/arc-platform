/**
 * SectionHeading — Consistent section title + subtitle for marketing pages
 *
 * Matches Chroma typography: text-2xl h1, text-xs accent, text-sm subtitle.
 */

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  centered?: boolean;
  accent?: string;
}

export function SectionHeading({
  title,
  subtitle,
  centered = true,
  accent,
}: SectionHeadingProps) {
  return (
    <div className={centered ? 'text-center' : ''}>
      {accent && (
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#f77f00]">
          {accent}
        </p>
      )}
      <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 sm:text-3xl font-display">
        {title}
      </h2>
      {subtitle && (
        <p className={`mt-4 max-w-2xl text-sm leading-relaxed text-arc-text-2${centered ? ' mx-auto' : ''}`}>
          {subtitle}
        </p>
      )}
    </div>
  );
}
