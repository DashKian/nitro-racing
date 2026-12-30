// Golden-hour sky, volcanic peak, height fog and lights.
import * as THREE from 'three';
import { fbm } from './textures.js';

export const SUN = new THREE.Vector3(-0.55, 0.26, -0.8).normalize();

// Height fog with a warm in-scatter towards the sun. Must run before any material compiles.
export function installHeightFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
  C.fog_vertex = `#ifdef USE_FOG
  vFogRay = mvPosition.xyz * mat3(viewMatrix);
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vFogRay;
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  float fDist = length(vFogRay);
  float fHeight = clamp(exp(-max(vFogRay.y, 0.0) / 140.0), 0.25, 1.0);
  float fAmt = 1.0 - exp(-fDist * fogDensity * fHeight);
  float fSun = pow(max(dot(vFogRay / fDist, vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})), 0.0), 6.0) * clamp((fogColor.r - fogColor.b) * 8.0, 0.0, 1.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, vec3(1.25, 0.66, 0.28), fSun), fAmt);
#endif`;
}

function skyMesh() {
  return new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: SUN }, day: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 sun; uniform vec3 tint; uniform float day; varying vec3 d;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.1;a*=.5;}return s;}
    void main(){
      vec3 v = normalize(d); float y = max(v.y, 0.0);
      vec3 c = mix(vec3(1.0,0.5,0.24), vec3(0.62,0.42,0.45), smoothstep(0.0,0.16,y));
      c = mix(c, vec3(0.09,0.19,0.42), smoothstep(0.12,0.65,y));
      float s = max(dot(v, sun), 0.0);
      c += vec3(1.4,0.65,0.22) * pow(s, 12.0) * 0.55 + vec3(9.0,5.0,2.2) * smoothstep(0.99975,0.99992,s);
      float cl = smoothstep(0.5,0.8,fbm(v.xz/(y+0.12)*1.6)) * smoothstep(0.02,0.14,y);
      c = mix(c, mix(vec3(0.34,0.2,0.28), vec3(1.5,0.68,0.3), pow(s,3.0)+0.15), cl*0.8);
      vec3 blue = mix(vec3(0.55,0.72,0.92), vec3(0.07,0.23,0.62), smoothstep(0.0,0.55,y));
      blue = mix(blue, vec3(1.05,1.08,1.12), cl * 0.85) + vec3(9.0,8.4,7.4) * smoothstep(0.99975,0.99992,s) + vec3(1.1,0.95,0.75) * pow(s, 90.0) + vec3(0.5,0.45,0.35) * pow(s, 40.0);
      c = mix(c, blue, day);
      gl_FragColor = vec4(c * tint, 1.0);
    }`
  }));
}

function peak(radius, height, snowLine, seed, segs) {
  const g = new THREE.ConeGeometry(radius, height, segs, 48, true);
  const p = g.attributes.position, col = [];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / height + 0.5, a = Math.atan2(z, x);
    const ridge = fbm(Math.cos(a) * 4 + seed, Math.sin(a) * 4 + t * 3, 5) - 0.5;
    const k = 1 + ridge * 0.6 + (1 - t) * (1 - t) * 0.45;
    if (t > 0.94) y = height * 0.44 - (t - 0.94) * height + ridge * height * 0.04; // crater
    p.setXYZ(i, x * k, y + ridge * height * 0.05 * (1 - t), z * k);
    const snow = t + ridge * 0.55 > snowLine;
    c.set(snow ? 0xf2e6e0 : 0x3a3438).multiplyScalar(0.8 + fbm(x / 20, y / 12, 3) * 0.45);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// environment map for paint, glass and water, built from the sky of one weather look (pm is reused)
export function makeEnv(renderer, look, sky, pm = new THREE.PMREMGenerator(renderer), own = true) {
  const m = skyMesh();
  m.material.uniforms.day.value = look.day;
  m.material.uniforms.tint.value.copy(look.sky);
  const envScene = new THREE.Scene(); envScene.add(m);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1500, 24), new THREE.MeshBasicMaterial({ color: look.fog.clone().multiplyScalar(0.45) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -20; envScene.add(floor);
  const tex = pm.fromScene(envScene, 0, 1, 2000).texture;
  if (own) pm.dispose();
  m.geometry.dispose(); m.material.dispose(); floor.geometry.dispose(); floor.material.dispose();
  return tex;
}

export async function buildSky(scene, renderer, looks = [], tick) {
  scene.fog = new THREE.FogExp2(0x9a7480, 0.00125);
  const sky = skyMesh(); sky.renderOrder = -1; scene.add(sky);

  const volcano = peak(560, 420, 0.62, 3, 128);
  volcano.position.set(110, 190, -1350); scene.add(volcano);
  // layered ridges and peaks around the horizon
  const PEAKS = [[-650, -1150, 420, 190, 9, .8], [620, -1200, 460, 230, 15, .8], [-950, -1350, 560, 290, 23, .74],
    [980, -1480, 640, 310, 27, .72], [-260, -1650, 700, 230, 33, .82], [420, -1600, 520, 250, 39, .78]];
  for (const [x, z, r, h, s, snow] of PEAKS) {
    const m = peak(r, h, snow, s, 72); m.position.set(x, h / 2 - 30, z); scene.add(m);
  }

  scene.add(new THREE.HemisphereLight(0x8fa6d8, 0x4a3524, 0.8));
  const sun = new THREE.DirectionalLight(0xffb066, 3.2);
  sun.position.copy(SUN).multiplyScalar(80);
  sun.target.position.set(0, 0, -20);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 45, bottom: -45, near: 1, far: 200 });
  sun.position.add(sun.target.position);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const pm = new THREE.PMREMGenerator(renderer), envs = [];
  for (let i = 0; i < looks.length; i++) {
    envs.push(makeEnv(renderer, looks[i], sky, pm, false));
    if (tick) await tick(i, looks.length);
  }
  pm.dispose();
  scene.environment = envs[0] || null;
  return { sky, sun, envs };
}
