import Link from 'next/link';

/* ── Stats ─────────────────────────────────────────────────── */
const HERO_STATS = [
  { label: 'Verified Assets', value: '12,400+' },
  { label: 'Organizations', value: '340+' },
  { label: 'Verifications', value: '1.2M+' },
  { label: 'Countries', value: '47' },
];

/* ── Process Steps ─────────────────────────────────────────── */
const PROCESS_STEPS = [
  {
    num: '01',
    title: 'Capture',
    description: 'High-resolution imaging with calibrated equipment creates a forensic-grade master record.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    num: '02',
    title: 'Verify',
    description: 'Cryptographic hashing, metadata extraction, and AI analysis create an immutable fingerprint.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
  {
    num: '03',
    title: 'License',
    description: 'Rights are codified, scoped by territory and channel, and enforced through smart contracts.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  },
  {
    num: '04',
    title: 'Fulfill',
    description: 'Museum-quality reproductions are produced with full chain-of-custody from master to print.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
      </svg>
    ),
  },
];

/* ── Audience Cards ────────────────────────────────────────── */
const AUDIENCES = [
  {
    title: 'Collectors',
    subtitle: 'Verify before you buy',
    description:
      'Instant authenticity verification, provenance tracking, and scarcity confirmation. Know exactly what you own and what it\'s worth.',
    href: '/for-collectors',
    gradient: 'from-arc-gold-1/10 to-transparent',
    features: ['Instant verification', 'Provenance history', 'Resale confidence', 'Scarcity proof'],
  },
  {
    title: 'Creators',
    subtitle: 'Control rights, earn royalties',
    description:
      'Maintain complete control over your work. Set reproduction rights, track usage, and earn from every licensed use automatically.',
    href: '/for-creators',
    gradient: 'from-[#b17ce3]/10 to-transparent',
    features: ['Rights management', 'Royalty tracking', 'Reproduction pipeline', 'Usage analytics'],
  },
  {
    title: 'Institutions',
    subtitle: 'Compliance + audit + governance',
    description:
      'Enterprise-grade licensing, compliance dashboards, and audit trails. Manage rights at scale with full governance controls.',
    href: '/for-institutions',
    gradient: 'from-arc-info/10 to-transparent',
    features: ['Enterprise licensing', 'Compliance dashboard', 'Audit trails', 'Team management'],
  },
];

/* ── Page ──────────────────────────────────────────────────── */

export default function HomePage() {
  return (
    <div>
      {/* ── Hero ──────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* Background effects */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[800px] rounded-full bg-arc-gold-dim/30 blur-[160px]" />
          <div className="absolute top-0 right-0 w-[400px] h-[400px] rounded-full bg-[#b17ce3]/5 blur-[120px]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-6 pt-16 pb-20 lg:px-8 lg:pt-20 lg:pb-28">
          {/* Decorative seal — upper right */}
          <div className="absolute right-20 top-20 hidden lg:flex items-center justify-center xl:right-24 xl:top-24">
            <img
              src="/arc-certified-seal.png"
              alt=""
              aria-hidden="true"
              className="h-[300px] w-auto drop-shadow-[0_0_40px_rgba(214,177,94,0.15)]"
            />
          </div>

          <div className="max-w-3xl">
            {/* Badge */}
            <div className="mb-6 inline-flex items-center gap-2 rounded-[var(--arc-radius-pill)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-arc-gold-1 animate-pulse" />
              <span className="text-xs font-semibold text-arc-gold-1 uppercase tracking-wider">
                Museum-Grade Trust Layer
              </span>
            </div>

            {/* Headline */}
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold font-display tracking-tight text-arc-text-1 leading-[1.1]">
              The Trust Layer for{' '}
              <span className="text-arc-gold-1">Art Authentication</span>{' '}
              and Licensing
            </h1>

            {/* Subhead */}
            <p className="mt-6 text-lg text-arc-text-2 leading-relaxed max-w-2xl">
              ARC provides cryptographic verification, immutable provenance, and enterprise-scale
              rights management for fine art and cultural assets. From capture to commerce — every
              step is attested, every right is enforced.
            </p>

            {/* CTAs */}
            <div className="mt-10 flex flex-wrap gap-4">
              <Link
                href="/verify"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all duration-[var(--arc-transition-fast)] shadow-[var(--arc-shadow-gold-glow)] hover:shadow-[var(--arc-shadow-gold-glow-lg)]"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Verify an Asset
              </Link>
              <Link
                href="/licensing"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-all duration-[var(--arc-transition-fast)]"
              >
                Explore Licensing
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
          </div>

          {/* Stats bar */}
          <div className="mt-16 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {HERO_STATS.map(({ label, value }) => (
              <div
                key={label}
                className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2/50 px-5 py-4 backdrop-blur-sm"
              >
                <p className="text-2xl font-bold font-display text-arc-text-1">{value}</p>
                <p className="mt-1 text-xs font-medium text-arc-text-3 uppercase tracking-wider">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How It Works ──────────────────────────────── */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">
              How ARC Works
            </h2>
            <p className="mt-4 text-base text-arc-text-2 max-w-2xl mx-auto">
              Four steps from physical artwork to verified, licensable digital asset — each step
              producing immutable evidence that builds your provenance chain.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PROCESS_STEPS.map((step) => (
              <div
                key={step.num}
                className="group relative rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all duration-[var(--arc-transition-base)] hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)]"
              >
                <div className="flex items-center gap-3 mb-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 group-hover:bg-arc-gold-1 group-hover:text-arc-black transition-colors">
                    {step.icon}
                  </span>
                  <span className="text-xs font-mono text-arc-text-3 tracking-wider">
                    {step.num}
                  </span>
                </div>
                <h3 className="text-lg font-semibold font-display text-arc-text-1 mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-arc-text-2 leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>

          {/* Connector line (visual) */}
          <div className="hidden lg:flex items-center justify-center mt-6">
            <div className="flex items-center gap-2 text-arc-text-3">
              <div className="h-px w-20 bg-arc-border-2" />
              <span className="text-xs font-mono">capture → verify → license → fulfill</span>
              <div className="h-px w-20 bg-arc-border-2" />
            </div>
          </div>
        </div>
      </section>

      {/* ── Audience Cards ────────────────────────────── */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">
              Built for Every Stakeholder
            </h2>
            <p className="mt-4 text-base text-arc-text-2 max-w-2xl mx-auto">
              Whether you're a collector, creator, or institution — ARC provides the trust
              infrastructure your work deserves.
            </p>
          </div>

          <div className="grid gap-8 lg:grid-cols-3">
            {AUDIENCES.map((audience) => (
              <Link
                key={audience.title}
                href={audience.href}
                className="group relative rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden transition-all duration-[var(--arc-transition-base)] hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)]"
              >
                {/* Gradient accent */}
                <div className={`absolute inset-0 bg-gradient-to-b ${audience.gradient} pointer-events-none`} />

                <div className="relative p-8">
                  <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-2">
                    {audience.subtitle}
                  </p>
                  <h3 className="text-2xl font-bold font-display text-arc-text-1 mb-3">
                    {audience.title}
                  </h3>
                  <p className="text-sm text-arc-text-2 leading-relaxed mb-6">
                    {audience.description}
                  </p>
                  <ul className="space-y-2">
                    {audience.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-sm text-arc-text-2">
                        <svg className="w-4 h-4 text-arc-gold-1 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        {f}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-6 flex items-center text-sm font-semibold text-arc-gold-1 group-hover:gap-2 transition-all">
                    Learn more
                    <svg className="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA Section ───────────────────────────────── */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="relative rounded-[var(--arc-radius-panel)] border border-arc-gold-border bg-arc-bg-2 overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-arc-gold-dim/30 via-transparent to-[#b17ce3]/5 pointer-events-none" />
            <div className="relative px-8 py-12 sm:px-12 lg:px-16 text-center">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-arc-text-1 tracking-tight">
                Ready to verify or license?
              </h2>
              <p className="mt-4 text-base text-arc-text-2 max-w-lg mx-auto">
                Whether you need to verify a single piece or license an entire collection,
                ARC has the infrastructure to back it.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-4">
                <Link
                  href="/verify"
                  className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
                >
                  Verify Now
                </Link>
                <Link
                  href="/licensing/request"
                  className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-all"
                >
                  Request Licensing
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
