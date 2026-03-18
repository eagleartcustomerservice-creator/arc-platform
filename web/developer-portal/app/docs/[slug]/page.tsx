import { notFound } from 'next/navigation';
import Link from 'next/link';
import { GUIDES, GUIDE_CATEGORIES, getGuideBySlug } from '../../../lib/guides';

// ---------------------------------------------------------------------------
// Static params — pre-render every guide at build time
// ---------------------------------------------------------------------------

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function GuideDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) return notFound();

  const category = GUIDE_CATEGORIES.find((c) => c.key === guide.category);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-8 flex items-center gap-2 text-sm text-arc-text-3">
        <Link href="/docs" className="transition-colors hover:text-arc-gold-1">
          Docs
        </Link>
        <span>/</span>
        {category && (
          <>
            <span className="text-arc-text-2">{category.title}</span>
            <span>/</span>
          </>
        )}
        <span className="text-arc-text-1">{guide.title}</span>
      </nav>

      {/* Back link */}
      <Link
        href="/docs"
        className="inline-flex items-center gap-1 text-sm text-arc-gold-1 transition-opacity hover:opacity-80"
      >
        &larr; All Guides
      </Link>

      {/* Header */}
      <h1 className="mt-4 text-3xl font-bold text-arc-text-1 lg:text-4xl">
        {guide.title}
      </h1>
      <p className="mt-3 max-w-3xl text-arc-text-2">{guide.description}</p>

      {/* Sections */}
      <div className="mt-12 space-y-12">
        {guide.sections.map((section, idx) => (
          <section key={idx}>
            <h2 className="text-xl font-semibold text-arc-text-1">
              {section.heading}
            </h2>
            <p className="mt-3 max-w-3xl leading-relaxed text-arc-text-2">
              {section.content}
            </p>

            {section.code && (
              <div className="mt-4 overflow-x-auto rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1">
                <div className="flex items-center justify-between border-b border-arc-border-1 px-4 py-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-arc-text-3">
                    {section.code.language}
                  </span>
                </div>
                <pre className="p-4 text-sm leading-relaxed text-arc-text-1">
                  <code className="font-mono">{section.code.snippet}</code>
                </pre>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
