'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import { AccountNav } from '../../../components/AccountNav';
import { DesignCard } from '../../../components/DesignCard';
import { getCartCount } from '../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface SavedDesign {
  design_id: string;
  template_id: string;
  design_name: string;
  thumbnail_data_url?: string | null;
  created_at: string;
}

export default function SavedDesignsPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [designs, setDesigns] = useState<SavedDesign[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Fetch designs
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/designs`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load designs');
        const data = await res.json();
        if (!cancelled) {
          setDesigns(data?.data?.designs ?? data?.designs ?? data?.data ?? []);
        }
      })
      .catch(() => {
        // Leave empty
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [authLoading, isAuthenticated]);

  const handleDelete = useCallback(async (designId: string) => {
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    try {
      const res = await fetch(`${API}/eagle/merch/account/designs/${designId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to delete');
      setDesigns((prev) => prev.filter((d) => d.design_id !== designId));
    } catch {
      // Silently fail — could show toast
    }
  }, []);

  const handleLoad = useCallback((design: SavedDesign) => {
    router.push(`/product/${design.template_id}?design=${design.design_id}`);
  }, [router]);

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

      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <h1 className="text-2xl font-bold text-arc-text-1 mb-6">My Account</h1>
        <AccountNav activeTab="designs" />

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : designs.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-arc-text-3 mb-4">No saved designs yet. Start designing!</p>
            <Link
              href="/"
              className="inline-block px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors"
            >
              Browse Catalog
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            {designs.map((design) => (
              <DesignCard
                key={design.design_id}
                design={design}
                onLoad={() => handleLoad(design)}
                onDelete={() => handleDelete(design.design_id)}
              />
            ))}
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
