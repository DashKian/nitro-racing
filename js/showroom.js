// Dark neon showroom shown behind the menu. Lights stay in the scene (intensity 0) to avoid shader recompiles.
import * as THREE from 'three';
export function showroom(scene) {
  const g = new THREE.Group();
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
  const basic = color => new THREE.MeshBasicMaterial({ color, fog: false });
  add(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x07090f, metalness: 0.85, roughness: 0.22, fog: false }), 0.015).rotation.x = -Math.PI / 2;
  add(new THREE.CylinderGeometry(14, 14, 16, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x05070d, side: THREE.BackSide, fog: false }), 8);
  add(new THREE.CircleGeometry(14, 64), basic(0x05070d), 16).rotation.x = Math.PI / 2;
  for (const [r, y, c] of [[3.6, .03, new THREE.Color(.1, 1.6, 2.4)], [5.2, .03, new THREE.Color(2.4, .35, .2)], [13.8, 3.2, new THREE.Color(.1, .8, 1.4)]])
    add(new THREE.TorusGeometry(r, .025, 6, 128), basic(c), y).rotation.x = Math.PI / 2;
  const lights = [[0x3fd0ff, -5], [0xff4d2e, 5], [0xffffff, 0]].map(([c, x]) => {
    const l = new THREE.PointLight(c, 0, 20); l.position.set(x, 4, x ? -2 : 3); scene.add(l); return l;
  });
  scene.add(g);
  return on => { g.visible = on; lights.forEach(l => l.intensity = on ? 40 : 0); };
}
