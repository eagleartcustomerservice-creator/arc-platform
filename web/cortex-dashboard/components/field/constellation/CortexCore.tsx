'use client';

import { motion } from 'framer-motion';

interface CortexCoreProps {
  cx: number;
  cy: number;
  isActive: boolean;
}

export function CortexCore({ cx, cy, isActive }: CortexCoreProps) {
  return (
    <g>
      {/* Outer glow ring */}
      <motion.circle
        cx={cx}
        cy={cy}
        r={28}
        fill="none"
        stroke="var(--arc-gold-1)"
        strokeWidth={1.5}
        opacity={0.3}
        animate={isActive ? {
          r: [28, 34, 28],
          opacity: [0.3, 0.1, 0.3],
        } : {}}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Core circle */}
      <motion.circle
        cx={cx}
        cy={cy}
        r={22}
        fill="var(--arc-bg-2)"
        stroke="var(--arc-gold-1)"
        strokeWidth={2}
        animate={isActive ? {
          strokeOpacity: [1, 0.5, 1],
        } : { strokeOpacity: 0.6 }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Inner glow */}
      <circle
        cx={cx}
        cy={cy}
        r={14}
        fill="var(--arc-gold-dim)"
      />

      {/* Decahedron icon centered at (cx, cy) */}
      <g transform={`translate(${cx - 14}, ${cy - 14})`}>
        <path d="M14 7L18.1 8.3L20.7 11.8L20.7 16.2L18.1 19.7L14 21L9.9 19.7L7.3 16.2L7.3 11.8L9.9 8.3Z" stroke="var(--arc-gold-1)" strokeWidth="1.25" strokeLinejoin="round" fill="none" />
        <line x1="14" y1="14" x2="14"   y2="7"    stroke="var(--arc-gold-1)" strokeWidth="1" opacity="0.8" />
        <line x1="14" y1="14" x2="20.7" y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="1" opacity="0.8" />
        <line x1="14" y1="14" x2="18.1" y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="1" opacity="0.8" />
        <line x1="14" y1="14" x2="9.9"  y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="1" opacity="0.8" />
        <line x1="14" y1="14" x2="7.3"  y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="1" opacity="0.8" />
        <circle cx="14" cy="14" r="1.5" fill="var(--arc-gold-1)" />
      </g>
    </g>
  );
}
