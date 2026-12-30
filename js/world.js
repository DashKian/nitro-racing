import { pineGeometry } from './scenery.js';
import { zoneMix, inZone } from './zones.js';
// Endless road and scenery. The player stays at z = 0; everything is placed by distance `s`.
import * as THREE from 'three';
import * as TX from './textures.js';
const { hash, fbm } = TX;

const cx = s => 38 * Math.sin(s / 230) + 17 * Math.sin(s / 97 + 2);
const dcx = s => 38 / 230 * Math.cos(s / 230) + 17 / 97 * Math.cos(s / 97 + 2);
export const curvature = s => -38 / 230 ** 2 * Math.sin(s / 230) - 17 / 97 ** 2 * Math.sin(s / 97 + 2);
/** world x of the road centre at distance s, seen from a player at distance ps */
export const roadX = (s, ps) => cx(s) - cx(ps) - dcx(ps) * (s - ps);
export const roadYaw = (s, ps) => -Math.atan(dcx(s) - dcx(ps));

const STEP = 3, ROWS = 220, BACK = 10;

// A ribbon along the road. profile(s, j) -> [x offset, y, u]
// profile() uses noise and is slow, so its result is cached per row and only new rows are computed.
class Strip {
  constructor(scene, cols, profile, material, vTile, { normals = true, colors = null, flip = false } = {}) {
    Object.assign(this, { cols, profile, vTile, normals, colors, row0: null });
    const g = new THREE.BufferGeometry(), n = cols * ROWS, idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (colors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    for (let r = 0; r < ROWS - 1; r++) for (let j = 0; j < cols - 1; j++) {
      const a = r * cols + j, b = a + 1, c = a + cols, d = c + 1;
      flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.cache = new Float32Array(n * 3);        // x, y, u for every cached vertex
    scene.add(this.mesh);
  }
  fillRows(startRow, at, count) {
    const { cols, profile, colors, cache } = this, col = colors ? this.mesh.geometry.attributes.color : null;
    for (let r = 0; r < count; r++) {
      const s = (startRow + r) * STEP, base = at + r;
      for (let j = 0; j < cols; j++) {
        const [x, y, u] = profile(s, j), k = (base * cols + j) * 3;
        cache[k] = x; cache[k + 1] = y; cache[k + 2] = u;
        if (col) {
          const c = colors(s, j, y);
          if (Array.isArray(c)) col.array.set(c, k); else col.array[k] = col.array[k + 1] = col.array[k + 2] = c;
        }
      }
    }
  }
  update(ps) {
    const cols3 = this.cols * 3, row0 = Math.floor(ps / STEP) - BACK;
    const g = this.mesh.geometry, p = g.attributes.position, uv = g.attributes.uv, col = this.colors ? g.attributes.color : null;
    let dirty = false;
    if (this.row0 === null || row0 < this.row0 || row0 >= this.row0 + ROWS) {
      this.fillRows(row0, 0, ROWS); this.row0 = row0; dirty = true;
    } else if (row0 !== this.row0) {
      const d = row0 - this.row0, keep = ROWS - d;
      this.cache.copyWithin(0, d * cols3, ROWS * cols3);
      if (col) col.array.copyWithin(0, d * cols3, ROWS * cols3);
      this.fillRows(row0 + keep, keep, d);
      this.row0 = row0; dirty = true;
    }
    const vBase = Math.floor(ps / this.vTile) * this.vTile, pa = p.array, ua = uv.array, cache = this.cache;
    let i = 0;
    for (let r = 0; r < ROWS; r++) {
      const s = (row0 + r) * STEP, off = roadX(s, ps), z = ps - s, v = (s - vBase) / this.vTile, b0 = r * cols3;
      for (let j = 0, b = b0; j < this.cols; j++, i++, b += 3) {
        pa[i * 3] = off + cache[b]; pa[i * 3 + 1] = cache[b + 1]; pa[i * 3 + 2] = z;
        ua[i * 2] = cache[b + 2]; ua[i * 2 + 1] = v;
      }
    }
    p.needsUpdate = uv.needsUpdate = true;
    if (dirty) {
      if (col) col.needsUpdate = true;
      if (this.normals) g.computeVertexNormals();
    }
  }
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.hideInReflection = [];
    this.strips = [];
  }
  // Built in steps: each await lets the loading screen keep animating.
  async build(tick = async () => {}) {
    const scene = this.scene;
    const road = await TX.roadTextures(tick);
    await tick(0.2, 'ROAD');
    this.roadMaps = road;
    this.roadMat = new THREE.MeshStandardMaterial({
      map: road.two, normalMap: road.normal, roughnessMap: road.rough, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.45, 0.45)
    });
    const rock = TX.rockTextures([150, 122, 104]);
    await tick(0.3, 'ROCK');
    const ground = TX.rockTextures([105, 92, 60], 10);
    await tick(0.4, 'GROUND');
    const moss = TX.rockTextures([72, 82, 48], 8), wall = TX.stoneWallTexture();
    await tick(0.5, 'WALL');
    const std = (t, extra = {}) => new THREE.MeshStandardMaterial(
      { map: t.map, normalMap: t.normal, roughnessMap: t.rough, roughness: 1, ...extra });
    const rockMat = std(rock, { vertexColors: true }), groundMat = std(ground, { vertexColors: true });
    const mossMat = std(moss, { vertexColors: true, roughnessMap: null, roughness: 0.96 });

    const bm = s => zoneMix(s, 'bridge'), dm = s => zoneMix(s, 'desert');
    const wallH = s => 1.1 + 0.9 * fbm(s / 90, 3);

    const add = (hide, ...a) => {
      const s = new Strip(scene, ...a); this.strips.push(s);
      if (hide) this.hideInReflection.push(s.mesh);
      return s;
    };
    // road
    add(true, 2, (s, j) => [(j - 0.5) * TX.ROAD_W, 0, j], this.roadMat, TX.ROAD_TILE, { normals: false });
    // shoulders; vertex colours darken the corner against the wall (ambient occlusion). They drop away on the bridge.
    add(true, 3, (s, j) => [[8.2, 9.6, 11][j], (-0.01 * (j === 0 ? 1 : 0)) * (1 - bm(s)) - 3 * bm(s), j], groundMat, 6,
      { colors: (s, j) => [1, 0.85, 0.35][j] });
    add(true, 2, (s, j) => [[-9.3, -8.2][j], -0.01 * (1 - bm(s)) - 3 * bm(s), j], groundMat, 6, { colors: (s, j) => [0.6, 1][j] });
    // stone retaining wall under the rock face, and down to the lake
    add(false, 3, (s, j) => {
      const b = bm(s), d = dm(s), h = wallH(s) * (1 - 0.55 * d) * (1 - b) - 3 * b;
      return [[11, 11.15, 11.7][j], [0, h, h + 0.05][j], [0, 1, 1.3][j]];
    }, std(wall, { vertexColors: true, side: THREE.DoubleSide }), 4, { colors: (s, j) => [0.4, 1, 0.9][j] });
    add(false, 2, (s, j) => [[-9.4, -9.3][j], [-1.6, 0][j], j * 0.6],
      std(wall, { side: THREE.DoubleSide }), 4);
    // rock face on the right; turns into sand dunes in the desert and falls below the water on the bridge
    add(false, 12, (s, j) => {
      const k = j / 11, b = bm(s), d = dm(s);
      const big = Math.max(0, fbm(s / 140, 7) - 0.28) * 55, n = fbm(s / 11, j * 1.7, 4);
      const rx = 11.7 + k * 26 + (j ? (n - .5) * 8 : 0);
      const ry = wallH(s) + Math.pow(k, 0.6) * big * (0.6 + n);
      const dn = fbm(s / 55, k * 2.2, 4), dn2 = fbm(s / 17, k * 5.5, 3);
      const dx = 11.7 + k * 10 + k * k * 42;
      const dy = Math.pow(k, 0.85) * (3.2 + 7 * dn) + Math.sin(k * 3.14) * dn2 * 1.4 * k;
      const x = rx * (1 - d) + dx * d, y = (ry * (1 - d) + dy * d) * (1 - b) - 4 * b;
      return [x, y, k * 4];
    }, rockMat, 14, { colors: (s, j) => {
      const d = dm(s), base = j === 0 ? 0.45 : 0.75 + 0.25 * hash(j + Math.floor(s / 9));
      return [base + d * 0.66, base * 0.92 + d * 0.36, base * 0.82 + d * 0.02];
    } });
    add(false, 5, (s, j) => {
      const b = bm(s), d = dm(s);
      const top = Math.max(0, fbm(s / 140, 7) - 0.28) * 55 * (0.6 + fbm(s / 11, 13.6, 4));
      const rx = 37.7 + j * 22 + (j ? 0 : (fbm(s / 11, 13.6, 4) - .5) * 8), ry = wallH(s) + top - j * j * 1.5;
      const dy = 2.5 - j * 0.3 + fbm(s / 40, j * 1.3) * 1.2;
      const x = rx * (1 - d) + (52 + j * 26) * d, y = (ry * (1 - d) + dy * d) * (1 - b) - 4 * b;
      return [x, y, j * 2];
    }, mossMat, 30, { colors: (s) => { const d = dm(s); return [1 + d * 0.9, 1 + d * 0.28, 1 - d * 0.3]; } });
    // far shore beyond the lake; turns into sand ground in the desert and drops under water on the bridge
    this.shore = (s, j) => {
      const d = dm(s);
      return [-70, -76, -95, -130, -200, -300][j] * (1 - d) + [-9.6, -14, -24, -44, -90, -190][j] * d;
    };
    this.shoreY = (s, j) => {
      const b = bm(s), d = dm(s);
      const normal = [-2, 0.5, 5 + 8 * fbm(s / 80, 1), 14 + 22 * fbm(s / 120, 2), 30 + 45 * fbm(s / 200, 4), 20][j];
      const sand = [-0.1, 1.0 + fbm(s / 38, 2) * 1.5, 2.6 + fbm(s / 45, 5) * 2.6, 5.5 + fbm(s / 60, 8) * 4, 10 + fbm(s / 90, 3) * 8, 18 + fbm(s / 120, 4) * 10][j];
      return (normal * (1 - d) + sand * d) * (1 - b) - 4 * b;
    };
    add(false, 6, (s, j) => [this.shore(s, j), this.shoreY(s, j), j * 2], mossMat, 30, { flip: true,
      colors: (s) => { const d = dm(s); return [1 + d * 0.9, 1 + d * 0.3, 1 - d * 0.28]; } });

    await tick(0.72, 'ROAD EDGES');
    await this.buildWater(tick);
    await tick(0.88, 'PROPS');
    this.buildProps();
  }

  async buildWater(tick = async () => {}) {
    const n = TX.rockTextures([128, 128, 128], 5).normal;
    await tick(0.8, 'WATER');
    n.repeat.set(26, 44);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x2f6f8f, roughness: 0.09, metalness: 0.1, normalMap: n, normalScale: new THREE.Vector2(0.16, 0.16)
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(800, 1250), this.waterMat);
    m.rotation.x = -Math.PI / 2; m.position.set(-40, -0.75, -380);
    this.scene.add(m); this.water = m; this.hideInReflection.push(m);
  }

  inst(geo, mat, count, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = false;
    this.scene.add(m); return m;
  }

  buildProps() {
    const pine = pineGeometry();
    const pineMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.trees = this.inst(pine, pineMat, 900, false);
    this.treeDensity = 1;
    const tint = new THREE.Color();
    for (let i = 0; i < 900; i++) this.trees.setColorAt(i, tint.setHSL(0.22 + TX.hash(i) * 0.13, 0.25, 0.55 + TX.hash(i + 900) * 0.4).multiplyScalar(1.25));

    const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.85, roughness: 0.38 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 });
    this.posts = this.inst(new THREE.BoxGeometry(0.12, 0.75, 0.12), metal, 240);
    for (const x of [-8.35, 8.55])
      this.strips.push(new Strip(this.scene, 5, (s, j) =>
        [x, [0.5, 0.58, 0.66, 0.74, 0.82][j], j / 4],
        new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }), 4));
    // corrugate the rails
    for (const st of this.strips.slice(-2)) {
      const base = st.profile;
      st.profile = (s, j) => { const [x, y, u] = base(s, j); return [x + (j % 2 ? 0.07 : 0), y, u]; };
      st.mesh.castShadow = true;
    }

    const pole = new THREE.CylinderGeometry(0.13, 0.18, 9, 8); pole.translate(0, 4.5, 0);
    this.poles = this.inst(pole, wood, 16);
    this.arms = this.inst(new THREE.BoxGeometry(2, 0.12, 0.12), wood, 16);
    for (const dx of [-0.85, 0.85]) {
      const w = new Strip(this.scene, 2, (s, j) => {
        const t = ((s % 40) + 40) % 40 / 40;
        return [10.3 + dx, 8.55 - 4 * 0.6 * t * (1 - t) + j * 0.025, j];
      }, new THREE.MeshBasicMaterial({ color: 0x14100d, side: THREE.DoubleSide }), 10, { normals: false });
      this.strips.push(w);
    }

    const texts = [['SPEED\n120', '#8a1f1f'], ['CURVES\nAHEAD', '#a96a00'], ['LAKE VIEW\n2 km', '#165c3a'], ['SUMMIT\n14 km', '#174a7c']];
    this.signs = texts.map(([t, c]) => {
      const g = new THREE.Group();
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.2),
        new THREE.MeshStandardMaterial({ map: TX.signTexture(t, c), roughness: 0.5 }));
      board.position.y = 2.4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), metal);
      post.position.set(0, 1.1, -0.06);
      g.add(board, post); this.scene.add(g); return g;
    });
    this.tmp = new THREE.Object3D();
    this.treeCache = new Map();
  }

  // tree positions only depend on the distance id, so each row is computed once and cached
  treeRow(id) {
    let list = this.treeCache.get(id);
    if (list) return list;
    list = [];
    const s = id * 5;
    if (!inZone(s, 'bridge') && !inZone(s, 'desert')) {
      for (let t = 0; t < 5; t++) {
        const r = hash(id * 13 + t), j = 1 + Math.floor(r * 3), f = hash(id * 7 + t * 3);
        const x = this.shore(s, j) + (this.shore(s, j + 1) - this.shore(s, j)) * f;
        const y = this.shoreY(s, j) + (this.shoreY(s, j + 1) - this.shoreY(s, j)) * f;
        const h = 3 + hash(id + t) * 3.5;                       // far shore forest
        list.push({ x, y: y - 0.6, dz: hash(t + id * 3) * 5, sx: h * 1.1, sy: h, ry: r * 6 });
      }
      const ridge = fbm(s / 140, 7);
      if (ridge < 0.4 && !inZone(s, 'tunnel')) for (let t = 0; t < 3; t++) {
        const h = 3 + hash(id * 3 + t) * 3;                     // roadside pines where the rock face is low
        list.push({ x: 14 + t * 6, y: 1 + Math.pow((2.3 + t * 6) / 26, 0.6) * Math.max(0, ridge - 0.28) * 55, dz: hash(id * 5 + t) * 5, sx: h, sy: h, ry: t + id });
      }
    }
    if (this.treeCache.size > 600) this.treeCache.clear();
    this.treeCache.set(id, list);
    return list;
  }

  put(mesh, i, x, y, z, sx = 1, sy = 1, ry = 0) {
    const o = this.tmp;
    o.position.set(x, y, z); o.scale.set(sx, sy, sx); o.rotation.set(0, ry, 0); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }

  setOneWay(v) { this.roadMat.map = v ? this.roadMaps.one : this.roadMaps.two; this.roadMat.needsUpdate = true; }

  update(ps, time) {
    for (const s of this.strips) s.update(ps);
    this.water.position.set(-40 + roadX(ps + 200, ps) * 0.5, -0.75, ps - 380);
    this.waterMat.normalMap.offset.set(time * 0.012, (ps / 27.5 + time * 0.02) % 1);

    let n = 0;
    const max = Math.floor(900 * this.treeDensity);
    const base = Math.floor(ps / 5);
    for (let k = -4; k < 110 && n < max; k++) {
      const id = base + k, s = id * 5, off = roadX(s, ps), z = ps - s;
      for (const t of this.treeRow(id)) { if (n >= max) break; this.put(this.trees, n++, off + t.x, t.y, z - t.dz, t.sx, t.sy, t.ry); }
    }
    this.trees.count = n; this.trees.instanceMatrix.needsUpdate = true;

    const pb = Math.floor(ps / 5) * 5;
    for (let i = 0; i < 120; i++) {
      const s = pb + (i - 6) * 5, off = roadX(s, ps);
      this.put(this.posts, i * 2, off - 8.4, 0.37, ps - s);
      this.put(this.posts, i * 2 + 1, off + 8.65, 0.37, ps - s);
    }
    this.posts.instanceMatrix.needsUpdate = true;
    const qb = Math.floor(ps / 40) * 40;
    for (let i = 0; i < 16; i++) {
      const s = qb + (i - 1) * 40, x = roadX(s, ps) + 10.3;
      this.put(this.poles, i, x, 0, ps - s);
      this.put(this.arms, i, x, 8.5, ps - s);
    }
    this.poles.instanceMatrix.needsUpdate = this.arms.instanceMatrix.needsUpdate = true;
    this.signs.forEach((g, i) => {
      const gap = 180, loop = gap * 4;
      const s = Math.floor((ps - 20 - i * gap) / loop) * loop + loop + i * gap;
      g.position.set(roadX(s, ps) + 9.7, 0, ps - s);
      g.rotation.y = roadYaw(s, ps);
    });
  }
}
