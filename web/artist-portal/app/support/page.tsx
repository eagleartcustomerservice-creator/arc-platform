'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const FAQ_ITEMS = [
  {
    question: 'How do I submit an artwork for authentication?',
    answer: 'Open Artwork Hub and use Upload New. Add metadata (title, medium, dimensions) and submit for review.',
  },
  {
    question: 'How long does authentication take?',
    answer: 'Typical turnaround is 5-10 business days from scan to certified token, including review and certificate generation.',
  },
  {
    question: 'What edition tiers are available?',
    answer: 'ARC supports Original, Limited, Open, and Digital edition classes with provenance and certificate coverage.',
  },
  {
    question: 'How do royalties work?',
    answer: 'Royalties are paid on primary sales and configured secondary trades. Payout visibility is available in Earnings.',
  },
  {
    question: 'Can I withdraw my earnings?',
    answer: 'Yes. Use Earnings and request payout once minimum threshold and payout profile checks are met.',
  },
];

const SUPPORT_LINKS = [
  {
    title: 'Artist Handbook',
    description: 'Core workflow for creating, authenticating, and selling work on ARC.',
    href: `${API_BASE_URL}/v1/docs`,
    icon: 'M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25',
  },
  {
    title: 'Production Guidelines',
    description: 'Capture standards, file requirements, and quality gates for production.',
    href: '/production',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  },
  {
    title: 'API Documentation',
    description: 'Explore backend routes and payloads used across ARC portals.',
    href: `${API_BASE_URL}/v1/docs`,
    icon: 'M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5',
  },
  {
    title: 'Status & Health',
    description: 'Current platform health and readiness checks.',
    href: `${API_BASE_URL}/v1/health`,
    icon: 'M3.75 12h3.75l2.25-6 4.5 12 2.25-6h3.75',
  },
];

function buildMailto(params: { subject: string; body: string }): string {
  const qs = new URLSearchParams({
    subject: params.subject,
    body: params.body,
  });
  return `mailto:support@arc.local?${qs.toString()}`;
}

export default function SupportPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [subject, setSubject] = useState('Artist support request');
  const [details, setDetails] = useState('');
  const { actor } = useSessionAuth();

  const { data: health, isLoading: healthLoading, error: healthError } = useApi(
    () => api.health.check(),
    [],
  );

  const mailtoHref = useMemo(() => {
    const actorLine = actor?.email ? `\nAccount: ${actor.email}` : '';
    const body = `${details || 'Describe your request here.'}${actorLine}`;
    return buildMailto({ subject, body });
  }, [actor?.email, details, subject]);

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Support
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Guides, FAQs, and direct help channels for artists
        </p>
      </header>

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 flex items-center justify-between">
        <div>
          <p className="text-[0.6875rem] uppercase tracking-[0.06em] text-arc-text-3">Platform Status</p>
          <p className="text-sm text-arc-text-1 mt-1">
            {healthError
              ? 'Status unavailable'
              : healthLoading
                ? 'Checking...'
                : `API ${health?.status || 'unknown'} at ${health?.timestamp ? new Date(health.timestamp).toLocaleTimeString('en-US') : 'n/a'}`}
          </p>
        </div>
        <span className={`px-2 py-1 text-[0.6875rem] rounded-[var(--arc-radius-pill)] border ${
          healthLoading
            ? 'bg-arc-info-dim text-arc-info border-arc-info/30'
            : health?.ok
              ? 'bg-arc-success-dim text-arc-success border-arc-success/30'
              : 'bg-arc-warning-dim text-arc-warning border-arc-warning/30'
        }`}>
          {healthLoading ? 'Checking' : health?.ok ? 'Operational' : 'Degraded'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {SUPPORT_LINKS.map((link) => (
          link.href.startsWith('http') ? (
            <a
              key={link.title}
              href={link.href}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
              target="_blank"
              rel="noreferrer"
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <svg className="w-5 h-5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={link.icon} />
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-1">
                    {link.title}
                  </h3>
                  <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{link.description}</p>
                </div>
              </div>
            </a>
          ) : (
            <Link
              key={link.title}
              href={link.href}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <svg className="w-5 h-5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={link.icon} />
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-1">
                    {link.title}
                  </h3>
                  <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{link.description}</p>
                </div>
              </div>
            </Link>
          )
        ))}
      </div>

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-arc-border-1">
          <h2 className="text-sm font-semibold text-arc-text-1 font-display">Frequently Asked Questions</h2>
        </div>

        <div className="divide-y divide-arc-border-1">
          {FAQ_ITEMS.map((faq, i) => (
            <div key={faq.question}>
              <button
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-arc-bg-3/40 transition-colors"
              >
                <span className="text-sm font-medium text-arc-text-1 pr-4">{faq.question}</span>
                <svg
                  className={`w-4 h-4 text-arc-text-3 shrink-0 transition-transform duration-[var(--arc-transition-fast)] ${openFaq === i ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {openFaq === i && (
                <div className="px-5 pb-4">
                  <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{faq.answer}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <section className="rounded-[var(--arc-radius-card)] bg-gradient-to-r from-arc-bg-2 via-arc-bg-3 to-arc-bg-2 border border-arc-border-1 p-6">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-2">Contact Support</h3>
        <p className="text-[0.8125rem] text-arc-text-2 mb-4">
          Send a detailed request and we will route it to the right team.
        </p>
        <div className="grid grid-cols-1 gap-3 mb-3">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="px-3 py-2.5 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
          />
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            rows={4}
            placeholder="Describe the issue, expected result, and any relevant IDs."
            className="px-3 py-2.5 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
          />
        </div>
        <a
          href={mailtoHref}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
          </svg>
          Open Support Email
        </a>
      </section>
    </div>
  );
}
