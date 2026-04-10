// scripts/gen-grain-textures.mjs
// Run from repo root: node scripts/gen-grain-textures.mjs
// Generates 6 procedural 256x256 RGBA grayscale PNGs for grain textures.
// pngjs is a root devDependency — no install needed.
import { createRequire } from 'module';
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(
  __dirname, '..', 'web', 'chroma-artist-portal', 'public', 'builtin', 'textures',
);
const S = 256;

mkdirSync(OUTPUT, { recursive: true });

// Deterministic noise — returns 0..1
function noise(nx, ny, seed) {
  const v = Math.sin(nx * 127.1 + ny * 311.7 + seed * 74.3) * 43758.5453;
  return v - Math.floor(v);
}

// Fractal Brownian Motion: sum of octaves of noise
function fbm(nx, ny, seed, octaves) {
  let val = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += noise(nx * freq, ny * freq, seed + i * 100) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val; // ~0..1
}

function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function writePng(name, fillFn) {
  const png = new PNG({ width: S, height: S, filterType: -1 });
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const v = fillFn(x / S, y / S, x, y);
      png.data[i]     = clamp(v);
      png.data[i + 1] = clamp(v);
      png.data[i + 2] = clamp(v);
      png.data[i + 3] = 255;
    }
  }
  const buf = PNG.sync.write(png);
  writeFileSync(path.join(OUTPUT, name), buf);
  console.log(`  wrote ${name}`);
}

console.log('Generating grain textures →', OUTPUT);

// 1. Rough paper: 4-octave mid-frequency noise, mid-range brightness (paper feel)
writePng('grain_rough_paper.png', (nx, ny) =>
  140 + fbm(nx * 6, ny * 6, 1, 4) * 80,
);

// 2. Coarse canvas: 3-octave low-frequency, full contrast
writePng('grain_canvas_coarse.png', (nx, ny) =>
  fbm(nx * 2.5, ny * 2.5, 2, 3) * 255,
);

// 3. Linen: sine-wave horizontal + vertical fibers with micro noise overlay
writePng('grain_linen.png', (nx, ny) => {
  const h = (Math.sin(ny * S * 0.245) + 1) * 0.5; // ~10 horizontal fibers
  const v = (Math.sin(nx * S * 0.175) + 1) * 0.5; // ~7 vertical fibers
  const micro = noise(nx * 128, ny * 128, 3) * 0.2;
  return (h * 0.6 + v * 0.4) * 0.8 * 255 + micro * 255;
});

// 4. Aged parchment: smooth noise + center-bright vignette
writePng('grain_aged_parchment.png', (nx, ny) => {
  const dx = nx - 0.5, dy = ny - 0.5;
  const vignette = 1 - Math.min(1, Math.sqrt(dx * dx + dy * dy) * 1.2);
  return 160 + fbm(nx * 3, ny * 3, 4, 3) * 60 + vignette * 20;
});

// 5. Cold stone: high-frequency 5-octave fine noise
writePng('grain_stone_cold.png', (nx, ny) =>
  fbm(nx * 20, ny * 20, 5, 5) * 255,
);

// 6. Fine noise: pure per-pixel random values
writePng('grain_noise.png', (nx, ny) =>
  noise(nx * 256, ny * 256, 6) * 255,
);

console.log('Done.');
