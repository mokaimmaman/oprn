import * as THREE from 'three';
import { CFG } from './config.js';
import { Noise2D, seededRng } from './noise.js';
import { makeGroundMaps, makeFacadeTextures, makeCloudTexture } from './textures.js';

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

// Procedurally generated high-poly building: varied footprint/height per
// seed, facade texture with lit/unlit windows, setback upper tier on tall
// towers, parapet slab, balcony slabs + entrance on the road-facing
// facade (local +z faces the road after scatter rotation), rooftop plant.
// Footprint depth (local z) <= 4.2m so it stays on its plot.
function buildProceduralBuilding(facadeTexs, roofMat, seedVal) {
  const rand = seededRng(seedVal);
  const H = 4.2 + rand() * 6.8;             // total height 4.2..11 m
  const wAlong = 3.2 + rand() * 1.6;        // local x (along road)
  const dAcross = 3.0 + rand() * 1.2;       // local z (toward road)
  const tex = facadeTexs[(rand() * facadeTexs.length) | 0];
  const tint = new THREE.Color().setHSL(
    rand() < 0.5 ? 0.06 + rand() * 0.05 : 0.52 + rand() * 0.08,
    0.08 + rand() * 0.14,
    0.74 + rand() * 0.18);
  const facadeMat = new THREE.MeshStandardMaterial({
    map: tex.map, normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: tint, metalness: 0.04, roughness: 0.82, envMapIntensity: 0.5,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.0, roughness: 0.7, envMapIntensity: 0.4 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x33404c, metalness: 0.6, roughness: 0.35, envMapIntensity: 0.9 });
  const wallMats = [facadeMat, facadeMat, roofMat, roofMat, facadeMat, facadeMat];
  const g = new THREE.Group();
  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  const setback = H > 6.2 && rand() < 0.72;
  const lowerH = setback ? H * 0.62 : H;
  const main = new THREE.Mesh(new THREE.BoxGeometry(wAlong, lowerH, dAcross), wallMats);
  main.position.y = lowerH / 2;
  g.add(main);
  let topW = wAlong, topD = dAcross;
  if (setback) {
    const tierH = H * 0.38;
    const tier = new THREE.Mesh(
      new THREE.BoxGeometry(wAlong * 0.68, tierH, dAcross * 0.68), wallMats);
    tier.position.y = lowerH + tierH / 2;
    g.add(tier);
    topW = wAlong * 0.68;
    topD = dAcross * 0.68;
  }
  // parapet slab capping the very top
  addBox(topW + 0.16, 0.16, topD + 0.16, roofMat, 0, H + 0.08, 0);
  // balcony slabs on the road-facing (+z) facade, lower section only
  for (let by = 2.7; by < lowerH - 0.4; by += 2.7) {
    addBox(wAlong * 0.82, 0.07, 0.24, trimMat, 0, by, dAcross / 2 + 0.12);
  }
  // entrance door + canopy
  addBox(0.95, 2.1, 0.06, doorMat, 0, 1.05, dAcross / 2 + 0.03);
  addBox(wAlong * 0.42, 0.08, 0.55, trimMat, 0, 2.32, dAcross / 2 + 0.26);
  // rooftop plant block
  if (rand() < 0.55) {
    const rw = topW * (0.35 + rand() * 0.25), rh = 0.5 + rand() * 0.7;
    const rd = topD * (0.35 + rand() * 0.25);
    addBox(rw, rh, rd, roofMat,
      (rand() - 0.5) * topW * 0.3, H + rh / 2, (rand() - 0.5) * topD * 0.3);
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
    this.hemi = new THREE.HemisphereLight(0xbfe3ff, 0xd9c79a, 0.55); // env IBL carries the rest
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d9, 2.2);
    this.sun.position.set(14, 24, 10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 4;
    const sc = this.sun.shadow.camera;
    sc.left = -18; sc.right = 18; sc.top = 24; sc.bottom = -24;
    sc.near = 4; sc.far = 70;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // far ground plane (static)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ color: 0xd9c78f, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.3 })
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
    this.groundMaps = makeGroundMaps(991);
    this.facadeTexs = [
      makeFacadeTextures(11, 5, 9),
      makeFacadeTextures(23, 4, 7),
      makeFacadeTextures(37, 6, 11),
    ];
    this.cloudTex = makeCloudTexture(55);
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.4 });
    this.skylineGeo = new THREE.BoxGeometry(1, 1, 1);
    this.skylineGeo.translate(0, 0.5, 0); // origin at base for height scaling
    this.skylineMat = new THREE.MeshStandardMaterial({ color: 0x86a3c0, roughness: 0.9, metalness: 0.1, envMapIntensity: 0.5 });
    this.segMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: this.groundMaps.map,
      normalMap: this.groundMaps.normalMap,
      roughnessMap: this.groundMaps.roughnessMap,
      roughness: 1.0, metalness: 0.0, envMapIntensity: 0.35,
    });
    this.segMat.normalScale.set(0.8, 0.8);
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
        if (name === 'tree') {
          // extra high-poly foliage: noise-displaced icosphere blobs
          // clustered on the GLB canopy (canopy centres in glTF space)
          const leafMats = [
            new THREE.MeshStandardMaterial({ color: 0x4da344, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.35 }),
            new THREE.MeshStandardMaterial({ color: 0x67bd52, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.35 }),
          ];
          const blobs = [
            [0, 0.95, 0, 0.34], [-0.30, 1.18, 0.14, 0.26],
            [0.30, 1.24, -0.12, 0.24], [0.02, 1.52, 0.05, 0.22],
          ];
          blobs.forEach(([bx, by, bz, br], bi) => {
            const geo = new THREE.IcosahedronGeometry(br, 2);
            const pos = geo.attributes.position;
            const v = new THREE.Vector3();
            const seedOff = this.props.length * 3.7 + bi * 11.1;
            for (let vi = 0; vi < pos.count; vi++) {
              v.fromBufferAttribute(pos, vi);
              const d = 1 + (this.noise.unit(v.x * 9 + seedOff, v.y * 9 - v.z * 7) - 0.5) * 0.38;
              v.multiplyScalar(d);
              pos.setXYZ(vi, v.x, v.y, v.z);
            }
            geo.computeVertexNormals();
            const m = new THREE.Mesh(geo, leafMats[bi % 2]);
            m.position.set(bx, by, bz);
            m.castShadow = true;
            p.add(m);
          });
        }
        if (name === 'lamp') {
          // glowing bulb sphere in the head + flared base (glTF head at
          // (0, 2.74, -0.42); bulb sits just under it)
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 20, 14),
            new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0x8a5f1e, roughness: 0.4, metalness: 0.0, envMapIntensity: 0.6 }));
          bulb.position.set(0, 2.66, -0.42);
          p.add(bulb);
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.09, 0.13, 0.3, 20),
            new THREE.MeshStandardMaterial({ color: 0x8f959c, metalness: 0.9, roughness: 0.35, envMapIntensity: 1.0 }));
          base.position.y = 0.15;
          base.castShadow = true;
          p.add(base);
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