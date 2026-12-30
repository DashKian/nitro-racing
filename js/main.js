import * as THREE from 'three';
import { CARS, STARTER, PAINTS, QUALITY } from './config.js';
import { World, roadX, roadYaw, curvature } from './world.js';
import { installHeightFog, buildSky } from './sky.js';
import { Car, preloadTraffic, preloadCar, LightRig } from './cars.js';
import { Crash } from './crash.js';
import { Traffic } from './traffic.js';
import { Effects } from './effects.js';
import { Sound } from './audio.js';
import { Scenery } from './scenery.js';
import { Weather, LOOKS } from './weather.js';
import { dotTexture, beamTexture } from './textures.js';

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;

// ---------- save data ----------
const SAVE = 'golden-pass-v1';
const data = { coins: 0, owned: [STARTER], car: STARTER, colors: {}, up: {}, best: 0, oneWay: false, tilt: false, quality: 'Medium', muted: false };
try { Object.assign(data, JSON.parse(localStorage.getItem(SAVE)) || {}); } catch { /* storage blocked */ }
if (!data.g63) { data.g63 = true; data.owned = [...new Set([...data.owned, 4])]; data.car = 4; }
if (!data.m2) { data.m2 = true; data.owned = [...new Set([...data.owned, 0, 2, 5])]; data.car = 0; }
if (!data.perf) { data.perf = true; data.quality = 'Low'; }
if (!data.gfx2) { data.gfx2 = true; data.quality = 'High'; }
if (!data.gfx3) { data.gfx3 = true; data.quality = 'Medium'; }   // Medium is the new default: smooth on phones, High is still in Settings
if (!data.v3) { data.v3 = true; const ids = CARS.flatMap((c, i) => /gt86|peugeot|mclaren_p1/.test(c.file) ? [i] : []); data.owned = [...new Set([...data.owned, ...ids])]; data.car = ids[0]; }
if (CARS[data.car]?.hidden !== false) data.car = 0;
for (const [k, v] of Object.entries({ weather: -1, vibrate: true, slowmo: true, sens: 1, fps: false })) data[k] ??= v;
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(data)); } catch { /* ignore */ } };

// ---------- loading screen ----------
const loadEl = $('load');
const nextPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const setLoad = (p, label) => {
  if (!loadEl?.isConnected) return;
  loadEl.querySelector('.fill').style.width = p + '%';
  loadEl.querySelector('small').textContent = label || Math.round(p) + '%';
};
const step = async (p, label) => { setLoad(p, label); await nextPaint(); };
function loaded() {
  if (!loadEl.isConnected || loadEl.style.opacity === '0') return;
  setLoad(100, '100%');
  loadEl.style.opacity = 0; setTimeout(() => loadEl.remove(), 700);
}

// ---------- renderer / scene ----------
await nextPaint();                 // let the loading screen paint and animate before the slow setup
installHeightFog();
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;     // shadows are refreshed every second frame below
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 4000);
await step(3, 'LIGHTING');
const { sun, sky, envs } = await buildSky(scene, renderer, LOOKS, (i, n) => step(4 + (i + 1) / n * 12, `LIGHTING ${i + 1}/${n}`));
const weather = new Weather(scene, renderer, sun, sky);
await step(17, 'BUILDING WORLD');
const world = new World(scene);
await world.build((f, label) => step(17 + f * 43, label || 'BUILDING WORLD'));
const traffic = new Traffic(scene);
const lights = new LightRig(scene);
await step(61, 'SCENERY');
const scenery = new Scenery(scene);
await step(66, 'ENGINE');
const effects = new Effects(renderer, scene, camera, world.roadMat);
const sound = new Sound();
sound.setMuted(data.muted);

let repaint = false;
function applyQuality() {
  const q = QUALITY[data.quality];
  renderer.shadowMap.enabled = q.shadow > 0;
  sun.castShadow = q.shadow > 0;
  if (q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  world.treeDensity = q.trees;
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  renderer.shadowMap.needsUpdate = true;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  effects.setQuality(QUALITY[data.quality], w, h);
  repaint = true;
}
addEventListener('resize', resize);

// ---------- sparks (pooled) ----------
const SPARKS = 150;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-999), 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: new THREE.Color(6, 2.6, 0.6), size: 0.11, map: dotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
sparks.frustumCulled = false; scene.add(sparks);
const sparkVel = Array.from({ length: SPARKS }, () => new THREE.Vector3());
let sparkNext = 0;
function emit(x, y, z, n) {
  const p = sparkGeo.attributes.position;
  for (let i = 0; i < n; i++) {
    const k = sparkNext++ % SPARKS;
    p.setXYZ(k, x, y, z);
    sparkVel[k].set((Math.random() - .5) * 9, Math.random() * 6, (Math.random() - .3) * 9);
  }
}
function updateSparks(dt) {
  const p = sparkGeo.attributes.position;
  for (let i = 0; i < SPARKS; i++) {
    if (p.getY(i) < -50) continue;
    sparkVel[i].y -= 14 * dt;
    const y = p.getY(i) + sparkVel[i].y * dt;
    p.setXYZ(i, p.getX(i) + sparkVel[i].x * dt, y < 0 ? -999 : y, p.getZ(i) + sparkVel[i].z * dt);
  }
  p.needsUpdate = true;
}

const wreck = new Crash(scene, emit);

// ---------- player ----------
let player;
const level = (id, stat) => data.up[id]?.[stat] || 0;
function stats(id) {
  const b = CARS[id].stats, l = s => level(id, s);
  return {
    top: b.speed * (1 + 0.035 * l('speed')) / 3.6, accel: b.accel * (1 + 0.05 * l('speed') + 0.04 * l('turbo') + 0.03 * l('gearbox')),
    handling: b.handling * (1 + 0.07 * l('handling') + 0.03 * l('tires')), braking: b.braking * (1 + 0.08 * l('braking') + 0.04 * l('tires')),
    nitro: b.nitro * (1 + 0.15 * l('nitro'))
  };
}
function setCar(id) {
  sound.setCar(CARS[id].file);
  if (player && player.id !== id) { scene.remove(player.group); player = null; }
  if (!player) { player = new Car(id, { player: true, color: data.colors[id] || 0 }); scene.add(player.group); }
}

// ---------- input ----------
const keys = {}, held = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Escape') pause(); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
for (const id of ['bLeft', 'bRight', 'bGas', 'bBrake', 'bNitro']) {
  const b = $(id), set = v => e => { e.preventDefault(); held[id] = v; b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', set(true));
  if (id === 'bLeft' || id === 'bRight') {
    b.addEventListener('pointerdown', e => b.releasePointerCapture?.(e.pointerId));
    b.addEventListener('pointerenter', e => { if (e.buttons) set(true)(e); });
  }
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) b.addEventListener(ev, set(false));
}
// cruise control: tap to hold the current speed, tap again or brake to cancel
function setCruise(v) {
  S.cruise = v;
  $('bCruise').classList.toggle('on', v > 0);
  $('bCruise').querySelector('small').textContent = v > 0 ? Math.round(v * 3.6) : 'CRUISE';
}
function toggleCruise() {
  if (state !== 'play') return;
  if (S.cruise) { setCruise(0); popup('CRUISE OFF'); }
  else if (S.v * 3.6 >= 30) { setCruise(S.v); popup(`CRUISE ${Math.round(S.v * 3.6)}`); }
  else popup('CRUISE: MIN 30 km/h');
}
$('bCruise').addEventListener('pointerdown', e => { e.preventDefault(); toggleCruise(); });
addEventListener('keydown', e => { if (e.code === 'KeyC' && !e.repeat) toggleCruise(); });
// horn and high beam: one button, on while held (H or F)
const beam = (() => {
  const b = new THREE.Mesh(new THREE.PlaneGeometry(10, 26), new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff0cc, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  b.rotation.x = -Math.PI / 2; b.visible = false; b.renderOrder = 2; scene.add(b); return b;
})();
let honking = false, signalWait = 0;
function honk(on) {
  on = on && state === 'play';
  $('bHorn').classList.toggle('on', on);
  if (on === honking) return;
  honking = on; sound.horn(on);
  if (on) { traffic.signal(S.s, S.x, S.v); signalWait = 1; }
}
$('bHorn').addEventListener('pointerdown', e => { e.preventDefault(); honk(true); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) $('bHorn').addEventListener(ev, () => honk(false));
const HORN_KEYS = ['KeyH', 'KeyF'];
addEventListener('keydown', e => { if (HORN_KEYS.includes(e.code) && !e.repeat) honk(true); });
addEventListener('keyup', e => { if (HORN_KEYS.includes(e.code)) honk(false); });
addEventListener('blur', () => honk(false));
addEventListener('contextmenu', e => e.preventDefault());
let tilt = 0;
addEventListener('deviceorientation', e => {
  if (e.gamma == null) return;
  const t = clamp(e.gamma / 22, -1, 1);
  tilt = Math.abs(t) < 0.06 ? 0 : t;
  // in landscape the roll axis is beta, and its sign depends on which way the phone is turned
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  if (e.beta != null && (angle === 90 || angle === 270 || angle === -90)) {
    const b = clamp((angle === 90 ? e.beta : -e.beta) / 22, -1, 1);
    tilt = Math.abs(b) < 0.06 ? 0 : b;
  }
});

// ---------- game state ----------
const MODES = { two: 'TWO-WAY', one: 'ONE-WAY', endless: 'ENDLESS', time: 'TIME ATTACK', bomb: 'SPEED BOMB', free: 'FREE RIDE' };
data.mode ||= data.oneWay ? 'one' : 'two';
let state = 'menu', S, crash, popupTimer = 0, time = 0;
function newRun() {
  data.oneWay = data.mode !== 'two';
  traffic.count = data.mode === 'free' ? 0 : data.mode === 'endless' ? 16 : 22;
  S = { s: 0, x: data.oneWay ? 1.8 : 5.4, v: 22, steer: 0, nitro: stats(data.car).nitro, score: 0, near: 0, bonusCoins: 0, shake: 0, clock: 60, fuse: 6, armed: false, km: 1, combo: 0, comboT: 0, st: stats(data.car), length: player.length };
  crash = null;
  for (const k in held) { held[k] = false; $(k).classList.remove('on'); }
  setCruise(0);
  wreck.reset();
  world.setOneWay(data.oneWay);
  traffic.reset(0, data.oneWay);
  player.group.rotation.set(0, 0, 0);
}
function show(name) {
  state = name;
  if (name !== 'play') { honk(false); for (const k in held) { held[k] = false; $(k).classList.remove('on'); } document.body.classList.remove('draft'); }
  $('menu').classList.toggle('hidden', name !== 'menu');
  $('hud').classList.toggle('hidden', name !== 'play' && name !== 'crash');
  $('over').classList.toggle('hidden', name !== 'over' && name !== 'pause');
  const paused = name === 'pause';
  $('resumeBtn').classList.toggle('hidden', !paused);
  $('againBtn').textContent = 'RESTART';
  if (paused) { $('overTitle').textContent = 'PAUSED'; $('result').textContent = `Score ${Math.floor(S.score)} · ${(S.s / 1000).toFixed(2)} km`; }
}
function pause() { if (state === 'play') show('pause'); else if (state === 'pause') show('play'); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state === 'play') show('pause'); sound.ctx?.suspend(); } else sound.ctx?.resume(); });

// Android back button (called from MainActivity). false = leave the app
window.onBack = () => {
  if (state === 'play' || state === 'pause') pause();
  else if (state === 'over') $('garageBtn').click();
  else if (state === 'menu') {
    if ($('menu').dataset.s === 'home') return false;
    document.querySelector('#nav [data-s=home]').click();
  }
  return true;
};

function start() {
  sound.start();
  if (data.tilt) window.DeviceOrientationEvent?.requestPermission?.().catch(() => {});
  $('pads').classList.toggle('tilt', data.tilt);
  newRun(); S.intro = 1; show('play');
}

function popup(text) { const p = $('popup'); p.textContent = text; popupTimer = 1.1; p.getAnimations().forEach(a => a.cancel()); p.animate([{ transform: 'scale(1.8)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2,1.6,.4,1)' }); }

function drive(dt) {
  const st = S.st;
  let steer = (keys.ArrowRight || keys.KeyD || held.bRight ? 1 : 0) - (keys.ArrowLeft || keys.KeyA || held.bLeft ? 1 : 0);
  if (data.tilt && !steer) steer = tilt;
  const gas = keys.ArrowUp || keys.KeyW || held.bGas;
  const brake = keys.ArrowDown || keys.KeyS || held.bBrake;
  const nitro = (keys.Space || keys.ShiftLeft || held.bNitro) && S.nitro > 0;
  S.steer += (steer - S.steer) * Math.min(1, dt * 9 * data.sens);

  const top = st.top * (nitro ? 1.18 : 1);
  let a = -0.8 - S.v * 0.012;
  if (gas || nitro) a = st.accel * Math.max(0, 1 - (S.v / top) ** 2) + (nitro ? 6 * Math.max(0, 1 - S.v / top) : 0);
  if (S.v > top) a = -4;
  if (brake) { a = -st.braking; if (S.cruise) setCruise(0); }
  const holding = S.cruise > 0 && !gas && !nitro && dt > 0;
  if (holding) a = S.v < S.cruise ? Math.min(st.accel * 0.8, (S.cruise - S.v) / dt) : Math.max(a, (S.cruise - S.v) / dt);
  S.v = Math.max(0, S.v + a * dt);
  S.nitro = clamp(S.nitro + (nitro ? -dt : dt * 0.08), 0, st.nitro);

  const grip = Math.min(1, S.v / 12);
  S.x += S.steer * (4 + 8 * st.handling) * grip * data.sens * dt;
  S.x -= curvature(S.s) * S.v * S.v * 0.18 * (1.3 - st.handling) * dt;
  const limit = 8.1 - player.width / 2;
  if (Math.abs(S.x) > limit) {
    S.x = Math.sign(S.x) * limit;
    if (S.v > 8) { S.v -= 14 * dt; S.shake = 0.5; emit(S.x + Math.sign(S.x) * player.width / 2, 0.6, 0, 3); }
  }
  S.s += S.v * dt;
  const kmh = S.v * 3.6;
  S.score += S.v * dt * (0.5 + Math.max(0, kmh - 60) / 120) * (data.oneWay ? 1 : 1.3);
  return { gas: gas || holding, nitro, brake };
}

function end(title) { crash = { side: 1, speed: 0 }; player.nitro(false); finish(title); }

function rules(dt) {
  let text = '';
  if ((S.comboT -= dt) <= 0) S.combo = 0;
  if (data.mode === 'time') {
    S.clock -= dt;
    if (S.s >= S.km * 1000) { S.km++; S.clock += 15; popup('CHECKPOINT +15s'); }
    text = `TIME ${Math.ceil(S.clock)}`;
    if (S.clock <= 0) end('TIME UP');
  } else if (data.mode === 'bomb') {
    const fast = S.v * 3.6 >= 100;
    if (fast) S.armed = true;
    if (S.armed) S.fuse = fast ? Math.min(6, S.fuse + dt * 0.5) : S.fuse - dt;
    text = S.armed ? `STAY OVER 100 · ${S.fuse.toFixed(1)}s` : 'REACH 100 TO ARM';
    if (S.fuse <= 0) { emit(S.x, 0.8, 0, 150); sound.crash(); end('BOOM'); }
  } else if (data.mode === 'endless') traffic.count = Math.min(32, 16 + Math.floor(S.s / 500));
  $('timer').textContent = text;
}

// slipstream: sitting close behind a car fills the nitro tank
let draftMsg = 0;
function slipstream(dt) {
  let on = false;
  for (const v of traffic.list) {
    const gap = v.s - S.s;
    if (v.dir > 0 && !v.hit && gap > 2 && gap < Math.max(18, S.v * 0.9) && Math.abs(v.x - S.x) < 2.3) { on = true; break; }
  }
  if (on) {
    S.nitro = Math.min(S.st.nitro, S.nitro + 0.45 * dt);
    if ((draftMsg -= dt) <= 0) { draftMsg = 5; popup('SLIPSTREAM'); }
  }
  document.body.classList.toggle('draft', on);
}

function collisions() {
  const kmh = S.v * 3.6;
  for (const v of traffic.list) {
    const rel = v.s - S.s;
    const lat = Math.abs(v.x - S.x) - (v.car.width + player.width) / 2 * 0.92;
    const lon = Math.abs(rel) - (v.car.length + player.length) / 2 * 0.95;
    if (lat < 0 && lon < 0) return v;
    if (!v.passed && rel < 0) {
      v.passed = true;
      if (kmh > 100 && lat < 1.3) {
        S.near++;
        if (data.mode === 'time') S.clock += 2;
        const bonus = Math.round(100 + (kmh - 100) * 2) * (v.dir < 0 ? 2 : 1) * (S.combo = Math.min(5, S.combo + 1));
        S.comboT = 3;
        S.score += bonus; S.bonusCoins += 5;
        S.nitro = Math.min(S.st.nitro, S.nitro + 0.6);
        popup(`NEAR MISS x${S.combo}  +${bonus}`); sound.whoosh();
        if (data.vibrate) navigator.vibrate?.(30);
        if (data.slowmo && kmh > 150 && lat < 0.5) S.slow = 0.45;
      }
    }
  }
  return null;
}

function startCrash(v) {
  wreck.start(S, player, v);
  crash = { t: 0, side: Math.sign(S.x - v.x) || 1, speed: S.v };
  S.wreck = true; S.slow = 0;
  state = 'crash';
  honk(false);
  player.nitro(false);
  emit((S.x + v.x) / 2, 0.8, -player.length / 2, 120);
  sound.crash(); if (data.vibrate) navigator.vibrate?.(250);
}

function updateCrash(dt, real) {
  crash.t += real;
  wreck.update(dt, traffic);
  crash.speed = Math.abs(wreck.main.vf);
  player.group.position.x = S.x; player.group.position.z = 0;
  if (crash.t > 5) finish();
}

function finish(title = 'CRASHED') {
  const coins = data.mode === 'free' ? 0 : Math.floor(S.score / 40) + S.bonusCoins;
  const t = data.stats ||= { runs: 0, km: 0, near: 0 };
  if (data.mode !== 'free') { t.runs++; t.km += S.s / 1000; t.near += S.near; }
  data.coins += coins; if (data.mode !== 'free') data.best = Math.max(data.best, Math.floor(S.score));
  save();
  show('over');
  $('overTitle').textContent = title;
  $('result').innerHTML = `Score <b>${Math.floor(S.score)}</b> (best ${data.best})<br>Distance ${(S.s / 1000).toFixed(2)} km<br>Near misses ${S.near}<br>+${coins} coins`;
}

// ---------- garage UI ----------
const COST = l => 600 * (l + 1) ** 2;
let browse = data.car;
function refreshMenu() {
  const c = CARS[browse], owned = data.owned.includes(browse);
  setCar(browse);
  $('coins').textContent = data.coins;
  $('carName').textContent = c.name;
  if ($('homeCarName')) $('homeCarName').textContent = c.name;
  const st = stats(browse);
  $('carInfo').textContent = `${Math.round(st.top * 3.6)} km/h · handling ${Math.round(st.handling * 100)} · brakes ${st.braking.toFixed(0)} · nitro ${st.nitro.toFixed(1)}s`;
  if (c.credit) $('carInfo').textContent += ` · ${c.credit}`;
  const up = $('upgrades'); up.innerHTML = '';
  const paints = $('paints'); paints.innerHTML = '';
  if (owned) {
    for (const s of ['speed', 'turbo', 'gearbox', 'handling', 'tires', 'braking', 'nitro']) {
      const l = level(browse, s), b = document.createElement('button');
      const name = { speed: 'Engine', turbo: 'Turbo', gearbox: 'Gearbox', handling: 'Steering', tires: 'Tires', braking: 'Brakes', nitro: 'Nitro' }[s];
      b.className = 'up';
      b.innerHTML = `<span>${name}<small>Level ${l}/5</small></span><em>${[0, 1, 2, 3, 4].map(i => `<i class="${i < l ? 'f' : ''}"></i>`).join('')}</em><b>${l < 5 ? COST(l) : 'MAX'}</b>`;
      b.disabled = l >= 5 || data.coins < COST(l);
      b.style.opacity = b.disabled ? 0.5 : 1;
      b.onclick = () => { data.coins -= COST(l); (data.up[browse] ||= {})[s] = l + 1; save(); refreshMenu(); };
      up.append(b);
    }
    PAINTS.forEach((col, i) => {
      const b = document.createElement('button');
      b.className = 'swatch' + ((data.colors[browse] || 0) === i ? ' on' : '');
      b.style.background = col; b.ariaLabel = 'paint ' + col;
      b.onclick = () => { data.colors[browse] = i; player.setColor(i); save(); refreshMenu(); };
      paints.append(b);
    });
    data.car = browse; save();
    $('playBtn').textContent = 'PLAY'; $('playBtn').style.opacity = 1;
  } else {
    $('playBtn').textContent = `BUY ${c.price}`; $('playBtn').style.opacity = data.coins >= c.price ? 1 : 0.5;
  }
  $('modeBtn').textContent = MODES[data.mode];
  $('ctrlBtn').textContent = data.tilt ? 'TILT' : 'BUTTONS';
  $('qualBtn').textContent = 'GFX ' + data.quality;
  $('muteBtn').textContent = data.muted ? 'SOUND OFF' : 'SOUND ON';
  $('weatherBtn').textContent = 'WEATHER: ' + (data.weather < 0 ? 'AUTO' : LOOKS[data.weather].name);
  $('sensBtn').textContent = 'STEERING: ' + { 0.75: 'SOFT', 1: 'NORMAL', 1.3: 'SHARP' }[data.sens];
  $('vibBtn').textContent = 'VIBRATION: ' + (data.vibrate ? 'ON' : 'OFF');
  $('slowBtn').textContent = 'SLOW-MO: ' + (data.slowmo ? 'ON' : 'OFF');
  $('fpsBtn').textContent = 'FPS: ' + (data.fps ? 'ON' : 'OFF');
}
const cycle = d => { do browse = (browse + d + CARS.length) % CARS.length; while (CARS[browse].hidden); refreshMenu(); };
$('prevCar').onclick = () => cycle(-1);
$('nextCar').onclick = () => cycle(1);
$('modeBtn').onclick = () => { const k = Object.keys(MODES); data.mode = k[(k.indexOf(data.mode) + 1) % k.length]; save(); newRun(); refreshMenu(); };
$('ctrlBtn').onclick = () => { data.tilt = !data.tilt; if (data.tilt) window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); save(); refreshMenu(); };
$('qualBtn').onclick = () => { const k = Object.keys(QUALITY); data.quality = k[(k.indexOf(data.quality) + 1) % k.length]; save(); applyQuality(); refreshMenu(); };
$('muteBtn').onclick = () => { data.muted = !data.muted; sound.start(); sound.setMuted(data.muted); save(); refreshMenu(); };
$('weatherBtn').onclick = () => { data.weather = data.weather + 1 >= LOOKS.length ? -1 : data.weather + 1; save(); refreshMenu(); };
$('sensBtn').onclick = () => { const k = [0.75, 1, 1.3]; data.sens = k[(k.indexOf(data.sens) + 1) % 3]; save(); refreshMenu(); };
for (const [id, key] of [['vibBtn', 'vibrate'], ['slowBtn', 'slowmo'], ['fpsBtn', 'fps']]) $(id).onclick = () => { data[key] = !data[key]; if (!data.fps) $('fps').textContent = ''; save(); refreshMenu(); };
$('playBtn').onclick = () => {
  if (data.owned.includes(browse)) return start();
  if (data.coins >= CARS[browse].price) { data.coins -= CARS[browse].price; data.owned.push(browse); save(); refreshMenu(); }
};
$('againBtn').onclick = start;
$('resumeBtn').onclick = () => show('play');
$('pauseBtn').onclick = pause;
$('camBtn').onclick = () => { data.cam = ((data.cam || 0) + 1) % 3; save(); };
$('garageBtn').onclick = () => { browse = data.car; newRun(); refreshMenu(); show('menu'); };


// ---------- first load ----------
setTimeout(loaded, 45000);   // never stay stuck on a slow or broken download
for (const t of [...Object.values(world.roadMaps), world.roadMat.normalMap]) if (t?.isTexture) t.anisotropy = renderer.capabilities.getMaxAnisotropy();
await preloadTraffic((i, n) => step(67 + (i + 1) / n * 20, `CARS ${i + 1}/${n}`));
await step(88, 'YOUR CAR');
if (CARS[data.car]) await preloadCar(CARS[data.car]);
setCar(data.car);
newRun();
refreshMenu();
applyQuality();
show('menu');
await step(92, 'STARTING ENGINE');
// compile the shaders while the loading screen is still up (never blocks forever)
await Promise.race([renderer.compileAsync?.(scene, camera) ?? Promise.resolve(), new Promise(r => setTimeout(r, 7000))]).catch(() => {});
window.game = { scene, sound, pick: i => { browse = i; refreshMenu(); }, data, save, orbit: 0.6, dragging: false, refresh: () => refreshMenu(), home: () => { browse = data.car; refreshMenu(); }, specs: () => stats(browse) };
await import('./ui.js');
loaded();

const camPos = new THREE.Vector3(0, 3, 8), look = new THREE.Vector3();
const arc = $('arc'), nitroFill = document.querySelector('#nitroBar i');
let last = performance.now();
// lower the render resolution when the phone can't keep up, raise it again when it can
let fpsT = 0, fpsN = 0, prevNow = 0, shadowFrame = 0;
function autoResolution(now) {
  const d = (now - prevNow) / 1000; prevNow = now;
  if (state !== 'play' || d > 0.25) return;
  fpsT += d; fpsN++;
  if (fpsT < 1.5) return;
  const fps = fpsN / fpsT, s = effects.scale;
  $('fps').textContent = data.fps ? `${Math.round(fps)} FPS · ${Math.round(s * 100)}%` : '';
  // drop resolution and heavy post effects until the phone holds a steady frame rate
  effects.setScale(clamp(fps < 48 ? s - 0.08 : fps > 57 ? s + 0.04 : s, 0.5, 1), innerWidth, innerHeight);
  fpsT = fpsN = 0;
}
const dayWater = new THREE.Color(0x2f6f8f);
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'pause') { sound.update(0, false, false, false); if (repaint) { repaint = false; effects.render(world.hideInReflection, 0, false); } return; }
  if (S.slow > 0) S.slow -= real;
  const dt = state === 'crash' ? real * 0.28 : S.slow > 0 ? real * 0.45 : real;   // slow motion
  time += dt;
  let input = { gas: false, nitro: false };

  if (state === 'play') input = drive(dt);
  if (state === 'crash') updateCrash(dt, real);
  if (state !== 'over') traffic.update(state === 'menu' ? 0 : dt, S.s, S);
  if (state === 'play') rules(dt);
  if (state === 'play') { slipstream(dt); const hit = collisions(); if (hit) startCrash(hit); }
  // hide traffic near the showroom car
  for (const v of traffic.list) if (state === 'menu' && v.s <= 60) v.car.group.visible = false;

  const g = player.group, kmh = state === 'crash' ? crash.speed * 3.6 : S.v * 3.6;
  if (state === 'play' || state === 'menu') {
    g.position.set(state === 'menu' ? 0 : S.x, 0, 0);
    g.rotation.set(input.gas ? 0.008 : input.brake ? -0.018 : 0, roadYaw(S.s, S.s) - S.steer * 0.075, S.steer * 0.018 * Math.min(1, S.v / 30));
    player.animate(dt, state === 'play' ? S.v : 0, S.steer);
    player.nitro(!!input.nitro);
    player.brake(!!input.brake);
  }
  world.update(S.s, time);
  const racing = state !== 'menu';
  weather.fixed = data.weather;
  const change = weather.update(real, racing ? S.s : 0, state === 'play' ? S.v : 0);
  if (change && state === 'play') popup(change);
  if (honking && (signalWait -= real) <= 0) { traffic.signal(S.s, S.x, S.v); signalWait = 1; }   // keep asking while held
  beam.visible = racing && (honking || weather.lamps > 0.05);
  beam.material.opacity = honking ? 0.75 : weather.lamps * 0.42;
  beam.scale.y = honking ? 1.35 : 1;
  beam.position.set(S.x, 0.05, -player.length / 2 - 12 * beam.scale.y);
  if (state === 'menu') sun.intensity = 0;   // no white glare in the showroom
  autoResolution(now);
  if (scenery.update(state === 'menu' ? 0 : S.s, weather.lamps, state === 'menu')) weather.rain.visible = weather.snow.visible = false;
  effects.uniforms.dry.value = 1 - weather.wet;
  const day = sky.material.uniforms.day.value;
  scene.environment = envs[weather.idx] || envs[0];
  world.waterMat.envMapIntensity = 0.85;
  world.waterMat.color.setHex(0x14242c).lerp(dayWater, day);
  updateSparks(dt);

  if (state === 'menu') {
    if (!window.game.dragging) window.game.orbit += real * 0.18;
    const a = window.game.orbit;
    const shift = { home: 0.16, garage: 0.16, missions: 0.16, daily: 0.16, achieve: 0.16, shop: 0.16, stats: 0.16, settings: 0.15 }[$('menu').dataset.s] || 0.16;
    camera.userData.shift = (camera.userData.shift || 0) + (shift - (camera.userData.shift || 0)) * Math.min(1, real * 4);
    camera.setViewOffset(innerWidth, innerHeight, camera.userData.shift * innerWidth, 0, innerWidth, innerHeight);
    camPos.set(Math.sin(a) * 5.6, 1.75, Math.cos(a) * 5.6);
    camera.position.copy(camPos);
    look.set(0, 0.52, 0);
    camera.fov = 46;
  } else if (state === 'crash' || state === 'over') {
    const orbit = Math.min(crash.t || 0, 5) * 0.18;
    camPos.lerp(look.set(S.x - crash.side * 7 * Math.cos(orbit), 2.8, 7 + 2 * Math.sin(orbit)), Math.min(1, real * 1.8));
    camera.position.copy(camPos);
    const j = state === 'crash' ? Math.max(0, 1 - crash.t * 1.5) * 0.35 : 0;
    camera.position.x += (Math.random() - .5) * j; camera.position.y += (Math.random() - .5) * j;
    look.set(S.x, 0.8, -1);
  } else {
    const k = Math.min(1, real * 7);
    camPos.x += (S.x * 0.92 - camPos.x) * k;
    camPos.y = 2.55; camPos.z = 7.2 + (input.nitro ? 0.7 : 0);
    S.shake = Math.max(0, S.shake - real * 2);
    const sh = Math.max(0, kmh - 120) / 200 * 0.028 + (input.nitro ? 0.025 : 0) + S.shake * 0.12;
    const view = data.cam || 0, h = player.cfg.size[2];
    if (view === 1) { camPos.x = S.x; camPos.y = h * 0.9 + 0.15; camPos.z = -0.4; }       // driver view
    else if (view === 2) { camPos.y = 5.2; camPos.z = 10; }                               // high view
    camera.position.set(camPos.x + (Math.random() - .5) * sh, camPos.y + (Math.random() - .5) * sh, camPos.z);
    if (S.intro > 0) {   // cinematic swoop into the chase camera
      S.intro = Math.max(0, S.intro - real / 1.6);
      const e = S.intro * S.intro, p = camera.position;
      p.set(p.x + 6 * e, p.y - 1.4 * e, p.z - 8 * e);
    }
    look.set(camPos.x + roadX(S.s + 30, S.s) * 0.35, view === 1 ? camPos.y - 0.35 : 0.9, -12);
    const fov = 62 + clamp(kmh / 300, 0, 1.2) * 18 + (input.nitro ? 7 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, real * 4);
  }
  player.group.visible = !(state === 'play' && data.cam === 1);
  if (state !== 'menu' && camera.view?.enabled) camera.clearViewOffset();
  camera.lookAt(look);
  camera.updateProjectionMatrix();

  const cl = document.body.classList;
  cl.toggle('fast', state === 'play' && kmh > 180);
  cl.toggle('boost', state === 'play' && !!input.nitro);
  cl.toggle('crashed', state === 'crash');
  sound.update(kmh, input.gas, input.nitro, state === 'play' || state === 'crash');
  if (state === 'play') {
    $('score').textContent = Math.floor(S.score);
    $('dist').textContent = (S.s / 1000).toFixed(1);
    $('speed').textContent = Math.round(kmh);
    $('gearNum').textContent = sound.gear(kmh);
    arc.style.strokeDashoffset = 236 * (1 - Math.min(1, kmh / 360));
    nitroFill.style.width = (S.nitro / S.st.nitro * 100) + '%';
  }
  if (popupTimer > 0 && (popupTimer -= real) <= 0) $('popup').textContent = '';

  // shadows are refreshed every other frame (and not in the menu)
  renderer.shadowMap.needsUpdate = state !== 'menu' && QUALITY[data.quality].shadow > 0 && (shadowFrame++ & 1) === 0;
  lights.update([player, ...traffic.list.map(v => v.car)], racing ? weather.lamps : 0);
  effects.render(world.hideInReflection, state === 'play' ? kmh : 0, input.nitro, weather.wet);
}
requestAnimationFrame(frame);
