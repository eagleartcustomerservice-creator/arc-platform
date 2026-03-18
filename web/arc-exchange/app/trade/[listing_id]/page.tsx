'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';
import { PriceDisplay } from '../../../components/PriceDisplay';
import { PriceChart } from '../../../components/PriceChart';
import { OrderBook } from '../../../components/OrderBook';
import { OrderEntry } from '../../../components/OrderEntry';
import { TradesFeed } from '../../../components/TradesFeed';
import { usePriceUpdates } from '../../../hooks/usePriceUpdates';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface Trade {
  price: number;
  quantity: number;
  timestamp: string;
  side: 'buy' | 'sell';
}

export default function TradePage() {
  const params = useParams();
  const listingId = params.listing_id as string;
  const { priceHistory, currentPrice, change24h, loading: priceLoading } = usePriceUpdates(listingId);
  const [orderBook, setOrderBook] = useState<{ bids: { price: number; quantity: number }[]; asks: { price: number; quantity: number }[] }>({ bids: [], asks: [] });
  const [trades, setTrades] = useState<Trade[]>([]);
  const [title, setTitle] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const [detail, book, myTrades] = await Promise.all([
          api.exchange.getListingDetails(listingId).catch(() => null),
          api.exchange.getOrderBook(listingId).catch(() => ({ bids: [], asks: [] })),
          api.exchange.getMyTrades(listingId, 50).catch(() => []),
        ]);
        if (detail) setTitle((detail as { title?: string }).title ?? '');
        const b = book as { bids?: { price: number; quantity: number }[]; asks?: { price: number; quantity: number }[] };
        setOrderBook({ bids: b.bids ?? [], asks: b.asks ?? [] });
        const t = Array.isArray(myTrades) ? myTrades : (myTrades as { items?: Trade[] })?.items ?? [];
        setTrades(t as Trade[]);
      } catch {
        // Non-fatal
      }
    }
    load();
    const interval = setInterval(load, 10_000);
    return () => clearInterval(interval);
  }, [listingId]);

  const handleOrder = async (order: { listing_id: string; side: 'buy' | 'sell'; order_type: 'limit' | 'market'; price?: number; quantity: number }) => {
    await api.exchange.placeOrder(order);
  };

  if (priceLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <h1 className="text-xl font-bold text-arc-text-1 font-display mb-2">{title || 'Trade'}</h1>
      <PriceDisplay price={currentPrice ?? 0} change24h={change24h} />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mt-6">
        <div className="lg:col-span-2">
          <PriceChart data={priceHistory} />
        </div>
        <div>
          <OrderBook bids={orderBook.bids} asks={orderBook.asks} />
        </div>
        <div className="space-y-6">
          <OrderEntry
            listingId={listingId}
            bestBid={orderBook.bids[0]?.price}
            bestAsk={orderBook.asks[0]?.price}
            onSubmit={handleOrder}
          />
          <TradesFeed trades={trades} />
        </div>
      </div>
    </div>
  );
}
