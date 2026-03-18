import Link from 'next/link';

const BENEFITS = [
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
    title: 'Instant Verification',
    description: 'Verify any piece in seconds. Enter the token ID, certificate number, or scan the QR code to see the full provenance chain and authenticity status.',
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
      </svg>
    ),
    title: 'Provenance History',
    description: 'See the complete chain of custody — from the artist\'s studio to your wall. Every transfer, exhibition, and authentication event is immutably recorded.',
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    title: 'Resale Confidence',
    description: 'When you sell, the ARC provenance passport transfers with the work. Buyers see verified history, which translates directly to market value.',
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
    title: 'Scarcity Proof',
    description: 'Know exactly how many editions exist, which number you own, and whether the edition is truly limited. No guessing, no forgeries.',
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
      </svg>
    ),
    title: 'Tamper-Proof Records',
    description: 'SHA-256 hashing, cryptographic signatures, and optional on-chain anchoring ensure no one can alter the provenance record after the fact.',
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
      </svg>
    ),
    title: 'Digital + Physical',
    description: 'ARC covers both the physical artwork and any digital derivatives — prints, NFTs, digital exhibitions. One trust layer for everything.',
  },
];

export default function ForCollectorsPage() {
  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-arc-gold-dim/20 blur-[140px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pt-24 pb-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">For Collectors</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold font-display tracking-tight text-arc-text-1 leading-[1.1]">
              Verify before you buy
            </h1>
            <p className="mt-6 text-lg text-arc-text-2 leading-relaxed">
              Stop relying on paper certificates and gallery word-of-mouth. ARC gives you
              cryptographic proof of authenticity, complete provenance history, and verified
              scarcity — before you commit a single dollar.
            </p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link
                href="/verify"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
              >
                Verify an Asset Now
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits Grid */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-12">
            Why collectors trust ARC
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((benefit) => (
              <div key={benefit.title} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all hover:border-arc-gold-border">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 mb-4">
                  {benefit.icon}
                </div>
                <h3 className="text-base font-semibold font-display text-arc-text-1 mb-2">{benefit.title}</h3>
                <p className="text-sm text-arc-text-2 leading-relaxed">{benefit.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Verification Journey */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">
            The collector trust loop
          </h2>
          <p className="text-base text-arc-text-2 mb-12 max-w-2xl">
            From discovery to ownership — every step builds confidence.
          </p>
          <div className="grid gap-4 sm:grid-cols-5">
            {['Discover', 'Verify', 'Purchase', 'Own', 'Resell'].map((step, i) => (
              <div key={step} className="text-center">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-arc-gold-border bg-arc-gold-dim text-arc-gold-1 font-semibold text-sm mb-3">
                  {i + 1}
                </div>
                <p className="text-sm font-semibold text-arc-text-1">{step}</p>
                {i < 4 && (
                  <div className="hidden sm:block mt-3">
                    <svg className="w-6 h-6 mx-auto text-arc-border-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 text-center">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">Ready to verify?</h2>
          <p className="text-base text-arc-text-2 mb-8">Enter any token ID or certificate number to see the full story.</p>
          <Link
            href="/verify"
            className="inline-flex items-center gap-2 px-8 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
          >
            Verify Now
          </Link>
        </div>
      </section>
    </div>
  );
}
