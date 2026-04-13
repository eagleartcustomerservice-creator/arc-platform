'use client';

export function CortexAvatar({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Gold ring */}
      <circle cx="14" cy="14" r="13" stroke="var(--arc-gold-1)" strokeWidth="1.5" fill="none" />
      {/* Inner dark circle */}
      <circle cx="14" cy="14" r="11" fill="var(--arc-bg-2)" />
      {/* Decahedron icon — decagon outline + 5 spokes suggesting 3D faces */}
      <path
        d="M14 7L18.1 8.3L20.7 11.8L20.7 16.2L18.1 19.7L14 21L9.9 19.7L7.3 16.2L7.3 11.8L9.9 8.3Z"
        stroke="var(--arc-gold-1)"
        strokeWidth="1"
        strokeLinejoin="round"
        fill="none"
      />
      <line x1="14" y1="14" x2="14"   y2="7"    stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
      <line x1="14" y1="14" x2="20.7" y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
      <line x1="14" y1="14" x2="18.1" y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
      <line x1="14" y1="14" x2="9.9"  y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
      <line x1="14" y1="14" x2="7.3"  y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
      <circle cx="14" cy="14" r="1.2" fill="var(--arc-gold-1)" />
    </svg>
  );
}
