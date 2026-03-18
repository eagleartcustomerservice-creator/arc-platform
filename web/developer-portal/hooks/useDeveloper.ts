'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { devApi } from '../lib/api';
import type { DeveloperAccount } from '../lib/types';

// ---------------------------------------------------------------------------
// localStorage key for persisted developer_id
// ---------------------------------------------------------------------------

const DEV_ID_KEY = 'arc_developer_id';

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Resolves the current user's developer account.
 *
 * The backend `getDeveloper` expects a `developer_id` (e.g. `dev_abc123`),
 * NOT a `person_id`. There is no endpoint to look up a developer by user_id,
 * so we persist the `developer_id` in localStorage after account creation.
 *
 * Flow:
 *   1. Read `developer_id` from localStorage.
 *   2. If missing -> redirect to /onboarding.
 *   3. If present -> fetch the account.
 *      a. If suspended / missing -> clear storage, redirect to /onboarding.
 *      b. Otherwise -> set developer state.
 */
export function useDeveloper() {
  const { actor } = useAuth();
  const router = useRouter();
  const [developer, setDeveloper] = useState<DeveloperAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!actor) return;

    const storedDevId = localStorage.getItem(DEV_ID_KEY);

    if (!storedDevId) {
      setIsLoading(false);
      router.replace('/onboarding');
      return;
    }

    devApi
      .getDeveloper(storedDevId)
      .then((dev) => {
        if (!dev || dev.account_status === 'suspended') {
          localStorage.removeItem(DEV_ID_KEY);
          router.replace('/onboarding');
          return;
        }
        setDeveloper(dev);
      })
      .catch(() => {
        localStorage.removeItem(DEV_ID_KEY);
        router.replace('/onboarding');
      })
      .finally(() => setIsLoading(false));
  }, [actor, router]);

  return { developer, isLoading };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Persist the developer_id after account creation. */
export function storeDeveloperId(developerId: string) {
  localStorage.setItem(DEV_ID_KEY, developerId);
}

/** Clear the persisted developer_id (logout / account deletion). */
export function clearDeveloperId() {
  localStorage.removeItem(DEV_ID_KEY);
}
