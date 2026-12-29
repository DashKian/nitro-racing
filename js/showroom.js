// Dark neon showroom shown behind the menu. No extra lights: they cost GPU time during the race.
import * as THREE from 'three';
export function showroom(scene) {
  const g = new THREE.Group();
  g.scale.set(0.57, 1, 0.57);   // keep the roadside rail outside the room
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
  const basic = color => new THREE.MeshBasicMaterial({ color, fog: false });
  add(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x07090f, metalness: 0.6, roughness: 0.6, envMapIntensity: 0.35, fog: false }), 0.015).rotation.x = -Math.PI / 2;
  add(new THREE.CylinderGeometry(14, 14, 16, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x05070d, side: THREE.BackSide, fog: false }), 8);
  add(new THREE.CircleGeometry(14, 64), basic(0x05070d), 16).rotation.x = Math.PI / 2;
  for (const [r, y, c] of [[3.6, .03, new THREE.Color(.1, 1.6, 2.4)], [5.2, .03, new THREE.Color(2.4, .35, .2)], [13.8, 3.2, new THREE.Color(.1, .8, 1.4)]])
    add(new THREE.TorusGeometry(r, .025, 6, 128), basic(c), y).rotation.x = Math.PI / 2;
  scene.add(g);
  return on => { g.visible = on; };
}
