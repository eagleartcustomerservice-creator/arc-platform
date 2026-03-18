'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { Button } from '@arc/shared/components/Button';
import { Input } from '@arc/shared/components/Input';
import { Card } from '@arc/shared/components/Card';
import { devApi } from '../lib/api';
import { storeDeveloperId } from '../hooks/useDeveloper';
import type { ApiKeyWithSecret, OnboardingProgress } from '../lib/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type StepId = 'create-key' | 'first-request' | 'webhook' | 'sdk' | 'plan';

interface StepDef {
  id: StepId;
  index: number;
  label: string;
}

const STEPS: StepDef[] = [
  { id: 'create-key', index: 0, label: 'Create API Key' },
  { id: 'first-request', index: 1, label: 'Make First Request' },
  { id: 'webhook', index: 2, label: 'Set Up Webhook' },
  { id: 'sdk', index: 3, label: 'Install SDK' },
  { id: 'plan', index: 4, label: 'Choose Plan' },
];

function progressToStep(p: OnboardingProgress | null): number {
  if (!p) return 0;
  if (!p.created_api_key) return 0;
  if (!p.made_first_request) return 1;
  if (!p.integrated_webhook) return 2;
  if (!p.downloaded_sdk) return 3;
  if (!p.upgraded_plan) return 4;
  return 5; // all done
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Clipboard helper
// ---------------------------------------------------------------------------

function useCopy() {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // silent fail
    }
  }, []);

  return { copied, copy };
}

// ---------------------------------------------------------------------------
// Step 1: Create API Key
// ---------------------------------------------------------------------------

function StepCreateKey({
  developerId,
  onComplete,
}: {
  developerId: string | null;
  onComplete: (devId: string, key: ApiKeyWithSecret) => void;
}) {
  const { actor } = useAuth();
  const [keyName, setKeyName] = useState('My First Key');
  const [keyType, setKeyType] = useState<'test' | 'live'>('test');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<ApiKeyWithSecret | null>(null);
  const { copied, copy } = useCopy();

  const handleCreate = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      // Step 1a: Create developer account if needed
      let devId = developerId;
      if (!devId) {
        const account = await devApi.createDeveloper({
          user_id: actor?.actor_person_id || '',
          developer_type: 'individual',
        });
        devId = account.developer_id;
        storeDeveloperId(devId);
      }

      // Step 1b: Create API key
      const key = await devApi.createKey(devId, {
        key_name: keyName.trim() || 'My First Key',
        key_type: keyType,
      });

      setCreatedKey(key);
      onComplete(devId, key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create key');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdKey) {
    return (
      <div className="space-y-6">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-success/30 bg-arc-success-dim p-4">
          <p className="text-sm font-semibold text-arc-success mb-2">API Key Created</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all text-sm font-mono text-arc-text-1 bg-arc-bg-3 rounded px-3 py-2">
              {createdKey.api_key}
            </code>
            <button
              onClick={() => copy(createdKey.api_key)}
              className="shrink-0 p-2 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 transition-colors"
              aria-label="Copy API key"
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </button>
          </div>
        </div>

        <div className="rounded-[var(--arc-radius-card)] border border-arc-warning/30 bg-[rgba(236,173,62,0.08)] p-4">
          <p className="text-sm font-semibold text-arc-warning">
            Save this key now -- it will not be shown again.
          </p>
          <p className="mt-1 text-xs text-arc-text-3">
            Store it securely in your environment variables or secrets manager.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-arc-text-2">
        Create your first API key to authenticate requests to the ARC platform.
      </p>

      <Input
        label="Key Name"
        value={keyName}
        onChange={(e) => setKeyName(e.target.value)}
        placeholder="e.g. Development Key"
      />

      <div className="space-y-1.5">
        <label className="block text-[0.8125rem] font-medium text-arc-text-2">Key Type</label>
        <div className="flex gap-2">
          {(['test', 'live'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setKeyType(t)}
              className={`px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] border transition-colors ${
                keyType === t
                  ? 'border-arc-gold-1 bg-arc-bg-3 text-arc-gold-1'
                  : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-3 hover:text-arc-text-2'
              }`}
            >
              {t === 'test' ? 'Test' : 'Live'}
            </button>
          ))}
        </div>
        <p className="text-xs text-arc-text-3">
          {keyType === 'test'
            ? 'Test keys work in sandbox mode. No real data is affected.'
            : 'Live keys access production data. Use with caution.'}
        </p>
      </div>

      {error && (
        <p className="text-sm text-arc-danger" role="alert">{error}</p>
      )}

      <Button onClick={handleCreate} isLoading={isSubmitting} disabled={!keyName.trim()}>
        Create API Key
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Make First Request
// ---------------------------------------------------------------------------

function StepFirstRequest({
  apiKey,
  onComplete,
}: {
  apiKey: string;
  onComplete: () => void;
}) {
  const { copied, copy } = useCopy();
  const curlCmd = `curl https://api.arc.io/v1/masters \\
  -H "Authorization: Bearer ${apiKey}"`;

  return (
    <div className="space-y-5">
      <p className="text-sm text-arc-text-2">
        Try making a request to the ARC API using your new key.
      </p>

      <div className="relative rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-[#0a0a0e] overflow-hidden">
        <div className="flex items-center justify-between border-b border-arc-border-1 bg-arc-bg-1/50 px-4 py-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-arc-text-3">cURL</span>
          <button
            onClick={() => copy(curlCmd)}
            className="flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
            aria-label="Copy command"
          >
            {copied ? <><CheckIcon /> <span className="text-arc-success">Copied</span></> : <><CopyIcon /> Copy</>}
          </button>
        </div>
        <pre className="p-4 text-[13px] leading-relaxed font-mono text-arc-text-2 overflow-x-auto">
          <code>{curlCmd}</code>
        </pre>
      </div>

      <Button onClick={onComplete}>
        I&apos;ve made my first request
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Set Up Webhook
// ---------------------------------------------------------------------------

function StepWebhook({
  developerId,
  onComplete,
}: {
  developerId: string;
  onComplete: () => void;
}) {
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleCreate = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await devApi.createWebhook(developerId, {
        url: url.trim(),
        description: description.trim() || undefined,
        events: ['artwork.created'],
      });
      setDone(true);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create webhook');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-[var(--arc-radius-card)] border border-arc-success/30 bg-arc-success-dim p-4">
        <p className="text-sm font-semibold text-arc-success">Webhook configured successfully.</p>
        <p className="mt-1 text-xs text-arc-text-3">
          You will receive <code className="text-arc-text-2">artwork.created</code> events at your endpoint.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-arc-text-2">
        Configure a webhook endpoint to receive real-time event notifications.
      </p>

      <Input
        label="Webhook URL"
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://your-app.com/api/webhooks/arc"
      />

      <Input
        label="Description (optional)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="e.g. Production webhook"
      />

      <p className="text-xs text-arc-text-3">
        Default event: <code className="text-arc-text-2 bg-arc-bg-3 px-1.5 py-0.5 rounded">artwork.created</code>.
        You can add more events later from the webhooks management page.
      </p>

      {error && (
        <p className="text-sm text-arc-danger" role="alert">{error}</p>
      )}

      <Button onClick={handleCreate} isLoading={isSubmitting} disabled={!url.trim()}>
        Create Webhook
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 4: Install SDK
// ---------------------------------------------------------------------------

function StepInstallSdk({ onComplete }: { onComplete: () => void }) {
  const [tab, setTab] = useState<'ts' | 'python'>('ts');
  const { copied, copy } = useCopy();

  const commands = {
    ts: 'npm install @arc-platform/sdk',
    python: 'pip install arc-platform',
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-arc-text-2">
        Install the official ARC SDK for your language of choice.
      </p>

      <div className="flex gap-2">
        {([['ts', 'TypeScript'], ['python', 'Python']] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] border transition-colors ${
              tab === key
                ? 'border-arc-gold-1 bg-arc-bg-3 text-arc-gold-1'
                : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-[#0a0a0e] overflow-hidden">
        <div className="flex items-center justify-between border-b border-arc-border-1 bg-arc-bg-1/50 px-4 py-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-arc-text-3">
            {tab === 'ts' ? 'Terminal' : 'Terminal'}
          </span>
          <button
            onClick={() => copy(commands[tab])}
            className="flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
            aria-label="Copy install command"
          >
            {copied ? <><CheckIcon /> <span className="text-arc-success">Copied</span></> : <><CopyIcon /> Copy</>}
          </button>
        </div>
        <pre className="p-4 text-[13px] leading-relaxed font-mono text-arc-text-2">
          <code>$ {commands[tab]}</code>
        </pre>
      </div>

      <Button onClick={onComplete}>
        I&apos;ve installed the SDK
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 5: Choose Plan
// ---------------------------------------------------------------------------

function StepChoosePlan({ onComplete }: { onComplete: () => void }) {
  const router = useRouter();

  const plans = [
    {
      name: 'Free',
      price: '$0',
      quota: '1,000 requests/mo',
      features: ['Test mode access', 'Community support', '1 API key'],
      current: true,
    },
    {
      name: 'Starter',
      price: '$49',
      quota: '50,000 requests/mo',
      features: ['Live + test mode', 'Email support', '5 API keys', 'Webhooks'],
      current: false,
    },
    {
      name: 'Professional',
      price: '$199',
      quota: '500,000 requests/mo',
      features: ['Priority support', '25 API keys', 'Advanced analytics', 'SLA guarantee'],
      current: false,
    },
  ];

  return (
    <div className="space-y-5">
      <p className="text-sm text-arc-text-2">
        You are currently on the Free plan. Upgrade anytime from your billing settings.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.name}
            className={`rounded-[var(--arc-radius-card)] border p-4 ${
              plan.current
                ? 'border-arc-gold-1 bg-arc-bg-3'
                : 'border-arc-border-1 bg-arc-bg-2'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-arc-text-3">
              {plan.name}
            </p>
            <p className="mt-2 text-2xl font-bold text-arc-text-1">
              {plan.price}
              <span className="text-sm font-normal text-arc-text-3">/mo</span>
            </p>
            <p className="mt-1 text-xs text-arc-text-3">{plan.quota}</p>
            <ul className="mt-3 space-y-1">
              {plan.features.map((f) => (
                <li key={f} className="flex items-center gap-1.5 text-xs text-arc-text-2">
                  <span className="text-arc-success"><CheckIcon /></span>
                  {f}
                </li>
              ))}
            </ul>
            {plan.current && (
              <p className="mt-3 text-xs font-semibold text-arc-gold-1">Current Plan</p>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={onComplete}>
          Continue with Free
        </Button>
        <button
          onClick={() => router.push('/billing')}
          className="text-sm font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
        >
          Upgrade Plan
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OnboardingWizard (main)
// ---------------------------------------------------------------------------

export function OnboardingWizard() {
  const { actor } = useAuth();
  const router = useRouter();

  // Core state
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  const [developerId, setDeveloperId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('arc_developer_id');
    }
    return null;
  });
  const [createdApiKey, setCreatedApiKey] = useState<string>('arc_test_sk_...');
  const [isLoadingProgress, setIsLoadingProgress] = useState(true);

  // Fetch existing progress on mount if developer_id is already known
  useEffect(() => {
    if (!developerId) {
      setIsLoadingProgress(false);
      return;
    }

    devApi
      .getOnboarding(developerId)
      .then((progress) => {
        const step = progressToStep(progress);
        const completed = new Set<number>();
        for (let i = 0; i < step && i < STEPS.length; i++) completed.add(i);
        setCompletedSteps(completed);
        setCurrentStep(Math.min(step, STEPS.length - 1));

        // If all done, go to dashboard
        if (step >= STEPS.length) {
          router.replace('/dashboard');
        }
      })
      .catch(() => {
        // Ignore -- start from step 0
      })
      .finally(() => setIsLoadingProgress(false));
  }, [developerId, router]);

  const completeStep = useCallback(
    (stepIndex: number) => {
      setCompletedSteps((prev) => {
        const next = new Set(prev);
        next.add(stepIndex);
        return next;
      });
      // Auto-advance
      if (stepIndex < STEPS.length - 1) {
        setCurrentStep(stepIndex + 1);
      } else {
        // All steps complete -- go to dashboard
        router.push('/dashboard');
      }
    },
    [router],
  );

  const skipStep = useCallback(
    (stepIndex: number) => {
      if (stepIndex < STEPS.length - 1) {
        setCurrentStep(stepIndex + 1);
      } else {
        router.push('/dashboard');
      }
    },
    [router],
  );

  // Progress percentage
  const progressPct = (completedSteps.size / STEPS.length) * 100;

  if (isLoadingProgress) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-sm text-arc-text-3">Loading...</div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl py-8">
      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="text-center mb-8">
        <h1 className="text-2xl font-bold text-arc-text-1">Get Started with ARC</h1>
        <p className="mt-2 text-sm text-arc-text-2">
          Complete these steps to set up your developer account.
        </p>
      </div>

      {/* ── Progress bar ──────────────────────────────────────────── */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-arc-text-3">
            {completedSteps.size} of {STEPS.length} steps completed
          </span>
          <span className="text-xs font-medium tabular-nums text-arc-gold-1">
            {Math.round(progressPct)}%
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-arc-bg-3 overflow-hidden">
          <div
            className="h-full rounded-full bg-arc-gold-1 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* ── Step pills ────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2">
        {STEPS.map((step, i) => {
          const isComplete = completedSteps.has(i);
          const isCurrent = i === currentStep;
          const isClickable = i <= currentStep || isComplete;

          return (
            <button
              key={step.id}
              onClick={() => isClickable && setCurrentStep(i)}
              disabled={!isClickable}
              className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                isComplete
                  ? 'border-arc-success/30 bg-arc-success-dim text-arc-success'
                  : isCurrent
                    ? 'border-arc-gold-1 bg-arc-bg-3 text-arc-gold-1'
                    : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-3'
              } ${isClickable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
            >
              {isComplete && <CheckIcon />}
              <span className="tabular-nums">{i + 1}.</span>
              {step.label}
            </button>
          );
        })}
      </div>

      {/* ── Active step card ──────────────────────────────────────── */}
      <Card padding="lg" className="mb-4">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-1">
          Step {currentStep + 1}: {STEPS[currentStep].label}
        </h2>

        <div className="mt-4">
          {currentStep === 0 && (
            <StepCreateKey
              developerId={developerId}
              onComplete={(devId, key) => {
                setDeveloperId(devId);
                setCreatedApiKey(key.api_key);
                completeStep(0);
              }}
            />
          )}

          {currentStep === 1 && (
            <StepFirstRequest
              apiKey={createdApiKey}
              onComplete={() => completeStep(1)}
            />
          )}

          {currentStep === 2 && developerId && (
            <StepWebhook
              developerId={developerId}
              onComplete={() => completeStep(2)}
            />
          )}

          {currentStep === 3 && (
            <StepInstallSdk onComplete={() => completeStep(3)} />
          )}

          {currentStep === 4 && (
            <StepChoosePlan onComplete={() => completeStep(4)} />
          )}
        </div>
      </Card>

      {/* ── Skip link ─────────────────────────────────────────────── */}
      <div className="text-center">
        <button
          onClick={() => skipStep(currentStep)}
          className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors underline underline-offset-2"
        >
          Skip this step
        </button>
      </div>
    </div>
  );
}

export default OnboardingWizard;
