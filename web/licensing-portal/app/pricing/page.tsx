import Link from 'next/link';

const TIERS = [
  {
    name: 'Individual',
    price: 'From $49',
    unit: 'per license',
    desc: 'For artists, collectors, and enthusiasts with personal or small-scale commercial licensing needs.',
    features: [
      'Single-artwork licensing',
      'Personal & small commercial use',
      'Up to 100 prints per license',
      'Standard certification',
      'Email support',
    ],
    cta: 'Get Started',
    ctaLink: '/join',
    highlight: false,
  },
  {
    name: 'Business',
    price: 'Custom',
    unit: 'contact sales',
    desc: 'For galleries, publishers, and professional organizations with multi-artwork licensing needs.',
    features: [
      'Multi-artwork deal pipelines',
      'Unlimited print runs',
      'Territory & duration scoping',
      'Compliance dashboard',
      'Priority support',
    ],
    cta: 'Contact Sales',
    ctaLink: '/join',
    highlight: true,
    badge: 'Recommended',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    unit: 'annual agreement',
    desc: 'For museums, universities, and institutions with enterprise integration and volume licensing.',
    features: [
      'Everything in Business',
      'API access & SSO',
      'Custom SLA guarantees',
      'Dedicated account team',
      'Volume discounts',
    ],
    cta: 'Contact Sales',
    ctaLink: '/join',
    highlight: false,
  },
];

const FEE_DETAILS = [
  { label: 'Flat Fee', desc: 'One-time payment for a defined scope. Ideal for single projects with clear boundaries.' },
  { label: 'Subscription', desc: 'Recurring monthly or annual payment for ongoing access to licensed artworks.' },
  { label: 'Revenue Share', desc: 'Percentage-based fee tied to revenue generated from the licensed artwork.' },
  { label: 'Per Location', desc: 'Fee calculated per exhibition venue or physical display location.' },
];

const FAQS = [
  { q: 'What is included in the Individual tier?', a: 'The Individual tier includes single-artwork licensing for personal or small commercial use, with up to 100 prints per license, standard certification, and email support. Additional prints or territories can be added at any time.' },
  { q: 'How does territory scoping work?', a: 'Business and Enterprise tiers support territory scoping, allowing you to define specific geographic regions where your license is valid. This can range from single countries to worldwide rights.' },
  { q: 'Can I upgrade my plan later?', a: 'Yes. You can upgrade from Individual to Business or Enterprise at any time. Your existing licenses remain valid and any unused credit is applied to your new tier.' },
  { q: 'What payment methods do you accept?', a: 'We accept all major credit cards, wire transfers, and ACH payments. Enterprise customers can arrange custom payment terms including NET-30 and NET-60 invoicing.' },
  { q: 'Is there a free trial?', a: 'We offer a guided onboarding process where you can explore the platform, browse the catalog, and submit inquiries before committing to a paid license.' },
  { q: 'How is provenance verified?', a: 'Every artwork on the ARC platform undergoes museum-grade provenance verification. Licenses are blockchain-anchored, providing immutable proof of rights and authenticity.' },
];

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-arc-black">
      {/* ── Hero ──────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-arc-border-1">
        <div className="pointer-events-none absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full bg-arc-gold-dim/30 blur-[160px]" />

        <div className="relative max-w-7xl mx-auto px-6 py-24 lg:px-8 text-center">
          <div className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 mb-6">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-arc-purple-1">Pricing</span>
          </div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-arc-text-1 font-display max-w-3xl mx-auto mb-6">
            Simple, Transparent Licensing Fees
          </h1>
          <p className="text-base text-arc-text-2 max-w-2xl mx-auto">
            Choose the plan that fits your needs. Scale up at any time as your licensing requirements grow.
          </p>
        </div>
      </section>

      {/* ── Pricing Tiers ─────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`relative flex flex-col bg-arc-bg-2 rounded-[var(--arc-radius-card)] p-8 transition-all ${
                  tier.highlight
                    ? 'border-2 border-arc-gold-border shadow-[var(--arc-shadow-gold-glow-lg)]'
                    : 'border border-arc-border-1 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)]'
                }`}
              >
                {tier.badge && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] bg-arc-gold-1 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-arc-black">
                      {tier.badge}
                    </span>
                  </div>
                )}

                <div className="text-center mb-6">
                  <h3 className="text-lg font-bold text-arc-text-1 font-display mb-2">{tier.name}</h3>
                  <div className="text-3xl font-bold text-arc-gold-1 font-display">{tier.price}</div>
                  <div className="text-xs text-arc-text-3 mt-1">{tier.unit}</div>
                </div>

                <p className="text-sm text-arc-text-2 mb-6">{tier.desc}</p>

                <ul className="space-y-3 mb-8 flex-1">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-arc-text-2">
                      <svg className="w-4 h-4 text-arc-gold-1 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                      {f}
                    </li>
                  ))}
                </ul>

                <Link
                  href={tier.ctaLink}
                  className={`block text-center px-6 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] transition-colors ${
                    tier.highlight
                      ? 'bg-arc-gold-1 text-arc-black shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2'
                      : 'border border-arc-border-1 text-arc-text-1 hover:border-arc-gold-border hover:text-arc-gold-1'
                  }`}
                >
                  {tier.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Fee Model Details ─────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold text-arc-text-1 text-center mb-4 font-display">Fee Models</h2>
          <p className="text-sm text-arc-text-2 text-center mb-12 max-w-xl mx-auto">All tiers support multiple fee structures to match your project needs.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {FEE_DETAILS.map((fm) => (
              <div key={fm.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
                <h3 className="text-sm font-bold text-arc-text-1 mb-2">{fm.label}</h3>
                <p className="text-xs text-arc-text-2">{fm.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────── */}
      <section id="faq" className="scroll-mt-24 border-b border-arc-border-1">
        <div className="max-w-3xl mx-auto px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold text-arc-text-1 text-center mb-12 font-display">Frequently Asked Questions</h2>
          <div className="space-y-4">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
                <summary className="flex items-center justify-between cursor-pointer px-6 py-4 text-sm font-semibold text-arc-text-1 hover:text-arc-gold-1 transition-colors">
                  {faq.q}
                  <svg className="w-5 h-5 text-arc-text-3 shrink-0 group-open:rotate-180 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                  </svg>
                </summary>
                <div className="px-6 pb-4 text-sm text-arc-text-2">{faq.a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────── */}
      <section>
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8 text-center">
          <h2 className="text-2xl font-bold text-arc-text-1 font-display mb-4">Start licensing today</h2>
          <p className="text-sm text-arc-text-2 mb-8 max-w-lg mx-auto">
            Create your account and explore the full ARC catalog with verified provenance.
          </p>
          <Link
            href="/join"
            className="inline-flex px-6 py-3 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2 transition-colors"
          >
            Get Started
          </Link>
        </div>
      </section>
    </div>
  );
}
