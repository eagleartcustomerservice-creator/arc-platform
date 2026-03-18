export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Hero */}
      <div className="text-center mb-16">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">About</p>
        <h1 className="text-4xl font-bold font-display text-arc-text-1 tracking-tight">
          The Trust Layer for Art
        </h1>
        <p className="mt-4 text-lg text-arc-text-2 max-w-2xl mx-auto">
          ARC is the infrastructure that makes authenticity, provenance, and rights
          verifiable — not just claimable.
        </p>
      </div>

      {/* Mission */}
      <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-8 mb-12">
        <h2 className="text-xl font-bold font-display text-arc-text-1 mb-4">Mission</h2>
        <p className="text-base text-arc-text-2 leading-relaxed">
          The art market runs on trust, but trust has no protocol. Provenance lives in PDFs.
          Certificates live in filing cabinets. Rights exist as emails between lawyers.
          ARC replaces all of that with cryptographic certainty. Every asset gets a hash.
          Every transaction gets proof. Every claim becomes verifiable.
        </p>
      </div>

      {/* What ARC is NOT */}
      <div className="grid sm:grid-cols-2 gap-6 mb-12">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
          <h3 className="text-sm font-bold text-arc-text-1 mb-3 flex items-center gap-2">
            <span className="text-arc-danger">✕</span> ARC is not
          </h3>
          <ul className="space-y-2 text-xs text-arc-text-2">
            <li>A marketplace (we don't sell art)</li>
            <li>A blockchain project (we use chains, we don't worship them)</li>
            <li>An NFT platform (tokens are one tool, not the product)</li>
            <li>An opinion engine (we don't appraise, we verify)</li>
            <li>A gallery or curator (we don't judge taste)</li>
          </ul>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
          <h3 className="text-sm font-bold text-arc-text-1 mb-3 flex items-center gap-2">
            <span className="text-[#2D8A5E]">✓</span> ARC is
          </h3>
          <ul className="space-y-2 text-xs text-arc-text-2">
            <li>A verification infrastructure for art & collectibles</li>
            <li>A rights management control plane</li>
            <li>A cryptographic proof layer for every transaction</li>
            <li>An enterprise licensing platform</li>
            <li>The source of truth for who made it, who owns it, who can use it</li>
          </ul>
        </div>
      </div>

      {/* Principles */}
      <div className="mb-12">
        <h2 className="text-xl font-bold font-display text-arc-text-1 mb-6">Principles</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            {
              title: 'Proof Over Promise',
              desc: 'Every claim in ARC is backed by a verifiable artifact. No exceptions.',
              icon: '🔐',
            },
            {
              title: 'Creator Sovereignty',
              desc: 'Artists control their rights. Institutions license them. ARC enforces the boundary.',
              icon: '🎨',
            },
            {
              title: 'Enterprise Grade',
              desc: 'Built for institutions that need SLA-backed, audit-ready infrastructure.',
              icon: '🏛',
            },
            {
              title: 'Open Verification',
              desc: 'Anyone can verify. No account needed. No paywall. Trust is public.',
              icon: '🌍',
            },
            {
              title: 'Chain Agnostic',
              desc: 'We anchor to blockchains for immutability, not ideology. The proof matters, not the chain.',
              icon: '⛓',
            },
            {
              title: 'Privacy First',
              desc: 'Sensitive data is hashed, not stored. You verify the proof, not the private details.',
              icon: '🛡',
            },
          ].map((p) => (
            <div key={p.title} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5">
              <div className="text-2xl mb-3">{p.icon}</div>
              <h3 className="text-sm font-bold text-arc-text-1 mb-1">{p.title}</h3>
              <p className="text-xs text-arc-text-2 leading-relaxed">{p.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Numbers */}
      <div className="rounded-[var(--arc-radius-panel)] border border-arc-gold-border bg-arc-bg-2 p-8 mb-12">
        <h2 className="text-xl font-bold font-display text-arc-text-1 mb-6 text-center">ARC in Numbers</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
          {[
            { value: '12,400+', label: 'Verified Assets' },
            { value: '340+', label: 'Organizations' },
            { value: '1.2M+', label: 'Verifications' },
            { value: '47', label: 'Countries' },
          ].map((s) => (
            <div key={s.label}>
              <p className="text-2xl font-bold text-arc-gold-1 font-mono">{s.value}</p>
              <p className="text-xs text-arc-text-3 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="text-center">
        <h2 className="text-xl font-bold font-display text-arc-text-1 mb-3">Start verifying. Start licensing.</h2>
        <p className="text-sm text-arc-text-2 mb-6">
          Whether you're a collector, creator, or institution — ARC is the trust layer you've been missing.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <a href="/verify" className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]">
            Verify an Asset
          </a>
          <a href="/licensing/request" className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">
            Request Licensing Access
          </a>
          <a href="/how-it-works" className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">
            How It Works
          </a>
        </div>
      </div>
    </div>
  );
}
