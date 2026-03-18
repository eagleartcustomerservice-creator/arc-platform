import Link from 'next/link';

const HUB_SECTIONS = [
  {
    title: 'Catalog',
    description: 'Browse licensable assets. Filter by artist, rights availability, territory, and media type.',
    href: '/licensing/catalog',
    icon: '📚',
  },
  {
    title: 'Request Access',
    description: 'Submit a licensing inquiry. Our team responds within 48 hours with catalog access.',
    href: '/licensing/request',
    icon: '📋',
  },
  {
    title: 'Deal Room',
    description: 'Manage active deals. Messages, revisions, approvals — all in one place.',
    href: '/licensing/deals',
    icon: '🤝',
  },
  {
    title: 'Contracts',
    description: 'Version-controlled contracts with immutable hashes. Sign, countersign, and track.',
    href: '/licensing/contracts',
    icon: '📄',
  },
  {
    title: 'Invoices',
    description: 'Track payments, view line items, and manage billing across all your licenses.',
    href: '/licensing/invoices',
    icon: '💰',
  },
  {
    title: 'Usage Reports',
    description: 'Submit periodic usage evidence. Auto-reminders keep you audit-ready.',
    href: '/licensing/usage-reports',
    icon: '📊',
  },
  {
    title: 'Compliance',
    description: 'Monitor expirations, missing reports, cap breaches, and territory violations.',
    href: '/licensing/compliance',
    icon: '🛡️',
  },
  {
    title: 'Teams',
    description: "Manage your organization's team members, roles, and permissions.",
    href: '/licensing/teams',
    icon: '👥',
  },
];

export default function LicensingLandingPage() {
  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-arc-gold-dim/20 blur-[140px]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pt-24 pb-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">Rights & Licensing Hub</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold font-display tracking-tight text-arc-text-1 leading-[1.1]">
              Transact rights{' '}
              <span className="text-arc-gold-1">safely at scale</span>
            </h1>
            <p className="mt-6 text-lg text-arc-text-2 leading-relaxed">
              The ARC Rights & Licensing Hub is your enterprise control plane for art licensing.
              Browse the catalog, build rights packages, negotiate deals, sign contracts,
              and stay compliant — all backed by cryptographic proof.
            </p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link
                href="/licensing/request"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-[var(--arc-shadow-gold-glow)]"
              >
                Request Access
              </Link>
              <Link
                href="/licensing/catalog"
                className="inline-flex items-center gap-2 px-6 py-3 text-base font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-all"
              >
                Browse Catalog
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Hub Grid */}
      <section className="border-t border-arc-border-1 bg-arc-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-12">
            Everything you need to license
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {HUB_SECTIONS.map((section) => (
              <Link
                key={section.title}
                href={section.href}
                className="group rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)]"
              >
                <span className="text-2xl mb-4 block">{section.icon}</span>
                <h3 className="text-base font-semibold font-display text-arc-text-1 mb-2 group-hover:text-arc-gold-1 transition-colors">
                  {section.title}
                </h3>
                <p className="text-sm text-arc-text-2 leading-relaxed">
                  {section.description}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Trust section */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-2 items-center">
            <div>
              <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-4">
                Not vibes. <span className="text-arc-gold-1">Enforceable proof.</span>
              </h2>
              <p className="text-base text-arc-text-2 leading-relaxed mb-6">
                Every license, contract, and usage report is hashed and optionally anchored on-chain.
                This isn't a spreadsheet with a signature — it's cryptographic evidence that your
                rights are real and your compliance is provable.
              </p>
              <ul className="space-y-3">
                {[
                  'SHA-256 license hashes computed from canonical JSON',
                  'Contract document hashes with version chains',
                  'Usage report evidence hashes for audit-ready reporting',
                  'Optional on-chain anchoring for third-party verification',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-arc-text-2">
                    <svg className="w-4 h-4 text-arc-gold-1 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Proof Artifact Example</h3>
              <pre className="text-xs font-mono text-arc-text-2 leading-relaxed overflow-x-auto">
{`{
  "artifact_type": "license_hash",
  "entity_type": "license",
  "entity_id": "lic_a7f3b29c4e1d",
  "hash_value": "e3b0c44298fc1c14...",
  "algorithm": "sha256",
  "anchored": true,
  "anchor_chain": "polygon",
  "anchor_tx": "0x8f2a3b4c5d6e...",
  "created_at": "2026-02-23T10:30:00Z"
}`}
              </pre>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
