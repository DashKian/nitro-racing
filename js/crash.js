// Crash physics: tumbling cars with momentum, ground bounce, walls, chain hits, debris and smoke.
import * as THREE from 'three';
import { dotTexture } from './textures.js';

const v3 = new THREE.Vector3(), rand = k => (Math.random() - .5) * k;

class Body {
  // ref holds s (distance) and x (lateral); group is the 3D car
  constructor(ref, group, size, vf, vx) {
    Object.assign(this, { ref, group, size, vf, vx, vy: 0, y: group.position.y, w: new THREE.Vector3() });
  }
  step(dt, wall) {
    const g = this.group, r = g.rotation, [l, w, h] = this.size;
    this.vy -= 9.81 * dt; this.y += this.vy * dt;
    r.x += this.w.x * dt; r.y += this.w.y * dt; r.z += this.w.z * dt;
    this.ref.s += this.vf * dt; this.ref.x += this.vx * dt;
    if (Math.abs(this.ref.x) > 8.1 - w / 2) {          // rail / rock wall
      this.ref.x = Math.sign(this.ref.x) * (8.1 - w / 2);
      if (Math.abs(this.vx) > 1) wall(this);
      this.vx *= -0.35; this.w.y *= -0.5;
    }
    if (this.y <= 0) {
      if (this.vy < -2) { this.vy *= -0.28; this.w.multiplyScalar(0.7); wall(this); } else this.vy = 0;
      this.y = 0;
      // scraping friction, then settle on wheels or roof
      const speed = Math.hypot(this.vf, this.vx), k = Math.max(0, speed - 9 * dt) / (speed || 1);
      this.vf *= k; this.vx *= k;
      for (const a of ['x', 'z']) this.w[a] += (Math.round(r[a] / Math.PI) * Math.PI - r[a]) * 14 * dt;
      this.w.x *= 1 - 3 * dt; this.w.z *= 1 - 2.2 * dt; this.w.y *= 1 - 1.3 * dt;
    }
    // lift so that no corner of the rotated body sinks into the road
    let low = 0;
    for (let i = 0; i < 8; i++) {
      v3.set(i & 1 ? w / 2 : -w / 2, i & 2 ? h * 0.85 : 0.05, i & 4 ? l / 2 : -l / 2).applyEuler(r);
      low = Math.min(low, v3.y - 0.05);
    }
    g.position.y = this.y - low;
  }
}

const DEBRIS = 70, PUFFS = 26;

export class Crash {
  constructor(scene, emit) {
    this.emit = emit; this.bodies = []; this.bits = [];
    this.debris = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.12),
      new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.25 }), DEBRIS);
    this.debris.frustumCulled = false; this.debris.count = 0; scene.add(this.debris);
    const map = dotTexture();
    this.puffs = Array.from({ length: PUFFS }, () => {
      const p = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x55585c, transparent: true, depthWrite: false, opacity: 0 }));
      p.visible = false; scene.add(p); return p;
    });
    this.o = new THREE.Object3D();
  }

  reset() { this.bodies = []; this.bits = []; this.debris.count = 0; this.t = 0; this.puffs.forEach(p => p.visible = false); }

  // S: player state, hit: the traffic car that was struck
  start(S, player, hit) {
    this.reset(); this.S = S; this.player = player;
    const vp = S.v, vo = hit.speed * hit.dir, rel = vp - vo;
    const side = Math.sign(S.x - hit.x) || 1, overlap = Math.abs(S.x - hit.x) / 2;   // 0 = head on, 1 = glancing
    const ahead = hit.s >= S.s ? 1 : -1;
    const a = new Body(S, player.group, player.cfg.size, vp * 0.45 + vo * 0.5, side * Math.min(8, Math.abs(rel) * 0.12 * (0.3 + overlap)));
    const b = this.add(hit, vp * 0.6 + vo * 0.3, -side * Math.min(7, Math.abs(rel) * 0.1 * (0.3 + overlap)));
    const power = Math.min(1, Math.abs(rel) / 55);
    a.vy = 0.8 + 3.2 * power; b.vy = 0.8 + 2.6 * power;
    a.w.set(-ahead * power * 1.6 + rand(.8), side * ahead * (1 + 5 * overlap) * power, -side * power * (1.2 + 3 * overlap));
    b.w.set(ahead * power * 1.2 + rand(.8), -side * ahead * (1 + 4 * overlap) * power * hit.dir, side * power * 2);
    this.bodies.unshift(a); this.main = a;
    const s = (S.s + hit.s) / 2, x = (S.x + hit.x) / 2;
    for (let i = 0; i < DEBRIS * (0.4 + 0.6 * power); i++)
      this.bits.push({ s: s + rand(1), x: x + rand(1), y: 0.5 + Math.random(), vf: (a.vf + b.vf) / 2 + rand(14), vx: rand(12), vy: Math.random() * 7, rot: rand(6), k: 0.4 + Math.random() });
  }

  add(v, vf, vx) {
    v.hit = true;
    const b = new Body(v, v.car.group, [v.car.length, v.car.width, 1.4], vf, vx);
    b.other = true; this.bodies.push(b); return b;
  }

  update(dt, traffic) {
    this.t += dt;
    const S = this.S;
    const scrape = b => this.emit(b.ref.x, 0.3, S.s - b.ref.s, 14);
    for (const b of this.bodies) {
      b.step(dt, scrape);
      if (Math.hypot(b.vf, b.vx) > 6 && b.y < 0.1 && Math.abs(Math.sin(b.group.rotation.z)) > 0.3) scrape(b);
    }
    // wrecks knock into other traffic
    for (const b of [...this.bodies]) for (const v of traffic.list) {
      if (v.hit || Math.abs(v.s - b.ref.s) > (v.car.length + b.size[0]) / 2 * 0.9 || Math.abs(v.x - b.ref.x) > (v.car.width + b.size[1]) / 2 * 0.9) continue;
      const rel = b.vf - v.speed * v.dir, side = Math.sign(v.x - b.ref.x) || 1;
      const n = this.add(v, v.speed * v.dir + rel * 0.6, side * 3);
      n.vy = 1.5; n.w.set(rand(1), side * 2, side * 1.5); b.vf -= rel * 0.45; b.vx -= side * 2;
    }
    let i = 0;
    for (const d of this.bits) {
      d.vy -= 9.81 * dt; d.y += d.vy * dt; d.s += d.vf * dt; d.x += d.vx * dt;
      if (d.y < 0.04) { d.y = 0.04; d.vy *= -0.3; d.vf *= 0.9; d.vx *= 0.85; } else d.rot += dt * 8;
      this.o.position.set(d.x, d.y, S.s - d.s); this.o.rotation.set(d.rot, d.rot * 1.7, 0); this.o.scale.setScalar(d.k);
      this.o.updateMatrix(); this.debris.setMatrixAt(i++, this.o.matrix);
    }
    this.debris.count = i; this.debris.instanceMatrix.needsUpdate = true;
    // engine smoke from the player's wreck
    this.puffs.forEach((p, n) => {
      const age = this.t - n * 0.16;
      p.visible = age > 0;
      if (!p.visible) return;
      const a = age % 4.2;
      p.position.set(S.x + Math.sin(n * 7) * 0.3 * a, this.player.group.position.y + 0.8 + a * 0.7, -1.4 + Math.cos(n * 3) * 0.4);
      p.scale.setScalar(0.5 + a * 0.8); p.material.opacity = 0.45 * Math.max(0, 1 - a / 4.2);
    });
  }
}
