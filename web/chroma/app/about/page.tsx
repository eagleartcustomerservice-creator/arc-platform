/**
 * About Page
 *
 * Company story, mission, technology overview, and partnership information.
 */

import { SectionHeading } from '../../components/SectionHeading';
import { ChromaButton } from '../../components/ChromaButton';

const TECH_FEATURES = [
  {
    title: 'Multi-Spectral Imaging',
    description: 'Our capture systems use multiple wavelengths of light to reveal details invisible to the naked eye, from paint layer composition to hidden underdrawings.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
      </svg>
    ),
  },
  {
    title: 'Color Science',
    description: 'Every capture is calibrated against industry-standard X-Rite targets. Colors are reproduced with Delta E < 1, indistinguishable from the original.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.098 19.902a3.75 3.75 0 005.304 0l6.401-6.402M6.75 21A3.75 3.75 0 013 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072M6.75 21a3.75 3.75 0 003.75-3.75V8.197M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072M10.5 8.197l2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88M6.75 17.25h.008v.008H6.75v-.008z" />
      </svg>
    ),
  },
  {
    title: 'Blockchain Provenance',
    description: 'Every digital master is registered on-chain with an immutable record of creation, ownership, and authenticity — a digital certificate of origin.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
      </svg>
    ),
  },
  {
    title: 'Environmental Control',
    description: 'Temperature, humidity, and lighting are precisely controlled in our capture studios. Art is never exposed to UV or heat during the process.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
      </svg>
    ),
  },
];

const STATS = [
  { value: '10K+', label: 'Artworks Captured' },
  { value: '150MP+', label: 'Max Resolution' },
  { value: '<1 ΔE', label: 'Color Accuracy' },
  { value: '100%', label: 'Insured' },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      {/* Hero */}
      <div className="max-w-3xl">
        <h1 className="text-4xl font-bold tracking-tight text-arc-text-1 sm:text-5xl font-display">
          Preserving Art for the{' '}
          <span className="bg-gradient-to-r from-[#00b4d8] to-[#0096b7] bg-clip-text text-transparent">
            Digital Age
          </span>
        </h1>
        <p className="mt-6 text-lg leading-relaxed text-arc-text-2">
          Chroma is the digital capture arm of the ARC Platform, providing museum-grade digitization
          services for artists, collectors, galleries, and institutions. We bridge the physical and
          digital worlds with uncompromising precision.
        </p>
      </div>

      {/* Stats */}
      <div className="mt-14 grid grid-cols-2 gap-6 md:grid-cols-4">
        {STATS.map((stat) => (
          <div
            key={stat.label}
            className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center"
          >
            <p className="text-2xl font-bold text-[#00b4d8] font-display">{stat.value}</p>
            <p className="mt-1 text-xs text-arc-text-3">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Technology Section */}
      <div className="mt-20" id="technology">
        <SectionHeading
          title="Our Technology"
          subtitle="State-of-the-art capture systems designed specifically for fine art digitization."
        />
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {TECH_FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="flex gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--arc-radius-card)] bg-[#00b4d8]/10 text-[#00b4d8]">
                {feature.icon}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-arc-text-1">{feature.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-arc-text-2">{feature.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Partnerships */}
      <div className="mt-20" id="partnerships">
        <SectionHeading
          title="Part of the ARC Ecosystem"
          subtitle="Chroma works alongside Eagle fulfillment and the ARC marketplace to provide a complete art lifecycle platform."
        />
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 text-center">
            <span className="text-lg font-bold text-[#00b4d8] font-display">CHROMA</span>
            <p className="mt-2 text-sm text-arc-text-2">Digital capture and master asset creation. Where physical art becomes digital masters.</p>
          </div>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 text-center">
            <span className="text-lg font-bold text-arc-gold-1 font-display">ARC</span>
            <p className="mt-2 text-sm text-arc-text-2">Marketplace and verification. Where collectors discover, verify, and acquire authenticated art.</p>
          </div>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 text-center">
            <span className="text-lg font-bold text-[#f77f00] font-display">EAGLE</span>
            <p className="mt-2 text-sm text-arc-text-2">Production and fulfillment. Museum-quality prints, merchandise, and direct-to-consumer shipping.</p>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="mt-16 text-center">
        <ChromaButton href="/book" size="lg">
          Book a Capture Session
        </ChromaButton>
      </div>
    </div>
  );
}
