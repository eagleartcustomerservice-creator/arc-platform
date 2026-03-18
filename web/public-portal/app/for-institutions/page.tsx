import Link from 'next/link';

const CAPABILITIES = [
  { title: 'Enterprise Licensing', description: 'Rights packages scoped by territory, channel, term, and exclusivity. Volume deals, subscription models, and revenue sharing.' },
  { title: 'Compliance Dashboard', description: 'Real-time view of expirations, missing usage reports, cap breaches, and territory violations. No surprises at audit time.' },
  { title: 'Approval Workflows', description: 'Multi-step approval chains based on deal value, rights type, or territory scope. Configure for your governance requirements.' },
  { title: 'Contract Management', description: 'Version-controlled contracts with immutable hash chains. Every revision, signature, and countersignature is recorded.' },
  { title: 'Usage Reporting', description: 'Structured reporting periods with evidence uploads. Auto-reminders for missing reports. Audit-ready at all times.' },
  { title: 'Team Management', description: 'Role-based access for legal approvers, buyers, requesters, and auditors. Invite external stakeholders securely.' },
  { title: 'Audit Trails', description: 'Every action — deal creation, stage change, contract signature, compliance event — is logged with actor, timestamp, and cryptographic proof.' },
  { title: 'Catalog Access', description: 'Gated browsing of licensable assets. Filter by artist, rights availability, territory, and media type.' },
  { title: 'On-Chain Anchoring', description: 'Optional blockchain anchoring of key artifacts — license hashes, contract hashes, usage report hashes. Immutable third-party proof.' },
];

const ORG_TYPES = [
  { type: 'Museums & Galleries', desc: 'Exhibition licensing, archival reproduction, educational materials' },
  { type: 'Universities', desc: 'Academic publications, campus displays, research archives' },
  { type: 'Publishers', desc: 'Book covers, editorial illustrations, magazine features' },
  { type: 'Brands & Agencies', desc: 'Commercial campaigns, retail merchandise, digital advertising' },
  { type: 'Production Studios', desc: 'Film & TV set design, broadcast graphics, streaming content' },
  { type: 'Corporate Art Programs', desc: 'Office displays, employee engagement, corporate collections' },
];

export default function ForInstitutionsPage() {
  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 right-1/4 w-[500px] h-[500px] rounded-full bg-arc-info/10 blur-[120px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pt-24 pb-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-arc-info mb-4">For Institutions & Enterprise</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold font-display tracking-tight text-arc-text-1 leading-[1.1]">
              License art at scale.{' '}
              <span className="text-arc-info">Stay compliant.</span>
            </h1>
            <p className="mt-6 text-lg text-arc-text-2 leading-relaxed">
              ARC provides enterprise-grade rights management, compliance dashboards, and
              audit-ready governance — so your institution can license art confidently at
              any scale.
            </p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link
                href="/licensing/request"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
              >
                Request Licensing Access
              </Link>
              <Link
                href="/licensing"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-all"
              >
                See Capabilities
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Enterprise Licensing Journey */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">The enterprise licensing loop</h2>
          <p className="text-base text-arc-text-2 mb-12 max-w-2xl">
            From inquiry to signed contract to ongoing compliance — measured end to end.
          </p>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {['Request', 'Catalog', 'Package', 'Contract', 'Approve', 'Report'].map((step, i) => (
              <div key={step} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4 text-center">
                <span className="text-xs font-mono text-arc-info tracking-wider">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="text-sm font-semibold text-arc-text-1 font-display mt-1">{step}</h3>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-arc-text-3 text-center">
            Enterprise success metric: deal cycle time (request → signed → paid)
          </p>
        </div>
      </section>

      {/* Capabilities */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-12">Enterprise capabilities</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => (
              <div key={cap.title} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all hover:border-arc-info/30">
                <h3 className="text-base font-semibold font-display text-arc-text-1 mb-2">{cap.title}</h3>
                <p className="text-sm text-arc-text-2 leading-relaxed">{cap.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Organization Types */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-12">Who uses ARC licensing</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ORG_TYPES.map((org) => (
              <div key={org.type} className="flex items-start gap-3 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5">
                <div className="flex h-8 w-8 items-center justify-center rounded-[var(--arc-radius-small)] bg-arc-info-dim text-arc-info shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-arc-text-1">{org.type}</h3>
                  <p className="text-xs text-arc-text-3 mt-1">{org.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 text-center">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">Ready to license at enterprise scale?</h2>
          <p className="text-base text-arc-text-2 mb-8">Submit a request and our team will set up your organization within 48 hours.</p>
          <Link
            href="/licensing/request"
            className="inline-flex items-center gap-2 px-8 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
          >
            Request Access
          </Link>
        </div>
      </section>
    </div>
  );
}
