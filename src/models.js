import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from './config.js';

// High-poly procedural road car: extruded bevelled side-profile body,
// separate glass canopy + roof panel, detailed wheels (torus tyres,
// 20-segment rims, merged 5-spoke faces, hub caps), round headlights,
// grille slats, bumpers, mirrors, handles, plates and exhaust.
// Faces -z like an oncoming car; parked cars keep rear toward camera.
function buildCarTemplate() {
  const root = new THREE.Group();
  root.name = 'car_root';
  const body = new THREE.MeshLambertMaterial({ color: 0xd93a2b });
  body.name = 'carBody';
  const trim = new THREE.MeshLambertMaterial({ color: 0x9aa2ab });
  const glassM = new THREE.MeshLambertMaterial({ color: 0x1d2b36 });
  const tyreM = new THREE.MeshLambertMaterial({ color: 0x151619 });
  const hubM = new THREE.MeshLambertMaterial({ color: 0xc7ccd4 });
  const darkM = new THREE.MeshLambertMaterial({ color: 0x24282e });
  const headM = new THREE.MeshLambertMaterial({ color: 0xfff3b0, emissive: 0x6b5f1e });
  const bulbM = new THREE.MeshLambertMaterial({ color: 0xfff8d8, emissive: 0x9a8a3a });
  const tailM = new THREE.MeshLambertMaterial({ color: 0xd9251f, emissive: 0x5a0d06 });
  const plateM = new THREE.MeshLambertMaterial({ color: 0xeef0ee, emissive: 0x222222 });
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
      'coin', 'power_magnet', 'power_sneakers',
      'power_x2', 'key', 'tree', 'lamp', 'fence',
    ];
    let done = 0;
    await Promise.all(names.map((name) => new Promise((resolve, reject) => {
      loader.load(`assets/${name}.glb`, (gltf) => {
        const root = gltf.scene;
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
      const m = new THREE.MeshLambertMaterial({ color: c });
      m.name = 'carBody';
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