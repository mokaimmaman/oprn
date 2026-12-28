// Seeded procedural noise (value noise + fBm), no dependencies.
// Deterministic: same seed -> same field, so the roadside layout varies
// smoothly and reproducibly instead of jumping around with Math.random().

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth interpolation curve (quintic) for value-noise lattice blending.
function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function lerp(a, b, t) { return a + (b - a) * t; }

export class Noise2D {
  constructor(seed = 1337) {
    this.seed = seed;
    // Fixed lattice of pseudo-random values in [-1, 1], period 256.
    const rand = mulberry32(seed);
    this.grid = new Float32Array(256 * 256);
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = rand() * 2 - 1;
  }

  // Hash lattice point (wraps at 256 so any coords work).
  at(ix, iy) {
    return this.grid[((iy & 255) << 8) | (ix & 255)];
  }

  // Single-octave value noise in [-1, 1].
  noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fade(fx), v = fade(fy);
    const a = this.at(ix, iy), b = this.at(ix + 1, iy);
    const c = this.at(ix, iy + 1), d = this.at(ix + 1, iy + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  // Fractal Brownian motion: layered octaves, still ~[-1, 1].
  fbm(x, y, octaves = 3) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  // Convenience: noise remapped to [0, 1].
  unit(x, y, octaves = 3) {
    return this.fbm(x, y, octaves) * 0.5 + 0.5;
  }
}

// Standalone seeded RNG (for one-off deterministic picks).
export function seededRng(seed) {
  return mulberry32(seed);
}
