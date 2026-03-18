import Link from 'next/link';
import { SectionHeading } from '../components/SectionHeading';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { EagleButton } from '../components/EagleButton';
import { HowItWorks } from '../components/HowItWorks';
import { PrintCalculator } from '../components/PrintCalculator';

/* ── Trust signals ── */
const TRUST_ITEMS = [
  {
    label: 'G7 Colour Certified',
    color: 'text-yellow-400',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.746 3.746 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z" />
      </svg>
    ),
  },
  {
    label: '12-Colour Gamut',
    color: 'text-blue-400',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.098 19.902a3.75 3.75 0 005.304 0l6.401-6.402M6.75 21A3.75 3.75 0 013 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125V18a3.75 3.75 0 01-3.75 3.75zM12.197 9.554L16.5 5.25a2.121 2.121 0 013 3l-4.304 4.304" />
      </svg>
    ),
  },
  {
    label: 'Archival Inks',
    color: 'text-green-400',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
      </svg>
    ),
  },
  {
    label: 'Up to 120″ Wide',
    color: 'text-red-400',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
      </svg>
    ),
  },
  {
    label: 'Nationwide Shipping',
    color: 'text-purple-400',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
      </svg>
    ),
  },
];

/* ── Service highlights ── */
const SERVICES = [
  {
    badge: 'Fine Art',
    badgeColor: 'orange' as const,
    title: 'Giclée & Fine Art',
    description:
      'Museum-quality giclée printing on 100% cotton rag and baryta photo papers. Archival pigment inks rated 100+ years.',
    features: ['Cotton Rag & Baryta', 'ICC Profiling', 'Soft Proofing'],
    href: '/services#giclee',
  },
  {
    badge: 'Commercial',
    badgeColor: 'purple' as const,
    title: 'Commercial Fulfillment',
    description:
      'Scalable print production for galleries, publishers, and brands. Volume pricing with dedicated account management.',
    features: ['Bulk Pricing', 'Drop Shipping', 'API Integration'],
    href: '/services#commercial',
  },
  {
    badge: 'Large Format',
    badgeColor: 'blue' as const,
    title: 'Large Format',
    description:
      'Prints up to 120 inches wide on our fleet of Epson SC-P20000 and Canon Pro-6100 presses. Perfect for exhibitions and signage.',
    features: ['Up to 120″ Wide', 'Roll & Sheet', 'G7 Certified'],
    href: '/services#large-format',
  },
  {
    badge: 'Rigid',
    badgeColor: 'green' as const,
    title: 'Custom Substrates',
    description:
      'ChromaLuxe metal, aluminium Dibond, acrylic face-mount, and gallery-wrap canvas. Ready to hang, no framing needed.',
    features: ['Metal & Acrylic', 'Dibond Mounting', 'Canvas Stretching'],
    href: '/services#rigid',
  },
];

export default function HomePage() {
  return (
    <>
      {/* ══════════════ HERO ══════════════ */}
      <section className="relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-1 via-arc-bg-1/90 to-[#ff8800]/5" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_80%_40%,_rgba(255,140,0,0.02)_0%,_transparent_70%)]" />

        {/* Decorative logo */}
        <div className="absolute right-16 top-16 hidden lg:block xl:right-24">
          <img
            src="/eagle-logo.png"
            alt=""
            aria-hidden="true"
            className="h-[320px] w-auto"
          />
        </div>

        <div className="relative mx-auto max-w-7xl px-6 py-20 sm:py-28 lg:px-8 lg:py-32">
          <div className="max-w-2xl">
            {/* Live badge */}
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#f77f00]/40 bg-[#f77f00]/10 px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f77f00] animate-pulse" />
              <span className="text-[10px] font-semibold uppercase tracking-widest text-[#f77f00]">
                Now Accepting Orders
              </span>
            </div>

            {/* Headline */}
            <h1 className="text-3xl font-semibold tracking-tight text-arc-text-1 sm:text-4xl lg:text-5xl font-display text-pretty">
              Professional Print Production,{' '}
              <span className="text-[#f77f00]">Precision Colour.</span>
            </h1>

            {/* Subline */}
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-arc-text-2 sm:text-base">
              Eagle Print Studio delivers museum-quality giclée, large-format, and rigid-substrate
              printing — powered by the ARC platform. From single editions to commercial fulfillment.
            </p>

            {/* CTAs */}
            <div className="mt-8 flex flex-wrap gap-3">
              <EagleButton href="/order" size="lg">
                Start an Order
              </EagleButton>
              <EagleButton href="/services" variant="secondary" size="lg">
                Explore Services
              </EagleButton>
            </div>

            {/* Trust signals */}
            <div className="mt-10 flex flex-wrap gap-x-5 gap-y-3 text-xs text-arc-text-3">
              {TRUST_ITEMS.map(({ label, icon, color }) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span className={color}>{icon}</span>
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════ TRUST STRIP ══════════════ */}
      <section className="border-y border-arc-border-1 bg-arc-bg-1/50">
        <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
          <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
            {[
              { number: '12', label: 'Colour Channels' },
              { number: '100+', label: 'Year Archival' },
              { number: '120″', label: 'Maximum Width' },
              { number: 'G7', label: 'Certified Colour' },
              { number: '48hr', label: 'Standard Turnaround' },
            ].map(({ number, label }) => (
              <div key={label} className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f77f00]/10">
                  <span className="text-sm font-bold text-[#f77f00] font-display">{number}</span>
                </div>
                <span className="text-xs text-arc-text-2 leading-tight">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════ SERVICE HIGHLIGHTS ══════════════ */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="What We Do"
            title="Print Services"
            subtitle="From fine art giclée to commercial fulfillment — every substrate, every size, every colour space."
          />

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map(({ badge, badgeColor, title, description, features, href }) => (
              <Card key={title} hover>
                <div className="flex flex-col h-full">
                  <Badge color={badgeColor}>{badge}</Badge>
                  <h3 className="mt-3 text-sm font-semibold text-arc-text-1">{title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-arc-text-2 flex-1">{description}</p>

                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {features.map((f) => (
                      <li
                        key={f}
                        className="rounded-full bg-arc-bg-3 px-2 py-0.5 text-[10px] text-arc-text-3"
                      >
                        {f}
                      </li>
                    ))}
                  </ul>

                  <Link
                    href={href}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-arc-text-2 hover:text-[#f77f00] transition-colors"
                  >
                    Learn more
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════ HOW IT WORKS ══════════════ */}
      <HowItWorks />

      {/* ══════════════ PRINT CALCULATOR ══════════════ */}
      <PrintCalculator />

      {/* ══════════════ ORDER CTA ══════════════ */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Card highlight className="text-center py-12 px-8">
            <SectionHeading
              accent="Ready?"
              title="Start Your Print Order"
              subtitle="Upload your files, choose your substrate and finish, and get an instant price estimate. Our team reviews every order before production begins."
            />
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <EagleButton href="/order" size="lg">
                Start an Order
              </EagleButton>
              <EagleButton href="/contact" variant="secondary" size="lg">
                Request a Quote
              </EagleButton>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
