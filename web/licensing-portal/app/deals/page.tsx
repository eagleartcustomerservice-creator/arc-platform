/**
 * Licensing Hub — Overview
 *
 * Hero landing for the Rights & Licensing Hub.
 */

'use client';

import Link from 'next/link';

const FEATURES = [
  { icon: '📦', title: 'Catalog', desc: 'Browse verified master assets with full provenance records and rights availability.' },
  { icon: '📁', title: 'Contracts', desc: 'Generate, review, and e-sign licensing contracts with blockchain-anchored proof.' },
  { icon: '🤝', title: 'Deal Pipeline', desc: 'Track deals from lead to signed license through a visual Kanban workflow.' },
  { icon: '📈', title: 'Usage Reports', desc: 'Monitor license utilization, territory distribution, and revenue analytics.' },
];

const WORKFLOW_STEPS = [
  { num: '01', title: 'Browse Catalog', desc: 'Discover verified fine art with complete provenance and authentication records.' },
  { num: '02', title: 'Build Package', desc: 'Select assets, define rights scope, territory, and duration for your license.' },
  { num: '03', title: 'Negotiate Terms', desc: 'Collaborate on pricing, fee models, and contract terms with rights holders.' },
  { num: '04', title: 'Sign & Verify', desc: 'E-sign contracts and receive blockchain-anchored proof of licensing rights.' },
];

export default function OverviewPage() {
  return (
    <div className="min-h-full">
      {/* Hero */}
      <section className="px-10 pt-12 pb-16 border-b border-arc-border-1">
        <div className="max-w-3xl">
          <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-4">
            Rights &amp; Licensing Hub
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-arc-text-1 font-display leading-tight mb-6">
            Transact rights{' '}
            <span className="bg-gradient-to-r from-arc-gold-1 to-arc-purple-1 bg-clip-text text-transparent">safely at scale</span>
          </h1>
          <p className="text-base text-arc-text-2 leading-relaxed mb-8 max-w-2xl">
            The ARC Rights &amp; Licensing Hub is your enterprise control plane for art
            licensing. Browse the catalog, build rights packages, negotiate deals, sign
            contracts, and stay compliant &mdash; all backed by cryptographic proof.
          </p>
          <div className="flex items-center gap-4">
            <Link
              href="/deals/request"
              className="px-6 py-3 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors"
            >
              Request Access
            </Link>
            <Link
              href="/deals/catalog"
              className="px-6 py-3 text-sm font-semibold bg-arc-bg-2 text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-purple-border transition-colors"
            >
              Browse Catalog
            </Link>
          </div>
        </div>
      </section>

      {/* Everything you need */}
      <section className="px-10 py-16 border-b border-arc-border-1">
        <h2 className="text-2xl font-bold text-arc-text-1 font-display mb-8">
          Everything you need to license
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5 hover:border-arc-purple-border transition-colors"
            >
              <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-purple-1/10 border border-arc-purple-border/30 flex items-center justify-center text-lg mb-4">
                {f.icon}
              </div>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{f.title}</h3>
              <p className="text-xs text-arc-text-2 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="px-10 py-16 border-b border-arc-border-1">
        <h2 className="text-2xl font-bold text-arc-text-1 font-display mb-8">
          How licensing works
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {WORKFLOW_STEPS.map((step) => (
            <div key={step.num} className="relative">
              <div className="w-8 h-8 rounded-full bg-arc-purple-1/10 border border-arc-purple-border flex items-center justify-center mb-3">
                <span className="text-xs font-bold text-arc-purple-1">{step.num}</span>
              </div>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{step.title}</h3>
              <p className="text-xs text-arc-text-2 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick stats */}
      <section className="px-10 py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">License Types</div>
            <div className="text-2xl font-bold text-arc-text-1">5</div>
            <div className="text-xs text-arc-text-2 mt-1">Print, Display, Commercial, Editorial, Digital</div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Fee Models</div>
            <div className="text-2xl font-bold text-arc-text-1">4</div>
            <div className="text-xs text-arc-text-2 mt-1">Flat, Subscription, Revenue Share, Per Location</div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Deal Stages</div>
            <div className="text-2xl font-bold text-arc-text-1">9</div>
            <div className="text-xs text-arc-text-2 mt-1">Lead through Closed with full audit trail</div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Verification</div>
            <div className="text-2xl font-bold text-arc-gold-1">On-Chain</div>
            <div className="text-xs text-arc-text-2 mt-1">Every license anchored with cryptographic proof</div>
          </div>
        </div>
      </section>
    </div>
  );
}
