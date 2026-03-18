import Link from 'next/link';

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const FEATURES = [
  {
    title: 'Production API',
    value: '99.99% SLA',
    detail: 'Authenticated REST endpoints for certificates, assets, and licensing workflows with enterprise-grade reliability.',
    href: '/api-reference',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
      </svg>
    ),
  },
  {
    title: 'SDK Support',
    value: 'TS + Python',
    detail: 'First-party SDKs with typed responses, auto-retry, token refresh, and request signing built in.',
    href: '/sdks',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16.5 9.4l-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
      </svg>
    ),
  },
  {
    title: 'Webhook Delivery',
    value: '< 5s P95',
    detail: 'HMAC-signed event delivery for minting, attestations, licensing, and order state transitions.',
    href: '/webhooks',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    ),
  },
];

const STATS = [
  { label: 'Uptime SLA', value: '99.99%' },
  { label: 'P95 Latency', value: '<50ms' },
  { label: 'API Endpoints', value: '28' },
  { label: 'Webhook Events', value: '13' },
];

const STEPS = [
  {
    step: '01',
    title: 'Get API Key',
    detail: 'Create a free account and generate your first test API key in seconds.',
  },
  {
    step: '02',
    title: 'Make First Request',
    detail: 'Use our SDKs or cURL to fetch a master asset, verify provenance, or list certificates.',
  },
  {
    step: '03',
    title: 'Go Live',
    detail: 'Switch to a live key, set up webhooks, and deploy your integration to production.',
  },
];

const PLANS = [
  { name: 'Free', price: '$0', requests: '1,000/mo', highlight: false },
  { name: 'Starter', price: '$49', requests: '50,000/mo', highlight: false },
  { name: 'Professional', price: '$199', requests: '500,000/mo', highlight: true },
  { name: 'Enterprise', price: 'Custom', requests: 'Unlimited', highlight: false },
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function DeveloperPortalHome() {
  return (
    <div className="min-h-screen">
      {/* ── Hero ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* Background effects */}
        <div className="absolute inset-0 bg-gradient-to-b from-arc-bg-1 to-arc-black" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-[radial-gradient(ellipse_at_center,rgba(214,177,94,0.06)_0%,rgba(74,127,181,0.03)_40%,transparent_70%)]" />
        <div className="absolute inset-0 dev-grid-bg opacity-40" />

        <div className="relative mx-auto max-w-7xl px-6 pt-20 pb-16 lg:px-8 lg:pt-28 lg:pb-20">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left — copy */}
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-arc-border-1 bg-arc-bg-2/60 backdrop-blur px-3 py-1 mb-6">
                <span className="w-1.5 h-1.5 rounded-full bg-arc-success dev-pulse" />
                <span className="text-[11px] font-medium text-arc-text-2">All systems operational</span>
              </div>

              <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-arc-text-1 lg:text-[3.25rem]">
                Build on the{' '}
                <span className="dev-gold-text">ARC Platform</span>
              </h1>

              <p className="mt-5 max-w-lg text-base leading-relaxed text-arc-text-2">
                Trust infrastructure, licensing workflows, and marketplace APIs for the art economy.
                Stable endpoints. Deterministic eventing. Production ready.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/login"
                  className="arc-glint rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-6 py-2.5 text-[13px] font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]"
                >
                  Get Started Free
                </Link>
                <Link
                  href="/api-reference"
                  className="group rounded-[var(--arc-radius-button)] border border-arc-border-1 px-6 py-2.5 text-[13px] font-semibold text-arc-text-1 hover:border-arc-gold-border transition-colors"
                >
                  API Reference
                  <span className="inline-block ml-1 group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                </Link>
              </div>
            </div>

            {/* Right — terminal preview */}
            <div className="hidden lg:block">
              <div className="dev-terminal shadow-[var(--arc-shadow-panel)]">
                <div className="dev-terminal-header">
                  <span className="dev-terminal-dot dev-terminal-dot--red" />
                  <span className="dev-terminal-dot dev-terminal-dot--yellow" />
                  <span className="dev-terminal-dot dev-terminal-dot--green" />
                  <span className="dev-terminal-title">Terminal</span>
                </div>
                <div className="p-4 font-mono text-[13px] leading-relaxed">
                  <p className="text-arc-text-3"># Fetch a master asset</p>
                  <p className="mt-1">
                    <span className="text-arc-gold-1">curl</span>
                    <span className="text-arc-text-2"> https://api.arc.io/v1/masters/mst_abc123 \</span>
                  </p>
                  <p className="text-arc-text-2">  -H <span className="text-arc-success">&quot;Authorization: Bearer arc_live_sk_...&quot;</span></p>

                  <div className="mt-4 pt-3 border-t border-arc-border-1">
                    <p className="text-arc-text-3">// Response</p>
                    <p className="mt-1 text-arc-text-2">{'{'}</p>
                    <p className="text-arc-text-2">  <span className="text-arc-info">&quot;ok&quot;</span>: <span className="text-arc-success">true</span>,</p>
                    <p className="text-arc-text-2">  <span className="text-arc-info">&quot;data&quot;</span>: {'{'}</p>
                    <p className="text-arc-text-2">    <span className="text-arc-info">&quot;master_id&quot;</span>: <span className="text-arc-gold-1">&quot;mst_abc123&quot;</span>,</p>
                    <p className="text-arc-text-2">    <span className="text-arc-info">&quot;title&quot;</span>: <span className="text-arc-gold-1">&quot;Sunset Over Mountains&quot;</span>,</p>
                    <p className="text-arc-text-2">    <span className="text-arc-info">&quot;state&quot;</span>: <span className="text-arc-gold-1">&quot;activated&quot;</span>,</p>
                    <p className="text-arc-text-2">    <span className="text-arc-info">&quot;fingerprint_hash&quot;</span>: <span className="text-arc-gold-1">&quot;sha256:e3b0c44...&quot;</span></p>
                    <p className="text-arc-text-2">  {'}'}</p>
                    <p className="text-arc-text-2">{'}'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats strip ────────────────────────────────────────── */}
      <section className="border-y border-arc-border-1 bg-arc-bg-1/50">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-arc-border-1">
            {STATS.map((stat) => (
              <div key={stat.label} className="py-6 px-6 text-center">
                <p className="text-2xl font-bold text-arc-text-1 tabular-nums">{stat.value}</p>
                <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.1em] text-arc-text-3">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Feature cards ─────────────────────────────────────── */}
      <section className="relative">
        <div className="absolute inset-0 dev-grid-bg opacity-20" />
        <div className="relative mx-auto max-w-7xl px-6 py-20 lg:px-8">
          <div className="text-center mb-12">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-arc-gold-1 mb-3">
              Platform capabilities
            </p>
            <h2 className="text-3xl font-bold text-arc-text-1">
              Everything you need to integrate
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {FEATURES.map((card) => (
              <Link key={card.title} href={card.href} className="group">
                <div className="dev-card-glow arc-surface h-full rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--arc-radius-button)] bg-arc-bg-3 text-arc-text-3 group-hover:text-arc-gold-1 transition-colors mb-4">
                    {card.icon}
                  </div>
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-2">
                    {card.title}
                  </p>
                  <p className="text-2xl font-bold text-arc-text-1 mb-3">{card.value}</p>
                  <p className="text-[13px] leading-relaxed text-arc-text-2">{card.detail}</p>
                  <span className="inline-flex items-center gap-1 mt-4 text-[13px] font-semibold text-arc-info group-hover:text-arc-gold-1 transition-colors">
                    Learn more
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="group-hover:translate-x-0.5 transition-transform">
                      <path d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Developer workflow ─────────────────────────────────── */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-arc-gold-1 mb-3">
              Getting started
            </p>
            <h2 className="text-3xl font-bold text-arc-text-1">
              From zero to production in minutes
            </h2>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {STEPS.map((item, i) => (
              <div key={item.step} className="relative">
                {/* Connector line */}
                {i < STEPS.length - 1 && (
                  <div className="hidden md:block absolute top-8 left-[calc(50%+32px)] right-0 h-px bg-gradient-to-r from-arc-border-2 to-transparent" />
                )}

                <div className="text-center">
                  <span className="inline-flex items-center justify-center w-14 h-14 rounded-full border border-arc-gold-border bg-arc-gold-dim text-lg font-bold text-arc-gold-1 mb-4">
                    {item.step}
                  </span>
                  <h3 className="text-lg font-bold text-arc-text-1 mb-2">{item.title}</h3>
                  <p className="text-[13px] leading-relaxed text-arc-text-2 max-w-xs mx-auto">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Plan comparison strip ──────────────────────────────── */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-arc-text-1">Simple, transparent pricing</h2>
            <p className="mt-3 text-arc-text-2">
              Start free. Scale when you&apos;re ready.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-[var(--arc-radius-card)] border p-5 text-center transition-all ${
                  plan.highlight
                    ? 'border-arc-gold-border bg-arc-gold-dim/30 shadow-[var(--arc-shadow-gold-glow)]'
                    : 'border-arc-border-1 bg-arc-bg-2 dev-card-glow'
                }`}
              >
                {plan.highlight && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-widest bg-arc-gold-1 text-arc-black mb-3">
                    Popular
                  </span>
                )}
                <p className="text-sm font-semibold text-arc-text-1">{plan.name}</p>
                <p className="mt-2 text-2xl font-bold text-arc-text-1">{plan.price}</p>
                <p className="text-xs text-arc-text-3 mt-1">{plan.requests}</p>
              </div>
            ))}
          </div>

          <div className="text-center mt-8">
            <Link
              href="/pricing"
              className="text-[13px] font-semibold text-arc-info hover:text-arc-gold-1 transition-colors"
            >
              Compare all features &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* ── Final CTA ─────────────────────────────────────────── */}
      <section className="relative border-t border-arc-border-1 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-arc-gold-dim/20 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-6 py-20 text-center lg:px-8">
          <h2 className="text-3xl font-bold text-arc-text-1">Ready to build?</h2>
          <p className="mx-auto mt-3 max-w-md text-arc-text-2">
            Get your API key and make your first request in under 5 minutes.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link
              href="/login"
              className="arc-glint rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-8 py-2.5 text-[13px] font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]"
            >
              Get Started Free
            </Link>
            <Link
              href="/docs"
              className="rounded-[var(--arc-radius-button)] border border-arc-border-1 px-8 py-2.5 text-[13px] font-semibold text-arc-text-1 hover:border-arc-gold-border transition-colors"
            >
              Read the Docs
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────────── */}
      <footer className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
          <div className="flex flex-col items-center gap-5 text-center">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-arc-gold-1">ARC</span>
              <span className="text-[11px] text-arc-text-3">Developer Platform</span>
            </div>
            <nav className="flex flex-wrap items-center justify-center gap-6 text-[12px] text-arc-text-3">
              <Link href="/docs" className="hover:text-arc-text-1 transition-colors">Documentation</Link>
              <Link href="/api-reference" className="hover:text-arc-text-1 transition-colors">API Reference</Link>
              <Link href="/sdks" className="hover:text-arc-text-1 transition-colors">SDKs</Link>
              <Link href="/webhooks" className="hover:text-arc-text-1 transition-colors">Webhooks</Link>
              <Link href="/status" className="hover:text-arc-text-1 transition-colors">Status</Link>
              <Link href="/pricing" className="hover:text-arc-text-1 transition-colors">Pricing</Link>
            </nav>
            <p className="text-[11px] text-arc-text-3">&copy; {new Date().getFullYear()} ARC Platform. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
