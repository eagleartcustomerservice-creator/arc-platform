'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'arc-daylight-mode';

export function useDaylightMode() {
  const [daylight, setDaylight] = useState(false);

  useEffect(() => {
    // Initialize from persisted preference
    const stored = localStorage.getItem(STORAGE_KEY) === 'true';
    setDaylight(stored);
    document.documentElement.setAttribute('data-theme', stored ? 'daylight' : 'dark');

    // Each instance independently watches the attribute — no cross-component events
    const observer = new MutationObserver(() => {
      const next = document.documentElement.getAttribute('data-theme') === 'daylight';
      setDaylight(next);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const next = document.documentElement.getAttribute('data-theme') !== 'daylight';
    document.documentElement.setAttribute('data-theme', next ? 'daylight' : 'dark');
    localStorage.setItem(STORAGE_KEY, String(next));
    // MutationObserver fires as a microtask after React finishes — setDaylight is safe there
  };

  return { daylight, toggle };
}
