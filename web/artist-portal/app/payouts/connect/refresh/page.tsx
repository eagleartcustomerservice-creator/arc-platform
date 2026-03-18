'use client';

import { useEffect, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function ConnectRefreshPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!artistId) return;

    const refreshOnboarding = async () => {
      setIsRedirecting(true);
      try {
        const result = await api.payouts.connectOnboard({
          person_id: artistId,
          return_url: `${window.location.origin}/payouts/connect/return`,
          refresh_url: `${window.location.origin}/payouts/connect/refresh`,
        });
        window.location.href = result.onboarding_url;
      } catch (err: any) {
        setError(err?.message || 'Failed to refresh onboarding link');
        setIsRedirecting(false);
      }
    };

    refreshOnboarding();
  }, [artistId]);

  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="max-w-md w-full text-center space-y-4">
        {isRedirecting && !error && (
          <>
            <svg className="animate-spin h-10 w-10 mx-auto" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
              <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <h2 className="text-lg font-semibold text-arc-text-1">Refreshing Onboarding Link</h2>
            <p className="text-sm text-arc-text-2">Generating a fresh Stripe Connect link. Redirecting...</p>
          </>
        )}
        {error && (
          <>
            <div className="w-16 h-16 mx-auto rounded-full bg-arc-danger/15 flex items-center justify-center">
              <svg className="w-8 h-8 text-arc-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-arc-text-1">Link Refresh Failed</h2>
            <p className="text-sm text-arc-text-2">{error}</p>
            <a href="/payouts" className="inline-block mt-2 px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors">
              Back to Payouts
            </a>
          </>
        )}
      </div>
    </div>
  );
}
