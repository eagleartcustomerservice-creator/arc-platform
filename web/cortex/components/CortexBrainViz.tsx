'use client';

import { useRef, useEffect, useState, useCallback, memo } from 'react';
import { InteractiveBrain } from './tesseract/InteractiveBrain';
import { useBreathing } from '../lib/tesseract/useBreathing';
import { useThoughtPool } from '../lib/tesseract/useThoughtPool';
import { SUBSYSTEM_GROUP, GROUP_COLORS, type RainColumn, type ThoughtFragment } from '../lib/tesseract/types';
import { useModuleStatsCortex } from '../hooks/useModuleStatsCortex';
import { usePortalHealth } from '../hooks/usePortalHealth';

interface CortexBrainVizProps {
  active: boolean;
  streamText?: string;
  /** Show the 3D cube. When false, only the matrix rain renders. Default true. */
  showCube?: boolean;
  eventStream?: {
    events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
    latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
  };
  /** Whether the chat bar is visible — controls shift up to avoid overlap */
  chatBarVisible?: boolean;
  /** External portal overlay canvas ref (rendered above sidebar/rail) */
  portalCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  /** Daylight mode — boosts star/matrix contrast for outdoor visibility */
  daylight?: boolean;
}

/* ── Palette ───────────────────────────────────────────── */
const C      = [34, 211, 238] as const;   // cyan-400  (matrix rain)
const C_BR   = [103, 232, 249] as const;  // cyan-300  (matrix lead glyphs)
const G      = [214, 177, 94] as const;   // arc-gold-1 (particles)
const GLYPHS = 'CORTEX01アイウエオカキクケコサシスセソタチツテトナニヌネノ≡∑∏∫∂√∞≈≠±∇∆∈⊂∧∨¬⊕⊗λμσΩπφψ';

/* ────────────────────────────────────────────────────────
   Matrix Rain with 3D Depth — fills the entire canvas
   ──────────────────────────────────────────────────────── */
function useMatrixRain(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  intensity: number,
  _ready?: boolean,
  thoughtPoolRef?: React.RefObject<{ getFragment(): ThoughtFragment | null; ratio: number } | null>,
  colsRef?: React.MutableRefObject<RainColumn[]>,
  daylightRef?: React.RefObject<boolean>,
) {
  // Column state: { y: vertical position, z: depth (0-1, 1=closest to viewer) }
  const cols = useRef<RainColumn[]>([]);
  const raf  = useRef(0);

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const fs = 13;          // character size / fall-speed unit (unchanged)
    const colSpacing = 17;  // wider column spacing → ~25% fewer streams
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.ceil(w / colSpacing);
      if (cols.current.length !== n) {
        cols.current = Array.from({ length: n }, () => ({
          y: Math.random() * h / fs,
          z: Math.random() * 0.6 + 0.25,
          streak: [] as import('../lib/tesseract/types').StreakChar[],
          streakLen: 3 + Math.floor(Math.random() * 10), // 3-12 chars per streak
        }));
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let last = 0;
    const draw = (t: number) => {
      const iv = active ? 35 : 70;
      if (t - last < iv) { raf.current = requestAnimationFrame(draw); return; }
      last = t;

      // Full clear to deep black — no smoky trail, clean space-like background
      ctx.clearRect(0, 0, w, h);

      // Render characters sorted by depth (far to near for proper layering)
      const indices = Array.from({ length: cols.current.length }, (_, i) => i)
        .sort((a, b) => cols.current[a].z - cols.current[b].z);

      for (const i of indices) {
        const col = cols.current[i];
        const z = col.z;

        // Perspective scaling
        const scale = 0.15 + z * z * 1.1;
        const scaledFs = fs * scale;
        ctx.font = `${Math.floor(scaledFs)}px 'JetBrains Mono',monospace`;

        // Generate new character for this frame
        let ch: string;
        if (col.isThought && col.chars && col.charIndex !== undefined) {
          if (col.charIndex < col.chars.length) {
            ch = col.chars[col.charIndex];
          } else {
            ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          }
          col.charIndex++;
        } else {
          ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }

        // Push new character onto streak buffer
        if (!col.streak) { col.streak = []; col.streakLen = 3 + Math.floor(Math.random() * 10); }
        col.streak.unshift({ ch, y: col.y, age: 0, isThought: !!col.isThought });

        // Age all entries and trim to streak length
        for (const s of col.streak) s.age++;
        if (col.streak.length > col.streakLen) {
          col.streak.length = col.streakLen;
        }

        // Horizontal perspective convergence
        const centerX = w / 2;
        const normalX = i * colSpacing + (colSpacing - scaledFs) / 2;
        const perspective = z < 0.6 ? (0.6 - z) * 0.3 : 0;
        const xOffset = (normalX - centerX) * (1 - perspective);
        const x = centerX + xOffset;

        // Depth opacity base
        const depthOpacity = col.frozen ? 1.0 : (0.03 + z * z * 0.97);

        // Draw ALL streak characters — newest bright, older fade out cleanly
        for (let si = 0; si < col.streak.length; si++) {
          const s = col.streak[si];
          const sy = s.y * fs;

          // Fade by age: newest (age=1) is full brightness, oldest fades to 0
          const ageFade = Math.max(0, 1 - (s.age - 1) / col.streakLen);
          const br = (active
            ? (0.6 + intensity * 0.3) * depthOpacity
            : 0.5 * depthOpacity) * ageFade;

          if (br < 0.01) continue; // skip invisible chars

          const dl = daylightRef?.current ?? false;
          const dlMult = dl ? 1.5 : 1.0;
          const isHead = si === 0; // newest character is the "head"
          if (isHead) {
            const headBr = Math.min(1, (br + 0.3 + z * 0.2) * dlMult);
            if (s.isThought) {
              ctx.fillStyle = `rgba(128,240,255,${headBr})`;
            } else {
              ctx.fillStyle = `rgba(${C_BR[0]},${C_BR[1]},${C_BR[2]},${headBr})`;
            }
          } else if (s.isThought) {
            ctx.fillStyle = `rgba(128,240,255,${Math.min(1, (br + 0.05) * dlMult)})`;
          } else {
            ctx.fillStyle = `rgba(${C[0]},${C[1]},${C[2]},${Math.min(1, br * dlMult)})`;
          }
          ctx.fillText(s.ch, x, sy);
        }

        // Movement per frame varies by depth
        const baseMoveSpeed = active ? 0.6 + Math.random() * 0.5 : 0.25 + Math.random() * 0.2;
        const depthSpeedMult = 0.15 + z * z * 2.0;
        const moveSpeed = baseMoveSpeed * depthSpeedMult;

        if (!col.frozen) {
          col.y += moveSpeed;

          const depthWander = (Math.random() - 0.5) * 0.04;
          col.z = Math.max(0.05, Math.min(1, col.z + depthWander));

          if (col.y > h / fs && Math.random() > 0.975) {
            col.y = -1;
            col.z = Math.random() * 0.6 + 0.25;
            col.streak = []; // reset streak on column reset
            col.streakLen = 3 + Math.floor(Math.random() * 10);
            // Roll for thought column on reset
            const pool = thoughtPoolRef?.current;
            if (pool && Math.random() < pool.ratio) {
              const fragment = pool.getFragment();
              if (fragment) {
                col.isThought = true;
                col.fragment = fragment;
                col.chars = fragment.text.split('');
                col.charIndex = 0;
              } else {
                col.isThought = false;
                col.fragment = undefined;
                col.chars = undefined;
              }
            } else {
              col.isThought = false;
              col.fragment = undefined;
              col.chars = undefined;
            }
          }
        }
      }

      if (colsRef) colsRef.current = cols.current;

      raf.current = requestAnimationFrame(draw);
    };
    raf.current = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener('resize', resize); };
  }, [ref, active, intensity, _ready]);
}

/* ────────────────────────────────────────────────────────
   Neural Particles
   ──────────────────────────────────────────────────────── */
function useParticles(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  _ready?: boolean,
  intensitiesRef?: React.RefObject<Float32Array | null>,
  daylightRef?: React.RefObject<boolean>,
) {
  const pts = useRef<Array<{x:number;y:number;vx:number;vy:number;life:number;max:number;s:number;group:number}>>([]);
  const raf = useRef(0);

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Tesseract center and containment radius — particles stay inside
    const tcx = () => w / 2;
    const tcy = () => h * 0.46;
    const bound = 90; // containment radius matching tesseract scale

    function pickGroup(): number {
      const ints = intensitiesRef?.current;
      if (!ints) return Math.floor(Math.random() * 4);
      let sum = 0;
      const activeSubs: number[] = [];
      for (let i = 0; i < 16; i++) {
        if (ints[i] > 0.2) { activeSubs.push(i); sum += ints[i]; }
      }
      if (activeSubs.length === 0) return Math.floor(Math.random() * 4);
      let r = Math.random() * sum;
      for (const idx of activeSubs) {
        r -= ints[idx];
        if (r <= 0) return SUBSYSTEM_GROUP[idx];
      }
      return SUBSYSTEM_GROUP[activeSubs[activeSubs.length - 1]];
    }

    const spawn = () => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * bound * 0.8;
      return { x: tcx()+Math.cos(a)*r, y: tcy()+Math.sin(a)*r, vx: (Math.random()-0.5)*1.2, vy: (Math.random()-0.5)*1.2, life: 0, max: 80+Math.random()*120, s: 1+Math.random()*2, group: pickGroup() };
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const maxPts = active ? 70 : 30;
      const spawnRate = active ? 3 : 1;
      if (pts.current.length < maxPts) {
        for (let i = 0; i < spawnRate; i++) pts.current.push(spawn());
      }
      const cx = tcx(), cy = tcy();
      const alive: typeof pts.current = [];
      for (const p of pts.current) {
        // Soft boundary — pull back toward center when near edge
        const dx2 = p.x - cx, dy2 = p.y - cy;
        const dist = Math.sqrt(dx2 * dx2 + dy2 * dy2);
        if (dist > bound * 0.6) {
          const pull = ((dist - bound * 0.6) / (bound * 0.4)) * 0.15;
          p.vx -= (dx2 / dist) * pull;
          p.vy -= (dy2 / dist) * pull;
        }
        p.x += p.vx; p.y += p.vy; p.life++;
        if (p.life > p.max) continue;
        const prog = p.life / p.max;
        const a = prog < 0.15 ? prog / 0.15 : 1 - (prog - 0.15) / 0.85;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI*2);
        const c = GROUP_COLORS[p.group];
        const pdl = daylightRef?.current ?? false;
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${pdl ? Math.min(1, a*1.2) : a*0.8})`; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s*4, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${pdl ? a*0.18 : a*0.08})`; ctx.fill();
        alive.push(p);
      }
      for (let i = 0; i < alive.length; i++) {
        for (let j = i+1; j < alive.length; j++) {
          const dx = alive[i].x-alive[j].x, dy = alive[i].y-alive[j].y;
          const d = Math.sqrt(dx*dx+dy*dy);
          if (d < 90) {
            const ca = GROUP_COLORS[alive[i].group];
            const cb = GROUP_COLORS[alive[j].group];
            const mr = (ca[0] + cb[0]) >> 1;
            const mg = (ca[1] + cb[1]) >> 1;
            const mb = (ca[2] + cb[2]) >> 1;
            ctx.beginPath(); ctx.moveTo(alive[i].x, alive[i].y); ctx.lineTo(alive[j].x, alive[j].y);
            ctx.strokeStyle = `rgba(${mr},${mg},${mb},${(1-d/90)*(daylightRef?.current ? 0.4 : 0.2)})`; ctx.lineWidth = 0.5; ctx.stroke();
          }
        }
      }
      pts.current = alive;
      raf.current = requestAnimationFrame(draw);
    };
    raf.current = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener('resize', resize); };
  }, [ref, active, _ready]);
}

/* ────────────────────────────────────────────────────────
   Main Component — fills its parent container entirely
   ──────────────────────────────────────────────────────── */
function CortexBrainVizInner({ active, streamText = '', showCube = true, eventStream, chatBarVisible = false, portalCanvasRef, daylight = false }: CortexBrainVizProps) {
  const starfieldRef = useRef<HTMLCanvasElement>(null);
  const matrixRef = useRef<HTMLCanvasElement>(null);
  const particleRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const daylightRef = useRef(daylight);
  useEffect(() => { daylightRef.current = daylight; }, [daylight]);

  const hoveredThoughtRef = useRef<{ fragment: ThoughtFragment; x: number; y: number } | null>(null);
  const autoShownRef = useRef<ThoughtFragment | null>(null);
  const autoHideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cardRef = useRef<HTMLDivElement>(null);
  const containerDivRef = useRef<HTMLDivElement>(null);
  const colsExternalRef = useRef<RainColumn[]>([]);
  const intensitiesRef = useRef(new Float32Array(20));

  useEffect(() => setReady(true), []);

  // Starfield — realistic stars with radial glow, color temperature, diffraction spikes
  useEffect(() => {
    const cvs = starfieldRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    // Star color temperatures — warm to cool like real stars
    const STAR_COLORS = [
      [255, 210, 160],  // warm orange-white (K-type)
      [255, 240, 220],  // warm white (G-type, sun-like)
      [240, 245, 255],  // pure white (F-type)
      [210, 225, 255],  // cool blue-white (A-type)
      [180, 200, 255],  // blue (B-type)
      [160, 185, 255],  // deep blue (O-type)
    ];

    interface Star {
      x: number; y: number;
      radius: number;          // core radius
      glowRadius: number;      // outer glow extent
      baseAlpha: number;
      color: number[];         // RGB
      hasDiffraction: boolean; // cross-shaped spikes
      twinklePhase: number;
      twinkleSpeed: number;
    }

    let stars: Star[] = [];
    let w = 0, h = 0;
    let raf = 0;

    const initStars = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      stars = [];
      for (let i = 0; i < 500; i++) {
        const roll = Math.random();
        // Distribution: many tiny dim, few large bright
        const isBright = roll < 0.12;
        const isMedium = roll < 0.35 && !isBright;
        const radius = isBright ? 1.2 + Math.random() * 1.3
                     : isMedium ? 0.5 + Math.random() * 0.7
                     : 0.2 + Math.random() * 0.4;

        const color = STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)];

        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          radius,
          glowRadius: radius * (isBright ? 6 : isMedium ? 3.5 : 2),
          baseAlpha: isBright ? 0.7 + Math.random() * 0.3
                   : isMedium ? 0.3 + Math.random() * 0.3
                   : 0.1 + Math.random() * 0.2,
          color,
          hasDiffraction: isBright && Math.random() < 0.6, // 60% of bright stars get spikes
          twinklePhase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.3 + Math.random() * 2.0,
        });
      }
    };

    const drawStar = (star: Star, alpha: number, isSparkle: boolean) => {
      const { x, y, color } = star;
      const dl = daylightRef.current;
      const dlMult = dl ? 1.8 : 1.0;
      const boostedAlpha = Math.min(1, alpha * dlMult);
      const r = isSparkle ? star.radius * 1.5 : star.radius;
      const gr = isSparkle ? star.glowRadius * 1.4 : star.glowRadius;
      const [cr, cg, cb] = color;

      // Outer glow — soft radial gradient, wider and stronger in daylight
      const glow = ctx.createRadialGradient(x, y, 0, x, y, gr);
      glow.addColorStop(0, `rgba(${cr},${cg},${cb},${(boostedAlpha * (dl ? 0.55 : 0.3)).toFixed(3)})`);
      glow.addColorStop(0.3, `rgba(${cr},${cg},${cb},${(boostedAlpha * (dl ? 0.18 : 0.08)).toFixed(3)})`);
      glow.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.beginPath();
      ctx.arc(x, y, gr, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();

      // Core — bright white-hot center with color fringe
      const core = ctx.createRadialGradient(x, y, 0, x, y, r * 1.5);
      core.addColorStop(0, `rgba(255,255,255,${Math.min(1, boostedAlpha * 1.2).toFixed(3)})`);
      core.addColorStop(0.4, `rgba(${cr},${cg},${cb},${Math.min(1, boostedAlpha * 0.9).toFixed(3)})`);
      core.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();

      // Diffraction spikes — always on in daylight; 60% chance otherwise
      if ((star.hasDiffraction || isSparkle || dl) && r > 0.8) {
        const spikeLen = isSparkle ? gr * 1.2 : gr * 0.8;
        const spikeAlpha = boostedAlpha * (isSparkle ? 0.6 : dl ? 0.45 : 0.25);
        ctx.strokeStyle = `rgba(${cr},${cg},${cb},${spikeAlpha.toFixed(3)})`;
        ctx.lineWidth = isSparkle ? 0.8 : 0.5;

        // Vertical spike
        ctx.beginPath();
        ctx.moveTo(x, y - spikeLen);
        ctx.lineTo(x, y + spikeLen);
        ctx.stroke();

        // Horizontal spike
        ctx.beginPath();
        ctx.moveTo(x - spikeLen, y);
        ctx.lineTo(x + spikeLen, y);
        ctx.stroke();

        // Diagonal spikes (45°) — shorter, fainter
        if (isSparkle) {
          const diagLen = spikeLen * 0.5;
          const diagAlpha = spikeAlpha * 0.5;
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${diagAlpha.toFixed(3)})`;
          ctx.lineWidth = 0.4;
          ctx.beginPath();
          ctx.moveTo(x - diagLen, y - diagLen);
          ctx.lineTo(x + diagLen, y + diagLen);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + diagLen, y - diagLen);
          ctx.lineTo(x - diagLen, y + diagLen);
          ctx.stroke();
        }
      }
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const time = t * 0.001;

      for (const star of stars) {
        // Smooth twinkle — slow sine modulation
        const twinkle = 0.5 + 0.5 * Math.sin(time * star.twinkleSpeed + star.twinklePhase);
        const alpha = star.baseAlpha * (0.5 + twinkle * 0.5);

        // Rare sparkle flash — more frequent in daylight so they're noticeable
        const isSparkle = Math.random() < (daylightRef.current ? 0.002 : 0.001);
        const finalAlpha = isSparkle ? Math.min(1, alpha + 0.4) : alpha;

        drawStar(star, finalAlpha, isSparkle);
      }

      raf = requestAnimationFrame(draw);
    };

    initStars();
    raf = requestAnimationFrame(draw);
    const onResize = () => initStars();
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [ready]);

  const intensity = Math.min(1, (streamText.length || 0) / 200);

  // Thought pool — owns taskCount derivation + fragment pool
  const thoughtPoolRef = useThoughtPool(eventStream);

  // Breathing — reads taskCount from thought pool
  const breathingRef = useBreathing(
    thoughtPoolRef.current?.taskCount ?? 0,
    active,
  );
  const moduleStatsRef = useModuleStatsCortex();
  const portalHealthRef = usePortalHealth();

  // Pass `ready` so effects re-fire once the canvas refs are attached to the DOM
  useMatrixRain(matrixRef, active, intensity, ready, thoughtPoolRef, colsExternalRef, daylightRef);
  useParticles(particleRef, active, ready, intensitiesRef, daylightRef);

  /* ── Card positioning helper ── */
  const positionCard = useCallback((colIdx: number) => {
    const card = cardRef.current;
    const container = containerDivRef.current;
    if (!card || !container) return;
    const rect = container.getBoundingClientRect();
    const fs = 13;
    const colX = colIdx * fs + fs / 2;
    const cardW = 280, cardH = 110;
    const brainCx = rect.width / 2;
    const brainCy = rect.height * 0.46;
    const dx = colX - brainCx;
    const normalized = Math.max(-1, Math.min(1, dx / (brainCx * 0.65)));
    const angle = -Math.PI / 2 + normalized * (Math.PI / 4);
    const radius = 190;
    const bubbleX = brainCx + Math.cos(angle) * radius;
    const bubbleY = brainCy + Math.sin(angle) * radius;
    const left = Math.max(8, Math.min(bubbleX - cardW / 2, rect.width - cardW - 8));
    const top  = Math.max(8, Math.min(bubbleY - cardH / 2, rect.height - cardH - 8));
    card.style.left = `${left}px`;
    card.style.top  = `${top}px`;
  }, []);

  const populateCard = useCallback((fragment: ThoughtFragment) => {
    const card = cardRef.current;
    if (!card) return;
    const typeEl = card.querySelector('.thought-type') as HTMLElement;
    const textEl = card.querySelector('.thought-text') as HTMLElement;
    const metaEl = card.querySelector('.thought-meta') as HTMLElement;
    if (typeEl) {
      const colors: Record<string, string> = {
        task: '#d4a03c', goal: '#67e8f9', agent: '#4ade80',
        event: '#ccc', learning: '#a78bfa', entity: '#67e8f9',
      };
      typeEl.textContent = fragment.type.toUpperCase();
      typeEl.style.color = colors[fragment.type] ?? '#ccc';
    }
    if (textEl) textEl.textContent = fragment.text;
    if (metaEl) {
      const ago = Math.round((Date.now() - fragment.timestamp) / 1000);
      const timeStr = ago < 60 ? `${ago}s ago` : `${Math.round(ago / 60)}m ago`;
      metaEl.textContent = fragment.status ? `${fragment.status} · ${timeStr}` : timeStr;
    }
  }, []);

  const showCard = useCallback((opacity: '0' | '1', clickable: boolean) => {
    const card = cardRef.current;
    if (!card) return;
    card.style.opacity = opacity;
    card.style.pointerEvents = clickable ? 'auto' : 'none';
  }, []);

  /* ── Auto-show interval — surfaces random thought bubbles every ~8s ── */
  useEffect(() => {
    if (!ready) return;
    const interval = setInterval(() => {
      // Don't interrupt user hover
      if (hoveredThoughtRef.current) return;
      const cols = colsExternalRef.current;
      const thoughtCols = cols
        .map((col, i) => ({ col, i }))
        .filter(({ col }) => col.isThought && col.fragment);
      if (thoughtCols.length === 0) return;
      const { col, i } = thoughtCols[Math.floor(Math.random() * thoughtCols.length)];
      const fragment = col.fragment!;
      autoShownRef.current = fragment;
      col.frozen = true;
      positionCard(i);
      populateCard(fragment);
      showCard('1', true);
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = setTimeout(() => {
        if (hoveredThoughtRef.current) return; // user took over
        autoShownRef.current = null;
        col.frozen = false;
        showCard('0', false);
      }, 5000);
    }, 8000);
    return () => {
      clearInterval(interval);
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    };
  }, [ready, positionCard, populateCard, showCard]);

  /* ── Event handlers for thought column interaction ── */

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const container = containerDivRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // Skip if within 600x600 center stage
    const stageW = 600, stageH = 600;
    const stageLeft = (rect.width - stageW) / 2;
    const stageTop = (rect.height - stageH) / 2;
    if (mx >= stageLeft && mx <= stageLeft + stageW && my >= stageTop && my <= stageTop + stageH) {
      if (hoveredThoughtRef.current) {
        hoveredThoughtRef.current = null;
        // Only hide if there's no auto-shown card still running
        if (!autoShownRef.current) showCard('0', false);
        for (const col of colsExternalRef.current) col.frozen = false;
      }
      return;
    }

    const fs = 13;
    let found = false;
    for (let colIdx = 0; colIdx < colsExternalRef.current.length; colIdx++) {
      const col = colsExternalRef.current[colIdx];
      if (!col.isThought || !col.fragment) continue;
      const colX = colIdx * fs + fs / 2;
      if (Math.abs(mx - colX) < 16 && my > 0 && my < rect.height) {
        // Cancel any pending auto-hide — user is hovering now
        if (autoHideTimerRef.current) { clearTimeout(autoHideTimerRef.current); autoHideTimerRef.current = undefined; }
        autoShownRef.current = null;
        col.frozen = true;
        hoveredThoughtRef.current = { fragment: col.fragment, x: mx, y: my };
        found = true;
        positionCard(colIdx);
        populateCard(col.fragment);
        showCard('1', true);
        break;
      }
    }

    if (!found && hoveredThoughtRef.current) {
      hoveredThoughtRef.current = null;
      if (!autoShownRef.current) showCard('0', false);
      for (const col of colsExternalRef.current) col.frozen = false;
    }
  }, [positionCard, populateCard, showCard]);

  const handleMouseLeave = useCallback(() => {
    hoveredThoughtRef.current = null;
    // Don't hide if an auto-shown card is still on its timer
    if (!autoShownRef.current) showCard('0', false);
    for (const col of colsExternalRef.current) col.frozen = false;
  }, [showCard]);

  const handleClick = useCallback(() => {
    const fragment = hoveredThoughtRef.current?.fragment ?? autoShownRef.current;
    if (!fragment) return;
    if (fragment.type === 'task' && fragment.entityId) {
      import('@arc/shared/lib/api-client').then(({ api }) => {
        api.cortex.taskDetail(fragment.entityId!).then(r => console.log('[Cortex Thought]', r));
      });
    } else if (fragment.type === 'goal' && fragment.entityId) {
      import('@arc/shared/lib/api-client').then(({ api }) => {
        api.cortex.goalsList(fragment.entityId).then(r => console.log('[Cortex Thought]', r));
      });
    }
    // Dismiss after click
    autoShownRef.current = null;
    if (autoHideTimerRef.current) { clearTimeout(autoHideTimerRef.current); autoHideTimerRef.current = undefined; }
    showCard('0', false);
  }, [showCard]);

  if (!ready) return null;

  return (
    <div
      ref={containerDivRef}
      className="relative w-full h-full select-none overflow-hidden"
      style={{ background: daylight ? '#080910' : '#020204', transition: 'background 0.6s ease' }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
    >
      {/* Matrix rain — full bleed background */}
      <canvas
        ref={matrixRef}
        className="absolute inset-0 w-full h-full"
        style={{ opacity: active ? 1 : 0.85, transition: 'opacity 0.6s ease' }}
      />

      {/* Starfield — static layer above rain, drawn once, pointer-transparent */}
      <canvas
        ref={starfieldRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ opacity: daylight ? 1.0 : 0.8, transition: 'opacity 0.6s ease' }}
      />

      {/* Full-bleed center stage — brain + portal orbit fill entire viewport */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="relative w-full h-full pointer-events-auto">
          <InteractiveBrain
            active={active}
            intensity={intensity}
            showCube={showCube}
            eventStream={eventStream}
            breathingRef={breathingRef}
            intensitiesRef={intensitiesRef}
            moduleStatsRef={moduleStatsRef}
            portalHealthRef={portalHealthRef}
            chatBarVisible={chatBarVisible}
            portalCanvasRef={portalCanvasRef}
          />
          <canvas
            ref={particleRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              opacity: showCube ? (active ? 1 : 0.6) : 0,
              transition: 'opacity 0.6s ease',
            }}
          />
        </div>
      </div>

      {/* Thought context card */}
      <div
        ref={cardRef}
        style={{
          position: 'absolute',
          opacity: 0,
          maxWidth: 280,
          background: 'rgba(10,10,20,0.92)',
          border: '1px solid rgba(214,177,94,0.4)',
          borderRadius: 8,
          padding: '10px 14px',
          pointerEvents: 'none',
          zIndex: 50,
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
          cursor: 'pointer',
          transition: 'opacity 0.4s ease',
        }}
      >
        <div className="thought-type" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.05em', marginBottom: 4 }} />
        <div className="thought-text" style={{ color: '#e2e8f0', lineHeight: 1.4, marginBottom: 6 }} />
        <div className="thought-meta" style={{ color: '#888', fontSize: 10 }} />
      </div>
    </div>
  );
}

const CortexBrainViz = memo(CortexBrainVizInner);
export default CortexBrainViz;
