/**
 * KYC Status Banner Component
 *
 * Displays user's current KYC verification status and prompts for verification if needed.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '@arc/shared/lib/api-client';

interface KycStatus {
  has_verification: boolean;
  verification_required: boolean;
  status?: 'pending' | 'in_progress' | 'approved' | 'rejected' | 'expired';
  verification_level?: 'basic' | 'standard' | 'enhanced';
  identity_verified?: boolean;
  expires_at?: string;
}

interface TransactionLimits {
  max_single_purchase: number;
  max_daily_purchase: number;
  can_trade_marketplace: boolean;
  can_purchase_fractional: boolean;
  can_withdraw_funds: boolean;
}

export function KycStatusBanner() {
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [limits, setLimits] = useState<TransactionLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [initiating, setInitiating] = useState(false);

  useEffect(() => {
    fetchKycStatus();
    fetchTransactionLimits();
  }, []);

  const fetchKycStatus = async () => {
    try {
      const res = await request<any>('/ops/kyc/verifications/me');
      if (res.ok && res.data) {
        setStatus(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch KYC status:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactionLimits = async () => {
    try {
      const res = await request<any>('/ops/kyc/limits/me');
      if (res.ok && res.data) {
        setLimits(res.data.limits);
      }
    } catch (err) {
      console.error('Failed to fetch transaction limits:', err);
    }
  };

  const initiateVerification = async () => {
    setInitiating(true);
    try {
      const res = await request<any>('/ops/kyc/verifications', {
        method: 'POST',
        body: JSON.stringify({
          verification_type: 'full_kyc',
          verification_level: 'standard',
        }),
      });

      if (res.ok) {
        // Reload status
        await fetchKycStatus();
        alert('KYC verification initiated! You will receive instructions via email.');
      } else {
        alert(`Failed to initiate verification: ${res.error?.reason || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setInitiating(false);
    }
  };

  if (loading) {
    return null; // Don't show banner while loading
  }

  // Don't show banner if user has approved verification
  if (status?.status === 'approved') {
    return null;
  }

  // Determine banner color and message based on status
  const getBannerStyle = () => {
    if (!status?.has_verification || status.verification_required) {
      return {
        bg: 'bg-arc-warning-dim',
        border: 'border-arc-warning',
        text: 'text-arc-warning',
        icon: '⚠️',
        title: 'Identity Verification Required',
        message: 'To trade on the secondary marketplace and access higher limits, please complete identity verification.',
      };
    }

    if (status.status === 'pending' || status.status === 'in_progress') {
      return {
        bg: 'bg-arc-info-dim',
        border: 'border-arc-info',
        text: 'text-arc-info',
        icon: '⏳',
        title: 'Verification In Progress',
        message: 'Your identity verification is being reviewed. This typically takes 1-2 business days.',
      };
    }

    if (status.status === 'rejected') {
      return {
        bg: 'bg-arc-danger-dim',
        border: 'border-arc-danger',
        text: 'text-arc-danger',
        icon: '❌',
        title: 'Verification Rejected',
        message: 'Your verification was not approved. Please contact support or resubmit with updated documents.',
      };
    }

    if (status.status === 'expired') {
      return {
        bg: 'bg-arc-warning-dim',
        border: 'border-arc-warning',
        text: 'text-arc-warning',
        icon: '🔄',
        title: 'Verification Expired',
        message: 'Your identity verification has expired. Please renew to continue trading.',
      };
    }

    return null;
  };

  const bannerStyle = getBannerStyle();
  if (!bannerStyle) return null;

  return (
    <div className={`${bannerStyle.bg} border ${bannerStyle.border} rounded-[var(--arc-radius-button)] p-4 mb-6`}>
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3 flex-1">
          <div className="text-2xl">{bannerStyle.icon}</div>
          <div className="flex-1">
            <h3 className={`font-semibold ${bannerStyle.text} mb-1`}>
              {bannerStyle.title}
            </h3>
            <p className={`text-sm ${bannerStyle.text} opacity-90`}>
              {bannerStyle.message}
            </p>

            {/* Show current limits */}
            {limits && (
              <div className="mt-3 pt-3 border-t border-current/20">
                <p className={`text-xs ${bannerStyle.text} font-medium mb-2`}>Your Current Limits:</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="opacity-70">Max Purchase: </span>
                    <span className="font-semibold">${limits.max_single_purchase.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="opacity-70">Daily Limit: </span>
                    <span className="font-semibold">${limits.max_daily_purchase.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="opacity-70">Marketplace: </span>
                    <span className="font-semibold">{limits.can_trade_marketplace ? '✅ Enabled' : '❌ Disabled'}</span>
                  </div>
                  <div>
                    <span className="opacity-70">Withdrawals: </span>
                    <span className="font-semibold">{limits.can_withdraw_funds ? '✅ Enabled' : '❌ Disabled'}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action button */}
        {(!status?.has_verification || status.status === 'rejected' || status.status === 'expired') && (
          <button
            onClick={initiateVerification}
            disabled={initiating}
            className="px-4 py-2 bg-arc-info text-white text-sm font-medium rounded-[var(--arc-radius-button)] hover:bg-arc-info transition-colors disabled:opacity-50 disabled:cursor-not-allowed ml-4"
          >
            {initiating ? 'Starting...' : 'Verify Identity'}
          </button>
        )}
      </div>
    </div>
  );
}
