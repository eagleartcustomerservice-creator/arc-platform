'use client';

import { useState } from 'react';
import Link from 'next/link';

/* ────────────────────────────────────────────────────────────
   Plan data
   ──────────────────────────────────────────────────────────── */

interface Plan {
  name: string;
  monthlyPrice: number | null; // null = custom
  annualPrice: number | null;
  quota: string;
  rateLimit: string;
  keys: string;
  support: string;
  features: string[];
  cta: string;
  ctaHref: string;
  highlighted?: boolean;
}

const PLANS: Plan[] = [
  {
    name: 'Free',
    monthlyPrice: 0,
    annualPrice: 0,
    quota: '1,000 req/mo',
    rateLimit: '1 req/s',
    keys: '1',
    support: 'Community',
    features: [
      '1,000 requests per month',
      '1 req/s rate limit',
      '1 API key',
      'Community support',
      'Core API access',
      'Standard webhook delivery',
    ],
    cta: 'Get Started Free',
    ctaHref: '/login',
  },
  {
    name: 'Starter',
    monthlyPrice: 29,
    annualPrice: 290,
    quota: '10,000 req/mo',
    rateLimit: '5 req/s',
    keys: '5',
    support: 'Email',
    features: [
      '10,000 requests per month',
      '5 req/s rate limit',
      '5 API keys',
      'Email support',
      'Full API access',
      'Webhook retry & logs',
      'Usage analytics',
    ],
    cta: 'Start Building',
    ctaHref: '/login',
  },
  {
    name: 'Professional',
    monthlyPrice: 99,
    annualPrice: 990,
    quota: '100,000 req/mo',
    rateLimit: '20 req/s',
    keys: 'Unlimited',
    support: 'Priority',
    highlighted: true,
    features: [
      '100,000 requests per month',
      '20 req/s rate limit',
      'Unlimited API keys',
      'Priority support',
      'Full API access',
      'Advanced webhook controls',
      'Usage analytics & alerts',
      'SDK premium features',
    ],
    cta: 'Go Professional',
    ctaHref: '/login',
  },
  {
    name: 'Enterprise',
    monthlyPrice: null,
    annualPrice: null,
    quota: 'Unlimited',
    rateLimit: '100 req/s',
    keys: 'Unlimited',
    support: 'Dedicated',
    features: [
      'Unlimited requests',
      '100 req/s rate limit',
      'Unlimited API keys',
      'Dedicated account manager',
      'Full API access',
      'Custom webhook SLAs',
      'Advanced analytics & reporting',
      'SSO & SAML integration',
      'Custom SLA agreement',
    ],
    cta: 'Contact Sales',
    ctaHref: 'mailto:sales@arc.io',
  },
];

/* ────────────────────────────────────────────────────────────
   Component
   ──────────────────────────────────────────────────────────── */

function CheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-arc-success"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export default function PricingPage() {
  const [annual, setAnnual] = useState(false);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Header */}
      <div className="text-center">
        <h1 className="text-4xl font-bold tracking-tight text-arc-text-1 lg:text-5xl">
          Simple, transparent pricing
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-arc-text-2">
          Start free, scale as you grow. No hidden fees, no surprises.
        </p>
      </div>

      {/* Billing toggle */}
      <div className="mt-10 flex items-center justify-center gap-3">
        <span
          className={`text-sm font-medium ${!annual ? 'text-arc-text-1' : 'text-arc-text-3'}`}
        >
          Monthly
        </span>
        <button
          onClick={() => setAnnual(!annual)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            annual ? 'bg-arc-gold-1' : 'bg-arc-border-2'
          }`}
          role="switch"
          aria-checked={annual}
          aria-label="Toggle annual billing"
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
              annual ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
        <span
          className={`text-sm font-medium ${annual ? 'text-arc-text-1' : 'text-arc-text-3'}`}
        >
          Annual
          <span className="ml-1.5 rounded-full bg-arc-success-dim px-2 py-0.5 text-xs font-semibold text-arc-success">
            Save ~17%
          </span>
        </span>
      </div>

      {/* Plan cards */}
      <div className="mt-12 grid gap-6 lg:grid-cols-4">
        {PLANS.map((plan) => {
          const price = annual ? plan.annualPrice : plan.monthlyPrice;
          const period = annual ? '/yr' : '/mo';

          return (
            <div
              key={plan.name}
              className={`relative flex flex-col rounded-[var(--arc-radius-card)] border p-6 transition-shadow hover:shadow-[var(--arc-shadow-card-hover)] ${
                plan.highlighted
                  ? 'border-arc-gold-1 bg-arc-bg-2 shadow-[var(--arc-shadow-gold-glow)]'
                  : 'border-arc-border-1 bg-arc-bg-2'
              }`}
            >
              {/* Most Popular badge */}
              {plan.highlighted && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-arc-gold-1 px-3 py-0.5 text-xs font-semibold text-arc-black">
                  Most Popular
                </span>
              )}

              <h3 className="text-lg font-semibold text-arc-text-1">{plan.name}</h3>

              {/* Price */}
              <div className="mt-4">
                {price !== null ? (
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-bold text-arc-text-1">
                      ${price.toLocaleString()}
                    </span>
                    {price > 0 && (
                      <span className="text-sm text-arc-text-3">{period}</span>
                    )}
                  </div>
                ) : (
                  <p className="text-2xl font-bold text-arc-text-1">Custom</p>
                )}
              </div>

              {/* Features */}
              <ul className="mt-6 flex-1 space-y-3">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-sm text-arc-text-2">
                    <CheckIcon />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              {/* CTA */}
              <Link
                href={plan.ctaHref}
                className={`mt-8 block rounded-[var(--arc-radius-button)] px-4 py-2.5 text-center text-sm font-semibold transition-colors ${
                  plan.highlighted
                    ? 'bg-arc-gold-1 text-arc-black hover:bg-arc-gold-2'
                    : 'border border-arc-border-1 text-arc-text-1 hover:border-arc-gold-border hover:text-arc-gold-1'
                }`}
              >
                {plan.cta}
              </Link>
            </div>
          );
        })}
      </div>

      {/* Feature comparison table (condensed) */}
      <div className="mt-20">
        <h2 className="text-center text-2xl font-bold text-arc-text-1">Compare Plans</h2>
        <div className="mt-8 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1">
                <th className="py-3 pr-4 text-left font-medium text-arc-text-3">Feature</th>
                {PLANS.map((p) => (
                  <th
                    key={p.name}
                    className={`px-4 py-3 text-center font-semibold ${
                      p.highlighted ? 'text-arc-gold-1' : 'text-arc-text-1'
                    }`}
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-arc-text-2">
              {[
                { label: 'Monthly Quota', values: PLANS.map((p) => p.quota) },
                { label: 'Rate Limit', values: PLANS.map((p) => p.rateLimit) },
                { label: 'API Keys', values: PLANS.map((p) => p.keys) },
                { label: 'Support', values: PLANS.map((p) => p.support) },
              ].map((row) => (
                <tr key={row.label} className="border-b border-arc-border-1/50">
                  <td className="py-3 pr-4 font-medium text-arc-text-2">{row.label}</td>
                  {row.values.map((val, i) => (
                    <td key={i} className="px-4 py-3 text-center">
                      {val}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
