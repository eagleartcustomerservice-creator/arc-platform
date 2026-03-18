'use client';

import { useState } from 'react';

interface FollowButtonProps {
  personId: string;
  initialFollowing?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function FollowButton({ personId: _personId, initialFollowing = false, size = 'sm', className = '' }: FollowButtonProps) {
  const [following, setFollowing] = useState(initialFollowing);
  const [hovered, setHovered] = useState(false);

  const label = following
    ? hovered ? 'Unfollow' : 'Following'
    : 'Follow';

  const sizeClasses = size === 'sm'
    ? 'px-3 py-1 text-[0.6875rem]'
    : 'px-4 py-1.5 text-xs';

  return (
    <button
      onClick={() => setFollowing(!following)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={[
        'rounded-lg font-medium transition-all',
        sizeClasses,
        following
          ? hovered
            ? 'bg-red-500/10 text-red-400 border border-red-500/20'
            : 'bg-arc-bg-3 text-arc-text-2 border border-arc-border-1'
          : 'bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 border border-transparent',
        className,
      ].join(' ')}
    >
      {label}
    </button>
  );
}
