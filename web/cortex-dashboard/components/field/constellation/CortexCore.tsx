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

      {/* "J" label */}
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        className="text-sm font-bold font-display"
        fill="var(--arc-gold-1)"
      >
        J
      </text>
    </g>
  );
}
