// Detailed 3D pine, a city skyline across the lake, and a road tunnel. All generated in code.
import * as THREE from 'three';
import { roadX, roadYaw } from './world.js';
import { hash, stoneWallTexture, dotTexture } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function grassGeometry() {
  const pos = [], col = [];
  for (let i = 0; i < 14; i++) {
    const a = hash(i) * 7, d = hash(i + 40) * 0.45, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.5 + hash(i + 80) * 0.6;
    pos.push(x - .05, 0, z, x + .05, 0, z, x + (hash(i + 9) - .5) * .4, h, z + (hash(i + 3) - .5) * .4);
    col.push(.08, .12, .03, .08, .12, .03, .35, .4, .14);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return g;
}

// pine: trunk plus tiers of drooping, jagged branches (height 1.9, width 1, like the old billboard)
export function pineGeometry() {
  const pos = [], col = [], SIDES = 14, TIERS = 7;
  const c = new THREE.Color();
  const tri = (pts, shades, base) => pts.forEach((p, i) => { pos.push(...p); c.set(base).multiplyScalar(shades[i]); col.push(c.r, c.g, c.b); });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, b = (i + 1) / 6 * Math.PI * 2, r = 0.05;
    const p = (t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
    tri([p(a, 0), p(a, 0.7), p(b, 0)], [1, 1, 1], 0x4a3322); tri([p(b, 0), p(a, 0.7), p(b, 0.7)], [1, 1, 1], 0x4a3322);
  }
  for (let t = 0; t < TIERS; t++) {
    const y = 0.32 + t * 0.21, R = 0.55 * (1 - t / (TIERS + 0.6));
    const rim = k => {
      const a = (k % SIDES) / SIDES * Math.PI * 2 + t * 0.7, r = R * (k % 2 ? 0.62 : 1) * (0.85 + 0.3 * hash(t * 31 + k % SIDES));
      return [Math.cos(a) * r, y - (k % 2 ? 0 : 0.07), Math.sin(a) * r];
    };
    for (let k = 0; k < SIDES; k++) tri([[0, y + 0.34, 0], rim(k + 1), rim(k)], [0.55, 1.15, 1.15], 0x2f5232);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function windows(lit) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = lit ? '#000' : '#565e68'; x.fillRect(0, 0, 128, 256);
  for (let j = 0; j < 20; j++) for (let i = 0; i < 8; i++) {
    const on = hash(i + j * 9) > 0.62;
    x.fillStyle = lit ? (on ? '#ffd9a0' : '#000') : ['#33485c', '#405a70', '#2a3b4c'][Math.floor(hash(i * 7 + j) * 3)];
    x.fillRect(i * 16 + 2, j * 12.8 + 3, 12, 8);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const CYCLE = 1200, CITY = [200, 750], TUNNEL = [850, 1090], SEG = 6;
const within = (s, [a, b]) => { const m = ((s % CYCLE) + CYCLE) % CYCLE; return m >= a && m < b; };

export class Scenery {
  constructor(scene) {
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; scene.add(m); return m; };
    const box = new THREE.BoxGeometry(1, 1, 1), tex = windows(false), litTex = windows(true);
    this.towerMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: litTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3, metalness: 0.4 });
    this.towers = inst(box, this.towerMat, 240);
    const wall = stoneWallTexture();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.9, map: wall.map, normalMap: wall.normal, emissive: 0x17130f });
    this.shell = inst(box, concrete, 150); this.shell.castShadow = this.shell.receiveShadow = true;
    this.lamps = inst(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1) }), 220);
    this.grass = inst(grassGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 420);
    const stone = new THREE.DodecahedronGeometry(1, 0);
    this.stones = inst(stone, new THREE.MeshStandardMaterial({ color: 0x80756a, roughness: 0.95, flatShading: true }), 90);
    this.stones.castShadow = true;
    // street lights: pole with an arm over the road, lit at night with a pool of light below
    const pole = mergeGeometries([new THREE.CylinderGeometry(.08, .12, 7.5, 8).translate(0, 3.75, 0), new THREE.BoxGeometry(2.2, .09, .09).translate(1.05, 7.45, 0), new THREE.BoxGeometry(.6, .14, .3).translate(2.1, 7.42, 0)]);
    this.streets = inst(pole, new THREE.MeshStandardMaterial({ color: 0x6b7078, metalness: 0.8, roughness: 0.4 }), 14);
    this.streets.castShadow = true;
    const glowMat = (o) => new THREE.MeshBasicMaterial({ map: dotTexture(), color: new THREE.Color(1, 0.72, 0.38), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
    this.bulbs = inst(new THREE.PlaneGeometry(1, 1), glowMat(1), 14);
    this.pools = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat(0), 14);
    this.o = new THREE.Object3D();
  }

  put(mesh, i, x, y, z, sx, sy, sz, ry = 0) {
    const o = this.o; o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
  }

  // returns true while the player is inside the tunnel
  verge(ps, night, menu) {
    let g = 0, k = 0, n = 0;
    for (let id = Math.floor(ps / 2) - 3; id < Math.floor(ps / 2) + 105 && g < 419; id++) {
      const s = id * 2;
      if (within(s, TUNNEL)) continue;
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
      if (menu || within(s, TUNNEL)) continue;
      this.put(this.streets, n, x - 9, 0, z, 1, 1, 1, ry);
      this.put(this.bulbs, n, x - 6.9, 7.3, z + 0.2, 0.4 + night * 1.6, 0.25 + night, 1);
      this.put(this.pools, n++, x - 5, 0.05, z, 11, 1, 14, ry);
    }
    this.pools.material.opacity = night * 0.4; this.pools.visible = night > 0.03;
    this.bulbs.material.color.setRGB(1, 0.72, 0.38).multiplyScalar(0.2 + night * 3);
    for (const [m, c] of [[this.grass, g], [this.stones, k], [this.streets, n], [this.bulbs, n], [this.pools, n]]) { m.count = c; m.instanceMatrix.needsUpdate = true; }
  }

  update(ps, night, menu) {
    this.verge(ps, night, menu);
    let t = 0, w = 0, l = 0;
    for (let id = Math.floor(ps / 14) - 2; id < Math.floor(ps / 14) + 40 && t < 230; id++) {
      const s = id * 14;
      if (!within(s, CITY)) continue;
      for (let k = 0; k < 3; k++) {
        const h = 10 + hash(id * 3 + k) ** 2 * (38 + k * 22), w = 6 + hash(id * 5 + k) * 6;
        this.put(this.towers, t++, roadX(s, ps) - 74 - k * 22 - hash(id + k) * 8, h / 2 - 2, ps - s, w, h, w);
        if (hash(id + k * 7) > 0.5) this.put(this.towers, t++, roadX(s, ps) - 74 - k * 22 - hash(id + k) * 8, h - 1, ps - s, w * 0.55, 4, w * 0.55);
      }
    }
    for (let id = Math.floor(ps / SEG) - 4; id < Math.floor(ps / SEG) + 50; id++) {
      const s = id * SEG;
      if (!within(s, TUNNEL)) continue;
      const x = roadX(s, ps), z = ps - s, ry = roadYaw(s, ps);
      this.put(this.shell, w++, x - 9.3, 3.5, z, 0.6, 7, SEG + 0.2, ry);
      this.put(this.shell, w++, x + 10.2, 3.5, z, 0.6, 7, SEG + 0.2, ry);
      this.put(this.shell, w++, x + 0.75, 7.2, z, 20.7, 0.5, SEG + 0.2, ry);
      // lintel over each mouth, so the tunnel has a real entrance
      if (!within(s - SEG, TUNNEL) || !within(s + SEG, TUNNEL)) this.put(this.shell, w++, x + 0.45, 9, z, 22, 3.2, 1.2, ry);
      // light strip along both walls
      this.put(this.lamps, l++, x - 8.96, 1.6, z, 0.06, 0.08, SEG * 0.6, ry);
      this.put(this.lamps, l++, x + 9.86, 1.6, z, 0.06, 0.08, SEG * 0.6, ry);
      for (const dx of [-7.5, 9]) this.put(this.lamps, l++, x + dx, 6.85, z, 0.35, 0.1, 2.4, ry);
    }
    for (const [m, n] of [[this.towers, t], [this.shell, w], [this.lamps, l]]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    this.towerMat.emissiveIntensity = night * 0.45;
    return within(ps, TUNNEL);
  }
}
