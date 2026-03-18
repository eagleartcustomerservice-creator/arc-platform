'use client';

import { motion } from 'framer-motion';
import type { OrbPosition } from './useConstellationData';

interface AgentOrbProps {
  orb: OrbPosition;
  isFlashing: boolean;
}

const STATUS_COLORS = {
  active: 'var(--arc-gold-1)',
  idle:   'var(--arc-text-3)',
  error:  'var(--arc-danger)',
};

const ORB_RADIUS = 24;
const UTIL_RADIUS = 20;
const UTIL_STROKE = 3;

export function AgentOrb({ orb, isFlashing }: AgentOrbProps) {
  const color = STATUS_COLORS[orb.status];
  const circumference = 2 * Math.PI * UTIL_RADIUS;
  const dashOffset = circumference * (1 - orb.utilization);

  return (
    <motion.g
      initial={{ opacity: 0, scale: 0.5 }}
      animate={{
        opacity: 1,
        scale: 1,
        x: orb.x,
        y: orb.y,
      }}
      transition={{ type: 'spring', stiffness: 80, damping: 15 }}
    >
      {/* Dispatch flash ring */}
      {isFlashing && (
        <motion.circle
          r={ORB_RADIUS + 8}
          fill="none"
          stroke="var(--arc-gold-1)"
          strokeWidth={2}
          initial={{ opacity: 0.8, scale: 0.8 }}
          animate={{ opacity: 0, scale: 1.6 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      )}

      {/* Background circle */}
      <circle
        r={ORB_RADIUS}
        fill="var(--arc-bg-2)"
        stroke="var(--arc-border-1)"
        strokeWidth={1}
      />

      {/* Utilization arc (rotated -90deg to start from top) */}
      <g style={{ transform: 'rotate(-90deg)' }}>
        {/* Track */}
        <circle
          r={UTIL_RADIUS}
          fill="none"
          stroke="var(--arc-border-1)"
          strokeWidth={UTIL_STROKE}
        />
        {/* Fill */}
        <motion.circle
          r={UTIL_RADIUS}
          fill="none"
          stroke={color}
          strokeWidth={UTIL_STROKE}
          strokeLinecap="round"
          strokeDasharray={circumference}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ type: 'spring', stiffness: 60, damping: 15 }}
        />
      </g>

      {/* Inner glow for active */}
      {orb.status === 'active' && (
        <motion.circle
          r={12}
          fill={color}
          opacity={0.08}
          animate={{ opacity: [0.05, 0.15, 0.05] }}
          transition={{ duration: 2, repeat: Infinity }}
        />
      )}

      {/* Agent type label */}
      <text
        textAnchor="middle"
        dominantBaseline="central"
        className="text-[10px] font-semibold uppercase tracking-wider"
        fill={orb.status === 'active' ? 'var(--arc-gold-1)' : 'var(--arc-text-2)'}
        y={-2}
      >
        {orb.label}
      </text>

      {/* Active task count badge */}
      {orb.activeTasks > 0 && (
        <g transform="translate(14, -18)">
          <circle r={8} fill="var(--arc-gold-1)" />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            className="text-[9px] font-bold"
            fill="var(--arc-black)"
          >
            {orb.activeTasks}
          </text>
        </g>
      )}

      {/* Utilization % below */}
      <text
        textAnchor="middle"
        dominantBaseline="central"
        className="text-[9px] font-mono tabular-nums"
        fill="var(--arc-text-3)"
        y={10}
      >
        {Math.round(orb.utilization * 100)}%
      </text>
    </motion.g>
  );
}
