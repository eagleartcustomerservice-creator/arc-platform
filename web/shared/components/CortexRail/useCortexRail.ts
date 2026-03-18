'use client';

import { useContext } from 'react';
import { CortexRailContext, type CortexRailContextValue } from './CortexRailProvider';

export function useCortexRail(): CortexRailContextValue {
  const ctx = useContext(CortexRailContext);
  if (!ctx) throw new Error('useCortexRail must be used within <CortexRailProvider>');
  return ctx;
}
