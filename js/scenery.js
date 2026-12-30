// Detailed 3D pine, a city skyline across the lake, a road tunnel, a cable-stayed bridge and a desert.
// All generated in code, no external files. Uses the repeating zones in zones.js.
import * as THREE from 'three';
import { roadX, roadYaw } from './world.js';
import { inZone } from './zones.js';
import { hash, concreteTexture, dotTexture } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function grassGeometry() {
  const pos = [], col = [];
  for (let i = 0; i < 14; i++) {
    const a = hash(i) * 7, d = hash(i + 40) * 0.45, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.5 + hash(i + 80) * 0.6;
    pos.push(x - .05, 0, z, x + .05, 0, z, x + (hash(i + 9) - .5) * .4, h, z + (hash(i + 3) - .5) * .4);
    col.push(.1, .15, .04, .1, .15, .04, .42, .5, .18);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return g;
}

// pine: trunk plus tiers of drooping, jagged branches (height 1.9, width 1, like the old billboard)
export function pineGeometry() {
  const pos = [], col = [], SIDES = 14, TIERS = 8;
  const c = new THREE.Color();
  const tri = (pts, shades, base) => pts.forEach((p, i) => { pos.push(...p); c.set(base).multiplyScalar(shades[i]); col.push(c.r, c.g, c.b); });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, b = (i + 1) / 6 * Math.PI * 2, r = 0.05;
    const p = (t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
    tri([p(a, 0), p(a, 0.7), p(b, 0)], [1, 1, 1], 0x6a4a2e); tri([p(b, 0), p(a, 0.7), p(b, 0.7)], [1, 1, 1], 0x6a4a2e);
  }
  for (let t = 0; t < TIERS; t++) {
    const y = 0.3 + t * 0.19, R = 0.58 * (1 - t / (TIERS + 0.5));
    const rim = k => {
      const a = (k % SIDES) / SIDES * Math.PI * 2 + t * 0.7, r = R * (k % 2 ? 0.64 : 1) * (0.85 + 0.3 * hash(t * 31 + k % SIDES));
      return [Math.cos(a) * r, y - (k % 2 ? 0 : 0.07), Math.sin(a) * r];
    };
    for (let k = 0; k < SIDES; k++) tri([[0, y + 0.34, 0], rim(k + 1), rim(k)], [0.68, 1.28, 1.22], 0x3f7a44);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function windows(lit) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = lit ? '#020306' : '#2c3540'; x.fillRect(0, 0, 256, 512);
  for (let j = 0; j < 32; j++) for (let i = 0; i < 16; i++) {
    const h1 = hash(i * 3.1 + j * 7.7), h2 = hash(i * 5.3 + j * 11.1);
    const wx = i * 16 + 2, wy = j * 16 + 3, ww = 12, wh = 10;
    if (lit) {
      if (h1 > 0.62) {
        x.fillStyle = h2 > 0.8 ? '#d6e8ff' : h2 > 0.35 ? `rgb(${230 + Math.floor(h2 * 25)},${Math.floor(185 + h2 * 45)},${Math.floor(120 + h2 * 50)})` : '#ffd08a';
        x.fillRect(wx, wy, ww, wh);
      } else { x.fillStyle = '#0a0f18'; x.fillRect(wx, wy, ww, wh); }
    } else {
      const g = x.createLinearGradient(0, wy, 0, wy + wh);
      g.addColorStop(0, h1 > .5 ? '#7d9cbb' : '#46627d'); g.addColorStop(1, h2 > .5 ? '#283f56' : '#1b2c3c');
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    }
    x.fillStyle = lit ? '#000' : '#1b232e'; x.fillRect(wx + 5, wy, 1.5, wh);   // mullion
  }
  x.fillStyle = lit ? 'rgba(0,0,0,.55)' : 'rgba(15,20,28,.55)';
  for (let j = 0; j < 32; j++) x.fillRect(0, j * 16 + 13, 256, 2);   // floor slab lines
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function cactusGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.22, 0.28, 3, 7).translate(0, 1.5, 0),
    new THREE.CylinderGeometry(0.14, 0.16, 1.1, 6).translate(0.55, 1.7, 0),
    new THREE.CylinderGeometry(0.14, 0.16, 0.8, 6).rotateZ(1.2).translate(0.32, 1.4, 0),
    new THREE.CylinderGeometry(0.14, 0.16, 1.0, 6).translate(-0.5, 1.4, 0),
    new THREE.CylinderGeometry(0.14, 0.16, 0.7, 6).rotateZ(-1.2).translate(-0.3, 1.15, 0),
  ]);
}

const SEG = 6, TOWERS = 5, TOWER_GAP = 92, TOWER_OFFSET = 32;
const UP = new THREE.Vector3(0, 1, 0);

export class Scenery {
  constructor(scene) {
    this.scene = scene;
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; scene.add(m); return m; };
    const box = new THREE.BoxGeometry(1, 1, 1), tex = windows(false), litTex = windows(true);
    this.towerMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: litTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.28, metalness: 0.45 });
    this.towers = inst(box, this.towerMat, 300);
    const conc = concreteTexture();
    const concrete = new THREE.MeshStandardMaterial({ color: 0xa39e95, roughness: 0.88, map: conc.map, normalMap: conc.normal, roughnessMap: conc.rough, emissive: 0x14120f });
    this.shell = inst(box, concrete, 160); this.shell.castShadow = this.shell.receiveShadow = true;
    this.deck = inst(box, concrete, 140); this.deck.receiveShadow = true;
    this.pylons = inst(box, concrete, 48); this.pylons.castShadow = true;
    const steel = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.85, roughness: 0.32 });
    this.cables = inst(box, steel, 200);
    this.lamps = inst(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1) }), 240);
    this.grass = inst(grassGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 420);
    const stone = new THREE.DodecahedronGeometry(1, 0);
    this.stones = inst(stone, new THREE.MeshStandardMaterial({ color: 0x80756a, roughness: 0.95, flatShading: true }), 90);
    this.stones.castShadow = true;
    this.cacti = inst(cactusGeometry(), new THREE.MeshLambertMaterial({ color: 0x4d8050 }), 72);
    const mesa = new THREE.CylinderGeometry(0.72, 1, 1, 9, 3); mesa.translate(0, 0.5, 0);
    // roughen the mesa sides a little
    const mp = mesa.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const px = mp.getX(i), pz = mp.getZ(i), k = 1 + (hash(i * 3.1) - .5) * 0.16;
      mp.setXYZ(i, px * k, mp.getY(i), pz * k);
    }
    mesa.computeVertexNormals();
    this.mesas = inst(mesa, new THREE.MeshStandardMaterial({ color: 0x9c6c4c, roughness: 0.95, flatShading: true }), 44);
    this.mesas.receiveShadow = true;
    // street lights: pole with an arm over the road, lit at night with a pool of light below
    const pole = mergeGeometries([new THREE.CylinderGeometry(.08, .12, 7.5, 8).translate(0, 3.75, 0), new THREE.BoxGeometry(2.2, .09, .09).translate(1.05, 7.45, 0), new THREE.BoxGeometry(.6, .14, .3).translate(2.1, 7.42, 0)]);
    this.streets = inst(pole, new THREE.MeshStandardMaterial({ color: 0x6b7078, metalness: 0.8, roughness: 0.4 }), 14);
    this.streets.castShadow = true;
    const glowMat = (o) => new THREE.MeshBasicMaterial({ map: dotTexture(), color: new THREE.Color(1, 0.72, 0.38), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
    this.bulbs = inst(new THREE.PlaneGeometry(1, 1), glowMat(1), 14);
    this.pools = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat(0), 14);
    this.o = new THREE.Object3D();
    this.tmpA = new THREE.Vector3(); this.tmpB = new THREE.Vector3(); this.tmpD = new THREE.Vector3();
    this.yAxis = new THREE.Vector3(0, 1, 0);
  }

  put(mesh, i, x, y, z, sx, sy, sz, ry = 0) {
    const o = this.o; o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
  }

  // a straight beam (cable) between two world points
  beam(mesh, i, a, b, thick) {
    const o = this.o, d = this.tmpD.copy(b).sub(a), len = d.length();
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(UP, d.normalize());
    o.scale.set(thick, len, thick); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
  }

  // returns true while the player is inside the tunnel
  verge(ps, night, menu) {
    let g = 0, k = 0, n = 0;
    for (let id = Math.floor(ps / 2) - 3; id < Math.floor(ps / 2) + 105 && g < 419; id++) {
      const s = id * 2;
      if (inZone(s, 'tunnel') || inZone(s, 'bridge') || inZone(s, 'desert')) continue;
      const x = roadX(s, ps), z = ps - s;
      for (const side of [0, 1]) {
        const h = 0.35 + hash(id * 5 + side) * 0.4;
        const off = side ? 9.9 + hash(id * 3) * 0.9 : -8.55 - hash(id * 7) * 0.65;
        this.put(this.grass, g++, x + off, 0, z - hash(id + side), h, h, h, id * 2.3);
      }
      if (id % 3 === 0 && k < 90) { const r = 0.12 + hash(id * 11) * 0.3; this.put(this.stones, k++, x + 10.4 + hash(id * 13) * 0.5, r * 0.4, z, r, r * 0.7, r, id); }
    }
    for (let id = Math.floor(ps / 45); id < Math.floor(ps / 45) + 14; id++) {
      const s = id * 45 + 12, x = roadX(s, ps), z = ps - s, ry = roadYaw(s, ps);
      if (menu || inZone(s, 'tunnel') || inZone(s, 'desert')) continue;
      this.put(this.streets, n, x - 9, 0, z, 1, 1, 1, ry);
      this.put(this.bulbs, n, x - 6.9, 7.3, z + 0.2, 0.4 + night * 1.6, 0.25 + night, 1);
      this.put(this.pools, n++, x - 5, 0.05, z, 11, 1, 14, ry);
    }
    this.pools.material.opacity = night * 0.4; this.pools.visible = night > 0.03;
    this.bulbs.material.color.setRGB(1, 0.72, 0.38).multiplyScalar(0.2 + night * 3);
    for (const [m, c] of [[this.grass, g], [this.stones, k], [this.streets, n], [this.bulbs, n], [this.pools, n]]) { m.count = c; m.instanceMatrix.needsUpdate = true; }
  }

  bridge(ps) {
    let d = 0, p = 0, c = 0;
    // deck slabs under the road, every segment inside the bridge zone
    for (let id = Math.floor(ps / SEG) - 3; id < Math.floor(ps / SEG) + 92 && d < 139; id++) {
      const s = id * SEG;
      if (!inZone(s, 'bridge')) continue;
      const x = roadX(s, ps), ry = roadYaw(s, ps);
      this.put(this.deck, d++, x + 0.5, -0.42, ps - s, 19.4, 0.8, SEG + 0.25, ry);
    }
    // cable-stayed towers every TOWER_GAP metres
    const loop = Math.floor(ps / 2400);
    for (let L = loop - 1; L <= loop + 1; L++) for (let t = 0; t < TOWERS; t++) {
      const s = L * 2400 + 1250 + TOWER_OFFSET + t * TOWER_GAP, rel = ps - s;
      if (rel < -700 || rel > 30) continue;
      const x = roadX(s, ps), z = rel, ry = roadYaw(s, ps);
      if (p + 3 <= 47) {
        for (const dx of [-10.8, 10.8]) this.put(this.pylons, p++, x + dx, 13, z, 1.5, 32, 1.5, ry);
        this.put(this.pylons, p++, x, 27.4, z, 23.2, 1.2, 1.7, ry);
      }
      // stay cables fan out from each tower leg to the deck on both sides
      for (const dx of [-1, 1]) for (const side of [-1, 1]) for (const off of [12, 24, 36]) {
        if (c >= 199) break;
        const a = new THREE.Vector3(dx * 10.6, 27.6, 0).applyAxisAngle(this.yAxis, ry).add(new THREE.Vector3(x, 0, z));
        const b = new THREE.Vector3(dx * 7.5, 0.55, -side * off).applyAxisAngle(this.yAxis, ry).add(new THREE.Vector3(x, 0, z));
        this.beam(this.cables, c++, a, b, 0.11);
      }
    }
    this.deck.count = d; this.pylons.count = p; this.cables.count = c;
    this.deck.instanceMatrix.needsUpdate = this.pylons.instanceMatrix.needsUpdate = this.cables.instanceMatrix.needsUpdate = true;
  }

  desert(ps) {
    // cacti near the road, big flat-topped mesas further out
    let ci = 0, mi = 0;
    for (let id = Math.floor(ps / 9) - 3; id < Math.floor(ps / 9) + 80 && ci < 71; id++) {
      const s = id * 9;
      if (!inZone(s, 'desert')) continue;
      const x = roadX(s, ps), z = ps - s;
      for (let k = 0; k < 2 && ci < 71; k++) {
        if (hash(id * 3 + k + 1) > 0.62) continue;
        const h = 0.9 + hash(id * 5 + k) * 1.6, side = hash(id * 7 + k) > 0.5 ? 1 : -1;
        this.put(this.cacti, ci++, x + side * (12.5 + hash(id * 11 + k) * 22), 0, z + (hash(id + k) - .5) * 6, h, h, h, id + k);
      }
    }
    for (let id = Math.floor(ps / 45) - 2; id < Math.floor(ps / 45) + 24 && mi < 43; id++) {
      const s = id * 45;
      if (!inZone(s, 'desert')) continue;
      const x = roadX(s, ps), z = ps - s;
      for (let k = 0; k < 2 && mi < 43; k++) {
        const side = k ? 1 : -1, w = 10 + hash(id * 3 + k) * 20, h = 3 + hash(id * 7 + k) * 8;
        this.put(this.mesas, mi++, x + side * (44 + hash(id * 5 + k) * 66), -0.3, z + (hash(id * 9 + k) - .5) * 34, w, h, w * (0.6 + hash(id) * 0.6), id * 1.7 + k);
      }
    }
    this.cacti.count = ci; this.mesas.count = mi;
    this.cacti.instanceMatrix.needsUpdate = this.mesas.instanceMatrix.needsUpdate = true;
  }

  update(ps, night, menu) {
    this.verge(ps, night, menu);
    let t = 0, w = 0, l = 0;
    // city skyline across the lake: main tower, stepped crown and an antenna on some
    for (let id = Math.floor(ps / 13) - 2; id < Math.floor(ps / 13) + 50 && t < 294; id++) {
      const s = id * 13;
      if (!inZone(s, 'city')) continue;
      const off = roadX(s, ps);
      for (let k = 0; k < 3 && t < 294; k++) {
        const hi = hash(id * 3 + k), h = 8 + hi ** 2 * (34 + k * 24), wd = 6 + hash(id * 5 + k) * 7;
        const x = off - 74 - k * 22 - hash(id + k) * 8, z = ps - s - hash(id * 7 + k) * 6, d = wd * (0.75 + hash(id + k * 2.3) * 0.5);
        this.put(this.towers, t++, x, h / 2 - 2, z, wd, h, d);
        if (hash(id + k * 7) > 0.4 && t < 294) { const h2 = 2 + hash(id * 11 + k) * 6; this.put(this.towers, t++, x, h - 2 + h2 / 2, z, wd * 0.5, h2, d * 0.5); }
        if (hash(id * 13 + k) > 0.72 && t < 294) this.put(this.towers, t++, x, h + 4.8, z, 0.35, 7, 0.35);
      }
    }
    // tunnel: concrete walls, ceiling, entrance lintels and light strips
    for (let id = Math.floor(ps / SEG) - 4; id < Math.floor(ps / SEG) + 50; id++) {
      const s = id * SEG;
      if (!inZone(s, 'tunnel')) continue;
      const x = roadX(s, ps), z = ps - s, ry = roadYaw(s, ps);
      if (w + 4 <= 159) {
        this.put(this.shell, w++, x - 9.3, 3.5, z, 0.6, 7, SEG + 0.2, ry);
        this.put(this.shell, w++, x + 10.2, 3.5, z, 0.6, 7, SEG + 0.2, ry);
        this.put(this.shell, w++, x + 0.75, 7.2, z, 20.7, 0.5, SEG + 0.2, ry);
        if (!inZone(s - SEG, 'tunnel') || !inZone(s + SEG, 'tunnel')) this.put(this.shell, w++, x + 0.45, 9, z, 22, 3.2, 1.2, ry);
      }
      if (l + 4 <= 239) {
        this.put(this.lamps, l++, x - 8.96, 1.6, z, 0.06, 0.08, SEG * 0.6, ry);
        this.put(this.lamps, l++, x + 9.86, 1.6, z, 0.06, 0.08, SEG * 0.6, ry);
        for (const dx of [-7.5, 9]) this.put(this.lamps, l++, x + dx, 6.85, z, 0.35, 0.1, 2.4, ry);
      }
    }
    for (const [m, n] of [[this.towers, t], [this.shell, w], [this.lamps, l]]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    this.bridge(ps);
    this.desert(ps);
    this.towerMat.emissiveIntensity = night * 0.8;
    return inZone(ps, 'tunnel');
  }
}
