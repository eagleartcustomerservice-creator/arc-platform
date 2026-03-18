'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { configureApi, request } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STEPS = [
  {
    num: '01',
    title: 'Discover',
    desc: 'Browse verified fine art with full provenance and authentication records.',
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
      </svg>
    ),
  },
  {
    num: '02',
    title: 'Request',
    desc: 'Submit a licensing inquiry specifying your needs, scope, and timeline.',
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
      </svg>
    ),
  },
  {
    num: '03',
    title: 'License',
    desc: 'Negotiate terms, sign digitally, and receive verifiable license rights.',
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
    ),
  },
  {
    num: '04',
    title: 'Verify',
    desc: 'Every license is blockchain-anchored for transparent, immutable proof.',
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
];

const AUDIENCES = [
  {
    title: 'Individual Licensees',
    desc: 'Artists, collectors, and enthusiasts seeking personal or small-scale commercial licensing.',
    features: ['Single-artwork licensing', 'Personal use permissions', 'Standard certification', 'Email support'],
    link: '/pricing',
    accent: 'from-arc-gold-1/20 to-transparent',
  },
  {
    title: 'Galleries & Publishers',
    desc: 'Professional organizations licensing artwork for exhibitions, publications, and commercial projects.',
    features: ['Multi-artwork deals', 'Territory scoping', 'Compliance dashboard', 'Priority support'],
    link: '/pricing',
    accent: 'from-arc-purple-1/20 to-transparent',
  },
  {
    title: 'Institutions',
    desc: 'Museums, universities, and cultural institutions with enterprise licensing and integration needs.',
    features: ['API access & SSO', 'Dedicated account team', 'Custom SLAs', 'Volume discounts'],
    link: '/pricing',
    accent: 'from-arc-gold-1/10 via-arc-purple-1/10 to-transparent',
  },
];

interface PlatformStats {
  verified_assets: number;
  active_licenses: number;
  organizations: number;
  territories: number;
}

export default function LicensingHomePage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/deals');
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    request('/portal/stats')
      .then((res) => setStats((res as { stats: PlatformStats }).stats || null))
      .catch(() => {});
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-arc-black flex items-center justify-center">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path fill="var(--arc-gold-1)" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-arc-black">
      {/* ── Hero ──────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-arc-border-1">
        {/* Gradient blurs */}
        <div className="pointer-events-none absolute -top-40 -left-40 w-[800px] h-[800px] rounded-full bg-arc-gold-dim/30 blur-[160px]" />
        <div className="pointer-events-none absolute -bottom-60 -right-40 w-[600px] h-[600px] rounded-full bg-arc-purple-dim/20 blur-[160px]" />

        <div className="relative max-w-7xl mx-auto px-6 py-24 lg:px-8 lg:py-32">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="text-left">
              {/* Pill badge */}
              <div className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 mb-6">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-arc-purple-1">Fine Art Licensing Platform</span>
              </div>

              <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-arc-text-1 font-display max-w-3xl mb-6 leading-tight">
                License Fine Art with{' '}
                <span className="text-arc-gold-1">Confidence</span> and Transparency
              </h1>

              <p className="text-lg text-arc-text-2 max-w-2xl mb-10">
                Museum-grade provenance verification and transparent licensing for galleries, publishers, and institutions worldwide.
              </p>

              {/* Dual CTAs */}
              <div className="flex flex-wrap items-center justify-start gap-4 mb-12">
                <Link
                  href="/join"
                  className="px-6 py-3 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2 transition-colors"
                >
                  Get Started
                </Link>
                <Link
                  href="/use-cases"
                  className="px-6 py-3 text-sm font-semibold border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
                >
                  Explore Use Cases
                </Link>
              </div>

              {/* Stats bar */}
              {stats && (
                <div className="flex flex-wrap items-center justify-start gap-6 text-sm text-arc-text-3">
                  <div>
                    <span className="text-2xl font-bold text-arc-gold-1 font-display block">{stats.verified_assets.toLocaleString()}</span>
                    <span className="text-xs">Verified Assets</span>
                  </div>
                  <div className="hidden sm:block w-px h-8 bg-arc-border-1" />
                  <div>
                    <span className="text-2xl font-bold text-arc-gold-1 font-display block">{stats.active_licenses.toLocaleString()}</span>
                    <span className="text-xs">Active Licenses</span>
                  </div>
                  <div className="hidden sm:block w-px h-8 bg-arc-border-1" />
                  <div>
                    <span className="text-2xl font-bold text-arc-gold-1 font-display block">{stats.territories}</span>
                    <span className="text-xs">Territories</span>
                  </div>
                </div>
              )}
            </div>

            <div className="self-start justify-self-center lg:justify-self-end -mt-10 lg:-mt-20 -ml-4 lg:-ml-8">
              {logoLoadFailed ? (
                <span className="text-xs font-semibold uppercase tracking-widest text-arc-text-3">ARC Licensing Logo</span>
              ) : (
                <Image
                  src="/arc-licensing-logo.png"
                  alt="ARC Licensing logo"
                  width={479}
                  height={479}
                  priority
                  onError={() => setLogoLoadFailed(true)}
                  className="h-auto w-[329px] md:w-[419px] lg:w-[479px] object-contain"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── How It Works ──────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <h2 className="text-2xl md:text-3xl font-bold text-arc-text-1 text-center mb-4 font-display">How It Works</h2>
          <p className="text-sm text-arc-text-2 text-center mb-12 max-w-xl mx-auto">Four simple steps from discovery to verified licensing.</p>

          <div className="relative grid grid-cols-1 md:grid-cols-4 gap-6">
            {/* Connector line */}
            <div className="hidden md:block absolute top-12 left-[12.5%] right-[12.5%] h-px bg-arc-border-1" />

            {STEPS.map((step) => (
              <div
                key={step.num}
                className="group relative bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 text-center hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)] transition-all"
              >
                <div className="w-12 h-12 rounded-full bg-arc-gold-1/10 border border-arc-gold-border flex items-center justify-center mx-auto mb-4 text-arc-gold-1 group-hover:bg-arc-gold-1/20 transition-colors">
                  {step.icon}
                </div>
                <div className="text-[10px] font-bold text-arc-text-3 uppercase tracking-widest mb-2">Step {step.num}</div>
                <h3 className="text-sm font-semibold text-arc-text-1 mb-2">{step.title}</h3>
                <p className="text-xs text-arc-text-2">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Audience Cards ────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <h2 className="text-2xl md:text-3xl font-bold text-arc-text-1 text-center mb-4 font-display">Built for Every Licensee</h2>
          <p className="text-sm text-arc-text-2 text-center mb-12 max-w-xl mx-auto">Whether you&apos;re an individual artist or a global institution, ARC scales to your needs.</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {AUDIENCES.map((a) => (
              <div key={a.title} className="relative overflow-hidden bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-gold-glow)] transition-all">
                <div className={`absolute inset-0 bg-gradient-to-b ${a.accent} pointer-events-none`} />
                <div className="relative">
                  <h3 className="text-lg font-bold text-arc-text-1 mb-2 font-display">{a.title}</h3>
                  <p className="text-sm text-arc-text-2 mb-4">{a.desc}</p>
                  <ul className="space-y-2 mb-6">
                    {a.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-xs text-arc-text-2">
                        <svg className="w-4 h-4 text-arc-gold-1 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        </svg>
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Link href={a.link} className="text-xs font-semibold text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
                    Learn more &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA Section ───────────────────────────── */}
      <section>
        <div className="max-w-7xl mx-auto px-6 py-24 lg:px-8">
          <div className="relative overflow-hidden rounded-[var(--arc-radius-card)] border border-arc-gold-border bg-arc-bg-2 p-12 text-center shadow-[var(--arc-shadow-gold-glow)]">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-arc-gold-dim/20 via-transparent to-arc-purple-dim/10" />
            <div className="relative">
              <h2 className="text-2xl md:text-3xl font-bold text-arc-text-1 font-display mb-4">
                Ready to license with confidence?
              </h2>
              <p className="text-sm text-arc-text-2 mb-8 max-w-lg mx-auto">
                Join the ARC licensing platform and gain access to museum-grade provenance verification, transparent deal management, and blockchain-anchored proof.
              </p>
              <div className="flex items-center justify-center gap-4">
                <Link
                  href="/join"
                  className="px-6 py-3 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2 transition-colors"
                >
                  Create Account
                </Link>
                <Link
                  href="/pricing"
                  className="px-6 py-3 text-sm font-semibold border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
                >
                  View Pricing
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
