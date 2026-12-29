// Procedural textures: tileable value noise -> albedo / normal / roughness.
import * as THREE from 'three';

export const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const h2 = (x, y) => hash(x * 57 + y * 131);
const smooth = t => t * t * (3 - 2 * t);
export function noise(x, y, px = 1e9, py = 1e9) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const w = (a, p) => ((a % p) + p) % p;
  const a = h2(w(xi, px), w(yi, py)), b = h2(w(xi + 1, px), w(yi, py));
  const c = h2(w(xi, px), w(yi + 1, py)), d = h2(w(xi + 1, px), w(yi + 1, py));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4, px = 1e9, py = 1e9) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, px * f, py * f); a *= 0.5; f *= 2; }
  return s;
}

function canvasTex(w, h, pixel, srgb) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b] = pixel(x, y), i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function normalFrom(height, w, h, strength) {
  const at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  return canvasTex(w, h, (x, y) => {
    // canvas rows run downward while texture v runs upward
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [(dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255];
  });
}

const roughFrom = (height, S) => canvasTex(S, S, (x, y) => { const r = 255 * (1 - 0.4 * height[y * S + x]); return [r, r, r]; });

export const ROAD_W = 16.4, ROAD_TILE = 24;

// wetness in 0..1, tiling along v
const wetAt = (u, v) => THREE.MathUtils.smoothstep(fbm(u * 4, v * 5, 4, 4, 5), 0.5, 0.62);

export function roadTextures() {
  const W = 512, H = 1024;
  const height = new Float32Array(W * H), crack = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const r = Math.abs(fbm(u * 6 + fbm(u * 12, v * 24, 2, 12, 24), v * 12, 4, 6, 12) - 0.47);
    const mask = noise(u * 4, v * 6, 4, 6) > 0.55 ? 1 : 0;
    const cr = mask * Math.max(0, 1 - r * 90);
    crack[y * W + x] = cr;
    height[y * W + x] = noise(u * 256, v * 512, 256, 512) * 0.5 - cr * 1.2;
  }
  const albedo = oneWay => canvasTex(W, H, (x, y) => {
    const u = x / W, v = y / H, m = (u - 0.5) * ROAD_W, i = y * W + x;
    const grain = noise(u * 256, v * 512, 256, 512) * 34 + fbm(u * 8, v * 16, 3, 8, 16) * 28;
    const track = [-6.3, -4.5, -2.7, -0.9, 0.9, 2.7, 4.5, 6.3].some(t => Math.abs(m - t) < 0.28) ? -7 : 0;
    let c = 34 + grain + track - crack[i] * 40;
    c *= 1 - 0.1 * wetAt(u, v);
    let rgb = [c, c, c * 1.04];
    const wear = 0.65 + 0.35 * noise(u * 128, v * 256, 128, 256);
    const paint = col => rgb = rgb.map((k, n) => k + (col[n] - k) * wear);
    const dash = (y % (H / 2)) < H / 5;
    if (Math.abs(Math.abs(m) - 7.2) < 0.08) paint([205, 205, 195]);
    if (dash && Math.abs(Math.abs(m) - 3.6) < 0.075) paint([205, 205, 195]);
    if (oneWay) { if (dash && Math.abs(m) < 0.075) paint([205, 205, 195]); }
    else if (Math.abs(Math.abs(m) - 0.16) < 0.07) paint([214, 160, 30]);
    return rgb;
  }, true);
  const rough = canvasTex(W, H, (x, y) => {
    const r = 255 * (0.88 - 0.82 * wetAt(x / W, y / H)); // three reads G
    return [r, r, r];
  });
  return { one: albedo(true), two: albedo(false), normal: normalFrom(height, W, H, 1.6), rough };
}

export function rockTextures(base, scale = 6) {
  const S = 256, height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = fbm(x / S * scale, y / S * scale, 5, scale, scale);
    height[y * S + x] = 1 - Math.abs(n * 2 - 1);
  }
  const map = canvasTex(S, S, (x, y) => {
    const k = 0.45 + height[y * S + x] * 0.55 + (noise(x / 2, y / 2, 128, 128) - .5) * .25;
    return base.map(c => c * k);
  }, true);
  return { map, normal: normalFrom(height, S, S, 5), rough: roughFrom(height, S) };
}

export function stoneWallTexture() {
  const S = 256, height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = Math.floor(y / 32), bx = (x + (row % 2) * 32) % 64;
    const joint = (y % 32 < 3 || bx < 3) ? 0 : 1;
    height[y * S + x] = joint * (0.7 + 0.3 * fbm(x / 16, y / 16, 3, 16, 16));
  }
  const map = canvasTex(S, S, (x, y) => {
    const h = height[y * S + x], k = 45 + h * 100 + noise(x / 3, y / 3) * 20;
    return [k * 1.05, k, k * 0.92];
  }, true);
  return { map, normal: normalFrom(height, S, S, 4), rough: roughFrom(height, S) };
}

export function pineTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1b10'; g.fillRect(122, 80, 12, 432);
  for (let i = 0; i < 2600; i++) {
    const t = hash(i), y = 20 + t * 440, half = 8 + t * 108 * (0.75 + 0.25 * Math.sin(y * 0.16));
    const x = 128 + (hash(i + 9) * 2 - 1) * half;
    const l = 10 + hash(i + 3) * 18 + (x < 128 ? 8 : 0);
    g.strokeStyle = `hsl(${105 + hash(i + 5) * 35},38%,${l}%)`; g.lineWidth = 2 + hash(i + 7) * 3;
    g.beginPath(); g.moveTo(128 + (x - 128) * 0.45, y - 8); g.lineTo(x, y + 6); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function blobTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.filter = 'blur(8px)'; g.fillStyle = '#000';
  g.beginPath(); g.roundRect(13, 14, 38, 100, 16); g.fill();
  return new THREE.CanvasTexture(c);
}

export function signTexture(text, bg) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 160);
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(10, 10, 236, 140);
  g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center';
  text.split('\n').forEach((s, i) => g.fillText(s, 128, 72 + i * 48));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, '#fff'); r.addColorStop(0.5, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
