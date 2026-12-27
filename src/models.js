import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CFG } from './config.js';

// Procedural road car built from primitives. Faces -z like an oncoming car;
// parked cars use the same model (taillights toward the camera).
function buildCarTemplate() {
  const root = new THREE.Group();
  root.name = 'car_root';
  const body = new THREE.MeshLambertMaterial({ color: 0xd93a2b });
  body.name = 'carBody';
  const trim = new THREE.MeshLambertMaterial({ color: 0x8f959c });
  const win = new THREE.MeshLambertMaterial({ color: 0x1c2b33 });
  const wheel = new THREE.MeshLambertMaterial({ color: 0x17181a });
  const hub = new THREE.MeshLambertMaterial({ color: 0xc7ccd4 });
  const head = new THREE.MeshLambertMaterial({ color: 0xfff3b0, emissive: 0x6b5f1e });
  const tail = new THREE.MeshLambertMaterial({ color: 0xd9251f, emissive: 0x5a0d06 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    root.add(m);
    return m;
  };
  // main body + lower skirt
  add(new THREE.BoxGeometry(1.86, 0.62, 4.3), body, 0, 0.78, 0);
  add(new THREE.BoxGeometry(1.9, 0.22, 4.36), trim, 0, 0.47, 0);
  // cabin
  add(new THREE.BoxGeometry(1.62, 0.6, 2.15), body, 0, 1.33, 0.28);
  // windshield + rear glass
  add(new THREE.BoxGeometry(1.44, 0.34, 0.06), win, 0, 1.37, -0.82);
  add(new THREE.BoxGeometry(1.44, 0.32, 0.06), win, 0, 1.37, 1.38);
  // side windows
  add(new THREE.BoxGeometry(0.06, 0.3, 1.7), win, -0.82, 1.35, 0.28);
  add(new THREE.BoxGeometry(0.06, 0.3, 1.7), win, 0.82, 1.35, 0.28);
  // headlights (front, -z) and taillights (rear, +z)
  for (const sx of [-0.6, 0.6]) {
    add(new THREE.BoxGeometry(0.36, 0.14, 0.06), head, sx, 0.82, -2.16);
    add(new THREE.BoxGeometry(0.36, 0.14, 0.06), tail, sx, 0.82, 2.16);
  }
  // wheels (cylinder axis rotated to x) + hub caps
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.28, 10);
  for (const sx of [-0.94, 0.94]) {
    for (const sz of [-1.38, 1.38]) {
      add(wheelGeo, wheel, sx, 0.34, sz, 0, 0, Math.PI / 2);
      add(hubGeo, hub, sx, 0.34, sz, 0, 0, Math.PI / 2);
    }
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
      'coin', 'power_magnet', 'power_jetpack', 'power_sneakers',
      'power_x2', 'hoverboard', 'key', 'tree', 'building_a',
      'building_b', 'lamp', 'fence',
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