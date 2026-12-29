// Detailed 3D pine, a city skyline across the lake, and a road tunnel. All generated in code.
import * as THREE from 'three';
import { roadX, roadYaw } from './world.js';
import { hash, stoneWallTexture } from './textures.js';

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
  const x = c.getContext('2d'); x.fillStyle = lit ? '#000' : '#8d9399'; x.fillRect(0, 0, 128, 256);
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
    this.towers = inst(box, this.towerMat, 120);
    const wall = stoneWallTexture();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.9, map: wall.map, normalMap: wall.normal, emissive: 0x17130f });
    this.shell = inst(box, concrete, 150); this.shell.castShadow = this.shell.receiveShadow = true;
    this.lamps = inst(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1) }), 220);
    this.o = new THREE.Object3D();
  }

  put(mesh, i, x, y, z, sx, sy, sz, ry = 0) {
    const o = this.o; o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
  }

  // returns true while the player is inside the tunnel
  update(ps, night) {
    let t = 0, w = 0, l = 0;
    for (let id = Math.floor(ps / 14) - 2; id < Math.floor(ps / 14) + 40 && t < 120; id++) {
      const s = id * 14;
      if (!within(s, CITY)) continue;
      for (let k = 0; k < 3; k++) {
        const h = 14 + hash(id * 3 + k) * (30 + k * 18);
        this.put(this.towers, t++, roadX(s, ps) - 74 - k * 22 - hash(id + k) * 8, h / 2 - 2, ps - s, 9, h, 9);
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
    this.towerMat.emissiveIntensity = night * 0.7;
    return within(ps, TUNNEL);
  }
}
