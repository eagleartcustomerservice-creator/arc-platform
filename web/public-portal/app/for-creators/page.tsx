import Link from 'next/link';

const BENEFITS = [
  { title: 'Rights Control', description: 'Define exactly how your work can be used — print, digital, exhibit, merch. Set territories, terms, and caps with granular precision.' },
  { title: 'Royalty Tracking', description: 'Earn from every licensed use. ARC tracks impressions, prints sold, and exhibition days — then splits revenue automatically.' },
  { title: 'Reproduction Pipeline', description: 'Museum-quality prints produced with full chain-of-custody from your master file. Color-calibrated, edition-tracked, tamper-proof.' },
  { title: 'Usage Analytics', description: 'See where your work is being used, by whom, and how much revenue it generates. Real data, not gallery guesses.' },
  { title: 'Provenance Passport', description: 'Every work gets a cryptographic passport that travels with it forever. Your legacy, immutably recorded.' },
  { title: 'Edition Management', description: 'Control edition sizes, manage open vs. closed editions, and let collectors verify scarcity with a single lookup.' },
];

export default function ForCreatorsPage() {
  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-1/4 w-[500px] h-[500px] rounded-full bg-[#b17ce3]/10 blur-[120px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pt-24 pb-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#b17ce3] mb-4">For Creators & Artists</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold font-display tracking-tight text-arc-text-1 leading-[1.1]">
              Control your rights.{' '}
              <span className="text-[#b17ce3]">Earn from every use.</span>
            </h1>
            <p className="mt-6 text-lg text-arc-text-2 leading-relaxed">
              Your art is your business. ARC gives you the tools to define exactly how your work
              can be reproduced, exhibited, and commercialized — while you earn from every
              licensed use, automatically.
            </p>
            <div className="mt-10 flex flex-wrap gap-4">
              <a
                href={process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3300'}
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
              >
                Start Earning
              </a>
              <Link
                href="/how-it-works"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-all"
              >
                How It Works
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-12">
            What ARC does for creators
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all hover:border-[#b17ce3]/30">
                <h3 className="text-base font-semibold font-display text-arc-text-1 mb-2">{b.title}</h3>
                <p className="text-sm text-arc-text-2 leading-relaxed">{b.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Revenue Flow */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">How you earn</h2>
          <p className="text-base text-arc-text-2 mb-12 max-w-2xl">
            Every licensed use of your work generates revenue that flows back to you automatically.
          </p>
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              { step: 'Upload', desc: 'Submit your master file to ARC' },
              { step: 'Certify', desc: 'We create a cryptographic passport' },
              { step: 'License', desc: 'Institutions license your work' },
              { step: 'Earn', desc: 'Revenue flows to your account' },
            ].map((item, i) => (
              <div key={item.step} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
                <span className="text-xs font-mono text-[#b17ce3] tracking-wider">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="text-lg font-semibold text-arc-text-1 font-display mt-2 mb-1">{item.step}</h3>
                <p className="text-xs text-arc-text-3">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 text-center">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">Ready to take control?</h2>
          <p className="text-base text-arc-text-2 mb-8">Join ARC and start managing your rights and royalties today.</p>
          <a
            href={process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3300'}
            className="inline-flex items-center gap-2 px-8 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
          >
            Get Started
          </a>
        </div>
      </section>
    </div>
  );
}
