/**
 * Hero — Landing page hero section
 *
 * Full-width gradient background with headline, subline, and dual CTAs.
 */

import { ChromaButton } from './ChromaButton';

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      {/* Background gradient */}
      <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-1 via-arc-bg-1 to-[#00b4d8]/5" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(0,180,216,0.08),transparent_60%)]" />

      {/* Grid pattern overlay */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />

      {/* Logo — upper-right corner, large decorative placement */}
      <div className="hidden lg:block absolute -top-4 right-4 xl:right-8 pointer-events-none">
        <img
          src="/chroma-logo.png"
          alt="Chroma Capture Labs"
          className="h-[450px] w-auto object-contain opacity-90 drop-shadow-[0_0_60px_rgba(0,180,216,0.2)]"
        />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 py-24 sm:px-6 sm:py-32 lg:px-8 lg:py-40">
        <div className="max-w-3xl">
          {/* Badge */}
          <div className="mb-6 inline-flex items-center gap-2 rounded-[var(--arc-radius-pill)] border border-[#00b4d8]/20 bg-[#00b4d8]/5 px-3 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00b4d8] animate-pulse" />
            <span className="text-xs font-medium text-[#00b4d8]">Now Booking Sessions</span>
          </div>

          {/* Headline */}
          <h1 className="text-4xl font-bold tracking-tight text-arc-text-1 sm:text-5xl lg:text-6xl font-display">
            Museum-Grade{' '}
            <span className="bg-gradient-to-r from-[#00b4d8] to-[#0096b7] bg-clip-text text-transparent">
              Digital Capture
            </span>{' '}
            for Fine Art
          </h1>

          {/* Subline */}
          <p className="mt-6 text-lg leading-relaxed text-arc-text-2 sm:text-xl">
            Professional digitization with sub-pixel accuracy. Every brushstroke preserved,
            blockchain-verified, and ready for reproduction at any scale. Choose the ownership
            model that works for you.
          </p>

          {/* CTAs */}
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <ChromaButton href="/book" size="lg">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Book a Session
            </ChromaButton>
            <ChromaButton href="/pricing" variant="secondary" size="lg">
              View Pricing
            </ChromaButton>
          </div>

          {/* Trust signals */}
          <div className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-arc-text-3">
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4 text-arc-success" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
              Insured &amp; Bonded
            </span>
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4 text-arc-success" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
              Blockchain Certified
            </span>
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4 text-arc-success" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
              Sub-Pixel Accuracy
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
