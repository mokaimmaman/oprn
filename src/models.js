import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyPhotoMap, applySurfacePhoto } from './textures.js';
import { CFG } from './config.js';

// High-poly procedural road car: extruded bevelled side-profile body,
// separate glass canopy + roof panel, detailed wheels (torus tyres,
// 20-segment rims, merged 5-spoke faces, hub caps), round headlights,
// grille slats, bumpers, mirrors, handles, plates and exhaust.
// Faces -z like an oncoming car; parked cars keep rear toward camera.
function buildCarTemplate() {
  const root = new THREE.Group();
  root.name = 'car_root';
  // PBR car paint: metallic base + clearcoat lacquer over it
  const body = new THREE.MeshPhysicalMaterial({
    color: 0xd93a2b, metalness: 0.65, roughness: 0.9, // x metal roughnessMap below (~0.4)
    clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.15,
  });
  body.name = 'carBody';
  applyPhotoMap(body, 'roughnessMap', 'metalRough', 'metal_roughness.jpg', { repeat: [0.7, 0.7] });
  const trim = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.2 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x1d2b36, metalness: 0.9, roughness: 0.07, envMapIntensity: 1.5 });
  const tyreM = new THREE.MeshStandardMaterial({ color: 0x151619, metalness: 0.0, roughness: 0.96, envMapIntensity: 0.25 });
  const hubM = new THREE.MeshStandardMaterial({ color: 0xc7ccd4, metalness: 1.0, roughness: 0.25, envMapIntensity: 1.3 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x24282e, metalness: 0.4, roughness: 0.6, envMapIntensity: 0.6 });
  const headM = new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0x6b5f1e, metalness: 0.1, roughness: 0.3, envMapIntensity: 0.8 });
  const bulbM = new THREE.MeshStandardMaterial({ color: 0xfff8d8, emissive: 0x9a8a3a, metalness: 0.1, roughness: 0.25, envMapIntensity: 0.8 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0xd9251f, emissive: 0x5a0d06, metalness: 0.2, roughness: 0.35, envMapIntensity: 0.8 });
  const plateM = new THREE.MeshStandardMaterial({ color: 0xeef0ee, emissive: 0x222222, metalness: 0.1, roughness: 0.4, envMapIntensity: 0.6 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    root.add(m);
    return m;
  };

  // --- lower body: extruded side profile (shape x = length, y = height)
  const prof = new THREE.Shape();
  prof.moveTo(-2.02, 0.36);
  prof.lineTo(-2.16, 0.62);
  prof.quadraticCurveTo(-2.18, 0.82, -1.95, 0.88); // nose
  prof.quadraticCurveTo(-1.35, 0.99, -0.55, 1.00); // hood
  prof.lineTo(1.35, 0.99); // beltline deck
  prof.quadraticCurveTo(1.95, 0.97, 2.08, 0.82); // trunk lip
  prof.lineTo(2.14, 0.52);
  prof.quadraticCurveTo(2.14, 0.38, 1.95, 0.34);
  prof.lineTo(-1.85, 0.30);
  prof.quadraticCurveTo(-2.02, 0.30, -2.02, 0.36);
  const bodyGeo = new THREE.ExtrudeGeometry(prof, {
    depth: 1.66, steps: 2, bevelEnabled: true,
    bevelThickness: 0.09, bevelSize: 0.08, bevelSegments: 4, curveSegments: 16,
  });
  bodyGeo.rotateY(-Math.PI / 2); // shape x -> world z (front = -z), depth -> width
  bodyGeo.translate(0.92, 0, 0);
  add(bodyGeo, body, 0, 0, 0);

  // --- glass canopy + roof panel + B-pillars
  const cab = new THREE.Shape();
  cab.moveTo(-1.08, 0.94);
  cab.quadraticCurveTo(-0.62, 1.30, -0.28, 1.38);
  cab.lineTo(0.72, 1.40);
  cab.quadraticCurveTo(1.18, 1.28, 1.48, 0.96);
  cab.lineTo(-1.08, 0.94);
  const cabGeo = new THREE.ExtrudeGeometry(cab, {
    depth: 1.48, steps: 1, bevelEnabled: true,
    bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3, curveSegments: 16,
  });
  cabGeo.rotateY(-Math.PI / 2);
  cabGeo.translate(0.81, 0, 0);
  add(cabGeo, glassM, 0, 0, 0);
  add(new THREE.BoxGeometry(1.46, 0.08, 1.12), body, 0, 1.44, 0.22); // roof panel
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.04, 0.44, 0.10), darkM, sx * 0.80, 1.18, 0.28); // B-pillar
  }

  // --- wheels: torus tyre + rim disc + merged 5-spoke faces + hub cap
  function buildWheel() {
    const g = new THREE.Group();
    const tireGeo = new THREE.TorusGeometry(0.235, 0.115, 14, 30);
    tireGeo.rotateY(Math.PI / 2);
    g.add(new THREE.Mesh(tireGeo, tyreM));
    const rimGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.20, 20);
    rimGeo.rotateZ(Math.PI / 2);
    g.add(new THREE.Mesh(rimGeo, hubM));
    const spokes = [];
    for (const fx of [0.105, -0.105]) {
      for (let i = 0; i < 5; i++) {
        const sg = new THREE.BoxGeometry(0.03, 0.30, 0.065);
        sg.translate(0, 0.10, 0);
        sg.applyMatrix4(new THREE.Matrix4().makeRotationX(i * Math.PI * 2 / 5));
        sg.translate(fx, 0, 0);
        spokes.push(sg);
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(spokes), hubM));
    const capGeo = new THREE.SphereGeometry(0.075, 16, 12);
    capGeo.scale(0.55, 1, 1);
    g.add(new THREE.Mesh(capGeo, hubM));
    return g;
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = buildWheel();
      w.position.set(sx * 0.82, 0.35, sz * 1.38);
      root.add(w);
    }
  }

  // --- front: round headlights + bulbs, grille with slats, bumper, plate
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.115, 0.115, 0.07, 20), headM, sx * 0.58, 0.80, -2.20, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), bulbM, sx * 0.58, 0.80, -2.25, Math.PI / 2);
  }
  add(new THREE.BoxGeometry(0.92, 0.15, 0.05), darkM, 0, 0.66, -2.24);
  add(new THREE.BoxGeometry(0.92, 0.025, 0.02), hubM, 0, 0.62, -2.27);
  add(new THREE.BoxGeometry(0.92, 0.025, 0.02), hubM, 0, 0.70, -2.27);
  add(new THREE.BoxGeometry(1.84, 0.17, 0.12), trim, 0, 0.40, -2.20);
  add(new THREE.BoxGeometry(0.46, 0.13, 0.03), plateM, 0, 0.54, -2.27);

  // --- rear: taillights, bumper, plate, exhaust
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.36, 0.12, 0.06), tailM, sx * 0.58, 0.88, 2.14);
  }
  add(new THREE.BoxGeometry(1.84, 0.17, 0.12), trim, 0, 0.42, 2.20);
  add(new THREE.BoxGeometry(0.46, 0.13, 0.03), plateM, 0, 0.72, 2.17);
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 16), hubM, 0.55, 0.27, 2.18, Math.PI / 2);

  // --- mirrors, handles, side trim
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10), darkM, sx * 0.97, 1.16, -0.52, 0, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(0.05, 0.10, 0.17), darkM, sx * 1.06, 1.17, -0.52);
    add(new THREE.BoxGeometry(0.03, 0.035, 0.20), darkM, sx * 0.935, 0.99, -0.15);
    add(new THREE.BoxGeometry(0.03, 0.035, 0.20), darkM, sx * 0.935, 0.99, 0.72);
    add(new THREE.BoxGeometry(0.02, 0.05, 3.2), hubM, sx * 0.935, 0.58, 0);
  }

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return root;
}

// Tune loaded GLB materials to PBR parameters by name class (metals
// shiny, cloth/skin/leaf rough, glass reflective). Converts anything
// non-Standard on the fly while preserving colour/map/emissive.
function tunePBRMaterials(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const tuned = list.map((m) => {
      let std = m;
      if (!m.isMeshStandardMaterial) {
        std = new THREE.MeshStandardMaterial({
          color: m.color ? m.color.getHex() : 0xffffff,
          map: m.map || null,
          emissive: m.emissive ? m.emissive.getHex() : 0x000000,
          emissiveIntensity: m.emissiveIntensity !== undefined ? m.emissiveIntensity : 1,
          roughness: 0.85, metalness: 0.0,
        });
        std.name = m.name || '';
      }
      const n = (std.name || '').toLowerCase();
      if (n === 'magnetred') {
        // painted metal: mostly diffuse red + a whisper of emissive so it
        // never reads black in shadow (was metalness 0 / rough 0.8 via else)
        std.metalness = 0.3; std.roughness = 0.45; std.envMapIntensity = 1.1;
        std.emissive.setHex(0x2a0805);
      } else if (n === 'red') {
        std.metalness = 0.15; std.roughness = 0.5; std.envMapIntensity = 0.9;
      } else if (/gold/.test(n)) {
        // 0.85 metal keeps a diffuse component: fully metallic gold at
        // glancing angles mirrored the dark ground bounce and read black
        std.metalness = 0.85; std.roughness = 0.34; std.envMapIntensity = 1.5;
        std.emissive.setHex(0x1f1202);
      } else if (/steel|metal|chrome|silver/.test(n)) {
        std.metalness = 0.9; std.roughness = 0.32; std.envMapIntensity = 1.35;
      } else if (/win|glass/.test(n)) {
        std.metalness = 0.85; std.roughness = 0.12; std.envMapIntensity = 1.4;
      } else if (/lampwarm|bulb|neon/.test(n)) {
        std.roughness = 0.4; std.envMapIntensity = 0.8;
      } else if (/skin/.test(n)) {
        std.metalness = 0.0; std.roughness = 0.55; std.envMapIntensity = 0.4;
      } else if (/leaf|wood|jeans|hoodie|denim|cloth|guard|dog|cap|shoe/.test(n)) {
        std.metalness = 0.0; std.roughness = 0.88; std.envMapIntensity = 0.35;
      } else {
        std.metalness = 0.0; std.roughness = 0.8; std.envMapIntensity = 0.45;
      }
      // Clearcoat lacquer ONLY on painted red metal (barrier stripes,
      // magnet body). Gold/gear/key deliberately stay Standard: with a
      // clearcoat layer their metallic reflections read near-black in
      // this environment; brighter Standard params look better.
      if (n === 'red' || n === 'magnetred') {
        const cc = n === 'magnetred' ? 0.5 : 0.6;
        const phys = new THREE.MeshPhysicalMaterial({
          color: std.color.getHex(), map: std.map || null,
          normalMap: std.normalMap || null,
          emissive: std.emissive.getHex(),
          roughness: std.roughness, metalness: std.metalness,
          clearcoat: cc, clearcoatRoughness: 0.3,
          envMapIntensity: std.envMapIntensity,
        });
        phys.name = std.name;
        std = phys;
      }
      // Real CC0 photo PBR maps (assets/textures/, see CREDITS.md) —
      // only where geometry has UVs (character cloth, tree bark/leaves).
      // Colour tints land with the photo via onAssign, never before.
      if (o.geometry && o.geometry.attributes && o.geometry.attributes.uv) {
        applySurfacePhoto(std);
      }
      return std;
    });
    o.material = Array.isArray(o.material) ? tuned : tuned[0];
  });
}

// GLB templates loaded once at boot. Runtime clones share geometry+material
// references, so spawning entities never allocates GPU resources.
export class Models {
  constructor() {
    this.templates = {};   // name -> Object3D (scene root child)
    this.carBodyMats = [];
    this.shadows = true;
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    const names = [
      'character', 'guard', 'dog', 'barrier', 'lowbar',
      'gear', 'power_magnet', 'power_sneakers',
      'power_x2', 'key', 'tree', 'lamp', 'fence',
    ];
    let done = 0;
    await Promise.all(names.map((name) => new Promise((resolve, reject) => {
      loader.load(`assets/${name}.glb`, (gltf) => {
        const root = gltf.scene;
        tunePBRMaterials(root);
        root.updateMatrixWorld(true);
        this.templates[name] = root;
        done++;
        if (onProgress) onProgress(done / names.length);
        resolve();
      }, undefined, reject);
    })));

    // procedural road car template (no GLB needed); cloned + recolored per spawn
    this.templates['car'] = buildCarTemplate();
    // pre-built material variants for car bodies (shared, tiny program count)
    for (const c of CFG.carColors) {
      const m = new THREE.MeshPhysicalMaterial({
        color: c, metalness: 0.65, roughness: 0.9, // x metal roughnessMap below (~0.4)
        clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.15,
      });
      m.name = 'carBody';
      applyPhotoMap(m, 'roughnessMap', 'metalRough', 'metal_roughness.jpg', { repeat: [0.7, 0.7] });
      this.carBodyMats.push(m);
    }
  }

  // Clone a template. Clones share geometry & materials with the template.
  instantiate(name) {
    const t = this.templates[name];
    const c = t.clone(true);
    c.visible = true;
    if (this.shadows) {
      c.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    }
    return c;
  }

  // Recolor a car clone's body slot to a random variant.
  recolorCar(carRoot) {
    const m = this.carBodyMats[(Math.random() * this.carBodyMats.length) | 0];
    carRoot.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'carBody') {
        o.material = m;
      }
    });
  }

  // Find a named node inside a clone (joint lookup for procedural animation).
  joint(root, name) {
    let found = null;
    root.traverse((o) => { if (!found && o.name === name) found = o; });
    return found;
  }
}