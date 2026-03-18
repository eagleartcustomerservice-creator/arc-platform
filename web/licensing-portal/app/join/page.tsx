'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { AuthTerminal } from '../../components/AuthTerminal';
import { LicensingInquiryForm } from '../../components/LicensingInquiryForm';

const TRUST_SIGNALS = [
  'Museum-grade provenance verification on every asset',
  'Blockchain-anchored licensing for immutable proof',
  'Transparent deal management with real-time tracking',
];

const NEXT_STEPS = [
  { num: '1', title: 'Create Your Account', desc: 'Sign up with your email and set a secure password.' },
  { num: '2', title: 'Submit a Licensing Inquiry', desc: 'Tell us about your project, scope, and desired artworks.' },
  { num: '3', title: 'Start Licensing', desc: 'Negotiate terms, sign digitally, and receive verifiable rights.' },
];

export default function JoinPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/deals');
    }
  }, [isLoading, isAuthenticated, router]);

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
      {/* ── Hero: persuasive copy + AuthTerminal ── */}
      <section className="relative overflow-hidden border-b border-arc-border-1">
        <div className="pointer-events-none absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full bg-arc-gold-dim/30 blur-[160px]" />
        <div className="pointer-events-none absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-arc-purple-dim/20 blur-[160px]" />

        <div className="relative max-w-7xl mx-auto px-6 py-16 lg:px-8 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            {/* Left — copy + trust signals */}
            <div>
              <div className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 mb-6">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-arc-purple-1">Get Started</span>
              </div>

              <h1 className="text-3xl md:text-4xl font-bold text-arc-text-1 font-display mb-4 leading-tight">
                Join the ARC Licensing Platform
              </h1>
              <p className="text-base text-arc-text-2 mb-8">
                Create your account to access museum-grade fine art licensing with full provenance verification and transparent deal management.
              </p>

              <ul className="space-y-4">
                {TRUST_SIGNALS.map((signal) => (
                  <li key={signal} className="flex items-start gap-3">
                    <svg className="w-5 h-5 text-arc-gold-1 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                    <span className="text-sm text-arc-text-2">{signal}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right — AuthTerminal */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
              <AuthTerminal onLoginSuccess={() => router.replace('/deals')} />
            </div>
          </div>
        </div>
      </section>

      {/* ── What Happens Next ─────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-20 lg:px-8">
          <h2 className="text-2xl font-bold text-arc-text-1 text-center mb-10 font-display">What Happens Next</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {NEXT_STEPS.map((step) => (
              <div key={step.num} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 text-center">
                <div className="w-10 h-10 rounded-full bg-arc-gold-1/10 border border-arc-gold-border flex items-center justify-center mx-auto mb-4">
                  <span className="text-sm font-bold text-arc-gold-1">{step.num}</span>
                </div>
                <h3 className="text-sm font-semibold text-arc-text-1 mb-2">{step.title}</h3>
                <p className="text-xs text-arc-text-2">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Inquiry Form ──────────────────────────── */}
      <section>
        <div className="max-w-3xl mx-auto px-6 py-20 lg:px-8">
          <h2 className="text-2xl font-bold text-arc-text-1 text-center mb-4 font-display">Prefer to Inquire First?</h2>
          <p className="text-sm text-arc-text-2 text-center mb-10 max-w-xl mx-auto">
            Not ready to create an account? Submit a licensing inquiry and our team will get in touch.
          </p>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
            <LicensingInquiryForm />
          </div>
          <p className="text-xs text-arc-text-3 text-center mt-6">
            Already have an account?{' '}
            <Link href="/join" className="text-arc-gold-1 hover:text-arc-gold-2 transition-colors">Sign in above</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
