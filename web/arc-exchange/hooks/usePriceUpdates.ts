'use client';

import { useEffect, useState, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';

interface PricePoint {
  timestamp: string;
  price: number;
  volume?: number;
}

export function usePriceUpdates(listingId: string | null, pollInterval = 10_000) {
  const [priceHistory, setPriceHistory] = useState<PricePoint[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [change24h, setChange24h] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const fetchPrice = useCallback(async () => {
    if (!listingId) return;
    try {
      const res = await api.exchange.getPriceHistory(listingId);
      const history = Array.isArray(res) ? res : (res as { history?: PricePoint[] })?.history ?? [];
      setPriceHistory(history as PricePoint[]);

      if (history.length > 0) {
        const latest = (history as PricePoint[])[history.length - 1];
        setCurrentPrice(latest.price);

        const now = Date.now();
        const dayAgo = now - 24 * 60 * 60 * 1000;
        const oldPoint = (history as PricePoint[]).find(
          (p) => new Date(p.timestamp).getTime() >= dayAgo
        );
        if (oldPoint && oldPoint.price > 0) {
          setChange24h(((latest.price - oldPoint.price) / oldPoint.price) * 100);
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    setLoading(true);
    fetchPrice();
    const interval = setInterval(fetchPrice, pollInterval);
    return () => clearInterval(interval);
  }, [fetchPrice, pollInterval]);

  return { priceHistory, currentPrice, change24h, loading };
}
