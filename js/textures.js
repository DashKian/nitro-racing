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

// Same as canvasTex, but gives the browser a frame between row bands, so the loading bar keeps moving.
async function canvasTexAsync(w, h, pixel, srgb, tick, band = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y0 = 0; y0 < h; y0 += band) {
    for (let y = y0, y1 = Math.min(h, y0 + band); y < y1; y++) for (let x = 0; x < w; x++) {
      const [r, gg, b] = pixel(x, y), i = (y * w + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
    if (tick) await tick();
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Road maps are the slowest startup step (1.5 million pixels of noise), so this is split in bands.
export async function roadTextures(tick) {
  const W = 512, H = 1024, B = 32;
  const height = new Float32Array(W * H), crack = new Float32Array(W * H), wet = new Float32Array(W * H);
  for (let y0 = 0; y0 < H; y0 += B) {
    for (let y = y0, y1 = Math.min(H, y0 + B); y < y1; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const r = Math.abs(fbm(u * 6 + fbm(u * 12, v * 24, 2, 12, 24), v * 12, 4, 6, 12) - 0.47);
      const mask = noise(u * 4, v * 6, 4, 6) > 0.62 ? 1 : 0;
      const cr = mask * Math.max(0, 1 - r * 150);
      crack[i] = cr;
      height[i] = noise(u * 256, v * 512, 256, 512) * 0.5 - cr * 0.8;
      wet[i] = wetAt(u, v);
    }
    if (tick) await tick();
  }
  // one-way and two-way road differ only in the painted lines, so both are drawn in one pass
  const ca = document.createElement('canvas'), cb = document.createElement('canvas');
  ca.width = cb.width = W; ca.height = cb.height = H;
  const ga = ca.getContext('2d'), gb = cb.getContext('2d'), ia = ga.createImageData(W, H), ib = gb.createImageData(W, H);
  for (let y0 = 0; y0 < H; y0 += B) {
    for (let y = y0, y1 = Math.min(H, y0 + B); y < y1; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, m = (u - 0.5) * ROAD_W, i = y * W + x;
      const grain = noise(u * 256, v * 512, 256, 512) * 34 + fbm(u * 8, v * 16, 3, 8, 16) * 28;
      const track = [-6.3, -4.5, -2.7, -0.9, 0.9, 2.7, 4.5, 6.3].some(t => Math.abs(m - t) < 0.28) ? -7 : 0;
      let c = 36 + grain + track - crack[i] * 24;
      c *= 1 - 0.1 * wet[i];
      const wear = 0.65 + 0.35 * noise(u * 128, v * 256, 128, 256);
      const dash = (y % (H / 2)) < H / 5;
      const edge = Math.abs(Math.abs(m) - 7.2) < 0.08, mid = dash && Math.abs(Math.abs(m) - 3.6) < 0.075;
      const center = dash && Math.abs(m) < 0.075, yellow = !(edge || mid) && Math.abs(Math.abs(m) - 0.16) < 0.07;
      const paint = (img, col) => {
        const j = i * 4;
        for (let n = 0; n < 3; n++) { const base = n === 2 ? c * 1.04 : c; img.data[j + n] = col ? base + (col[n] - base) * wear : base; }
        img.data[j + 3] = 255;
      };
      paint(ia, edge || mid ? [205, 205, 195] : yellow ? [214, 160, 30] : null);
      paint(ib, edge || mid || center ? [205, 205, 195] : null);
    }
    if (tick) await tick();
  }
  ga.putImageData(ia, 0, 0); gb.putImageData(ib, 0, 0);
  const tex = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const one = tex(ca), two = tex(cb);
  const rough = await canvasTexAsync(W, H, (x, y) => { const r = 255 * (0.88 - 0.82 * wet[y * W + x]); return [r, r, r]; }, false, tick, 128);
  const normal = normalFrom(height, W, H, 1.6);
  if (tick) await tick();
  return { one, two, normal, rough };
}

export function rockTextures(base, scale = 6) {
  const S = 256, height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const n = fbm(u * scale, v * scale, 5, scale, scale);
    const ridge = 1 - Math.abs(n * 2 - 1);                       // sharp creases
    const warp = fbm(u * scale * 0.5, v * scale * 0.5, 2) * 0.22;
    const strata = 0.5 + 0.5 * Math.sin((v + warp) * Math.PI * 2 * (scale * 0.55)); // layered rock bands
    height[y * S + x] = THREE.MathUtils.clamp(0.6 * ridge + 0.4 * strata * (0.55 + 0.45 * n), 0, 1);
  }
  const map = canvasTex(S, S, (x, y) => {
    const h = height[y * S + x];
    const k = 0.42 + h * 0.62 + (noise(x / 2, y / 2, 128, 128) - .5) * .22;
    const warm = 0.94 + 0.12 * noise(x / 24, y / 24, 10, 10);
    return [base[0] * k * warm, base[1] * k, base[2] * k / warm];
  }, true);
  return { map, normal: normalFrom(height, S, S, 6.5), rough: roughFrom(height, S) };
}

export function stoneWallTexture() {
  const S = 256, height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = Math.floor(y / 16), bx = (x + (row % 2) * 20) % 40, id = row * 17 + Math.floor((x + (row % 2) * 20) / 40);
    const joint = (y % 16 < 2 || bx < 2) ? 0 : 1;
    height[y * S + x] = joint * (0.55 + 0.45 * hash(id * 3)) * (0.85 + 0.15 * fbm(x / 12, y / 12, 3, 12, 12));
  }
  const map = canvasTex(S, S, (x, y) => {
    const h = height[y * S + x], k = 42 + h * 95 + (noise(x / 3, y / 3) - .5) * 24;
    return [k * 1.06, k, k * 0.93];
  }, true);
  return { map, normal: normalFrom(height, S, S, 4.5), rough: roughFrom(height, S) };
}

// smooth cast concrete with panel seams and rain streaks (tunnel walls, bridge decks)
export function concreteTexture() {
  const S = 256, height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const seam = Math.abs((u * 2) % 1 - .5) > .492 || Math.abs((v * 2) % 1 - .5) > .49 ? 1 : 0;
    const blot = fbm(u * 5, v * 5, 4, 5, 5);
    height[y * S + x] = (1 - seam * 0.75) * (0.55 + 0.45 * blot);
  }
  const map = canvasTex(S, S, (x, y) => {
    const u = x / S, v = y / S, h = height[y * S + x];
    const drip = Math.pow(fbm(u * 26, v * 2.2, 3, 26, 2), 2) * 38;
    const k = 96 + h * 58 + (noise(x / 2, y / 2) - .5) * 26 - drip;
    return [k * 1.01, k, k * 0.98];
  }, true);
  return { map, normal: normalFrom(height, S, S, 2.6), rough: roughFrom(height, S) };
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

// soft oval shadow under a car; the alpha reaches zero before every edge, so no square corners show
export function blobTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.save(); g.translate(64, 128); g.scale(0.5, 1);
  const r = g.createRadialGradient(0, 0, 6, 0, 0, 124);
  r.addColorStop(0, 'rgba(0,0,0,.95)'); r.addColorStop(.55, 'rgba(0,0,0,.72)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.beginPath(); g.arc(0, 0, 124, 0, 7); g.fill(); g.restore();
  return new THREE.CanvasTexture(c);
}

// soft elongated headlight patch on the road; fades to zero on all sides
export function beamTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.save(); g.translate(64, 150); g.scale(0.5, 1);
  const r = g.createRadialGradient(0, 0, 2, 0, 0, 104);
  r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.32, 'rgba(255,246,224,.58)');
  r.addColorStop(.68, 'rgba(255,242,214,.18)'); r.addColorStop(1, 'rgba(255,242,214,0)');
  g.fillStyle = r; g.beginPath(); g.arc(0, 0, 104, 0, 7); g.fill(); g.restore();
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
