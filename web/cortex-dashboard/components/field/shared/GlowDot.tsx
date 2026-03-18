'use client';

import { motion } from 'framer-motion';

interface GlowDotProps {
  /** 'active' = gold pulse, 'idle' = dim, 'error' = red, 'connected' = green */
  status: 'active' | 'idle' | 'error' | 'connected';
  size?: number;
  className?: string;
}

const STATUS_COLORS: Record<GlowDotProps['status'], { fill: string; glow: string }> = {
  active:    { fill: 'var(--arc-gold-1)',  glow: 'rgba(214, 177, 94, 0.5)' },
  idle:      { fill: 'var(--arc-text-3)',  glow: 'rgba(107, 110, 128, 0.3)' },
  error:     { fill: 'var(--arc-danger)',  glow: 'rgba(166, 61, 61, 0.5)' },
  connected: { fill: 'var(--arc-success)', glow: 'rgba(45, 138, 94, 0.5)' },
};

export function GlowDot({ status, size = 8, className = '' }: GlowDotProps) {
  const { fill, glow } = STATUS_COLORS[status];
  const isPulsing = status === 'active' || status === 'connected';

  return (
    <span className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
      {isPulsing && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ background: glow }}
          animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: fill }}
      />
    </span>
  );
}
