// Sunset → night → rain → fog → snow, changing every STEP metres with a smooth fade.
import * as THREE from 'three';
import { dotTexture } from './textures.js';
const STEP = 1500, BLEND = 0.4, N = 700;   // the last 40% of each leg fades into the next weather
const look = (name, fog, density, sky, sun, hemi, exposure, rain = 0, snow = 0, lamps = 0, day = 0, light = 0xffb066) =>
  ({ name, fog: new THREE.Color(fog), sky: new THREE.Color(...sky), density, sun, hemi, exposure, rain, snow, lamps, day, light: new THREE.Color(light) });
export const LOOKS = [
  look('CLEAR DAY', 0xa9c1dc, 0.0009, [1, 1, 1], 3.0, 1.1, 0.95, 0, 0, 0, 1, 0xfff1dc),
  look('SUNSET', 0x9a7480, 0.00125, [1, 1, 1], 3.2, 0.8, 1),
  look('NIGHT', 0x0f1630, 0.0013, [0.08, 0.12, 0.26], 0.45, 0.65, 0.9, 0, 0, 1),
  look('RAIN', 0x4a5464, 0.0031, [0.34, 0.43, 0.54], 1.0, 1.05, 0.95, 1, 0, 0.6, 0.6, 0xc8d4e8),
  look('FOG', 0x9aa0a8, 0.0078, [0.7, 0.8, 0.95], 1.0, 1.1, 0.9, 0, 0, 0.4, 0.8, 0xdfe6f0),
  look('SNOW', 0xaab4c4, 0.0048, [0.65, 0.8, 1.05], 1.3, 1.4, 0.95, 0, 1, 0, 0.8, 0xe4ecff),
];

export class Weather {
  constructor(scene, renderer, sun, sky) {
    Object.assign(this, { scene, renderer, sun, sky, i: 0, lamps: 0, idx: 0 });
    this.hemi = scene.children.find(o => o.isHemisphereLight);
    const drops = Array.from({ length: N }, () => [(Math.random() - .5) * 36, Math.random() * 14, 6 - Math.random() * 45]);
    this.drops = drops;
    const make = (Type, verts, opts) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * verts * 3), 3));
      const o = new Type(g, opts); o.frustumCulled = false; o.visible = false; scene.add(o); return o;
    };
    this.rain = make(THREE.LineSegments, 2, new THREE.LineBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: 0.8 }));
    this.snow = make(THREE.Points, 1, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, map: dotTexture(), transparent: true, opacity: 0.9, depthWrite: false }));
  }

  // the look at a given distance, blended with the next one so nothing changes suddenly
  at(distance) {
    if (this.fixed >= 0) return LOOKS[this.fixed];
    const p = distance / STEP, i = Math.floor(p), A = LOOKS[i % LOOKS.length], B = LOOKS[(i + 1) % LOOKS.length];
    const t = THREE.MathUtils.smoothstep(p - i, 1 - BLEND, 1);
    if (!t) return A;
    const out = this.mixed ||= { fog: new THREE.Color(), sky: new THREE.Color(), light: new THREE.Color() };
    for (const k of ['fog', 'sky', 'light']) out[k].copy(A[k]).lerp(B[k], t);
    for (const k of ['density', 'sun', 'hemi', 'exposure', 'rain', 'snow', 'lamps', 'day']) out[k] = THREE.MathUtils.lerp(A[k], B[k], t);
    out.name = t > 0.5 ? B.name : A.name;
    return out;
  }

  // distance in metres since the start of the run; returns the new name when it changes
  update(dt, distance, speed) {
    const L = this.at(distance), changed = L.name !== (this.name ?? LOOKS[0].name);
    this.name = L.name;
    if (this.fixed >= 0) this.idx = this.fixed;
    else {
      const p = distance / STEP, i = Math.floor(p), t = THREE.MathUtils.smoothstep(p - i, 1 - BLEND, 1);
      this.idx = (t > 0.5 ? i + 1 : i) % LOOKS.length;
    }
    const k = distance ? Math.min(1, dt * 0.7) : 1, mix = (a, b) => a + (b - a) * k;
    const f = this.scene.fog, tint = this.sky.material.uniforms.tint.value;
    f.color.lerp(L.fog, k); f.density = mix(f.density, L.density); tint.lerp(L.sky, k);
    this.sun.intensity = mix(this.sun.intensity, L.sun); this.hemi.intensity = mix(this.hemi.intensity, L.hemi);
    this.renderer.toneMappingExposure = mix(this.renderer.toneMappingExposure, L.exposure);
    this.lamps = mix(this.lamps, L.lamps);
    const day = this.sky.material.uniforms.day;
    day.value = mix(day.value, L.day); this.sun.color.lerp(L.light, k);
    this.wet = mix(this.wet ?? 0, L.rain);
    this.snowing = mix(this.snowing ?? 0, L.snow);
    this.fall(this.rain, this.wet, dt, 22, speed, true);
    this.fall(this.snow, this.snowing, dt, 2.5, speed, false);
    return changed ? L.name : null;
  }

  fall(obj, on, dt, down, speed, streak) {
    obj.visible = on > 0.02;
    if (!obj.visible) return;
    obj.geometry.setDrawRange(0, Math.ceil(N * on) * (streak ? 2 : 1));   // drizzle first, then heavy
    const p = obj.geometry.attributes.position;
    this.drops.forEach((d, n) => {
      d[1] -= down * dt; d[2] += speed * dt * 0.6;
      if (d[1] < 0) d[1] += 14;
      if (d[2] > 6) d[2] -= 45;
      if (streak) { p.setXYZ(n * 2, d[0], d[1], d[2]); p.setXYZ(n * 2 + 1, d[0], d[1] + 0.9, d[2] - speed * 0.008); }
      else p.setXYZ(n, d[0] + Math.sin(d[1] * 2 + n) * 0.25, d[1], d[2]);
    });
    p.needsUpdate = true;
  }
}
