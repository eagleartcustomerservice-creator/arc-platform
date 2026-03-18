/**
 * useUtilityNotifications — Polls passport utility for watched assets
 * and fires a callback when a milestone transitions from future → now.
 *
 * Usage:
 *   useUtilityNotifications({
 *     assetIds: ['abc-123', 'def-456'],
 *     checkInterval: 60000,
 *     onUnlock: (event) => toast.success(`Unlocked: ${event.label}`),
 *   });
 */

'use client';

import { useEffect, useRef, useCallback } from 'react';
import { request } from '../lib/api-client';
import type { AssetPassportDTO } from '../lib/types';

type UtilityNow = AssetPassportDTO['utility']['now'][number];

export interface UtilityUnlockEvent {
  assetId: string;
  assetTitle: string;
  utility_code: string;
  label: string;
}

export interface UseUtilityNotificationsOptions {
  /** Asset IDs to watch */
  assetIds: string[];
  /** Polling interval in ms (default: 60000) */
  checkInterval?: number;
  /** Callback when a new utility becomes active */
  onUnlock?: (event: UtilityUnlockEvent) => void;
  /** Whether the hook is enabled (default: true) */
  enabled?: boolean;
}

export function useUtilityNotifications({
  assetIds,
  checkInterval = 60000,
  onUnlock,
  enabled = true,
}: UseUtilityNotificationsOptions): void {
  // Store previous "now" items per asset
  const prevNowRef = useRef<Record<string, Set<string>>>({});
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;

  const checkUtility = useCallback(async () => {
    if (assetIds.length === 0) return;

    const results = await Promise.allSettled(
      assetIds.map((id) =>
        request<{ ok: boolean; data: AssetPassportDTO }>(
          `/arc/assets/${encodeURIComponent(id)}/passport/public`,
          { public: true },
        ).then((res) => (res.ok && res.data ? { id, passport: res.data } : null)),
      ),
    );

    for (const r of results) {
      if (r.status !== 'fulfilled' || !r.value) continue;

      const { id, passport } = r.value;
      const currentCodes = new Set(passport.utility.now.map((n: UtilityNow) => n.utility_code));
      const prevCodes = prevNowRef.current[id];

      if (prevCodes) {
        // Find newly active items (in current but not in previous)
        for (const item of passport.utility.now) {
          if (!prevCodes.has(item.utility_code)) {
            onUnlockRef.current?.({
              assetId: id,
              assetTitle: passport.asset.title,
              utility_code: item.utility_code,
              label: item.label || item.utility_code,
            });
          }
        }
      }

      prevNowRef.current[id] = currentCodes;
    }
  }, [assetIds]);

  useEffect(() => {
    if (!enabled || assetIds.length === 0) return;

    // Initial check
    checkUtility();

    const interval = setInterval(checkUtility, checkInterval);
    return () => clearInterval(interval);
  }, [enabled, checkInterval, checkUtility, assetIds]);
}

export default useUtilityNotifications;
