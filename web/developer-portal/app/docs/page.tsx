import Link from 'next/link';
import { GUIDE_CATEGORIES, getGuidesByCategory } from '../../lib/guides';

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  authentication: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  core: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    </svg>
  ),
  operational: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  ),
  reliability: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
};

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
      {/* Header */}
      <div className="max-w-2xl mb-12">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-arc-gold-1 mb-3">
          Documentation
        </p>
        <h1 className="text-3xl font-bold text-arc-text-1">Integration Guides</h1>
        <p className="mt-3 text-[15px] text-arc-text-2 leading-relaxed">
          Step-by-step guides for shipping production-grade ARC integrations.
          From authentication to webhooks, everything you need to go live.
        </p>
      </div>

      {/* Category grid */}
      <div className="grid gap-5 md:grid-cols-2">
        {GUIDE_CATEGORIES.map((category) => {
          const guides = getGuidesByCategory(category.key);
          const icon = CATEGORY_ICONS[category.key];
          return (
            <div
              key={category.key}
              className="dev-card-glow arc-surface rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all"
            >
              <div className="flex items-start gap-3 mb-4">
                <div className="flex items-center justify-center w-9 h-9 rounded-[var(--arc-radius-button)] bg-arc-bg-3 text-arc-text-3 shrink-0">
                  {icon || (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M14 2v6h6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-arc-text-1">
                      {category.title}
                    </h2>
                    <span className="rounded-full bg-arc-bg-3 px-2 py-0.5 text-[10px] font-medium text-arc-text-3 tabular-nums">
                      {guides.length}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-arc-text-3">
                    {category.description}
                  </p>
                </div>
              </div>

              <ul className="space-y-0.5">
                {guides.map((guide) => (
                  <li key={guide.slug}>
                    <Link
                      href={`/docs/${guide.slug}`}
                      className="group flex items-center gap-2.5 rounded-[var(--arc-radius-button)] px-3 py-2 text-[13px] text-arc-text-2 transition-all hover:bg-arc-bg-3 hover:text-arc-text-1"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-arc-text-3 group-hover:text-arc-gold-1 transition-colors shrink-0">
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                      <span>{guide.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
