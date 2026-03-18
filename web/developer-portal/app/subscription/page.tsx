'use client';

import { useState, useCallback } from 'react';
import { useApi } from '@arc/shared/hooks/useApi';
import { Button } from '@arc/shared/components/Button';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../hooks/useDeveloper';
import { devApi } from '../../lib/api';
import type {
  SubscriptionPlan,
  DeveloperSubscription,
  BillingInterval,
  TierCode,
} from '../../lib/types';

// ---------------------------------------------------------------------------
// Plan display metadata (matches the spec table)
// ---------------------------------------------------------------------------

interface PlanDisplay {
  code: TierCode;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  quota: string;
  rateLimit: string;
  keys: string;
  support: string;
  features: string[];
}

const PLAN_DISPLAY: PlanDisplay[] = [
  {
    code: 'free',
    name: 'Free',
    monthlyPrice: '$0',
    annualPrice: '$0',
    quota: '1,000',
    rateLimit: '1/s',
    keys: '1',
    support: 'Community',
    features: ['1,000 requests/mo', '1 API key', 'Community support', 'Test mode only'],
  },
  {
    code: 'starter',
    name: 'Starter',
    monthlyPrice: '$29',
    annualPrice: '$290',
    quota: '10,000',
    rateLimit: '5/s',
    keys: '5',
    support: 'Email',
    features: ['10,000 requests/mo', '5 API keys', 'Email support', 'Live + Test mode', 'Basic analytics'],
  },
  {
    code: 'professional',
    name: 'Professional',
    monthlyPrice: '$99',
    annualPrice: '$990',
    quota: '100,000',
    rateLimit: '20/s',
    keys: 'Unlimited',
    support: 'Priority',
    features: ['100,000 requests/mo', 'Unlimited API keys', 'Priority support', 'Advanced analytics', 'Webhook retries', 'Custom rate limits'],
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    monthlyPrice: 'Custom',
    annualPrice: 'Custom',
    quota: 'Unlimited',
    rateLimit: '100/s',
    keys: 'Unlimited',
    support: 'Dedicated',
    features: ['Unlimited requests', 'Unlimited API keys', 'Dedicated support', 'SLA guarantee', 'Custom integrations', 'On-premise option'],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-arc-success shrink-0">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Current Plan Card
// ---------------------------------------------------------------------------

function CurrentPlanCard({
  subscription,
  planName,
}: {
  subscription: DeveloperSubscription;
  planName: string;
}) {
  return (
    <Card padding="md" className="border-arc-gold-border">
      <div className="flex items-center gap-2 mb-3">
        <h3 className="text-sm font-semibold text-arc-text-1">Current Plan</h3>
        <StatusBadge status={subscription.status} size="sm" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">Plan</p>
          <p className="mt-0.5 text-sm font-semibold text-arc-gold-1">{planName}</p>
        </div>
        <div>
          <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">Billing</p>
          <p className="mt-0.5 text-sm font-medium text-arc-text-1 capitalize">
            {subscription.billing_interval}
          </p>
        </div>
        <div>
          <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">Period Start</p>
          <p className="mt-0.5 text-sm text-arc-text-2">
            {formatDate(subscription.current_period_start)}
          </p>
        </div>
        <div>
          <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">Period End</p>
          <p className="mt-0.5 text-sm text-arc-text-2">
            {formatDate(subscription.current_period_end)}
          </p>
        </div>
      </div>

      {subscription.cancel_at_period_end && (
        <div className="mt-3 rounded-[var(--arc-radius-card)] border border-arc-warning/30 bg-[rgba(236,173,62,0.08)] p-3">
          <p className="text-sm text-arc-warning">
            Your subscription will cancel at the end of the current period.
          </p>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Plan Card
// ---------------------------------------------------------------------------

function PlanCard({
  plan,
  billingInterval,
  isCurrent,
  isUpgrading,
  onSelect,
}: {
  plan: PlanDisplay;
  billingInterval: BillingInterval;
  isCurrent: boolean;
  isUpgrading: boolean;
  onSelect: (planCode: TierCode) => void;
}) {
  const price = billingInterval === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
  const perMonth = billingInterval === 'annual' && plan.code !== 'enterprise' && plan.code !== 'free';

  return (
    <Card
      padding="none"
      className={[
        'flex flex-col overflow-hidden',
        isCurrent ? 'border-arc-gold-1 ring-1 ring-arc-gold-1/30' : '',
      ].join(' ')}
    >
      {/* Header */}
      <div className="px-5 pt-5 pb-4">
        {isCurrent && (
          <span className="inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-widest rounded-[var(--arc-radius-pill)] bg-arc-gold-dim text-arc-gold-1 mb-2">
            Current Plan
          </span>
        )}
        <h3 className="text-lg font-bold text-arc-text-1">{plan.name}</h3>
        <div className="mt-2">
          <span className="text-2xl font-bold text-arc-text-1">{price}</span>
          {plan.code !== 'enterprise' && plan.code !== 'free' && (
            <span className="text-sm text-arc-text-3">
              /{billingInterval === 'monthly' ? 'mo' : 'yr'}
            </span>
          )}
          {perMonth && (
            <p className="text-xs text-arc-text-3 mt-0.5">
              ~${Math.round(parseInt(plan.annualPrice.replace(/[^0-9]/g, '')) / 12)}/mo
            </p>
          )}
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-arc-border-1" />

      {/* Stats */}
      <div className="px-5 py-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <span className="text-arc-text-3">Quota</span>
          <p className="font-semibold text-arc-text-1">{plan.quota} req/mo</p>
        </div>
        <div>
          <span className="text-arc-text-3">Rate Limit</span>
          <p className="font-semibold text-arc-text-1">{plan.rateLimit}</p>
        </div>
        <div>
          <span className="text-arc-text-3">API Keys</span>
          <p className="font-semibold text-arc-text-1">{plan.keys}</p>
        </div>
        <div>
          <span className="text-arc-text-3">Support</span>
          <p className="font-semibold text-arc-text-1">{plan.support}</p>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-arc-border-1" />

      {/* Features */}
      <div className="px-5 py-4 flex-1">
        <ul className="space-y-2">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-sm text-arc-text-2">
              <CheckIcon />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Action */}
      <div className="px-5 pb-5 mt-auto">
        {isCurrent ? (
          <Button variant="secondary" size="md" className="w-full" disabled>
            Current Plan
          </Button>
        ) : plan.code === 'enterprise' ? (
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => window.open('mailto:enterprise@arcplatform.io', '_blank')}
          >
            Contact Sales
          </Button>
        ) : (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            isLoading={isUpgrading}
            onClick={() => onSelect(plan.code)}
          >
            {/* Determine if upgrade or downgrade based on plan order */}
            Select Plan
          </Button>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SubscriptionPage() {
  const { developer, isLoading: devLoading } = useDeveloper();
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [upgradingPlan, setUpgradingPlan] = useState<TierCode | null>(null);

  const {
    data: plans,
    isLoading: plansLoading,
  } = useApi<SubscriptionPlan[]>(
    () => devApi.getPlans(),
    [],
  );

  const {
    data: subscription,
    isLoading: subLoading,
    refetch: refetchSub,
  } = useApi<DeveloperSubscription | null>(
    () => (developer ? devApi.getSubscription(developer.developer_id) : Promise.resolve(null)),
    [developer?.developer_id],
  );

  const isLoading = devLoading || plansLoading || subLoading;

  // Resolve the plan name from the subscription's plan_id
  const currentPlanName = (() => {
    if (!subscription || !plans) return null;
    const plan = plans.find((p) => p.plan_id === subscription.plan_id);
    return plan?.plan_name ?? null;
  })();

  // Determine current plan code
  const currentPlanCode: TierCode | null = (() => {
    if (!subscription || !plans) return developer?.tier ?? null;
    const plan = plans.find((p) => p.plan_id === subscription.plan_id);
    return plan?.plan_code ?? developer?.tier ?? null;
  })();

  const handleSelectPlan = useCallback(async (planCode: TierCode) => {
    if (!developer) return;
    setUpgradingPlan(planCode);
    try {
      await devApi.createSubscription(developer.developer_id, {
        plan_code: planCode,
        billing_interval: billingInterval,
      });
      refetchSub();
    } catch {
      // Error handled silently for now
    } finally {
      setUpgradingPlan(null);
    }
  }, [developer, billingInterval, refetchSub]);

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6">
        <Skeleton width="240px" height="1.75rem" className="mb-2" />
        <Skeleton variant="rectangular" height="100px" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} variant="rectangular" height="380px" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1">Subscription & Billing</h1>
        <p className="mt-1 text-sm text-arc-text-2">
          Manage your plan, view billing details, and upgrade when you need more.
        </p>
      </div>

      {/* ── Current plan ────────────────────────────────────────── */}
      {subscription && currentPlanName && (
        <CurrentPlanCard
          subscription={subscription}
          planName={currentPlanName}
        />
      )}

      {/* ── Billing interval toggle ─────────────────────────────── */}
      <div className="flex items-center justify-center gap-3">
        <span className={`text-sm font-medium ${billingInterval === 'monthly' ? 'text-arc-text-1' : 'text-arc-text-3'}`}>
          Monthly
        </span>
        <button
          type="button"
          onClick={() => setBillingInterval(billingInterval === 'monthly' ? 'annual' : 'monthly')}
          className="relative inline-flex h-6 w-11 items-center rounded-full border border-arc-border-1 bg-arc-bg-3 transition-colors"
          aria-label="Toggle billing interval"
        >
          <span
            className={[
              'inline-block h-4 w-4 rounded-full bg-arc-gold-1 transition-transform',
              billingInterval === 'annual' ? 'translate-x-6' : 'translate-x-1',
            ].join(' ')}
          />
        </button>
        <span className={`text-sm font-medium ${billingInterval === 'annual' ? 'text-arc-text-1' : 'text-arc-text-3'}`}>
          Annual
        </span>
        {billingInterval === 'annual' && (
          <span className="inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-pill)] bg-arc-success-dim text-arc-success">
            Save ~17%
          </span>
        )}
      </div>

      {/* ── Plan grid ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLAN_DISPLAY.map((plan) => (
          <PlanCard
            key={plan.code}
            plan={plan}
            billingInterval={billingInterval}
            isCurrent={currentPlanCode === plan.code}
            isUpgrading={upgradingPlan === plan.code}
            onSelect={handleSelectPlan}
          />
        ))}
      </div>

      {/* ── FAQ note ────────────────────────────────────────────── */}
      <Card padding="md">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-2">
          Frequently Asked Questions
        </h3>
        <div className="space-y-3 text-sm text-arc-text-2">
          <div>
            <p className="font-medium text-arc-text-1">Can I change plans at any time?</p>
            <p className="mt-0.5 text-arc-text-3">
              Yes. Upgrades take effect immediately. Downgrades take effect at the end of your current billing period.
            </p>
          </div>
          <div>
            <p className="font-medium text-arc-text-1">What happens when I exceed my quota?</p>
            <p className="mt-0.5 text-arc-text-3">
              Overage requests are billed at $0.001 per request. You will receive an email notification when you reach 80% and 100% of your quota.
            </p>
          </div>
          <div>
            <p className="font-medium text-arc-text-1">Do you offer refunds?</p>
            <p className="mt-0.5 text-arc-text-3">
              We offer a 14-day money-back guarantee on all paid plans. Contact support for assistance.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
