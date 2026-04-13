'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import { AccountNav } from '../../../components/AccountNav';
import { getCartCount } from '../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface NotificationPrefs {
  order_confirmation: boolean;
  production_updates: boolean;
  shipping_notifications: boolean;
  marketing_promotions: boolean;
}

const DEFAULT_PREFS: NotificationPrefs = {
  order_confirmation: true,
  production_updates: true,
  shipping_notifications: true,
  marketing_promotions: false,
};

const PREF_LABELS: { key: keyof NotificationPrefs; label: string; description: string }[] = [
  { key: 'order_confirmation', label: 'Order confirmation emails', description: 'Receive email confirmations when you place an order' },
  { key: 'production_updates', label: 'Production status updates', description: 'Get notified when your order moves through production' },
  { key: 'shipping_notifications', label: 'Shipping notifications', description: 'Receive tracking updates when your order ships' },
  { key: 'marketing_promotions', label: 'Marketing & promotions', description: 'Receive deals, new product launches, and promotions' },
];

export default function SettingsPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Fetch prefs
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/settings`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load settings');
        const data = await res.json();
        if (!cancelled) {
          const s = data?.data ?? data;
          setPrefs({
            order_confirmation: s.order_confirmation ?? DEFAULT_PREFS.order_confirmation,
            production_updates: s.production_updates ?? DEFAULT_PREFS.production_updates,
            shipping_notifications: s.shipping_notifications ?? DEFAULT_PREFS.shipping_notifications,
            marketing_promotions: s.marketing_promotions ?? DEFAULT_PREFS.marketing_promotions,
          });
        }
      })
      .catch(() => {
        // Use defaults
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [authLoading, isAuthenticated]);

  const togglePref = useCallback((key: keyof NotificationPrefs) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSave = useCallback(async () => {
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    setSaving(true);
    try {
      const res = await fetch(`${API}/eagle/merch/account/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(prefs),
      });
      if (!res.ok) throw new Error('Failed to save');
      setToast('Preferences saved!');
      setTimeout(() => setToast(null), 2500);
    } catch {
      setToast('Error saving preferences');
      setTimeout(() => setToast(null), 2500);
    } finally {
      setSaving(false);
    }
  }, [prefs]);

  if (authLoading || (!isAuthenticated && !authLoading)) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0E0F14]">
        <MerchHeader cartCount={cartCount} />
        <div className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" role="status" aria-label="Loading" />
        </div>
        <MerchFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      {/* Toast */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 bg-arc-bg-1 border border-arc-border-1 shadow-lg rounded-xl px-5 py-3 text-sm font-medium text-arc-text-1 animate-fade-in">
          {toast}
        </div>
      )}

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <h1 className="text-2xl font-bold text-arc-text-1 mb-6">My Account</h1>
        <AccountNav activeTab="settings" />

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : (
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-5 space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-arc-text-1 mb-1">Notification Preferences</h2>
              <p className="text-sm text-arc-text-3 mb-4">
                Choose which email notifications you would like to receive.
              </p>
            </div>

            <div className="space-y-4">
              {PREF_LABELS.map(({ key, label, description }) => (
                <label
                  key={key}
                  className="flex items-start gap-3 cursor-pointer group"
                >
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={() => togglePref(key)}
                    className="mt-0.5 w-4 h-4 rounded border-arc-border-1 text-[#f77f00] focus:ring-[#f77f00] cursor-pointer"
                  />
                  <div>
                    <span className="text-sm font-medium text-arc-text-1 group-hover:text-arc-text-2">
                      {label}
                    </span>
                    <p className="text-xs text-arc-text-3 mt-0.5">{description}</p>
                  </div>
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(247,127,0,0.2)]"
            >
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
