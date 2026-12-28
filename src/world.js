import * as THREE from 'three';
import { CFG } from './config.js';
import { Noise2D, seededRng } from './noise.js';
import { makeGroundGrainTexture, makeFacadeTexture, makeCloudTexture } from './textures.js';

// ---------------------------------------------------------------------------
// Merged segment geometry: 3-lane asphalt road + dashed lane markings +
// concrete sidewalks + grassy shoulders, in a single vertex-colored
// BufferGeometry. All segments share this one geometry, so the whole road
// costs a handful of draw calls forever.
// ---------------------------------------------------------------------------

function box(arr, idx, cx, cy, cz, sx, sy, sz, color) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  // 8 corners
  const x0 = cx - hx, x1 = cx + hx;
  const y0 = cy - hy, y1 = cy + hy;
  const z0 = cz - hz, z1 = cz + hz;
  const r = ((color >> 16) & 255) / 255, g = ((color >> 8) & 255) / 255, b = (color & 255) / 255;
  // sRGB -> linear-ish (three r150+ handles color management; keep as-is)
  // [plane axis, corners (4)] — axis picks which coords become UVs so
  // the procedural ground grain has consistent world-space density
  const faces = [
    ['z', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]], // +z
    ['z', [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]], // -z
    ['x', [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]], // +x
    ['x', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]], // -x
    ['y', [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]], // +y
    ['y', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]], // -y
  ];
  const UVS = 0.33;
  for (const [axis, corners] of faces) {
    const base = arr.pos.length / 3;
    for (const v of corners) {
      arr.pos.push(v[0], v[1], v[2]);
      arr.col.push(r, g, b);
      const u = (axis === 'x' ? v[2] : v[0]) * UVS;
      const vv = (axis === 'y' ? v[2] : v[1]) * UVS;
      arr.uv.push(u, vv);
    }
    arr.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  void idx;
}

function buildSegmentGeometry() {
  const L = CFG.segLen;
  const arr = { pos: [], col: [], uv: [], idx: [] };
  const ASPHALT = 0x3d3d44, ASPHALT_DK = 0x33333a, CURB = 0x9aa0a6;
  const SIDEWALK = 0xb9bdc2, GRASS = 0x7ccf5e, SAND = 0xe8c78f, PAINT = 0xf4f4f0, YELLOW = 0xf2c230;

  // asphalt bed (top face at y = 0)
  box(arr, 0, 0, -0.15, 0, 7.6, 0.3, L, ASPHALT);
  // subtle inner asphalt shading strips along the wheel paths
  for (const lane of CFG.laneX) {
    box(arr, 0, lane - 0.55, 0.002, 0, 0.5, 0.006, L, ASPHALT_DK);
    box(arr, 0, lane + 0.55, 0.002, 0, 0.5, 0.006, L, ASPHALT_DK);
  }
  // solid edge lines
  box(arr, 0, -3.42, 0.008, 0, 0.13, 0.016, L, PAINT);
  box(arr, 0,  3.42, 0.008, 0, 0.13, 0.016, L, PAINT);
  // dashed lane dividers at x = ±1.1 (boundaries of the 3 lanes)
  const dashLen = 1.15, gap = 1.05, step = dashLen + gap;
  const n = Math.floor(L / step);
  for (const bx of [-1.1, 1.1]) {
    for (let i = 0; i < n; i++) {
      const z = -L / 2 + (i + 0.5) * step;
      box(arr, 0, bx, 0.008, z, 0.13, 0.016, dashLen, PAINT);
    }
  }
  // solid double yellow line down the exact middle? no — lanes split at ±1.1;
  // add reflector studs along the outer lines instead (small yellow dots)
  for (let i = 0; i < 6; i++) {
    const z = -L / 2 + (i + 0.5) * (L / 6);
    box(arr, 0, -3.0, 0.008, z, 0.12, 0.02, 0.12, YELLOW);
    box(arr, 0,  3.0, 0.008, z, 0.12, 0.02, 0.12, YELLOW);
  }
  // curbs
  box(arr, 0, -3.95, 0.05, 0, 0.35, 0.4, L, CURB);
  box(arr, 0,  3.95, 0.05, 0, 0.35, 0.4, L, CURB);
  // concrete sidewalks (raised, top y=0.19) — extended to meet the grass
  // so there is no gap strip with no surface under the props
  box(arr, 0, -5.6, 0.02, 0, 2.95, 0.34, L, SIDEWALK);
  box(arr, 0,  5.6, 0.02, 0, 2.95, 0.34, L, SIDEWALK);
  // grassy verges (top y=0.10)
  box(arr, 0, -8.05, -0.05, 0, 2.0, 0.3, L, GRASS);
  box(arr, 0,  8.05, -0.05, 0, 2.0, 0.3, L, GRASS);
  // building plots (top y=0, flat, |x| 8..14) — buildings sit flush on
  // this, never floating over the road
  box(arr, 0, -11.0, -0.10, 0, 6.0, 0.2, L, SAND);
  box(arr, 0, 11.0, -0.10, 0, 6.0, 0.2, L, SAND);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(arr.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(arr.col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uv, 2));
  geo.setIndex(arr.idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------

// Procedurally generated building: varied footprint/height per seed,
// facade texture with lit/unlit windows, flat roof + optional rooftop
// plant box. Footprint depth (local z) <= 4.2m so it stays on its plot.
function buildProceduralBuilding(facadeTexs, roofMat, seedVal) {
  const rand = seededRng(seedVal);
  const h = 4.2 + rand() * 6.8;            // 4.2..11 m tall
  const wAlong = 3.2 + rand() * 1.6;       // local x (along road)
  const dAcross = 3.0 + rand() * 1.2;      // local z (toward road)
  const tex = facadeTexs[(rand() * facadeTexs.length) | 0];
  const tint = new THREE.Color().setHSL(
    rand() < 0.5 ? 0.06 + rand() * 0.05 : 0.52 + rand() * 0.08,
    0.08 + rand() * 0.14,
    0.74 + rand() * 0.18);
  const facadeMat = new THREE.MeshLambertMaterial({ map: tex, color: tint });
  const mats = [facadeMat, facadeMat, roofMat, roofMat, facadeMat, facadeMat];
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.BoxGeometry(wAlong, h, dAcross), mats);
  main.position.y = h / 2;
  g.add(main);
  if (rand() < 0.55) {
    const rw = wAlong * (0.3 + rand() * 0.25), rh = 0.5 + rand() * 0.7;
    const rd = dAcross * (0.3 + rand() * 0.25);
    const top = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), roofMat);
    top.position.set((rand() - 0.5) * wAlong * 0.4, h + rh / 2, (rand() - 0.5) * dAcross * 0.4);
    g.add(top);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export class World {
  constructor(scene, models) {
    this.scene = scene;
    this.models = models;

    scene.background = new THREE.Color(CFG.sky);
    scene.fog = new THREE.Fog(CFG.fog.color, CFG.fog.near, CFG.fog.far);

    // lights
    this.hemi = new THREE.HemisphereLight(0xbfe3ff, 0xd9c79a, 1.15);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d9, 2.2);
    this.sun.position.set(14, 24, 10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -18; sc.right = 18; sc.top = 24; sc.bottom = -24;
    sc.near = 4; sc.far = 70;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // far ground plane (static)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshLambertMaterial({ color: 0xd9c78f })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.28;
    ground.receiveShadow = true;
    scene.add(ground);

    // seeded procedural noise drives roadside scatter + ground tinting
    this.noise = new Noise2D(1337);

    // road segments — one shared geometry (per-segment material clone so
    // procedural noise can tint each stretch of ground slightly)
    this.segGeo = buildSegmentGeometry();
    this.grainTex = makeGroundGrainTexture(991);
    this.facadeTexs = [
      makeFacadeTexture(11, 5, 9),
      makeFacadeTexture(23, 4, 7),
      makeFacadeTexture(37, 6, 11),
    ];
    this.cloudTex = makeCloudTexture(55);
    this.roofMat = new THREE.MeshLambertMaterial({ color: 0x5a6068 });
    this.skylineGeo = new THREE.BoxGeometry(1, 1, 1);
    this.skylineGeo.translate(0, 0.5, 0); // origin at base for height scaling
    this.skylineMat = new THREE.MeshLambertMaterial({ color: 0x86a3c0 });
    this.segMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.grainTex });
    this.segments = [];
    for (let i = 0; i < CFG.segCount; i++) {
      const m = new THREE.Mesh(this.segGeo, this.segMat.clone());
      m.receiveShadow = true;
      m.position.z = -i * CFG.segLen + CFG.segLen / 2;
      scene.add(m);
      this.segments.push(m);
      m.userData.skyline = [-1, 1].map(() => {
        const s = new THREE.Mesh(this.skylineGeo, this.skylineMat);
        s.visible = false;
        return s;
      });
    }

    // prop pool (fixed type counts; recycled by repositioning only)
    this.props = [];
    const plan = [
      ['tree', 12], ['building', 16],
      ['lamp', 7], ['fence', 7],
    ];
    for (const [name, count] of plan) {
      for (let i = 0; i < count; i++) {
        const p = name === 'building'
          ? buildProceduralBuilding(this.facadeTexs, this.roofMat, 5000 + this.props.length * 137)
          : models.instantiate(name);
        if (name === 'tree') {
          // per-tree hue/lightness jitter so no two trees look identical
          const tr = seededRng(3000 + this.props.length * 71);
          p.traverse((o) => {
            if (o.isMesh && o.material && o.material.color) {
              o.material = o.material.clone();
              o.material.color.offsetHSL((tr() - 0.5) * 0.04, 0, (tr() - 0.5) * 0.09);
            }
          });
        }
        p.userData.propType = name;
        p.visible = false;
        scene.add(p);
        this.props.push(p);
      }
    }
    // procedural clouds drifting overhead (parallax in update)
    this.clouds = [];
    const cloudRand = seededRng(4242);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex, transparent: true,
        opacity: 0.55 + cloudRand() * 0.3, depthWrite: false, fog: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set((cloudRand() - 0.5) * 140, 17 + cloudRand() * 13, 30 - cloudRand() * 280);
      const w = 12 + cloudRand() * 16;
      sp.scale.set(w, w * 0.42, 1);
      scene.add(sp);
      this.clouds.push(sp);
    }
    this.propCursor = 0;
    this.scatterProps();
  }

  setShadows(on) {
    this.sun.castShadow = on;
  }

  scatterProps() {
    for (const seg of this.segments) {
      this.scatterFor(seg);
    }
  }

  scatterFor(seg) {
    // Procedural-noise ground tint: each stretch of road/grass/sidewalk
    // gets a slightly different brightness sampled from the noise field
    // at this segment's position (deterministic per recycled position).
    if (seg.material && seg.material.color) {
      const tu = this.noise.unit(seg.position.z * 0.008, 4.4);
      const c = 0.93 + tu * 0.14;
      seg.material.color.setRGB(c, c * 0.995, c * 0.985);
    }
    // distant skyline silhouettes on the far ground plane (y=-0.28):
    // heights/widths from the noise field, fogged naturally at range
    if (seg.userData.skyline) {
      seg.userData.skyline.forEach((s, idx) => {
        const sideS = idx === 0 ? -1 : 1;
        const hu = this.noise.unit(seg.position.z * 0.02 + idx * 31.7, 6.6);
        const wu = this.noise.unit(seg.position.z * 0.017 - idx * 9.3, -2.2);
        s.scale.set(6 + wu * 7, 6 + hu * 11, 6 + ((hu + wu) / 2) * 7);
        s.position.set(
          sideS * (25 + wu * 11), -0.28,
          (this.noise.unit(seg.position.z * 0.05 + idx * 7, 1.1) - 0.5) * CFG.segLen * 0.8);
        s.visible = true;
        seg.add(s);
      });
    }
    for (let k = 0; k < 3; k++) {
      const p = this.props[this.propCursor];
      this.propCursor = (this.propCursor + 1) % this.props.length;
      if (p.parent) p.parent.remove(p);
      p.visible = true;
      const type = p.userData.propType;
      // Noise-driven placement: samples drift smoothly along the road
      // (segment z), so the roadside evolves organically instead of
      // teleporting randomly on every recycle.
      const sz = seg.position.z;
      const u1 = this.noise.unit(sz * 0.045 + k * 17.31, 2.7);
      const u2 = this.noise.unit(sz * 0.013 - k * 7.77, 11.3);
      const u3 = this.noise.unit(sz * 0.09 + k * 3.7, -4.2);
      const side = this.noise.fbm(sz * 0.03 + k * 23.1, -8.9) >= 0 ? 1 : -1;
      let z = (u2 - 0.5) * CFG.segLen * 0.92;
      let x, y, s;
      if (type === 'building') {
        // Buildings go on the flat plots (top y=0) far enough out that the
        // whole footprint rests on ground at or above y=0 (plot flush,
        // grass edge slightly sunk) — never floating over the road.
        s = 0.85 + u3 * 0.4;
        x = side * (10.4 + u1 * 0.7);
        y = 0;
      } else if (type === 'lamp') {
        // Lamps line the inner grass edge at a steady per-segment
        // rhythm, like real street lighting
        s = 0.95 + u3 * 0.15;
        x = side * 7.35;
        y = 0.10;
        z = -3.2;
      } else if (type === 'fence') {
        // Fences run along the inner grass edge, centred per segment
        // so consecutive runs meet end-to-end
        s = 0.95 + u3 * 0.1;
        x = side * 7.3;
        y = 0.10;
        z = 0;
      } else {
        // Trees on the grass strip only (top y=0.10, |x| >= 7.3) — the
        // footpath (sidewalk, ends at |x| = 7.075) stays completely
        // clear: nothing stands on it, not even trees.
        s = 0.8 + u3 * 0.7;
        x = side * (7.3 + u1 * 1.5);
        y = 0.10;
      }
      p.position.set(x, y, z);
      p.rotation.y = (u2 - 0.5) * 0.6 + (side < 0 ? Math.PI / 2 : -Math.PI / 2);
      p.scale.setScalar(s);
      seg.add(p);
    }
  }

  // Move the treadmill. Returns nothing; entities move themselves.
  update(dz) {
    for (const c of this.clouds) {
      c.position.z += dz * 0.05; // slow parallax against the treadmill
      if (c.position.z > 45) c.position.z -= 300;
    }
    const span = CFG.segCount * CFG.segLen;
    for (const seg of this.segments) {
      seg.position.z += dz;
      if (seg.position.z - CFG.segLen / 2 > CFG.despawnZ + 8) {
        seg.position.z -= span;
        // re-scatter props on recycled segment
        for (let i = seg.children.length - 1; i >= 0; i--) {
          seg.remove(seg.children[i]);
        }
        this.scatterFor(seg);
      }
    }
  }

  reset() {
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      seg.position.z = -i * CFG.segLen + CFG.segLen / 2;
      for (let j = seg.children.length - 1; j >= 0; j--) seg.remove(seg.children[j]);
    }
    this.scatterProps();
  }
}