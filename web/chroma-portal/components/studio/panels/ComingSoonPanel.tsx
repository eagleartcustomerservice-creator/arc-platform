'use client';

import { PanelWrapper } from './PanelWrapper';

interface ComingSoonPanelProps {
  title: string;
}

export function ComingSoonPanel({ title }: ComingSoonPanelProps) {
  return (
    <PanelWrapper title={title}>
      <p className="text-[11px] text-arc-text-3 italic">Coming soon</p>
    </PanelWrapper>
  );
}
