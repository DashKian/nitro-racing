// Car loading (.glb), neutral placeholder, paint, wheels, LOD, nitro flames and pooling.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { CARS, PAINTS } from './config.js';
import { blobTexture, dotTexture } from './textures.js';

// ---------- headlights and tail lights for every car ----------
// Each car only stores where its lights are; LightRig draws all of them with one call per kind.
const KINDS = ['head', 'tail', 'brake', 'headGlow', 'tailGlow', 'pool'], MAX = 80;
export class LightRig {
  constructor(scene) {
    const map = dotTexture(), plane = new THREE.PlaneGeometry(1, 1);
    const mat = (r, g, b) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(r, g, b), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mats = { head: mat(1.4, 1.3, 1.05), tail: mat(0.9, 0.03, 0.02), brake: mat(2, 0.06, 0.03), headGlow: mat(0.42, 0.38, 0.28), tailGlow: mat(0.4, 0.01, 0.005), pool: mat(0.16, 0.145, 0.105) };
    this.mesh = {};
    for (const k of KINDS) {
      const m = this.mesh[k] = new THREE.InstancedMesh(plane, this.mats[k], MAX);
      m.frustumCulled = false; m.count = 0; scene.add(m);
    }
    this.o = new THREE.Object3D(); this.m = new THREE.Matrix4();
  }
  update(cars, night) {
    const n = Object.fromEntries(KINDS.map(k => [k, 0])), o = this.o, lamp = night > 0.05;
    this.mats.head.opacity = lamp ? 0.4 + night * 0.6 : 0;      // headlights are off in bright daylight
    this.mats.tail.opacity = 0.5 + night * 0.5;
    this.mats.headGlow.opacity = night * 0.85;
    this.mats.tailGlow.opacity = this.mats.pool.opacity = night;
    for (const car of cars) {
      const g = car.group;
      if (!car.spots || !g.parent || !g.visible) continue;
      g.updateMatrixWorld();
      const put = (kind, x, y, z, sx, sy, rx, ry) => {
        if (n[kind] >= MAX) return;
        o.position.set(x, y, z); o.scale.set(sx, sy, 1); o.rotation.set(rx, ry, 0); o.updateMatrix();
        this.mesh[kind].setMatrixAt(n[kind]++, this.m.multiplyMatrices(g.matrixWorld, o.matrix));
      };
      const { front, rear } = car.spots;
      if (lamp) for (const s of front) {
        put('head', s.x, s.y, s.z - 0.015, .3, .13, 0, Math.PI);
        put('headGlow', s.x, s.y, s.z - 0.05, .58, .32, 0, Math.PI);
      }
      // a model that already has glowing tail-lamp glass only needs the extra quads on its far, simplified copy
      if (car.lodFar || !car.tailReal) for (const s of rear) {
        put(car.braking ? 'brake' : 'tail', s.x, s.y, s.z + 0.018, .32, .13, 0, 0);
        if (lamp) put('tailGlow', s.x, s.y, s.z + 0.05, .5, .26, 0, 0);
      }
      if (!car.paint && lamp) put('pool', 0, .05, -car.length / 2 - 4.5, car.width * 1.4, 7, -Math.PI / 2, 0);
    }
    for (const k of KINDS) { this.mesh[k].count = n[k]; this.mesh[k].instanceMatrix.needsUpdate = true; }
  }
}
// find the body surface at the front and rear, so no light floats in the air
const spotCache = new Map(), ray = new THREE.Raycaster();
function lightSpots(model, key, length, width, height) {
  if (spotCache.has(key)) return spotCache.get(key);
  model.updateMatrixWorld(true);
  const find = (dir, hf) => [-1, 1].map(side => {
    const x = side * (width / 2 - 0.34);
    for (const k of [0, 0.06, -0.06, 0.12, -0.12]) {
      const y = height * (hf + k);
      ray.set(new THREE.Vector3(x, y, dir * (length / 2 + 1)), new THREE.Vector3(0, 0, -dir));
      const hit = ray.intersectObject(model, true)[0];
      if (hit && hit.distance < 1.9) return { x, y, z: hit.point.z };
    }
    return { x, y: height * hf, z: dir * (length / 2 - 0.1) };
  });
  const spots = { front: find(-1, 0.5), rear: find(1, 0.58) };
  spotCache.set(key, spots); return spots;
}

// ---------- spinning wheels for models that are one solid mesh ----------
const splits = new Map(), baked = new Map();
// a parked skeleton (CLS 63) is turned into plain meshes, so its wheels can be cut out too
function bakeSkins(root) {
  const skins = [], v = new THREE.Vector3();
  root.traverse(o => { if (o.isSkinnedMesh) skins.push(o); });
  for (const o of skins) {
    let g = baked.get(o.geometry.uuid);
    if (!g) {
      o.skeleton.update();
      const src = o.geometry.attributes.position, out = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) o.applyBoneTransform(i, v.fromBufferAttribute(src, i)).toArray(out, i * 3);
      g = o.geometry.clone();
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
      g.computeBoundingSphere(); baked.set(o.geometry.uuid, g);
    }
    const m = new THREE.Mesh(g, o.material);
    m.name = o.name; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow;
    m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
    o.parent.add(m); o.removeFromParent(); m.updateMatrixWorld(true);
  }
}
function spinWheels(root, cfg) {
  const r = cfg.wheelR || 0.35, halfW = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).x / 2;
  const meshes = [], v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  bakeSkins(root);
  root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material)) meshes.push(o); });
  const points = o => {
    const p = o.geometry.attributes.position, out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(out, i * 3);
    return out;
  };
  let info = splits.get(cfg.file);
  if (!info) {
    const all = meshes.map(points), ends = [[9, -9], [9, -9]];     // where the tyres touch the road
    for (const a of all) for (let i = 0; i < a.length; i += 3) {
      if (a[i + 1] > 0.045 || Math.abs(a[i]) < halfW * 0.4) continue;
      const e = ends[a[i + 2] < 0 ? 0 : 1];
      e[0] = Math.min(e[0], a[i + 2]); e[1] = Math.max(e[1], a[i + 2]);
    }
    if (ends.some(e => e[0] > e[1])) return null;
    const zc = ends.map(e => (e[0] + e[1]) / 2), parts = new Map();
    meshes.forEach((o, n) => {
      const a = all[n], g = o.geometry, idx = g.index?.array, count = idx ? idx.length : g.attributes.position.count;
      const lists = [[], [], [], [], []];
      for (let t = 0; t < count; t += 3) {
        const tri = [0, 1, 2].map(k => idx ? idx[t + k] : t + k);
        const i0 = tri[0] * 3, end = a[i0 + 2] < 0 ? 0 : 1, side = a[i0] < 0 ? 0 : 1;
        const inside = tri.every(i => Math.abs(a[i * 3]) > halfW - 0.48 && (a[i * 3] < 0 ? 0 : 1) === side &&
          (a[i * 3 + 1] - r) ** 2 + (a[i * 3 + 2] - zc[end]) ** 2 <= (r * 1.04) ** 2);
        lists[inside ? end * 2 + side : 4].push(...tri);
      }
      if (lists[4].length === count) return;
      parts.set(g.uuid, lists.map(list => {
        if (!list.length) return null;
        const part = new THREE.BufferGeometry();
        for (const name in g.attributes) part.setAttribute(name, g.attributes[name]);
        part.setIndex(list); part.computeBoundingSphere(); return part;
      }));
    });
    splits.set(cfg.file, info = { zc, parts });
  }
  const wheels = [0, 1, 2, 3].map(i => {
    const p = new THREE.Group();
    p.position.set((i % 2 ? 1 : -1) * (halfW - 0.2), r, info.zc[i >> 1]);
    root.add(p); p.updateMatrixWorld(); return p;
  });
  for (const o of meshes) {
    const parts = info.parts.get(o.geometry.uuid);
    if (!parts) continue;
    for (let i = 0; i < 4; i++) {
      if (!parts[i]) continue;
      const m = new THREE.Mesh(parts[i], o.material);
      m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow;
      m.applyMatrix4(o.matrixWorld); root.add(m); m.updateMatrixWorld(); wheels[i].attach(m);
    }
    if (parts[4]) o.geometry = parts[4]; else o.visible = false;
  }
  return { wheels, front: wheels.slice(0, 2) };
}

const loader = new GLTFLoader();
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
loader.setDRACOLoader(draco);
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
const load = (url, cfg) => {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then(g => merge(g.scene, cfg)).catch(() => null));
  return cache.get(url);
};

// mergeGeometries can't read interleaved buffers, so unpack them first.
function flat(g) {
  for (const [key, a] of Object.entries(g.attributes)) {
    if (!a.isInterleavedBufferAttribute) continue;
    const n = a.itemSize, arr = new a.data.array.constructor(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) arr[i * n + k] = a.data.array[i * a.data.stride + a.offset + k];
    g.setAttribute(key, new THREE.BufferAttribute(arr, n, a.normalized));
  }
  return g;
}

// Join static meshes that share a material: far fewer draw calls on detailed models.
function merge(root, cfg) {
  if (!cfg?.heavy) return root;
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.matrixWorld.determinant() < 0) return;
    for (let p = o; p; p = p.parent) if (cfg.wheels.test(p.name)) return;
    const key = o.material.uuid + Object.keys(o.geometry.attributes).sort() + !!o.geometry.index;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geo = mergeGeometries(list.map(o => flat(o.geometry.clone()).applyMatrix4(o.matrixWorld)));
    if (!geo) continue;
    root.attach(new THREE.Mesh(geo, list[0].material));
    for (const o of list) o.removeFromParent();
  }
  return root;
}

let shared;
function assets() {
  if (shared) return shared;
  const std = p => new THREE.MeshStandardMaterial(p);
  shared = {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1016, roughness: 0.06, metalness: 0.4, clearcoat: 1 }),
    tyre: std({ color: 0x0c0c0d, roughness: 0.85 }),
    rim: std({ color: 0x8a8d92, metalness: 0.95, roughness: 0.3 }),
    tail: std({ color: 0x300000, emissive: 0xff1508, emissiveIntensity: 2.4 }),
    head: std({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 1.6 }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    flameCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3.4, 6), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    blob: new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.75, depthWrite: false }),
    traffic: PAINTS.map(c => paintMat(c)),
  };
  return shared;
}
function paintMat(color) {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0.75, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.5 });
}

// Procedural stand-in bodies: side profiles by body type, until a .glb is supplied.
const phCache = new Map();
const PROFILES = { // [length fraction (front is negative), height fraction]
  sedan: [[[.5,.62],[.34,.67],[-.18,.63],[-.43,.52],[-.5,.36]], [[-.2,.61],[-.04,.96],[.16,.98],[.35,.65]]],
  coupe: [[[.5,.64],[.38,.69],[-.18,.62],[-.43,.5],[-.5,.34]], [[-.18,.6],[.02,.95],[.14,.97],[.4,.67]]],
  super: [[[.5,.72],[.27,.74],[-.2,.58],[-.45,.44],[-.5,.3]], [[-.25,.57],[-.01,.95],[.11,.96],[.35,.73]]],
  tall:  [[[.5,.62],[-.2,.62],[-.47,.55],[-.5,.4]], [[-.2,.6],[-.09,.97],[.4,.98],[.49,.61]]],
};
function kind(name, H) {
  if (H > 1.55 || /Avant|Range|Cayenne/.test(name)) return 'tall';
  if (H < 1.3) return 'super';
  return /911|M4|M8|GT-R|Supra|GT 63|CLS|RS7|Panamera|Challenger/.test(name) ? 'coupe' : 'sedan';
}
function extrude(shape, width, bevel, detailed) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: bevel * .7, bevelThickness: bevel, bevelSegments: detailed ? 4 : 1, curveSegments: detailed ? 14 : 4 });
  g.translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
  return g;
}
function placeholder([L, W, H], paint, detailed, name) {
  const a = assets(), g = new THREE.Group(), wheels = [], front = [];
  const r = 0.36, wz = L * 0.31, key = `${name},${detailed}`;
  if (!phCache.has(key)) {
    const [top, cab] = PROFILES[kind(name, H)], pt = ([u, v]) => [u * L, v * H];
    const body = new THREE.Shape();
    body.moveTo(-L / 2, .24);
    for (const z of [-wz, wz]) { body.lineTo(z - r - .07, .24); body.absarc(z, r, r + .07, Math.PI, 0, true); body.lineTo(z + r + .07, .24); }
    body.lineTo(L / 2, .28);
    for (const p of top) body.lineTo(...pt(p));
    const glass = new THREE.Shape(cab.map(p => new THREE.Vector2(...pt(p))));
    const roof = new THREE.Shape([cab[1], cab[2]].map(p => new THREE.Vector2(...pt(p)))
      .concat([cab[2], cab[1]].map(([u, v]) => new THREE.Vector2(u * L, v * H + .06))));
    phCache.set(key, { body: extrude(body, W - .24, .11, detailed), glass: extrude(glass, W * .74, .08, detailed), roof: extrude(roof, W * .74, .08, detailed) });
  }
  const geo = phCache.get(key);
  for (const [k, m] of [['body', paint], ['glass', a.glass], ['roof', paint]]) {
    const o = new THREE.Mesh(geo[k], m); o.castShadow = detailed; g.add(o);
  }
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); };
  box(W * .62, .28, L * .86, a.tyre, 0, .4, 0);                 // underbody
  box(W * .8, .1, .14, a.tyre, 0, .28, L / 2 + .05);            // diffuser
  box(W * .5, .16, .06, a.tyre, 0, H * .3, -L / 2 - .08);       // grille
  for (const s of [-1, 1]) {
    box(W * .3, .06, .05, a.tail, s * W * .25, H * .53, L / 2 + .08);
    box(W * .2, .07, .05, a.head, s * W * .29, H * .34, -L / 2 - .09);
    box(.22, .12, .14, paint, s * (W / 2 + .06), H * .66, -L * .16);
  }
  if (!shared.tyreGeo) {
    shared.tyreGeo = new THREE.CylinderGeometry(r, r, .27, 28).rotateZ(Math.PI / 2);
    shared.rimGeo = new THREE.TorusGeometry(r * .66, .025, 8, 28).rotateY(Math.PI / 2);
    shared.spoke = new THREE.BoxGeometry(.02, .045, r * 1.3);
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const w = new THREE.Group();
    w.position.set(x * (W / 2 - .13), r, z * wz);
    w.add(new THREE.Mesh(shared.tyreGeo, a.tyre));
    if (detailed) {
      const face = new THREE.Group(); face.position.x = x * .145;
      face.add(new THREE.Mesh(shared.rimGeo, a.rim));
      for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(shared.spoke, a.rim); sp.rotation.x = i * Math.PI / 5; face.add(sp); }
      w.add(face);
    }
    g.add(w); wheels.push(w); if (z < 0) front.push(w);
  }
  return { obj: g, wheels, front };
}

function prepareModel(src, cfg, paint) {
  const root = new THREE.Group(), model = cloneSkinned(src);   // plain clone() leaves skinned meshes on the old skeleton
  const tailMats = [];
  model.rotation.y = cfg.rotationY;
  root.add(model);
  let box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  model.scale.multiplyScalar(cfg.scale ?? cfg.size[0] / Math.max(size.z, 0.001));
  box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  root.updateMatrixWorld(true);

  const nodes = [];
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const convert = m => {
        if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.4; }   // transmission re-renders the whole scene
        if (cfg.paint.test(m.name)) {
          if (paint) { paint.map = m.map; paint.normalMap = m.normalMap; paint.needsUpdate = true; return paint; }
          const p = paintMat(m.color); p.map = m.map; p.normalMap = m.normalMap; return p;
        }
        if (cfg.tail.test(m.name)) { const t = m.clone(); t.emissive = new THREE.Color(0xff1508); t.emissiveIntensity = 2.6; tailMats.push(t); return t; }
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    }
    if (cfg.wheels.test(o.name)) {
      for (let p = o.parent; p && p !== model; p = p.parent) if (cfg.wheels.test(p.name)) return;
      nodes.push(o);
    }
  });
  const wheels = [], front = [];
  for (const node of nodes) {
    const center = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.position.copy(center); root.add(pivot); pivot.updateMatrixWorld();
    pivot.attach(node);
    wheels.push(pivot);
    if (cfg.frontWheels ? cfg.frontWheels.test(node.name) : center.z < 0) front.push(pivot);
  }
  if (!wheels.length && cfg.spin !== false) {
    const made = spinWheels(root, cfg);
    if (made) return { obj: root, ...made, tailMats };
  }
  return { obj: root, wheels, front, tailMats };
}

let TRAFFIC_LIST;
const trafficList = () => TRAFFIC_LIST ||= CARS.filter(x => /(gt86|peugeot_206|cls63|bmw_m5_cs|g63)\.glb$/.test(x.file));
const trafficCfg = (real, suffix) => ({ ...real, file: real.file.replace('models/', 'models/traffic/').replace('.glb', `${suffix}.glb`), wheels: /(?!)/, frontWheels: null });
const tints = {};
// load all traffic models up front, one at a time, so no box-shaped stand-ins show up on the road
// and the loading bar can still move between files
export const preloadTraffic = async (tick) => {
  const list = trafficList().flatMap(real => ['', '_far'].map(suffix => trafficCfg(real, suffix)));
  for (let i = 0; i < list.length; i++) { await load(list[i].file, list[i]); if (tick) await tick(i, list.length); }
};
export const preloadCar = async cfg => { await load(cfg.file, cfg); if (cfg.lodFile) await load(cfg.lodFile, cfg); };
export class Car {
  constructor(id, { player = false, color = 0 } = {}) {
    const cfg = CARS[id], a = assets();
    Object.assign(this, { id, cfg, length: cfg.size[0], width: cfg.size[1], height: cfg.size[2], tailMats: [], tailReal: false });
    this.paint = player ? paintMat(PAINTS[color]) : null;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    const ph = placeholder(cfg.size, this.paint || a.traffic[id % a.traffic.length], true, cfg.name);
    this.lod0 = new THREE.Group(); this.lod0.add(ph.obj);
    this.lod1 = placeholder(cfg.size, this.paint || a.traffic[id % a.traffic.length], false, cfg.name).obj;
    this.lod1.visible = false;
    this.wheels = ph.wheels; this.front = ph.front;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(cfg.size[1] * 1.45, cfg.size[0] * 1.3), a.blob);
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.012; blob.renderOrder = 1;
    this.blob = blob;
    this.group.add(this.lod0, this.lod1, blob);
    this.flames = [];
    if (player) {
      const cone = new THREE.ConeGeometry(0.085, 1.1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.55);
      const core = new THREE.ConeGeometry(0.042, 0.6, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.3);
      for (const x of cfg.exhaust) {
        const f = new THREE.Group(); f.add(new THREE.Mesh(cone, a.flame), new THREE.Mesh(core, a.flameCore));
        f.position.set(x, cfg.exhaustY, cfg.size[0] / 2); f.visible = false;
        this.flames.push(f); this.group.add(f);
      }
    }
    if (!player) {   // traffic: light copies of a real model (near and far), in a random colour
      const real = trafficList()[id % trafficList().length];
      const c = Math.floor(Math.random() * PAINTS.length);
      this.length = real.size[0]; this.width = real.size[1]; this.height = real.size[2];
      blob.scale.set(this.width / cfg.size[1], this.length / cfg.size[0], 1);
      for (const [lod, suffix] of [[this.lod0, ''], [this.lod1, '_far']]) {
        const light = trafficCfg(real, suffix);
        load(light.file, light).then(src => {
          if (!src) return;
          const tint = tints[`${light.file}-${c}`] ||= paintMat(PAINTS[c]);
          const m = prepareModel(src, { ...light, spin: !suffix }, tint);
          m.obj.traverse(o => { if (o.isMesh) o.castShadow = false; });
          if (lod === this.lod0) {
            this.spots = lightSpots(m.obj, light.file, real.size[0], real.size[1], real.size[2]);
            this.tailMats = m.tailMats; this.tailReal = m.tailMats.length > 0;
          }
          lod.clear(); lod.add(m.obj);
          if (lod === this.lod0) { this.wheels = m.wheels; this.front = m.front; }
          m.obj.traverse(o => { if (o.isMesh) o.castShadow = false; });
        });
      }
    } else load(cfg.file, cfg).then(src => {
      if (!src) return;
      const m = prepareModel(src, cfg, this.paint);
      this.spots = lightSpots(m.obj, cfg.file, ...cfg.size);
      this.tailMats = m.tailMats; this.tailReal = m.tailMats.length > 0;
      this.lod0.clear(); this.lod0.add(m.obj);
      this.wheels = m.wheels; this.front = m.front;
    });
    if (player && cfg.lodFile) load(cfg.lodFile).then(src => {
      if (!src) return;
      const m = prepareModel(src, { ...cfg, scale: null }, this.paint);
      this.lod1.clear(); this.lod1.add(m.obj);
    });
  }
  // amber indicators: side is -1 (car's left), 1 (right) or 0 (off)
  blink(side, dt) {
    if (!side && !this.lamps) return;
    if (!this.lamps) {
      const geo = shared.blinkGeo ||= new THREE.BoxGeometry(0.15, 0.09, 0.07);
      const mat = shared.blinkMat ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2, 0.1) });
      const end = dir => [-1, 1].map(s => ({ x: s * (this.width / 2 - 0.32), y: (this.height || 1.4) * 0.56, z: dir * (this.length / 2 - 0.06) }));
      const sp = this.spots || { front: end(-1), rear: end(1) };
      this.lamps = [-1, 1].map((s, i) => {
        const g = new THREE.Group();
        for (const list of [sp.front, sp.rear]) {
          const p = list[i]; if (!p) continue;
          const m = new THREE.Mesh(geo, mat); m.position.set(p.x + s * 0.16, p.y - 0.03, p.z + Math.sign(p.z) * 0.025); g.add(m);
        }
        this.group.add(g); return g;
      });
    }
    this.phase = ((this.phase || 0) + dt) % 0.7;
    this.lamps.forEach((g, i) => g.visible = side === (i ? 1 : -1) && this.phase < 0.4);
  }
  // brake lights: real lamp glass gets brighter; simple/far cars use the extra quad in LightRig
  brake(on) {
    on = !!on;
    if (on === this.braking) return;
    this.braking = on;
    for (const m of this.tailMats) m.emissiveIntensity = on ? 5.5 : 2.6;
  }
  setColor(i) { this.paint?.color.set(PAINTS[i]); }
  setLOD(dist) {
    const edge = this.paint ? 130 : 52, far = dist > edge + (this.lodFar ? 5 : -5);   // small hysteresis stops LOD flicker
    this.lodFar = far;
    this.group.visible = dist < 340;   // beyond this a car is only a few pixels
    this.lod0.visible = !far; this.lod1.visible = far; this.blob.visible = dist < 95;
  }
  animate(dt, speed, steer = 0) {
    for (const w of this.wheels) w.rotation.x -= speed * dt / 0.35;
    for (const w of this.front) { w.rotation.order = 'YXZ'; w.rotation.y = -steer * 0.28; }
  }
  nitro(on) {
    for (const f of this.flames) { f.visible = on; if (on) f.scale.z = 0.75 + Math.random() * 0.85; }
  }
}

export class Pool {
  constructor(scene) { this.scene = scene; this.free = CARS.map(() => []); }
  get(id) {
    const c = this.free[id].pop() || new Car(id);
    this.scene.add(c.group); return c;
  }
  release(c) { this.scene.remove(c.group); this.free[c.id].push(c); }
}
