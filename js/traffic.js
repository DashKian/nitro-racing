import { LANES } from './config.js';
import { Pool } from './cars.js';
import { roadX, roadYaw } from './world.js';

const COUNT = 22, AHEAD = 520;

export class Traffic {
  constructor(scene) { this.pool = new Pool(scene); this.list = []; this.oneWay = false; this.count = COUNT; }

  reset(ps, oneWay) {
    for (const v of this.list) this.pool.release(v.car);
    this.list = []; this.oneWay = oneWay;
    for (let i = 0; i < this.count; i++) this.spawn(ps, 45, AHEAD);
  }

  spawn(ps, min, max) {
    for (let tries = 0; tries < 12; tries++) {
      const lane = Math.floor(Math.random() * 4), s = ps + min + Math.random() * (max - min);
      const dir = !this.oneWay && lane < 2 ? -1 : 1;
      if (this.list.some(o => o.lane === lane && Math.abs(o.s - s) < 22)) continue;
      // always leave at least one lane open
      const nearby = new Set(this.list.filter(o => Math.abs(o.s - s) < 16).map(o => o.lane));
      nearby.add(lane);
      if (nearby.size > 3) continue;
      const car = this.pool.get(Math.floor(Math.random() * 5));
      const speed = (dir < 0 ? 16 + Math.random() * 7 : 17 + Math.random() * 10);
      this.list.push({ car, lane, x: LANES[lane], s, dir, speed, base: speed, timer: 4 + Math.random() * 8 });
      return;
    }
  }

  // horn / headlight flash: the car ahead moves over if a lane is free, otherwise speeds up
  signal(ps, px) {
    const v = this.list.filter(o => !o.hit && o.dir > 0 && o.s - ps > 3 && o.s - ps < 70 && Math.abs(o.x - px) < 2.6)
      .sort((a, b) => a.s - b.s)[0];
    if (!v) return;
    const free = l => l >= (this.oneWay ? 0 : 2) && l <= 3 && !this.list.some(o => o !== v && (o.lane === l || Math.abs(o.x - LANES[l]) < 2) && Math.abs(o.s - v.s) < 18)
      && !(Math.abs(px - LANES[l]) < 2.6 && v.s - ps < 14);
    const lane = [v.lane + 1, v.lane - 1].find(free);
    if (lane === undefined) v.boost = 4; else { v.lane = lane; v.hurry = 2; v.next = undefined; }
    v.timer = 8;
  }

  update(dt, ps, player) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      if (!v.hit) {
        // follow the car in front
        let target = v.base * (v.boost > 0 ? 1.6 : 1);
        for (const o of this.list) {
          if (o === v || o.dir !== v.dir || Math.abs(o.x - v.x) > 2.2) continue;
          const gap = (o.s - v.s) * v.dir;
          if (gap > 0 && gap < 18) target = Math.min(target, gap < 9 ? o.speed * 0.7 : o.speed);
        }
        const to = (player.s - v.s) * v.dir;
        if (player.wreck && to > 6 && to < 90) target = 0;     // brake for the wreck
        // never drive into the player from behind
        const back = (player.s - v.s) * v.dir;
        const room = (v.car.length + (player.length || 5)) / 2 + 1.5;
        const behind = v.dir > 0 && back > room - 2 && Math.abs(v.x - player.x) < 2.6;
        if (behind && back < room + 20) target = Math.min(target, back < room + 8 ? player.v * 0.9 : player.v);
        const before = v.speed;
        v.speed += (target - v.speed) * Math.min(1, dt * 3);
        v.car.brake(dt > 0 && (before - v.speed) / dt > 1.5);
        v.s += v.speed * v.dir * dt;
        if (behind) v.s = Math.min(v.s, player.s - room);
        v.boost -= dt; v.hurry -= dt;
        v.timer -= dt;
        if (v.timer < 0) {
          v.timer = 5 + Math.random() * 9;
          const next = v.lane ^ 1;                       // stays on its own half of the road
          const clear = !this.list.some(o => o !== v && o.lane === next && Math.abs(o.s - v.s) < 20);
          const d = v.s - player.s;
          if (clear && (d > 45 || d < -45)) { v.next = next; v.wait = 1.1; }
        }
        if (v.next !== undefined && (v.wait -= dt) <= 0) {
          const clear = !this.list.some(o => o !== v && o.lane === v.next && Math.abs(o.s - v.s) < 20);
          const d = v.s - player.s;
          if (clear && (d > 30 || d < -30)) v.lane = v.next;
          v.next = undefined;
        }
        const dx = LANES[v.lane] - v.x;
        v.x += Math.sign(dx) * Math.min(Math.abs(dx), dt * (v.hurry > 0 ? 3 : 1.3));
      }
      const rel = v.s - ps;
      if (rel < -30 || rel > AHEAD + 80) { this.pool.release(v.car); this.list.splice(i, 1); continue; }
      const g = v.car.group;
      g.position.set(roadX(v.s, ps) + v.x, v.hit ? g.position.y : 0, -rel);
      if (!v.hit) {
        g.rotation.set(0, roadYaw(v.s, ps) + (v.dir < 0 ? Math.PI : 0), 0);
        v.car.animate(dt, v.speed);
      }
      v.car.setLOD(Math.abs(rel));
      const to = LANES[v.next ?? v.lane] - v.x;
      v.car.blink(!v.hit && Math.abs(to) > 0.3 ? Math.sign(to) * v.dir : 0, dt);
    }
    while (this.list.length < this.count) {
      const n = this.list.length;
      this.spawn(ps, 260, AHEAD);
      if (this.list.length === n) break;
    }
  }
}
