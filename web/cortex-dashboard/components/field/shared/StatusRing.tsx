'use client';

import { motion } from 'framer-motion';

interface StatusRingProps {
  /** 0–1 utilization fraction */
  utilization: number;
  /** Outer radius */
  radius?: number;
  /** Ring stroke width */
  strokeWidth?: number;
  /** Status determines ring color */
  status: 'active' | 'idle' | 'error';
  className?: string;
}

const RING_COLORS: Record<StatusRingProps['status'], string> = {
  active: 'var(--arc-gold-1)',
  idle:   'var(--arc-text-3)',
  error:  'var(--arc-danger)',
};

export function StatusRing({ utilization, radius = 32, strokeWidth = 3, status, className = '' }: StatusRingProps) {
  const size = radius * 2;
  const center = radius;
  const r = radius - strokeWidth / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - Math.min(Math.max(utilization, 0), 1));
  const color = RING_COLORS[status];

  return (
    <svg width={size} height={size} className={className} style={{ transform: 'rotate(-90deg)' }}>
      {/* Background track */}
      <circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke="var(--arc-border-1)"
        strokeWidth={strokeWidth}
      />
      {/* Utilization arc */}
      <motion.circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={{ strokeDashoffset: circumference }}
        animate={{ strokeDashoffset: dashOffset }}
        transition={{ type: 'spring', stiffness: 60, damping: 15 }}
      />
    </svg>
  );
}
