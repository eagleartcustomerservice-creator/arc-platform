import Link from 'next/link';

const USE_CASES = [
  {
    id: 'print',
    title: 'Print Licensing',
    desc: 'Physical reproduction rights for fine art prints, posters, art books, and limited-edition collections. Includes specifications for print runs, paper quality, and size constraints.',
    features: ['Limited & open edition prints', 'Art book reproductions', 'Poster and merchandise', 'Giclée and archival prints'],
    bestFor: ['Print studios', 'Art publishers', 'Merchandise companies'],
    icon: (
      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
      </svg>
    ),
  },
  {
    id: 'display',
    title: 'Display Licensing',
    desc: 'Exhibition and display rights for galleries, museums, and cultural venues. Covers physical and digital display contexts including temporary and permanent installations.',
    features: ['Gallery exhibitions', 'Museum installations', 'Public art displays', 'Rotating collections'],
    bestFor: ['Galleries', 'Museums', 'Cultural venues'],
    icon: (
      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3H21m-3.75 3H21" />
      </svg>
    ),
  },
  {
    id: 'commercial',
    title: 'Commercial Licensing',
    desc: 'Full commercial use rights for advertising, branding, product packaging, and marketing campaigns. Includes territory scoping and usage duration controls.',
    features: ['Advertising campaigns', 'Brand partnerships', 'Product packaging', 'Marketing materials'],
    bestFor: ['Agencies', 'Brands', 'Marketing teams'],
    icon: (
      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z" />
      </svg>
    ),
  },
  {
    id: 'editorial',
    title: 'Editorial Licensing',
    desc: 'Publication rights for newspapers, magazines, journals, and online editorial content. Covers one-time and recurring publication with proper attribution requirements.',
    features: ['Magazine & newspaper features', 'Journal illustrations', 'Online editorial content', 'Book cover art'],
    bestFor: ['Publishers', 'Journalists', 'Media outlets'],
    icon: (
      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 01-2.25 2.25M16.5 7.5V18a2.25 2.25 0 002.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 002.25 2.25h13.5M6 7.5h3v3H6v-3z" />
      </svg>
    ),
  },
  {
    id: 'digital',
    title: 'Digital Licensing',
    desc: 'Digital distribution and display rights for websites, apps, social media, NFTs, and virtual environments. Includes resolution and format specifications.',
    features: ['Website & app usage', 'Social media content', 'Digital signage', 'Virtual & AR environments'],
    bestFor: ['Tech companies', 'Digital agencies', 'Content creators'],
    icon: (
      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25A2.25 2.25 0 015.25 3h13.5A2.25 2.25 0 0121 5.25z" />
      </svg>
    ),
  },
];

const FEE_MODELS = [
  { key: 'FLAT', label: 'Flat Fee', desc: 'One-time payment for a defined usage scope. Simple and predictable.' },
  { key: 'SUBSCRIPTION', label: 'Subscription', desc: 'Recurring periodic payment for ongoing access and usage rights.' },
  { key: 'REVENUE_SHARE', label: 'Revenue Share', desc: 'Percentage of revenue generated from the licensed artwork.' },
  { key: 'PER_LOCATION', label: 'Per Location', desc: 'Fee calculated per exhibition venue or display location.' },
];

export default function UseCasesPage() {
  return (
    <div className="min-h-screen bg-arc-black">
      {/* ── Hero ──────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-arc-border-1">
        <div className="pointer-events-none absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-arc-purple-dim/20 blur-[160px]" />

        <div className="relative max-w-7xl mx-auto px-6 py-24 lg:px-8 text-center">
          <div className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 mb-6">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-arc-purple-1">Use Cases</span>
          </div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-arc-text-1 font-display max-w-3xl mx-auto mb-6">
            Every Way to License Fine Art
          </h1>
          <p className="text-base text-arc-text-2 max-w-2xl mx-auto">
            From limited-edition prints to global advertising campaigns, ARC provides the licensing framework for every use case.
          </p>
        </div>
      </section>

      {/* ── Use Case Cards ────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8 space-y-8">
          {USE_CASES.map((uc) => (
            <div
              key={uc.id}
              id={uc.id}
              className="scroll-mt-24 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-8 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)] transition-all"
            >
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-8 items-start">
                <div>
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 rounded-full bg-arc-gold-1/10 border border-arc-gold-border flex items-center justify-center text-arc-gold-1">
                      {uc.icon}
                    </div>
                    <h2 className="text-xl font-bold text-arc-text-1 font-display">{uc.title}</h2>
                  </div>
                  <p className="text-sm text-arc-text-2 mb-6">{uc.desc}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 mb-6">
                    {uc.features.map((f) => (
                      <div key={f} className="flex items-center gap-2 text-xs text-arc-text-2">
                        <svg className="w-4 h-4 text-arc-gold-1 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        </svg>
                        {f}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {uc.bestFor.map((tag) => (
                    <span key={tag} className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 text-[11px] font-medium text-arc-purple-1">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Fee Models ────────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold text-arc-text-1 text-center mb-4 font-display">Fee Models</h2>
          <p className="text-sm text-arc-text-2 text-center mb-12 max-w-xl mx-auto">Choose the pricing structure that fits your project.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {FEE_MODELS.map((fm) => (
              <div key={fm.key} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 text-center hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)] transition-all">
                <div className="text-sm font-bold text-arc-text-1 mb-2">{fm.label}</div>
                <div className="text-xs text-arc-text-2">{fm.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────── */}
      <section>
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8 text-center">
          <h2 className="text-2xl font-bold text-arc-text-1 font-display mb-4">Ready to get started?</h2>
          <p className="text-sm text-arc-text-2 mb-8 max-w-lg mx-auto">
            Create your account and submit your first licensing inquiry today.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/join"
              className="px-6 py-3 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2 transition-colors"
            >
              Get Started
            </Link>
            <Link
              href="/pricing"
              className="px-6 py-3 text-sm font-semibold border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
