// Neon showroom behind the menu: lit stage, spinning rings, light bars, dust. No extra lights.
import * as THREE from 'three';
import { dotTexture } from './textures.js';

export function showroom(scene) {
  const g = new THREE.Group();
  g.scale.set(0.57, 1, 0.57);
  const add = (mesh, y = 0) => { mesh.position.y = y; g.add(mesh); return mesh; };
  const basic = (r, gg, b, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gg, b), fog: false, transparent: o < 1, opacity: o, depthWrite: false });
  const std = p => new THREE.MeshStandardMaterial({ fog: false, ...p });

  // floor and raised stage
  add(new THREE.Mesh(new THREE.CircleGeometry(14, 64), std({ color: 0x080b12, metalness: 0.7, roughness: 0.5, envMapIntensity: 0.4 })), 0.015).rotation.x = -Math.PI / 2;
  add(new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.82, 0.07, 64), std({ color: 0x0e131d, metalness: 0.85, roughness: 0.28, envMapIntensity: 0.9 })), 0.04);

  // glowing rings on the floor
  const ring = add(new THREE.Mesh(new THREE.TorusGeometry(3.86, 0.022, 6, 128), basic(0.12, 0.95, 1.4, 0.95)), 0.085);
  ring.rotation.x = Math.PI / 2;
  const ring2 = add(new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.014, 6, 128), basic(1.5, 0.5, 0.14, 0.7)), 0.03);
  ring2.rotation.x = Math.PI / 2;
  const dashes = add(new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.028, 6, 96, Math.PI * 1.25), basic(0.12, 0.7, 1.1, 0.5)), 0.02);
  dashes.rotation.x = Math.PI / 2;

  // dark cylinder wall and ceiling
  add(new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 16, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x05070d, side: THREE.BackSide, fog: false })), 8);
  add(new THREE.Mesh(new THREE.CircleGeometry(14, 64), basic(0.02, 0.03, 0.05), 16)).rotation.x = Math.PI / 2;

  // vertical neon bars around the back of the wall
  const bars = [];
  for (let i = 0; i < 9; i++) {
    const a = -1.15 + i * 0.29, warm = i % 3 === 1;
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(0.13, 8.5), basic(warm ? 3.2 : 0.25, warm ? 1.1 : 1.9, warm ? 0.25 : 2.5, 0.55)), 4.2);
    m.position.set(Math.sin(a) * 11.4, 4.2, -Math.cos(a) * 11.4);
    m.lookAt(0, 4.2, 0);
    bars.push(m);
  }

  // soft light cones from the ceiling
  const cone = new THREE.ConeGeometry(2.4, 10, 24, 1, true);
  for (const [x, z, c] of [[-1.9, 1.1, 0xff8a3c], [1.9, 1.1, 0x49c4ff]]) {
    const m = add(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide })), 9.4);
    m.position.x = x; m.position.z = z; m.rotation.z = x < 0 ? -0.26 : 0.26;
  }

  // floating dust
  const N = 80, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = Math.random() * 7, r = 1.2 + Math.random() * 7; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = 0.4 + Math.random() * 6; pos[i * 3 + 2] = Math.sin(a) * r; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xa8dcff, size: 0.07, map: dotTexture(), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })), 0);

  scene.add(g);
  let t = 0, on = false, raf = 0;
  const tick = () => {
    if (!on) return; raf = requestAnimationFrame(tick); t += 0.016;
    ring.rotation.z = t * 0.22; dashes.rotation.z = -t * 0.16;
    ring2.material.opacity = 0.55 + 0.2 * Math.sin(t * 1.3);
    dust.rotation.y = t * 0.05; dust.position.y = Math.sin(t * 0.5) * 0.18;
    bars.forEach((b, i) => { b.material.opacity = 0.38 + 0.22 * Math.sin(t * 1.5 + i * 0.8); });
  };
  return v => {
    g.visible = v;
    if (v && !on) { on = true; raf = requestAnimationFrame(tick); }
    else if (!v && on) { on = false; cancelAnimationFrame(raf); }
  };
}
