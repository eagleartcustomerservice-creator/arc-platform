'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function ConnectReturnPage() {
  const router = useRouter();
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'partial'>('loading');

  useEffect(() => {
    if (!artistId) return;

    const checkStatus = async () => {
      try {
        const result = await api.payouts.connectStatus(artistId);
        const state = result?.data?.verification_state || result?.verification_state;
        if (state === 'verified') {
          setStatus('success');
        } else {
          setStatus('partial');
        }
      } catch {
        setStatus('partial');
      }

      // Auto-redirect after 4s
      setTimeout(() => router.push('/payouts'), 4000);
    };

    checkStatus();
  }, [artistId, router]);

  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="max-w-md w-full text-center space-y-4">
        {status === 'loading' && (
          <>
            <svg className="animate-spin h-10 w-10 mx-auto" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
              <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <p className="text-sm text-arc-text-2">Verifying your Stripe account...</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-full bg-arc-success/15 flex items-center justify-center">
              <svg className="w-8 h-8 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-arc-text-1">Stripe Account Connected!</h2>
            <p className="text-sm text-arc-text-2">Your account is verified and ready to receive payouts.</p>
            <p className="text-xs text-arc-text-3">Redirecting to Payouts...</p>
          </>
        )}

        {status === 'partial' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/15 flex items-center justify-center">
              <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-arc-text-1">Almost There!</h2>
            <p className="text-sm text-arc-text-2">
              Your Stripe account setup is in progress. You may need to complete additional verification steps.
            </p>
            <p className="text-xs text-arc-text-3">Redirecting to Payouts...</p>
          </>
        )}
      </div>
    </div>
  );
}
