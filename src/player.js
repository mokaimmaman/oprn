import * as THREE from 'three';
import { CFG } from './config.js';

const GROUND_Y = 0.16;

export class Player {
  constructor(scene, models) {
    this.scene = scene;
    this.models = models;

    this.root = models.instantiate('character');
    this.j = {
      torso: models.joint(this.root, 'torso'),
      head: models.joint(this.root, 'head'),
      armL: models.joint(this.root, 'arm_l'),
      armR: models.joint(this.root, 'arm_r'),
      legL: models.joint(this.root, 'leg_l'),
      legR: models.joint(this.root, 'leg_r'),
    };
    scene.add(this.root);

    // High-poly detail: backpack (body + flap) and chest straps, parented
    // to the torso joint so they follow every animation. Back is +z in
    // torso-local space (character faces -z).
    if (this.j.torso) {
      const packMat = new THREE.MeshStandardMaterial({ color: 0xd94f3d, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.4 });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.18, 2, 2, 2), packMat);
      pack.position.set(0, 0.30, 0.24);
      pack.castShadow = true;
      this.j.torso.add(pack);
      const flap = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.16, 0.20, 2, 1, 2),
        new THREE.MeshStandardMaterial({ color: 0xb03a2a, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.4 }));
      flap.position.set(0, 0.50, 0.24);
      this.j.torso.add(flap);
      const strapMat = new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.4 });
      for (const sx of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.03), strapMat);
        strap.position.set(sx * 0.11, 0.28, -0.15);
        this.j.torso.add(strap);
      }
      // Hood resting behind the neck + hanging drawstrings (front).
      // Torso-local: back is +z, chest faces -z, neck near y=0.55.
      const hoodMat = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.35 });
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), hoodMat);
      hood.scale.set(1.15, 0.85, 0.62);
      hood.position.set(0, 0.55, 0.17);
      hood.castShadow = true;
      this.j.torso.add(hood);
      const stringMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.35 });
      const tipMat = new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.4 });
      for (const sx of [-1, 1]) {
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 8), stringMat);
        str.position.set(sx * 0.045, 0.44, -0.165);
        str.rotation.x = 0.18 * sx;
        str.rotation.z = sx * 0.12;
        this.j.torso.add(str);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), tipMat);
        tip.position.set(sx * 0.045 + sx * 0.012, 0.345, -0.185);
        this.j.torso.add(tip);
      }
    }

    this.reset();
  }

  reset() {
    this.lane = 1;
    this.x = 0;
    this.y = GROUND_Y;
    this.vy = 0;
    this.onGround = true;
    this.rollT = 0;
    this.rollBufferT = 0;
    this.jumpBufferT = 0;
    this.jumpCut = false;
    this.squashT = 0;
    this.prevX = 0;
    this.runPhase = 0;
    this.lean = 0;

    this.magnetT = 0;
    this.sneakersT = 0;
    this.x2T = 0;

    // Neutralise every joint so a replay never inherits the crash pose
    // (stumbled torso, mid-stride limbs from the previous run).
    for (const j of Object.values(this.j)) {
      if (j) j.rotation.set(0, 0, 0);
    }
    if (this.j.torso) this.j.torso.position.set(0, 0.80, 0);

    this.root.position.set(0, GROUND_Y, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.set(1, 1, 1);
    this.root.visible = true;
  }

  get rolling() { return this.rollT > 0; }
  get height() { return this.rolling ? 0.7 : CFG.playerHeight; }

  moveLeft() { if (this.lane > 0) this.lane--; }
  moveRight() { if (this.lane < 2) this.lane++; }

  jump() {
    if (this.onGround) {
      this.vy = this.sneakersT > 0 ? CFG.jumpVelSneakers : CFG.jumpVel;
      this.onGround = false;
      this.rollT = 0;
      this.rollBufferT = 0;
      this.jumpBufferT = 0;
      this.jumpCut = false;
      return 'jump';
    }
    // Airborne: buffer the jump so it fires the instant feet touch down
    // (pressing ↑ a hair early still hops — no swallowed inputs).
    this.jumpBufferT = CFG.jumpBufferTime;
    this.rollBufferT = 0;
    return null;
  }

  // Variable jump height: releasing jump while rising cuts the ascent.
  releaseJump() {
    if (!this.onGround && !this.jumpCut && this.vy > 0) {
      this.vy *= CFG.jumpCutMul;
      this.jumpCut = true;
    }
  }

  roll() {
    this.jumpBufferT = 0; // ↓ intent overrides any buffered jump
    if (this.onGround) {
      this.rollT = CFG.rollTime;
      return 'roll';
    }
    // Airborne: slam down and buffer the slide so it starts the moment
    // we land (pressing ↓ mid-jump must still slide under a low bar).
    this.vy = Math.min(this.vy, -18);
    this.rollBufferT = 0.3;
    return 'dive';
  }

  // Returns 'crash' handled by caller; here we only do motion+anim.
  update(dt, speed, t) {
    // power timers
    if (this.magnetT > 0) this.magnetT -= dt;
    if (this.sneakersT > 0) this.sneakersT -= dt;
    if (this.x2T > 0) this.x2T -= dt;
    if (this.rollBufferT > 0) this.rollBufferT -= dt;
    if (this.jumpBufferT > 0) this.jumpBufferT -= dt;

    // lateral
    const tx = CFG.laneX[this.lane];
    this.x += (tx - this.x) * Math.min(1, dt * CFG.laneSnap);
    // vertical (stronger gravity once falling -> snappy descent)
    if (!this.onGround) {
      const g = CFG.gravity * (this.vy < 0 ? CFG.fallGravityMul : 1);
      this.vy += g * dt;
      this.y += this.vy * dt;
      if (this.y <= GROUND_Y) {
        this.y = GROUND_Y;
        this.vy = 0;
        this.onGround = true;
        this.squashT = CFG.landSquashTime;
        // buffered ↑ pressed in the air -> jump again on touchdown
        if (this.jumpBufferT > 0) {
          this.jumpBufferT = 0;
          this.vy = this.sneakersT > 0 ? CFG.jumpVelSneakers : CFG.jumpVel;
          this.onGround = false;
          this.jumpCut = false;
        // buffered ↓ pressed in the air -> slide immediately on landing
        } else if (this.rollBufferT > 0) {
          this.rollT = CFG.rollTime;
          this.rollBufferT = 0;
        }
      }
    }

    if (this.rollT > 0) this.rollT -= dt;

    // ---- procedural animation ----
    const j = this.j;
    let slideDip = 0;
    // landing squash: 0 at rest, peaks mid-squash
    let squashSin = 0;
    if (this.squashT > 0) {
      this.squashT -= dt;
      const p = 1 - Math.max(0, this.squashT) / CFG.landSquashTime;
      squashSin = Math.sin(Math.max(0, Math.min(1, p)) * Math.PI);
    }

    if (this.onGround && !this.rolling) {
      this.runPhase += dt * (4.5 + speed * 0.55);
      const s = Math.sin(this.runPhase);
      const c = Math.cos(this.runPhase);
      j.legL.rotation.x = s * 0.95;
      j.legR.rotation.x = -s * 0.95;
      j.armL.rotation.x = -s * 0.85;
      j.armR.rotation.x = s * 0.85;
      j.armL.rotation.z = 0.12;
      j.armR.rotation.z = -0.12;
      j.torso.rotation.x = 0.14 + squashSin * 0.18;
      j.torso.position.y = 0.80 + Math.abs(c) * 0.05 - squashSin * 0.07;
      j.head.rotation.x = -0.1;
    } else if (this.rolling) {
      // Proper slide (not a somersault): recline back, legs straight out
      // in front, body dropped low, arms trailing. Blend eases in/out so
      // the pose never snaps at the start or end of the slide.
      const blendIn = (CFG.rollTime - this.rollT) / 0.08;
      const blendOut = this.rollT / 0.18;
      let b = Math.max(0, Math.min(1, blendIn, blendOut));
      b = b * b * (3 - 2 * b); // smoothstep
      slideDip = 0.5 * b;
      j.torso.rotation.x = 1.05 * b;
      j.torso.position.y = 0.80 - 0.38 * b;
      j.legL.rotation.x = 1.35 * b;
      j.legR.rotation.x = 1.22 * b;
      j.armL.rotation.x = -0.75 * b;
      j.armR.rotation.x = -0.75 * b;
      j.armL.rotation.z = 0.35 * b;
      j.armR.rotation.z = -0.35 * b;
      j.head.rotation.x = -0.35 * b;
    } else {
      // airborne pose shaped by vertical velocity: legs tuck while
      // rising, stretch out preparing for landing while falling
      const air = Math.max(-1, Math.min(1, this.vy / 10));
      j.legL.rotation.x = -0.55 - air * 0.35;
      j.legR.rotation.x = 0.35 - air * 0.3;
      j.armL.rotation.x = -0.6 + air * 0.4;
      j.armR.rotation.x = -0.6 + air * 0.4;
      j.armL.rotation.z = 0.12;
      j.armR.rotation.z = -0.12;
      j.torso.rotation.x = 0.2 - air * 0.14;
      j.torso.position.y = 0.80;
      j.head.rotation.x = -0.1;
    }

    // lean into lane changes, driven by actual lateral velocity
    const vx = dt > 0 ? (this.x - this.prevX) / dt : 0;
    this.prevX = this.x;
    const leanTarget = Math.max(-0.38, Math.min(0.38, vx * 0.02));
    this.lean += (leanTarget - this.lean) * Math.min(1, dt * 10);
    this.root.rotation.z = -this.lean;
    this.root.rotation.y = this.lean * 0.6;

    this.root.position.x = this.x;
    this.root.position.y = this.y - slideDip;
    if (squashSin > 0) {
      this.root.scale.set(1 + 0.07 * squashSin, 1 - 0.13 * squashSin, 1 + 0.07 * squashSin);
    } else {
      this.root.scale.set(1, 1, 1);
    }
  }
}
