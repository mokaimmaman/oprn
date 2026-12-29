import * as THREE from 'three';
import { CFG } from './config.js';
import { Models } from './models.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Spawner } from './spawner.js';
import { Pickups } from './pickups.js';
import { Particles } from './particles.js';
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { makeEnvironmentTexture } from './textures.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const params = new URLSearchParams(location.search);
const SOAK = params.has('soak');
const TIME_SCALE = SOAK ? 8 : 1;

let renderer, scene, camera, world, player, spawner, pickups, particles;
let audio = new AudioSys();
let ui = new UI();
let input = new Input();
const models = new Models();

let state = 'boot'; // boot | menu | run | catch | over | pause
let prevState = 'menu';
let runTime = 0, dist = 0, score = 0, coins = 0, keys = 0;
let best = Number(localStorage.getItem('opensurfers_best') || 0);
let invulnT = 0, catchT = 0;
let guard = null, dog = null;
let fov = CFG.fovBase;
let debugOn = false, dbgAccum = 0, fps = 60, fpsMs = 16;
let hudAccum = 0;
let last = 0;
const _look = new THREE.Vector3();

// ---------------------------------------------------------------------------

async function boot() {
  const canvas = document.getElementById('game');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch(), powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isTouch();
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();

  // PBR image-based lighting: real CC0 HDRI sky (Poly Haven
  // kloofendal_43d_clear_puresky 1K, assets/env/sky.hdr — see
  // assets/env/CREDITS.md) through PMREM. The procedural canvas sky
  // is the instant fallback; the HDRI swaps in when it finishes
  // loading (and simply never swaps if the fetch fails).
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = makeEnvironmentTexture();
  scene.environment = pmrem.fromEquirectangular(envTex).texture;
  envTex.dispose();
  new RGBELoader().loadAsync('assets/env/sky.hdr').then((hdr) => {
    const rt = pmrem.fromEquirectangular(hdr);
    const old = scene.environment;
    scene.environment = rt.texture;
    if (old) old.dispose();
    hdr.dispose();
    pmrem.dispose();
  }).catch(() => { pmrem.dispose(); });
  // Neutral tone mapping keeps the bright pre-PBR saturation (ACES read
  // cold/desaturated); exposure lifted slightly for the warm daylight look
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02; // HDRI sun is HDR-bright: pull exposure back
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  camera = new THREE.PerspectiveCamera(CFG.fovBase, innerWidth / innerHeight, 0.1, 320);
  camera.position.set(0, 2, -7);

  await models.load((p) => ui.setLoading(p));
  ui.hideLoading();

  models.shadows = !isTouch();
  world = new World(scene, models);
  if (isTouch()) world.setShadows(false);
  player = new Player(scene, models);
  pickups = new Pickups(scene, models);
  spawner = new Spawner(scene, models, pickups);
  particles = new Particles(scene);

  // guard + dog (chase / catch cinematic)
  guard = models.instantiate('guard');
  guard.scale.setScalar(1.32); // Blender guard is 1.33 m — scale to a 1.76 m adult
  guard.visible = false;
  scene.add(guard);
  // flashlight in the guard's right hand (follows the arm joint)
  const guardArmR = models.joint(guard, 'arm_r');
  if (guardArmR) {
    const fl = new THREE.Group();
    const flBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, 0.17, 16),
      new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.7, roughness: 0.4, envMapIntensity: 0.8 }));
    flBody.rotation.x = Math.PI / 2;
    fl.add(flBody);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 0.02, 16),
      new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0x8a7a30, metalness: 0.1, roughness: 0.3, envMapIntensity: 0.8 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.09;
    fl.add(lens);
    fl.position.set(0, -0.38, 0.10);
    guardArmR.add(fl);
  }
  dog = models.instantiate('dog');
  dog.visible = false;
  scene.add(dog);

  wireUI();
  input.init({
    left: onLeft, right: onRight, jump: onJump, jumpRelease: onJumpRelease, roll: onRoll,
    pause: onPauseKey, debug: onDebug, mute: onMute,
  });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'run') pause(true);
  });

  setupComposer();
  enterMenu();
  last = performance.now();
  renderer.setAnimationLoop(loop);

  // debug/soak hook (used by devtools & ?soak)
  window.__os = {
    scene, world, player, spawner, pickups, particles, renderer, camera,
    get state() { return state; },
    get dist() { return dist; },
    crash: () => crash(),
  };
}

function isTouch() {
  return matchMedia('(pointer: coarse)').matches;
}

// ---------------------------------------------------------------------------
// state transitions
// ---------------------------------------------------------------------------

function enterMenu() {
  state = 'menu';
  keys = 0;
  resetRun();
  guard.visible = true; dog.visible = true;
  guard.position.set(-1.6, 0, 4.5);
  dog.position.set(1.4, 0, 4.2);
  ui.showMenu();
}

function resetRun() {
  world.reset();
  spawner.reset();
  pickups.reset();
  particles.reset();
  player.reset();
  dist = 0; runTime = 0; score = 0; coins = 0;
  invulnT = 0;
  ui.setScore(0); ui.setCoins(0); ui.setKeys(keys);
  ui.setMult(1); ui.setPower(null);
}

function startRun() {
  audio.resume();
  audio.startMusic();
  resetRun();
  state = 'run';
  ui.hideMenus();
  guard.visible = false; dog.visible = false;
}

function pause(on) {
  if (on && state === 'run') {
    prevState = 'run';
    state = 'pause';
    ui.showPause(true);
    if (audio.ctx) audio.ctx.suspend();
  } else if (!on && state === 'pause') {
    state = prevState;
    ui.showPause(false);
    if (audio.ctx) audio.ctx.resume();
  }
}

function gameOver() {
  const s = Math.floor(score);
  if (s > best) { best = s; localStorage.setItem('opensurfers_best', String(best)); }
  state = 'over';
  ui.showOver(s, best, keys);
  audio.stopMusic();
}

function revive(free) {
  if (!free) {
    if (keys <= 0) return;
    keys--;
    ui.setKeys(keys);
  }
  state = 'run';
  ui.hideMenus();
  guard.visible = false; dog.visible = false;
  invulnT = 2.5;
  // clear obstacles near the player so revive is fair
  for (let i = spawner.active.length - 1; i >= 0; i--) {
    const a = spawner.active[i];
    if (a.z > -40 && a.z < 12) { spawner.release(a); spawner.active.splice(i, 1); }
  }
  audio.startMusic();
}

// ---------------------------------------------------------------------------
// input handlers
// ---------------------------------------------------------------------------

function onLeft() { if (state === 'run') player.moveLeft(); }
function onRight() { if (state === 'run') player.moveRight(); }
function onJump() {
  if (state === 'run') {
    if (player.jump()) audio.sfx('jump');
  } else if (state === 'menu' || state === 'over') startRun(); // Space/↑ = RUN! / replay
}
function onJumpRelease() { if (state === 'run') player.releaseJump(); }
function onRoll() { if (state === 'run') { if (player.roll()) audio.sfx('roll'); } }

function onPauseKey() {
  if (state === 'run') pause(true);
  else if (state === 'pause') pause(false);
}
function onDebug() { debugOn = !debugOn; ui.setDebug(debugOn); }
function onMute() {
  audio.setMuted(!audio.muted);
  const b = document.getElementById('btnMute');
  if (b) b.textContent = audio.muted ? '🔇' : '🔊';
}

function wireUI() {
  const on = (el, fn) => { if (el) el.addEventListener('click', fn); };
  on(ui.el.runBtn, () => { audio.sfx('click'); startRun(); });
  on(ui.el.restartBtn, () => { audio.sfx('click'); startRun(); });
  on(ui.el.reviveBtn, () => { audio.sfx('click'); revive(false); });
  on(ui.el.resumeBtn, () => { audio.sfx('click'); pause(false); });
  on(ui.el.pauseBtn, () => {
    if (state === 'run') pause(true); else if (state === 'pause') pause(false);
  });
  on(ui.el.muteBtn, onMute);
}

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (composer) {
    composer.setPixelRatio(composerPixelRatio());
    composer.setSize(innerWidth, innerHeight);
  }
}

// Post-processing (desktop only; phones keep the direct renderer, the
// same Low-tier pattern as the rompilipompom runner that inspired this:
// RenderPass -> SSAO -> subtle bloom -> OutputPass tone mapping).
// Built on three.js' own MIT example modules (vendored r163), with a
// total-pixel budget so huge/HiDPI displays stay smooth.
let composer = null;
function composerPixelRatio() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const area = Math.max(1, innerWidth * innerHeight);
  const capped = Math.sqrt(3.3e6 / area);
  return Math.max(0.75, Math.min(dpr, capped));
}
function setupComposer() {
  if (isTouch()) return; // direct render on phones (perf guardrail)
  try {
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
      type: THREE.HalfFloatType, samples: 4, // MSAA resolve in the composer target
    });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(composerPixelRatio());
    composer.setSize(innerWidth, innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    const ssao = new SSAOPass(scene, camera, innerWidth, innerHeight);
    ssao.kernelRadius = 0.6;   // metres at runner scale (three default 8 suits room-scale scenes)
    ssao.minDistance = 0.01;
    ssao.maxDistance = 0.35;
    composer.addPass(ssao);
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.65, 0.85));
    composer.addPass(new OutputPass()); // Neutral tone mapping + sRGB on output
  } catch (e) {
    composer = null; // any failure: fall back to direct rendering forever
  }
}

// ---------------------------------------------------------------------------
// simulation
// ---------------------------------------------------------------------------

function simulate(dt) {
  runTime += dt;
  const speed = CFG.speedStart + (CFG.speedMax - CFG.speedStart) *
    Math.min(1, runTime / CFG.rampTime);
  const dz = speed * dt;
  dist += dz;

  world.update(dz);
  spawner.update(dz, dt, dist);
  pickups.update(dz, dt, runTime, player, onCollect, dist);
  player.update(dt, speed, runTime);
  particles.update(dt, dz);

  if (invulnT > 0) invulnT -= dt;

  // score & multiplier
  const mult = currentMult();
  score += dz * mult;
  ui.setMult(mult);

  checkCollisions();
}

function currentMult() {
  let m = Math.min(CFG.multMax, 1 + Math.floor(dist / CFG.multPerTier));
  if (player.x2T > 0) m *= 2;
  return m;
}

function onCollect(kind, x, y, z) {
  if (kind === 'coin') {
    coins++;
    score += 5 * currentMult();
    ui.setCoins(coins);
    particles.burst(x, y, z, 'gold', 4);
    audio.sfx('coin');
  } else if (kind === 'key') {
    keys++;
    ui.setKeys(keys);
    particles.burst(x, y, z, 'blue', 8);
    audio.sfx('key');
  } else {
    const type = kind.slice(6);
    const dur = CFG.puTime[type];
    if (type === 'magnet') player.magnetT = dur;
    if (type === 'sneakers') player.sneakersT = dur;
    if (type === 'x2') player.x2T = dur;
    particles.burst(x, y, z, 'white', 10);
    audio.sfx('power');
  }
}

function checkCollisions() {
  if (invulnT > 0) return;
  const px = player.x, py = player.y;
  const headY = py + (player.rolling ? 0.7 : 1.5);
  for (const a of spawner.active) {
    const lx = CFG.laneX[a.lane];
    if (Math.abs(px - lx) > 1.35) continue;
    if (a.type === 'car') {
      if (Math.abs(a.z) < 2.2 + 0.45 && py < 2.2) { crash(); return; }
    } else if (a.type === 'barrier') {
      if (Math.abs(a.z) < 0.75 && py < 1.02) { crash(); return; }
    } else { // lowbar
      if (Math.abs(a.z) < 0.75 && headY > 1.12) { crash(); return; }
    }
  }
}

function crash() {
  if (SOAK) { revive(true); return; }
  state = 'catch';
  catchT = 0;
  guard.visible = true; dog.visible = true;
  guard.position.set(0.4, 0, 16);
  dog.position.set(-1.2, 0, 15);
  audio.sfx('crash');
  audio.stopMusic();
}

function updateCatch(dt) {
  catchT += dt;
  // guard sprints in, dog hops
  const gz = Math.max(1.6, 16 - catchT * 11);
  guard.position.z = gz;
  guard.position.x = player.x + 0.3;
  dog.position.z = Math.max(1.1, 15 - catchT * 11);
  dog.position.x = player.x - 1.1;
  const ph = runTime * 10;
  runTime += dt;
  animateChaser(guard, ph);
  dog.position.y = Math.abs(Math.sin(catchT * 9)) * 0.5;
  // player stumbles
  player.j.torso.rotation.x = 0.5;
  if (catchT > 1.5) gameOver();
}

function animateChaser(g, ph) {
  const s = Math.sin(ph);
  const jl = models.joint(g, 'leg_l'), jr = models.joint(g, 'leg_r');
  const al = models.joint(g, 'arm_l'), ar = models.joint(g, 'arm_r');
  if (jl) jl.rotation.x = s * 0.8;
  if (jr) jr.rotation.x = -s * 0.8;
  if (al) al.rotation.x = -s * 0.7;
  if (ar) ar.rotation.x = s * 0.7;
}

// ---------------------------------------------------------------------------
// camera
// ---------------------------------------------------------------------------

function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 5);
  if (state === 'menu') {
    camera.position.lerp(_look.set(0, 2.1, -6.8), k);
    _look.set(0, 1.25, 1.5);
    camera.lookAt(_look);
    fov += (50 - fov) * k;
  } else if (state === 'run') {
    camera.position.lerp(_look.set(player.x * 0.55, CFG.camY, CFG.camZ), k);
    _look.set(player.x * 0.75, CFG.camLookY, CFG.camLookZ);
    camera.lookAt(_look);
    const targetFov = CFG.fovBase + (CFG.fovMax - CFG.fovBase) *
      Math.min(1, (CFG.speedMax - CFG.speedStart > 0 ? runTime / CFG.rampTime : 1));
    fov += (targetFov - fov) * k;
  } else { // catch / over / pause
    camera.position.lerp(_look.set(5.4, 2.5, 3.8), k);
    _look.set(player.x * 0.5, 1.1, 0);
    camera.lookAt(_look);
    fov += (55 - fov) * k;
  }
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

// ---------------------------------------------------------------------------
// main loop
// ---------------------------------------------------------------------------

function loop(t) {
  const rawDt = Math.min((t - last) / 1000, 0.05);
  last = t;
  const dt = rawDt * TIME_SCALE;

  fpsMs += (rawDt * 1000 - fpsMs) * 0.05;
  fps = 1000 / Math.max(1, fpsMs);

  if (state === 'run') {
    simulate(dt);
  } else if (state === 'catch') {
    updateCatch(dt);
    particles.update(dt, 0);
  } else if (state === 'menu') {
    // idle chase scene: guard jogs in place behind player
    const ph = t * 0.008;
    animateChaser(guard, ph);
    guard.position.y = Math.abs(Math.sin(ph)) * 0.05;
    player.update(dt, 2, t * 0.001);
    particles.update(dt, 0);
  }

  if (state !== 'pause') updateCamera(rawDt);

  // HUD throttled to 10 Hz
  hudAccum += rawDt;
  if (hudAccum > 0.1) {
    hudAccum = 0;
    if (state === 'run' || state === 'catch') ui.setScore(Math.floor(score));
    updatePowerHud();
  }

  if (debugOn) {
    dbgAccum += rawDt;
    if (dbgAccum > 0.5) {
      dbgAccum = 0;
      const info = renderer.info;
      const mem = performance.memory ?
        (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + 'MB' : 'n/a';
      ui.setDebugText(
        `fps ${fps.toFixed(0)}  frame ${fpsMs.toFixed(1)}ms\n` +
        `calls ${info.render.calls}  tris ${info.render.triangles}\n` +
        `geos ${info.memory.geometries}  texs ${info.memory.textures}\n` +
        `heap ${mem}\n` +
        `dist ${dist.toFixed(0)}m  ents ${spawner.active.length}/${pickups.coins.length}` +
        (SOAK ? '\nSOAK x8' : '')
      );
    }
  }

  if (composer) composer.render(); else renderer.render(scene, camera);
}

function updatePowerHud() {
  let type = null, rem = 0, tot = 1;
  const cands = [
    ['magnet', player.magnetT],
    ['sneakers', player.sneakersT], ['x2', player.x2T],
  ];
  for (const [ty, v] of cands) {
    if (v > 0 && v > rem) { type = ty; rem = v; tot = CFG.puTime[ty]; }
  }
  ui.setPower(type, rem, tot);
}

// ---------------------------------------------------------------------------

window.addEventListener('error', (e) => {
  console.error(e.error || e.message);
  // only take over the screen if we never got past boot
  const el = document.getElementById('loading');
  if (el && el.style.display !== 'none') {
    const fr = e.error && e.error.stack ? e.error.stack.split('\n')[1] || '' : '';
    el.textContent = 'error: ' + e.message + (fr ? '\n' + fr.trim() : '');
  }
});

boot().catch((e) => {
  const el = document.getElementById('loading');
  if (el) {
    const fr = e && e.stack ? String(e.stack).split('\n')[1] || '' : '';
    el.style.display = 'flex';
    el.textContent = 'boot error: ' + e.message + (fr ? '\n' + fr.trim() : '');
  }
  console.error(e);
});