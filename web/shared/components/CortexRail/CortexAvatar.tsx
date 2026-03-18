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
      {/* J letterform */}
      <text
        x="14"
        y="18.5"
        textAnchor="middle"
        fill="var(--arc-gold-1)"
        fontSize="13"
        fontWeight="600"
        fontFamily="var(--arc-font-display)"
      >
        J
      </text>
    </svg>
  );
}
