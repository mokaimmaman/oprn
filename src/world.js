import * as THREE from 'three';
import { CFG } from './config.js';
import { Noise2D, seededRng } from './noise.js';
import { makeGroundMaps, makeFacadeTextures, makeCloudTexture, applyPhotoMap, applySurfacePhoto } from './textures.js';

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
  // Three sub-geometries with different materials:
  //  road     — CC0 photo asphalt (vertex colours near-white, photo shows)
  //  concrete — CC0 photo concrete curbs + sidewalks
  //  rest     — paint markings, grass, plots (procedural grain material)
  const road = { pos: [], col: [], uv: [], idx: [] };
  const conc = { pos: [], col: [], uv: [], idx: [] };
  const grass = { pos: [], col: [], uv: [], idx: [] };
  const rest = { pos: [], col: [], uv: [], idx: [] };
  const ASPHALT_DK = 0x242424, CURB = 0xe2e2e2; // near-black wheel strips
  const SIDEWALK = 0xf4f4f4, GRASS = 0x7ccf5e, SAND = 0xe8c78f, PAINT = 0xf4f4f0, YELLOW = 0xf2c230;

  // asphalt bed (top face at y = 0) + wheel-path shading strips
  box(road, 0, 0, -0.15, 0, 7.6, 0.3, L, 0x333333); // photo x dark tint = black asphalt (sidewalk untouched)
  for (const lane of CFG.laneX) {
    box(road, 0, lane - 0.55, 0.002, 0, 0.5, 0.006, L, ASPHALT_DK);
    box(road, 0, lane + 0.55, 0.002, 0, 0.5, 0.006, L, ASPHALT_DK);
  }
  // solid edge lines
  box(rest, 0, -3.42, 0.008, 0, 0.13, 0.016, L, PAINT);
  box(rest, 0,  3.42, 0.008, 0, 0.13, 0.016, L, PAINT);
  // dashed lane dividers at x = ±1.1 (boundaries of the 3 lanes)
  const dashLen = 1.15, gap = 1.05, step = dashLen + gap;
  const n = Math.floor(L / step);
  for (const bx of [-1.1, 1.1]) {
    for (let i = 0; i < n; i++) {
      const z = -L / 2 + (i + 0.5) * step;
      box(rest, 0, bx, 0.008, z, 0.13, 0.016, dashLen, PAINT);
    }
  }
  // reflector studs along the outer lines (small yellow dots)
  for (let i = 0; i < 6; i++) {
    const z = -L / 2 + (i + 0.5) * (L / 6);
    box(rest, 0, -3.0, 0.008, z, 0.12, 0.02, 0.12, YELLOW);
    box(rest, 0,  3.0, 0.008, z, 0.12, 0.02, 0.12, YELLOW);
  }
  // curbs + concrete sidewalks (raised, top y=0.19) — extended to meet
  // the grass so there is no gap strip under the props
  box(conc, 0, -3.95, 0.05, 0, 0.35, 0.4, L, CURB);
  box(conc, 0,  3.95, 0.05, 0, 0.35, 0.4, L, CURB);
  box(conc, 0, -5.6, 0.02, 0, 2.95, 0.34, L, SIDEWALK);
  box(conc, 0,  5.6, 0.02, 0, 2.95, 0.34, L, SIDEWALK);
  // grassy verges (top y=0.10) — photo grass, near-white vertex tint
  box(grass, 0, -8.05, -0.05, 0, 2.0, 0.3, L, 0xe9f3da);
  box(grass, 0,  8.05, -0.05, 0, 2.0, 0.3, L, 0xe9f3da);
  // building plots (top y=0, flat, |x| 8..14) — buildings sit flush on
  // this, never floating over the road
  box(rest, 0, -11.0, -0.10, 0, 6.0, 0.2, L, SAND);
  box(rest, 0, 11.0, -0.10, 0, 6.0, 0.2, L, SAND);

  const finish = (a) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    geo.setIndex(a.idx);
    geo.computeVertexNormals();
    return geo;
  };
  return { road: finish(road), concrete: finish(conc), grass: finish(grass), rest: finish(rest) };
}

// ---------------------------------------------------------------------------

// Procedurally generated high-poly building: varied footprint/height per
// seed, facade texture with lit/unlit windows, setback upper tier on tall
// towers, parapet slab, balcony slabs + entrance on the road-facing
// facade (local +z faces the road after scatter rotation), rooftop plant.
// Footprint depth (local z) <= 4.2m so it stays on its plot.
function buildProceduralBuilding(facadeTexs, roofMat, seedVal) {
  const rand = seededRng(seedVal);
  const H = 5.0 + rand() * 7.5;             // total height 5..12.5 m (2+ storeys vs 1.7 m human)
  const wAlong = 3.2 + rand() * 1.6;        // local x (along road)
  const dAcross = 3.0 + rand() * 1.2;       // local z (toward road)
  const tex = facadeTexs[(rand() * facadeTexs.length) | 0];
  const tint = new THREE.Color().setHSL(
    rand() < 0.5 ? 0.06 + rand() * 0.05 : 0.52 + rand() * 0.08,
    0.08 + rand() * 0.14,
    0.74 + rand() * 0.18);
  const facadeMat = new THREE.MeshStandardMaterial({
    map: tex.map, normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: tint, metalness: 0.04, roughness: 0.82, envMapIntensity: 0.5, aoMapIntensity: 0.7,
  });
  if (tex.photo) {
    // photoreal glass-tower facade set replaces the canvas maps on load
    applyPhotoMap(facadeMat, 'map', tex.photoKey + 'Color', tex.photo + '_color.jpg', { srgb: true });
    applyPhotoMap(facadeMat, 'normalMap', tex.photoKey + 'Normal', tex.photo + '_normal.jpg');
    applyPhotoMap(facadeMat, 'roughnessMap', tex.photoKey + 'Rough', tex.photo + '_roughness.jpg');
    applyPhotoMap(facadeMat, 'aoMap', tex.photoKey + 'AO', tex.photo + '_ao.jpg');
  }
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

  const setback = H > 7.0 && rand() < 0.72;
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
  for (let by = 2.9; by < lowerH - 0.4; by += 2.7) {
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
    // warm daylight: soft sky-blue/ground-amber hemisphere + warm sun
    // (lower angle -> longer, softer-looking directional shadows)
    this.hemi = new THREE.HemisphereLight(0xdcefff, 0xe8cd94, 0.85);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe0b0, 2.5);
    this.sun.position.set(16, 20, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 4;
    const sc = this.sun.shadow.camera;
    sc.left = -18; sc.right = 18; sc.top = 26; sc.bottom = -26;
    sc.near = 4; sc.far = 70;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // far ground plane (static)
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xe3e0bd, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.3, aoMapIntensity: 0.5 });
    applyPhotoMap(groundMat, 'map', 'grassFarColor', 'grass_color.jpg', { srgb: true, repeat: [120, 120] });
    applyPhotoMap(groundMat, 'normalMap', 'grassFarNormal', 'grass_normal.jpg', { repeat: [120, 120] });
    applyPhotoMap(groundMat, 'roughnessMap', 'grassFarRough', 'grass_roughness.jpg', { repeat: [120, 120] });
    applyPhotoMap(groundMat, 'aoMap', 'grassFarAO', 'grass_ao.jpg', { repeat: [120, 120] });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.28;
    ground.receiveShadow = true;
    scene.add(ground);

    // seeded procedural noise drives roadside scatter + ground tinting
    this.noise = new Noise2D(1337);

    // road segments — one shared geometry (per-segment material clone so
    // procedural noise can tint each stretch of ground slightly)
    this.segGeos = buildSegmentGeometry();
    this.groundMaps = makeGroundMaps(991);
    this.facadeTexs = [
      makeFacadeTextures(11, 5, 9),
      { ...makeFacadeTextures(23, 4, 7), photoKey: 'facB', photo: 'facade_b' },
      { ...makeFacadeTextures(37, 6, 11), photoKey: 'facA', photo: 'facade_a' },
    ];
    this.cloudTex = makeCloudTexture(55);
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.4 });
    this.segMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: this.groundMaps.map,
      normalMap: this.groundMaps.normalMap,
      roughnessMap: this.groundMaps.roughnessMap,
      roughness: 1.0, metalness: 0.0, envMapIntensity: 0.35,
    });
    this.segMat.normalScale.set(0.8, 0.8);
    // CC0 photo PBR materials for road + sidewalk (shared across
    // segments; maps patch in when loaded, procedural until then)
    this.roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.3 });
    this.roadMat.normalScale.set(0.85, 0.85);
    this.roadMat.aoMapIntensity = 0.9;
    applyPhotoMap(this.roadMat, 'map', 'asphaltColor', 'asphalt_color.jpg', { srgb: true });
    applyPhotoMap(this.roadMat, 'normalMap', 'asphaltNormal', 'asphalt_normal.jpg');
    applyPhotoMap(this.roadMat, 'roughnessMap', 'asphaltRough', 'asphalt_roughness.jpg');
    applyPhotoMap(this.roadMat, 'aoMap', 'asphaltAO', 'asphalt_ao.jpg'); // baked ambient occlusion
    this.concreteMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.4 });
    this.concreteMat.normalScale.set(0.6, 0.6);
    applyPhotoMap(this.concreteMat, 'map', 'concreteColor', 'concrete_color.jpg', { srgb: true });
    applyPhotoMap(this.concreteMat, 'normalMap', 'concreteNormal', 'concrete_normal.jpg');
    applyPhotoMap(this.concreteMat, 'roughnessMap', 'concreteRough', 'concrete_roughness.jpg');

    this.grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.35, aoMapIntensity: 0.8 });
    this.grassMat.normalScale.set(0.7, 0.7);
    applyPhotoMap(this.grassMat, 'map', 'grassColor', 'grass_color.jpg', { srgb: true });
    applyPhotoMap(this.grassMat, 'normalMap', 'grassNormal', 'grass_normal.jpg');
    applyPhotoMap(this.grassMat, 'roughnessMap', 'grassRough', 'grass_roughness.jpg');
    applyPhotoMap(this.grassMat, 'aoMap', 'grassAO', 'grass_ao.jpg'); // baked ambient occlusion

    this.segments = [];
    for (let i = 0; i < CFG.segCount; i++) {
      const seg = new THREE.Group();
      const restMat = this.segMat.clone(); // per-segment tint (rest layer only)
      const road = new THREE.Mesh(this.segGeos.road, this.roadMat);
      const conc = new THREE.Mesh(this.segGeos.concrete, this.concreteMat);
      const grassM = new THREE.Mesh(this.segGeos.grass, this.grassMat);
      const rest = new THREE.Mesh(this.segGeos.rest, restMat);
      for (const mm of [road, conc, grassM, rest]) {
        mm.receiveShadow = true;
        mm.userData.terrain = true; // kept across segment recycling
        seg.add(mm);
      }
      seg.userData.restMat = restMat;
      seg.position.z = -i * CFG.segLen + CFG.segLen / 2;
      scene.add(seg);
      this.segments.push(seg);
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
              // photo maps must be (re)applied to the CLONE — template
              // callbacks never reach it (this caused pale/white trunks)
              if (o.geometry && o.geometry.attributes && o.geometry.attributes.uv) {
                applySurfacePhoto(o.material);
              }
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
    if (seg.userData.restMat) {
      const tu = this.noise.unit(seg.position.z * 0.008, 4.4);
      const c = 0.93 + tu * 0.14;
      seg.userData.restMat.color.setRGB(c, c * 0.995, c * 0.985);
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
        s = 0.9 + u3 * 0.3;
        x = side * (10.4 + u1 * 0.7);
        y = 0;
      } else if (type === 'lamp') {
        // Lamps line the inner grass edge at a steady per-segment
        // rhythm, like real street lighting
        s = 0.97 + u3 * 0.08;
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
        s = 0.85 + u3 * 0.32;
        x = side * (7.55 + u1 * 1.35);
        y = 0.10;
      }
      p.position.set(x, y, z);
      p.rotation.y = (u2 - 0.5) * 0.6 + (side < 0 ? Math.PI / 2 : -Math.PI / 2);
      if (type === 'lamp') p.rotation.y += Math.PI; // arm (+bulb) faces the road, not away from it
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
          if (seg.children[i].userData.propType) seg.remove(seg.children[i]);
        }
        this.scatterFor(seg);
      }
    }
  }

  reset() {
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      seg.position.z = -i * CFG.segLen + CFG.segLen / 2;
      for (let j = seg.children.length - 1; j >= 0; j--) {
        if (seg.children[j].userData.propType) seg.remove(seg.children[j]);
      }
    }
    this.scatterProps();
  }
}