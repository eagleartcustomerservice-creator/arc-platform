'use client';

import type { ArtistTier } from '../../lib/foundingArtistTypes';
import { TIER_LABELS, TIER_COLORS } from '../../lib/foundingArtistTypes';

interface Props {
  tier: ArtistTier;
  size?: 'sm' | 'md' | 'lg';
}

export function TierBadge({ tier, size = 'md' }: Props) {
  const sizes = {
    sm: 'px-2 py-0.5 text-[0.625rem]',
    md: 'px-2.5 py-1 text-xs',
    lg: 'px-3 py-1.5 text-sm',
  };

  return (
    <span className={`inline-flex items-center font-semibold rounded-full border ${TIER_COLORS[tier]} ${sizes[size]}`}>
      {TIER_LABELS[tier]}
    </span>
  );
}
