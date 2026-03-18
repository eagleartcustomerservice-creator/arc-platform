'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type Schedule = 'manual' | 'weekly' | 'monthly';

const SCHEDULE_OPTIONS: { value: Schedule; label: string; description: string }[] = [
  { value: 'manual', label: 'Manual', description: 'Request payouts when you choose' },
  { value: 'weekly', label: 'Weekly', description: 'Automatic weekly payouts every Monday' },
  { value: 'monthly', label: 'Monthly', description: 'Automatic payouts on the 1st of each month' },
];

export default function PayoutSettingsPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';

  // Always call the API — demo data returned when no auth token
  const { data: dashboard, isLoading, error, refetch } = useApi(
    () => api.payouts.dashboard(artistId || 'demo'),
    [artistId],
  );

  const [schedule, setSchedule] = useState<Schedule>('manual');
  const [minimumUsd, setMinimumUsd] = useState('25.00');
  const [walletAddress, setWalletAddress] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  // Initialize form from dashboard data
  useEffect(() => {
    if (dashboard) {
      setSchedule((dashboard.payout_schedule as Schedule) || 'manual');
      setMinimumUsd(((dashboard.payout_readiness.minimum_cents ?? 2500) / 100).toFixed(2));
      setIsDirty(false);
    }
  }, [dashboard]);

  const handleScheduleChange = (value: Schedule) => {
    setSchedule(value);
    setIsDirty(true);
    setSaveStatus('idle');
  };

  const handleMinimumChange = (value: string) => {
    setMinimumUsd(value);
    setIsDirty(true);
    setSaveStatus('idle');
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveStatus('idle');

    const minimumCents = Math.round(parseFloat(minimumUsd) * 100);

    if (isNaN(minimumCents) || minimumCents < 1000) {
      setSaveError('Minimum payout must be at least $10.00');
      setSaveStatus('error');
      setIsSaving(false);
      return;
    }

    try {
      await api.payouts.updateSettings(artistId || 'demo', {
        payout_schedule: schedule,
        payout_minimum_cents: minimumCents,
      });
      setSaveStatus('saved');
      setIsDirty(false);
      // Refresh dashboard data to reflect new settings
      refetch?.();
      // Auto-dismiss success after 3s
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save settings');
      setSaveStatus('error');
    } finally {
      setIsSaving(false);
    }
  };

  const connectState = dashboard?.connect_status.verification_state || 'not_started';

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <div className="flex items-center gap-2">
          <Link href="/payouts" className="text-arc-text-3 hover:text-arc-text-1 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </Link>
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Payout Settings</h1>
        </div>
        <p className="text-sm text-arc-text-3 mt-1">Configure your payout preferences</p>
      </header>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-4 max-w-2xl">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-[var(--arc-radius-panel)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      )}

      {error && !isLoading && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
          <button onClick={() => refetch?.()} className="ml-3 underline hover:no-underline">Retry</button>
        </div>
      )}

      {!isLoading && (
        <div className="space-y-6 max-w-2xl">
          {/* Payment Method */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-arc-text-1">Payment Method</h2>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#635bff]/20 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                    <path d="M11.2 7.53c0-.93.77-1.29 2.04-1.29 1.82 0 4.12.56 5.94 1.55V3.65C17.25 2.9 15.36 2.5 13.46 2.5c-3.96 0-6.6 2.07-6.6 5.53 0 5.39 7.43 4.53 7.43 6.86 0 1.1-.96 1.46-2.3 1.46-1.99 0-4.54-.82-6.56-1.92v4.19c2.23.96 4.48 1.37 6.56 1.37 4.06 0 6.85-2.01 6.85-5.52-.02-5.82-7.64-4.78-7.64-6.94z" fill="#635bff"/>
                  </svg>
                </div>
                <div>
                  <p className="text-sm text-arc-text-1 font-medium">Stripe Express</p>
                  <p className="text-xs text-arc-text-3">
                    {connectState === 'verified' && 'Connected and active'}
                    {connectState === 'not_started' && 'Not connected \u2014 set up on the Payouts page'}
                    {connectState === 'pending_onboarding' && 'Setup incomplete'}
                    {connectState === 'restricted' && 'Verification pending'}
                    {connectState === 'disabled' && 'Account disabled \u2014 contact support'}
                  </p>
                </div>
              </div>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-[0.65rem] font-semibold uppercase tracking-wider ${
                connectState === 'verified'
                  ? 'bg-arc-success/15 text-arc-success'
                  : connectState === 'disabled'
                    ? 'bg-arc-danger/15 text-arc-danger'
                    : 'bg-amber-500/15 text-amber-400'
              }`}>
                {connectState === 'verified' ? 'Active' : connectState === 'not_started' ? 'Setup Required' : connectState.replace('_', ' ')}
              </span>
            </div>
            {dashboard?.connect_status.stripe_account_id && (
              <p className="text-[0.6rem] text-arc-text-3 font-mono">Account: {dashboard.connect_status.stripe_account_id}</p>
            )}
          </div>

          {/* Payout Schedule */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-arc-text-1">Payout Schedule</h2>
            <p className="text-xs text-arc-text-3">Choose when your earnings are automatically paid out.</p>
            <div className="space-y-2">
              {SCHEDULE_OPTIONS.map(({ value, label, description }) => (
                <label
                  key={value}
                  className={`flex items-start gap-3 p-3 rounded-[var(--arc-radius-card)] border cursor-pointer transition-colors ${
                    schedule === value
                      ? 'border-arc-gold-1/50 bg-arc-gold-dim/50'
                      : 'border-arc-border-1 hover:bg-arc-bg-3/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="schedule"
                    value={value}
                    checked={schedule === value}
                    onChange={() => handleScheduleChange(value)}
                    className="mt-0.5 accent-[var(--arc-gold-1)]"
                  />
                  <div>
                    <p className="text-sm font-medium text-arc-text-1">{label}</p>
                    <p className="text-xs text-arc-text-3">{description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Minimum Threshold */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-arc-text-1">Minimum Payout Threshold</h2>
            <p className="text-xs text-arc-text-3">Payouts will only be processed when your balance exceeds this amount.</p>
            <div className="flex items-center gap-2 max-w-[200px]">
              <span className="text-sm text-arc-text-2 font-medium">$</span>
              <input
                type="number"
                min="10"
                step="0.01"
                value={minimumUsd}
                onChange={(e) => handleMinimumChange(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-3 border border-arc-border-1 text-sm text-arc-text-1 font-mono tabular-nums focus:outline-none focus:border-arc-gold-1/50 focus:ring-1 focus:ring-arc-gold-1/30"
              />
              <span className="text-xs text-arc-text-3">USD</span>
            </div>
            <p className="text-[0.6rem] text-arc-text-3">Minimum: $10.00 &middot; Default: $25.00</p>
          </div>

          {/* Crypto Wallet (Future) */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 space-y-3 opacity-60">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-arc-text-1">Crypto Wallet</h2>
              <span className="px-1.5 py-0.5 rounded text-[0.55rem] font-semibold uppercase tracking-wider bg-arc-bg-3 text-arc-text-3 border border-arc-border-1">Coming Soon</span>
            </div>
            <p className="text-xs text-arc-text-3">Receive USDC payouts directly to your wallet. This feature is coming soon.</p>
            <input
              type="text"
              placeholder="0x..."
              disabled
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
              className="w-full px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-3 border border-arc-border-1 text-sm text-arc-text-3 font-mono placeholder:text-arc-text-3/50 disabled:cursor-not-allowed"
            />
          </div>

          {/* Save */}
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={handleSave}
              disabled={isSaving || !isDirty}
              className="px-5 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
            {saveStatus === 'saved' && (
              <span className="text-sm text-arc-success flex items-center gap-1">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
                Settings saved
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="text-sm text-arc-danger">{saveError}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
