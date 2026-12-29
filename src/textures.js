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

// Normal map from a grayscale height canvas (Sobel gradient -> RGB).
export function makeNormalTextureFromHeight(heightCanvas, strength = 2, repeat = false) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const lum = (x, y) => {
    const xx = ((x % w) + w) % w, yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = inv * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(canvas, repeat);
}

// Building facade (colour + matching normal map): plaster noise + a
// window grid with per-window lit/dark/empty states from the seeded RNG.
// Windows are recessed in the height map so the normal map catches light.
// Grayscale-ish base so a per-building tint can colour each tower.
export function makeFacadeTextures(seed = 7, cols = 5, rows = 8) {
  const W = 256, H = 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const [hcanvas, hctx] = makeCanvas(W, H);
  const noise = new Noise2D(seed * 31 + 5);
  const rand = seededRng(seed * 7919 + 13);

  ctx.fillStyle = '#c9ccd1';
  ctx.fillRect(0, 0, W, H);
  hctx.fillStyle = '#b4b4b4';
  hctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * W, y = rand() * H;
    const n = noise.unit(x * 0.02, y * 0.02);
    ctx.fillStyle = n > 0.55 ? 'rgba(255,255,255,0.05)' : 'rgba(60,64,72,0.05)';
    ctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 5);
    const g = 150 + Math.floor(rand() * 70);
    hctx.fillStyle = 'rgba(' + g + ',' + g + ',' + g + ',0.25)';
    hctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 5);
  }

  const mx = 14, my = 14;
  const cw = (W - mx * 2) / cols, ch = (H - my * 2) / rows;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = 'rgba(40,44,52,0.35)';
    ctx.fillRect(mx, my + r * ch - 2, W - mx * 2, 2);
    hctx.fillStyle = '#6a6a6a';
    hctx.fillRect(mx, my + r * ch - 2, W - mx * 2, 2);
    for (let c = 0; c < cols; c++) {
      const x = mx + c * cw + cw * 0.18;
      const y = my + r * ch + ch * 0.16;
      const w = cw * 0.64, h = ch * 0.62;
      const roll = rand();
      if (roll < 0.16) {
        ctx.fillStyle = '#232a31';
        hctx.fillStyle = '#262626';
      } else if (roll < 0.38) {
        ctx.fillStyle = rand() < 0.5 ? '#ffca7a' : '#ffe3ae';
        hctx.fillStyle = '#595959';
      } else {
        const n = noise.unit((r * cols + c) * 3.1, seed);
        const g = 74 + Math.floor(n * 60);
        ctx.fillStyle = 'rgb(' + (g * 0.82 | 0) + ',' + (g * 0.98 | 0) + ',' + (g + 24) + ')';
        hctx.fillStyle = '#404040';
      }
      ctx.fillRect(x, y, w, h);
      hctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x, y, w, 2);
      ctx.fillStyle = 'rgba(30,34,40,0.4)';
      ctx.fillRect(x, y + h, w, 3);
      hctx.fillStyle = '#8a8a8a';
      hctx.fillRect(x, y + h, w, 3);
      if (rand() < 0.14) {
        ctx.fillStyle = '#d7dade';
        ctx.fillRect(x + w * 0.2, y + h + 4, w * 0.55, 6);
        hctx.fillStyle = '#909090';
        hctx.fillRect(x + w * 0.2, y + h + 4, w * 0.55, 6);
      }
    }
  }
  return {
    map: toTexture(canvas, false),
    normalMap: makeNormalTextureFromHeight(hcanvas, 2),
  };
}

export function makeFacadeTexture(seed = 7, cols = 5, rows = 8) {
  return makeFacadeTextures(seed, cols, rows).map;
}

// Ground PBR maps: colour grain (existing) + normal map from an fBm
// height field + roughness map (worn, mostly rough).
export function makeGroundMaps(seed = 991) {
  const S = 256;
  const noise = new Noise2D(seed);
  const [hcanvas, hctx] = makeCanvas(S, S);
  const himg = hctx.createImageData(S, S);
  const [rcanvas, rctx] = makeCanvas(S, S);
  const rimg = rctx.createImageData(S, S);
  const rnoise = new Noise2D(seed + 777);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = noise.fbm(x * 0.05, y * 0.05, 3) * 0.5 + 0.5;
      const fine = noise.noise(x * 0.5, y * 0.5) * 0.5 + 0.5;
      const hv = 90 + n * 70 + fine * 35;
      const i = (y * S + x) * 4;
      himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv;
      himg.data[i + 3] = 255;
      const rv = 195 + rnoise.unit(x * 0.06, y * 0.06, 2) * 60;
      rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = rv;
      rimg.data[i + 3] = 255;
    }
  }
  hctx.putImageData(himg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: makeGroundGrainTexture(seed),
    normalMap: makeNormalTextureFromHeight(hcanvas, 2.5, true),
    roughnessMap: toTexture(rcanvas, true),
  };
}

// Procedural equirect sky for image-based PBR lighting: gradient sky,
// warm horizon haze, sun disc + glow, soft cloud blobs, ground bounce.
export function makeEnvironmentTexture() {
  const W = 1024, H = 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#63aede');
  grad.addColorStop(0.40, '#9fd0ee');
  grad.addColorStop(0.50, '#e9f2e4');
  grad.addColorStop(0.55, '#f2e3ba');
  grad.addColorStop(0.61, '#e0cda0');
  grad.addColorStop(0.68, '#c2ab80');
  grad.addColorStop(1.0, '#8a744e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const rand = seededRng(2024);
  // soft clouds in the upper sky
  for (let i = 0; i < 46; i++) {
    const cx = rand() * W, cy = H * (0.08 + rand() * 0.3);
    const rw = 30 + rand() * 90;
    const g2 = ctx.createRadialGradient(cx, cy, 0, cx, cy, rw);
    g2.addColorStop(0, 'rgba(255,255,255,0.20)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rw * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // sun glow + disc (azimuth matched roughly to the directional light)
  const sx = W * 0.72, sy = H * 0.30;
  const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 190);
  sg.addColorStop(0, 'rgba(255,250,230,0.95)');
  sg.addColorStop(0.25, 'rgba(255,244,200,0.45)');
  sg.addColorStop(1, 'rgba(255,244,200,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(sx - 190, sy - 190, 380, 380);
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath();
  ctx.arc(sx, sy, 13, 0, Math.PI * 2);
  ctx.fill();

  const tex = toTexture(canvas, false);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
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

// ---------------------------------------------------------------------------
// Photo PBR textures (CC0 — ambientCG via the zuujis-cc0 GitHub mirror;
// see assets/textures/CREDITS.md). Loaded lazily: materials keep their
// procedural look until each photo arrives, then the map is patched in.
// A failed load simply leaves the procedural material untouched, so the
// game can never break because of a missing texture file.
// ---------------------------------------------------------------------------

const _photoCache = new Map();

export function loadPhotoTexture(key, file, opts = {}) {
  let e = _photoCache.get(key);
  if (!e) {
    e = { loaded: false, cbs: [], tex: null };
    _photoCache.set(key, e);
    e.tex = new THREE.TextureLoader().load(
      'assets/textures/' + file,
      () => { e.loaded = true; e.cbs.splice(0).forEach((cb) => cb(e.tex)); },
      undefined,
      () => { /* leave procedural fallback in place */ });
    e.tex.wrapS = e.tex.wrapT = THREE.RepeatWrapping;
    e.tex.anisotropy = 8; // grazing-angle sharpness on road/grass (clamped to GPU max)
    if (opts.srgb) e.tex.colorSpace = THREE.SRGBColorSpace;
    if (opts.repeat) e.tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return e.tex;
}

export function applyPhotoMap(mat, slot, key, file, opts = {}) {
  const tex = loadPhotoTexture(key, file, opts);
  const e = _photoCache.get(key);
  const assign = (t) => {
    mat[slot] = t;
    if (opts.onAssign) opts.onAssign(mat);
    mat.needsUpdate = true;
  };
  if (e.loaded) assign(tex);
  else e.cbs.push(assign);
}

// Name-based photo assignment shared by GLB templates (models.js) and
// per-instance material clones (world.js tree tinting). Callers must
// only invoke this for meshes whose geometry has UVs. Colour tints are
// applied via onAssign so they land together with the photo itself.
export function applySurfacePhoto(mat) {
  const n = (mat.name || '').toLowerCase();
  const R2 = [2, 2];
  if (n === 'wood') {
    applyPhotoMap(mat, 'map', 'barkColor', 'bark_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(0xc79a63),
    });
    applyPhotoMap(mat, 'normalMap', 'barkNormal', 'bark_normal.jpg', { repeat: R2 });
    applyPhotoMap(mat, 'aoMap', 'barkAO', 'bark_ao.jpg', { repeat: R2 });
  } else if (n === 'leaf1' || n === 'leaf2') {
    const tint = n === 'leaf1' ? 0x7fb35a : 0x9ccb6d;
    applyPhotoMap(mat, 'map', 'leavesColor', 'leaves_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(tint),
    });
    applyPhotoMap(mat, 'normalMap', 'leavesNormal', 'leaves_normal.jpg', { repeat: R2 });
    applyPhotoMap(mat, 'roughnessMap', 'leavesRough', 'leaves_roughness.jpg', { repeat: R2 });
    applyPhotoMap(mat, 'aoMap', 'leavesAO', 'leaves_ao.jpg', { repeat: R2 });
  } else if (n === 'hoodie' || n === 'shoe' || n === 'capwhite') {
    const tint = n === 'hoodie' ? 0xf2f0eb : 0xffffff;
    applyPhotoMap(mat, 'map', 'fabricWhiteColor', 'fabric_white_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(tint),
    });
    applyPhotoMap(mat, 'normalMap', 'fabricWhiteNormal', 'fabric_white_normal.jpg', { repeat: R2 });
    applyPhotoMap(mat, 'roughnessMap', 'fabricWhiteRough', 'fabric_white_roughness.jpg', { repeat: R2 });
  } else if (n === 'jeans' || n === 'denim') {
    applyPhotoMap(mat, 'map', 'fabricBlueColor', 'fabric_blue_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(0xa9c2e8),
    });
    applyPhotoMap(mat, 'normalMap', 'fabricBlueNormal', 'fabric_blue_normal.jpg', { repeat: R2 });
    applyPhotoMap(mat, 'roughnessMap', 'fabricBlueRough', 'fabric_blue_roughness.jpg', { repeat: R2 });
  } else if (n === 'capred') {
    applyPhotoMap(mat, 'map', 'fabricRedColor', 'fabric_red_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(0xffffff),
    });
    applyPhotoMap(mat, 'normalMap', 'fabricRedNormal', 'fabric_red_normal.jpg', { repeat: R2 });
  } else if (n === 'guardgreen') {
    applyPhotoMap(mat, 'map', 'fabricOliveColor', 'fabric_olive_color.jpg', {
      srgb: true, repeat: R2, onAssign: (m) => m.color.setHex(0xffffff),
    });
    applyPhotoMap(mat, 'normalMap', 'fabricOliveNormal', 'fabric_olive_normal.jpg', { repeat: R2 });
  } else if (n === 'dogwhite') {
    applyPhotoMap(mat, 'map', 'fabricFurColor', 'fabric_fur_color.jpg', {
      srgb: true, repeat: [3, 3], onAssign: (m) => m.color.multiplyScalar(1.3),
    });
  }
}
