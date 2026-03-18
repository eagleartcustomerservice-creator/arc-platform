'use client';

import { useMemo } from 'react';
import { usePolling } from '@/hooks/usePolling';
import { api } from '@arc/shared/lib/api-client';

export interface ArtistEntry {
  entity_id: string;
  name: string;
  score: number;
}

export interface LiquidEntry {
  entity_id: string;
  title: string;
  score: number;
}

export function useWorldData() {
  const { data: topArtistsRaw, refresh: refreshArtists } = usePolling(
    () => api.cortex.marketTopArtists(10),
    30000,
  );
  const { data: mostLiquidRaw, refresh: refreshLiquid } = usePolling(
    () => api.cortex.marketMostLiquid(10),
    30000,
  );

  const topArtists = useMemo<ArtistEntry[]>(() => {
    if (!topArtistsRaw) return [];
    const list = (topArtistsRaw as Record<string, unknown>)?.artists ?? (topArtistsRaw as Record<string, unknown>)?.data;
    return Array.isArray(list) ? list as ArtistEntry[] : [];
  }, [topArtistsRaw]);

  const mostLiquid = useMemo<LiquidEntry[]>(() => {
    if (!mostLiquidRaw) return [];
    const list = (mostLiquidRaw as Record<string, unknown>)?.artworks ?? (mostLiquidRaw as Record<string, unknown>)?.data;
    return Array.isArray(list) ? list as LiquidEntry[] : [];
  }, [mostLiquidRaw]);

  return { topArtists, mostLiquid, refreshArtists, refreshLiquid };
}
