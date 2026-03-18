'use client';

import { useRef, useEffect, useCallback, useState } from 'react';

interface CortexBrainVizProps {
  active: boolean;
  /** Optional text being streamed — drives intensity */
  streamText?: string;
}

/* ── Matrix Characters ──────────────────────────────────── */
const MATRIX_CHARS = 'CORTEX01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン≡≢∑∏∫∂√∞≈≠±×÷∇∆∈∉⊂⊃∧∨¬⊕⊗';
const GOLD_CORE = [214, 177, 94] as const;    // --arc-gold-1
const GOLD_DIM  = [214, 177, 94, 0.12] as const;

/* ── Matrix Rain Canvas ─────────────────────────────────── */
function useMatrixRain(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  intensity: number,
) {
  const columnsRef = useRef<number[]>([]);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
      // Reset columns
      const fontSize = 11;
      const cols = Math.ceil(rect.width / fontSize);
      columnsRef.current = Array.from({ length: cols }, () =>
        Math.random() * rect.height / fontSize,
      );
    };
    resize();
    window.addEventListener('resize', resize);

    const fontSize = 11;
    let lastTime = 0;
    const frameInterval = active ? 45 : 80; // faster when active

    const draw = (time: number) => {
      if (time - lastTime < frameInterval) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }
      lastTime = time;

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;

      // Fade trail — darker when inactive
      const fadeAlpha = active ? 0.04 + intensity * 0.02 : 0.08;
      ctx.fillStyle = `rgba(7, 7, 10, ${fadeAlpha})`;
      ctx.fillRect(0, 0, w, h);

      ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;

      const columns = columnsRef.current;
      for (let i = 0; i < columns.length; i++) {
        const char = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
        const x = i * fontSize;
        const y = columns[i] * fontSize;

        // Gold tones with varying brightness
        const brightness = active
          ? 0.4 + Math.random() * 0.6 + intensity * 0.2
          : 0.15 + Math.random() * 0.2;
        const alpha = Math.min(1, brightness);

        // Lead character is brighter
        if (Math.random() < 0.08) {
          ctx.fillStyle = `rgba(227, 199, 122, ${alpha})`; // gold-2 bright
          ctx.shadowColor = `rgba(214, 177, 94, 0.8)`;
          ctx.shadowBlur = 6;
        } else {
          ctx.fillStyle = `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${alpha * 0.7})`;
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
        }

        ctx.fillText(char, x, y);

        // Reset column or advance
        if (y > h && Math.random() > 0.975) {
          columns[i] = 0;
        } else {
          columns[i] += active ? 0.8 + Math.random() * 0.6 : 0.3 + Math.random() * 0.2;
        }
      }

      ctx.shadowBlur = 0;
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [canvasRef, active, intensity]);
}

/* ── Data Pulse Particles ───────────────────────────────── */
function useDataPulses(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
) {
  const particlesRef = useRef<Array<{
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    life: number; maxLife: number; size: number;
  }>>([]);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const spawn = () => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const angle = Math.random() * Math.PI * 2;
      const radius = 20 + Math.random() * 40;
      return {
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        z: Math.random() * 100 - 50,
        vx: (Math.random() - 0.5) * 2,
        vy: (Math.random() - 0.5) * 2,
        vz: (Math.random() - 0.5) * 1.5,
        life: 0,
        maxLife: 60 + Math.random() * 120,
        size: 1 + Math.random() * 2,
      };
    };

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);

      if (active && particlesRef.current.length < 60) {
        for (let i = 0; i < 3; i++) particlesRef.current.push(spawn());
      }

      const alive: typeof particlesRef.current = [];
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;
        p.life++;

        if (p.life > p.maxLife) continue;

        const progress = p.life / p.maxLife;
        const alpha = progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8;
        const scale = 1 + p.z / 200;
        const size = p.size * Math.max(0.3, scale);

        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${alpha * 0.6})`;
        ctx.fill();

        // Glow
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${alpha * 0.08})`;
        ctx.fill();

        alive.push(p);
      }

      // Draw connection lines between nearby particles
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const dx = alive[i].x - alive[j].x;
          const dy = alive[i].y - alive[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 80) {
            const lineAlpha = (1 - dist / 80) * 0.15;
            ctx.beginPath();
            ctx.moveTo(alive[i].x, alive[i].y);
            ctx.lineTo(alive[j].x, alive[j].y);
            ctx.strokeStyle = `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${lineAlpha})`;
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        }
      }

      particlesRef.current = alive;
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [canvasRef, active]);
}

/* ── Main Component ─────────────────────────────────────── */
export default function CortexBrainViz({ active, streamText = '' }: CortexBrainVizProps) {
  const matrixCanvasRef = useRef<HTMLCanvasElement>(null);
  const pulseCanvasRef = useRef<HTMLCanvasElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // Intensity derived from stream length (more text = more active)
  const intensity = Math.min(1, (streamText.length || 0) / 200);

  useMatrixRain(matrixCanvasRef, active, intensity);
  useDataPulses(pulseCanvasRef, active);

  if (!mounted) return null;

  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden"
      style={{ perspective: '800px' }}
    >
      {/* Matrix rain background */}
      <canvas
        ref={matrixCanvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ opacity: active ? 0.7 : 0.15 }}
      />

      {/* 3D Cube */}
      <div
        className="relative"
        style={{
          width: 160,
          height: 160,
          transformStyle: 'preserve-3d',
          animation: active
            ? 'cortexCubeRotateActive 8s linear infinite'
            : 'cortexCubeRotateIdle 20s linear infinite',
          transition: 'opacity 0.6s ease',
          opacity: active ? 1 : 0.3,
        }}
      >
        {/* Cube faces */}
        {CUBE_FACES.map((face) => (
          <div
            key={face.name}
            className="absolute inset-0 border"
            style={{
              transform: face.transform,
              borderColor: active
                ? `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${0.4 + intensity * 0.3})`
                : `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.1)`,
              background: active
                ? `radial-gradient(ellipse at center, rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${0.06 + intensity * 0.06}) 0%, transparent 70%)`
                : 'transparent',
              backdropFilter: active ? 'blur(1px)' : 'none',
              transition: 'border-color 0.4s ease, background 0.4s ease',
            }}
          >
            {/* Scanning line */}
            {active && (
              <div
                className="absolute left-0 right-0 h-px"
                style={{
                  background: `linear-gradient(90deg, transparent 0%, rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.6) 50%, transparent 100%)`,
                  animation: 'cortexScanLine 2s ease-in-out infinite',
                  animationDelay: `${face.delay}ms`,
                }}
              />
            )}

            {/* Corner nodes */}
            {CORNER_POSITIONS.map((pos, i) => (
              <div
                key={i}
                className="absolute rounded-full"
                style={{
                  width: 3,
                  height: 3,
                  left: pos[0],
                  top: pos[1],
                  transform: 'translate(-50%, -50%)',
                  background: active
                    ? `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${0.6 + intensity * 0.4})`
                    : `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.2)`,
                  boxShadow: active
                    ? `0 0 6px rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.4)`
                    : 'none',
                  transition: 'background 0.4s ease, box-shadow 0.4s ease',
                }}
              />
            ))}
          </div>
        ))}

        {/* Inner core glow */}
        <div
          className="absolute rounded-full"
          style={{
            width: 24,
            height: 24,
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            background: active
              ? `radial-gradient(circle, rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${0.5 + intensity * 0.4}) 0%, transparent 70%)`
              : `radial-gradient(circle, rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.1) 0%, transparent 70%)`,
            animation: active ? 'cortexCorePulse 1.5s ease-in-out infinite' : 'none',
            transition: 'background 0.6s ease',
          }}
        />
      </div>

      {/* Particle overlay */}
      <canvas
        ref={pulseCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ opacity: active ? 0.8 : 0.1 }}
      />

      {/* Status label */}
      <div
        className="absolute bottom-4 left-0 right-0 text-center transition-opacity duration-500"
        style={{ opacity: active ? 1 : 0.5 }}
      >
        <p className="text-[10px] font-mono tracking-[0.3em] uppercase"
           style={{ color: `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, ${active ? 0.7 : 0.3})` }}>
          {active ? 'processing' : 'standby'}
        </p>
        {active && (
          <div className="flex items-center justify-center gap-1 mt-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="rounded-full"
                style={{
                  width: 2,
                  height: 2 + Math.random() * 8,
                  background: `rgba(${GOLD_CORE[0]}, ${GOLD_CORE[1]}, ${GOLD_CORE[2]}, 0.5)`,
                  animation: `cortexBarPulse 0.6s ease-in-out infinite`,
                  animationDelay: `${i * 100}ms`,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* CSS Keyframes */}
      <style>{`
        @keyframes cortexCubeRotateActive {
          0%   { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
          100% { transform: rotateX(360deg) rotateY(360deg) rotateZ(180deg); }
        }
        @keyframes cortexCubeRotateIdle {
          0%   { transform: rotateX(0deg) rotateY(0deg); }
          100% { transform: rotateX(360deg) rotateY(360deg); }
        }
        @keyframes cortexScanLine {
          0%   { top: 0%; opacity: 0; }
          10%  { opacity: 1; }
          90%  { opacity: 1; }
          100% { top: 100%; opacity: 0; }
        }
        @keyframes cortexCorePulse {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.6; }
          50%      { transform: translate(-50%, -50%) scale(1.8); opacity: 1; }
        }
        @keyframes cortexBarPulse {
          0%, 100% { transform: scaleY(0.3); }
          50%      { transform: scaleY(1); }
        }
      `}</style>
    </div>
  );
}

/* ── Cube geometry ──────────────────────────────────────── */
const CUBE_FACES = [
  { name: 'front',  transform: 'translateZ(80px)',                   delay: 0 },
  { name: 'back',   transform: 'rotateY(180deg) translateZ(80px)',   delay: 300 },
  { name: 'left',   transform: 'rotateY(-90deg) translateZ(80px)',   delay: 600 },
  { name: 'right',  transform: 'rotateY(90deg) translateZ(80px)',    delay: 900 },
  { name: 'top',    transform: 'rotateX(90deg) translateZ(80px)',    delay: 1200 },
  { name: 'bottom', transform: 'rotateX(-90deg) translateZ(80px)',   delay: 1500 },
];

const CORNER_POSITIONS: [string, string][] = [
  ['0%', '0%'],
  ['100%', '0%'],
  ['0%', '100%'],
  ['100%', '100%'],
];
