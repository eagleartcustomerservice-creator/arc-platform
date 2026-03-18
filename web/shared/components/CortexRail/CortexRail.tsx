'use client';

import { useCortexRail } from './useCortexRail';
import { CortexCollapsedStrip } from './CortexCollapsedStrip';
import { CortexExpandedPanel } from './CortexExpandedPanel';

export function CortexRail() {
  const { mode } = useCortexRail();

  if (mode === 'hidden') return null;
  if (mode === 'collapsed') return <CortexCollapsedStrip />;
  return <CortexExpandedPanel />;
}
