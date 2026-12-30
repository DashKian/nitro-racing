import { LANES } from './config.js';
import { Pool } from './cars.js';
import { roadX, roadYaw } from './world.js';

const COUNT = 22, AHEAD = 520;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
      this.list.push({ car, lane, x: LANES[lane], s, dir, speed, base: speed, timer: 4 + Math.random() * 8, vx: 0, boost: 0, hurry: 0, next: undefined, wait: 0 });
      return;
    }
  }

  // Safe to move into `lane`? Checks every car that is in that lane or already heading to it, and the player.
  // A closed gap is compared with the closing speed, so a fast car from behind is not cut off.
  canChange(v, lane, player) {
    const tx = LANES[lane];
    for (const o of this.list) {
      if (o === v) continue;
      const heading = o.next !== undefined ? o.next : o.lane;
      if (heading !== lane && Math.abs(o.x - tx) > 2.4) continue;
      const gap = (o.s - v.s) * v.dir;       // > 0: o is ahead of v in v's direction
      if (gap >= 0) { if (gap < 8 + Math.max(0, v.speed - o.speed) * 2.2) return false; }
      else if (-gap < 8 + Math.max(0, o.speed - v.speed) * 2.2) return false;
    }
    if (player) {
      const gap = (player.s - v.s) * v.dir, inLane = Math.abs(player.x - tx) < 2.6;
      // stay well clear when the player is in the target lane
      if (gap >= 0) { if (gap < (inLane ? 24 : 8) + Math.max(0, v.speed - player.v) * 2.4) return false; }
      else if (-gap < (inLane ? 14 : 6) + Math.max(0, player.v - v.speed) * 2.6) return false;
    }
    return true;
  }

  // horn / headlight flash: the car ahead moves over if a lane is free, otherwise speeds up
  signal(ps, px, pv = 0) {
    const v = this.list.filter(o => !o.hit && o.dir > 0 && o.s - ps > 3 && o.s - ps < 70 && Math.abs(o.x - px) < 2.6)
      .sort((a, b) => a.s - b.s)[0];
    if (!v) return;
    const player = { s: ps, x: px, v: pv };
    const settled = Math.abs(v.x - LANES[v.lane]) < 0.2;
    const lane = settled ? [v.lane - 1, v.lane + 1].find(l => l >= 0 && l <= 3 && (this.oneWay || l >= 2) && this.canChange(v, l, player)) : undefined;
    if (lane === undefined) v.boost = 4;
    else { v.lane = lane; v.hurry = 2; v.next = undefined; }
    v.timer = 8;
  }

  update(dt, ps, player) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      if (!v.hit) {
        // follow the car in front; any car whose body is in our path counts, including one moving into our lane
        let target = v.base * (v.boost > 0 ? 1.6 : 1);
        for (const o of this.list) {
          if (o === v || o.dir !== v.dir || Math.abs(o.x - v.x) > 2.5) continue;
          const gap = (o.s - v.s) * v.dir;
          if (gap > 0 && gap < 22) target = Math.min(target, gap < 9 ? o.speed * 0.65 : o.speed);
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
        v.boost -= dt; v.hurry -= dt; v.timer -= dt;

        // start a lane change only from a settled lane, and only when far enough from the player
        const settled = Math.abs(v.x - LANES[v.lane]) < 0.2;
        if (v.next === undefined && settled && v.timer < 0) {
          v.timer = 5 + Math.random() * 9;
          const d = v.s - player.s;
          if (d > 45 || d < -45) {
            const opts = this.oneWay ? [v.lane - 1, v.lane + 1, v.lane ^ 1] : [v.lane ^ 1];
            const next = opts.find(l => l >= 0 && l <= 3 && l !== v.lane && (this.oneWay || l >= 2) && this.canChange(v, l, player));
            if (next !== undefined) { v.next = next; v.wait = 1.1; }     // 1.1 s of blinking before the move
          }
        }
        if (v.next !== undefined && (v.wait -= dt) <= 0) {
          const d = v.s - player.s;
          if (this.canChange(v, v.next, player) && (d > 30 || d < -30)) { v.lane = v.next; v.hurry = Math.max(v.hurry, 0.4); }
          v.next = undefined;
        }

        // smooth sideways move (car keeps its direction of travel, nose turns into the new lane)
        const tx = LANES[v.lane], maxVx = v.hurry > 0 ? 3.4 : 2.2;
        const want = clamp((tx - v.x) * 2.4, -maxVx, maxVx);
        v.vx += (want - v.vx) * Math.min(1, dt * 5);
        if (Math.abs(tx - v.x) < 0.02 && Math.abs(v.vx) < 0.05) { v.x = tx; v.vx = 0; }
        else v.x += v.vx * dt;
      }
      const rel = v.s - ps;
      if (rel < -30 || rel > AHEAD + 80) { this.pool.release(v.car); this.list.splice(i, 1); continue; }
      const g = v.car.group;
      g.position.set(roadX(v.s, ps) + v.x, v.hit ? g.position.y : 0, -rel);
      if (!v.hit) {
        const steer = -v.dir * Math.atan2(v.vx, Math.max(2, v.speed));    // nose points a little towards the new lane
        g.rotation.set(0, roadYaw(v.s, ps) + (v.dir < 0 ? Math.PI : 0) + steer, 0);
        v.car.animate(dt, v.speed, clamp(v.vx / 2.2, -1, 1));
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
