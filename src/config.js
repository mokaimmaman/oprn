// All tunables in one place. World moves toward the player (player stays near
// origin) so coordinates never grow unbounded — safe for multi-hour sessions.
export const CFG = {
  laneX: [-2.2, 0, 2.2],

  // world treadmill
  segLen: 12,
  segCount: 16,          // 16 * 12 = 192 m of track resident
  spawnZ: -170,          // where entities enter
  despawnZ: 24,          // where entities are recycled (behind camera)

  // speed curve (caps ~3 min like the original)
  speedStart: 10,
  speedMax: 26,
  rampTime: 180,

  // player physics
  gravity: -32,
  fallGravityMul: 1.4,   // gravity while falling (snappier descent, floaty rise)
  jumpVel: 11,
  jumpVelSneakers: 15,
  jumpCutMul: 0.5,       // release jump early -> upward velocity halved
  jumpBufferTime: 0.14,  // press jump just before landing -> jumps on touchdown
  landSquashTime: 0.14,  // landing squash animation duration
  rollTime: 0.6,
  laneSnap: 12,          // lane lerp rate
  playerHeight: 1.5,
  playerHalfW: 0.35,

  // camera
  camY: 4.4, camZ: 7.4, camLookY: 1.7, camLookZ: -8,
  fovBase: 58, fovMax: 68,

  fog: { color: 0xa9dcee, near: 70, far: 165 },
  sky: 0x96d5f2,

  // scoring
  multPerTier: 250,      // metres per multiplier tier
  multMax: 10,

  pools: {
    cars: 9, barriers: 8, lowbars: 8,
    coins: 150, powerups: 4, props: 42, particles: 90,
  },

  // power-up durations (s) — no jetpack: nothing flies in this game
  puTime: { magnet: 9, sneakers: 9, x2: 10 },

  keyEveryM: 600,

  carColors: [0xd93a2b, 0xe8762c, 0x3a6fe8, 0x3fa65c, 0xc7ccd4, 0x8b4fd9, 0xf2d13c],
};