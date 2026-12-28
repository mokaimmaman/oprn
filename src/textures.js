// Procedurally generated canvas textures — no image assets needed.
// Everything is painted at boot from the seeded Noise2D field, so the
// ground grain, building facades and clouds are deterministic per seed
// and consistent with the noise-driven roadside layout.

import * as THREE from 'three';
import { Noise2D, seededRng } from './noise.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(canvas, repeat = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

// Near-white fBm grain multiplied over the vertex-coloured ground.
// Gives asphalt/concrete/grass a believable micro-surface without
// needing per-surface textures (the vertex colours carry the hue).
export function makeGroundGrainTexture(seed = 991) {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  const noise = new Noise2D(seed);
  const rand = seededRng(seed ^ 0x5eed);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // tileable-ish: sample on a torus by wrapping the low-freq octave
      const n = noise.fbm(x * 0.045, y * 0.045, 3) * 0.5 + 0.5;
      const fine = noise.noise(x * 0.6, y * 0.6) * 0.5 + 0.5;
      let g = 205 + n * 38 + fine * 14 + (rand() - 0.5) * 14;
      g = Math.max(165, Math.min(255, g));
      const i = (y * S + x) * 4;
      img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(canvas, true);
}

// Building facade: plaster noise + a window grid with per-window
// lit/dark/empty states from the seeded RNG. Grayscale-ish base so a
// per-building material tint can colour each tower differently.
export function makeFacadeTexture(seed = 7, cols = 5, rows = 8) {
  const W = 256, H = 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const noise = new Noise2D(seed * 31 + 5);
  const rand = seededRng(seed * 7919 + 13);

  // plaster base with large-scale mottling
  ctx.fillStyle = '#c9ccd1';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * W, y = rand() * H;
    const n = noise.unit(x * 0.02, y * 0.02);
    ctx.fillStyle = n > 0.55 ? 'rgba(255,255,255,0.05)' : 'rgba(60,64,72,0.05)';
    ctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 5);
  }

  const mx = 14, my = 14;
  const cw = (W - mx * 2) / cols, ch = (H - my * 2) / rows;
  for (let r = 0; r < rows; r++) {
    // floor shadow line
    ctx.fillStyle = 'rgba(40,44,52,0.35)';
    ctx.fillRect(mx, my + r * ch - 2, W - mx * 2, 2);
    for (let c = 0; c < cols; c++) {
      const x = mx + c * cw + cw * 0.18;
      const y = my + r * ch + ch * 0.16;
      const w = cw * 0.64, h = ch * 0.62;
      const roll = rand();
      if (roll < 0.16) {
        // dark recessed opening
        ctx.fillStyle = '#232a31';
      } else if (roll < 0.38) {
        // lit window (warm)
        ctx.fillStyle = rand() < 0.5 ? '#ffca7a' : '#ffe3ae';
      } else {
        // glass reflection, values drift with the noise field
        const n = noise.unit((r * cols + c) * 3.1, seed);
        const g = 74 + Math.floor(n * 60);
        ctx.fillStyle = `rgb(${g * 0.82 | 0},${g * 0.98 | 0},${g + 24})`;
      }
      ctx.fillRect(x, y, w, h);
      // frame highlight (top) + sill shadow (bottom)
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x, y, w, 2);
      ctx.fillStyle = 'rgba(30,34,40,0.4)';
      ctx.fillRect(x, y + h, w, 3);
      // occasional AC unit under the window
      if (rand() < 0.14) {
        ctx.fillStyle = '#d7dade';
        ctx.fillRect(x + w * 0.2, y + h + 4, w * 0.55, 6);
      }
    }
  }
  return toTexture(canvas, false);
}

// Soft cloud sprite: cluster of radial-gradient blobs, alpha falloff.
export function makeCloudTexture(seed = 55) {
  const W = 256, H = 128;
  const [canvas, ctx] = makeCanvas(W, H);
  const rand = seededRng(seed * 104729 + 3);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    const cx = W * (0.18 + rand() * 0.64);
    const cy = H * (0.38 + rand() * 0.26);
    const r = 14 + rand() * 34;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, false);
}
