import { CARS } from './config.js';
import { showroom } from './showroom.js';
const $ = id => document.getElementById(id), G = window.game, d = G.data, menu = $('menu');
const icon = p => `<svg viewBox="0 0 24 24"><path d="${p}"/></svg>`;
d.stats ||= { runs: 0, km: 0, near: 0 }; d.claimed ||= [];

const bar = document.createElement('div'); bar.id = 'bar2';
const level = document.createElement('div'); level.id = 'level';
bar.append(menu.querySelector('h1'), level, menu.querySelector('.coins'));
const nav = document.createElement('div'); nav.id = 'nav';
const page = document.createElement('div'); page.id = 'page';
menu.append(bar, nav, page);
for (const [s, label, p] of [
  ['home', 'Home', 'M3 11l9-8 9 8M5 10v10h14V10'], ['garage', 'Upgrade', 'M3 16v-4l2-6h14l2 6v4zM6 16v3M18 16v3'],
  ['missions', 'Missions', 'M5 21V4h13l-3 4 3 4H5'], ['daily', 'Daily', 'M4 9h16v12H4zM4 9V6h16v3M12 6v15'],
  ['achieve', 'Awards', 'M7 4h10v5a5 5 0 01-10 0zM12 14v5M8 20h8'], ['shop', 'Shop', 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2'],
  ['stats', 'Stats', 'M5 21V11M12 21V4M19 21v-7'], ['settings', 'Settings', 'M4 7h16M4 12h16M4 17h16M9 5v4M15 10v4M8 15v4']]) {
  const b = document.createElement('button'); b.innerHTML = icon(p) + label; b.dataset.s = s; b.onclick = () => go(s); nav.append(b);
}

const MISSIONS = [['Finish 3 races', 'runs', 3, 500], ['Drive 10 km in total', 'km', 10, 1000], ['Make 25 near misses', 'near', 25, 1500],
  ['Finish 25 races', 'runs', 25, 3000], ['Drive 100 km in total', 'km', 100, 6000], ['Make 250 near misses', 'near', 250, 8000]];
const AWARDS = [['First race', 'runs', 1], ['Road veteran: 50 km', 'km', 50], ['Daredevil: 100 near misses', 'near', 100], ['Marathon: 500 km', 'km', 500]];
const profile = document.createElement('button'); profile.id = 'profile';
const gear = document.createElement('button'); gear.id = 'gear'; gear.ariaLabel = 'Settings'; gear.innerHTML = icon('M4 7h16M4 12h16M4 17h16'); gear.onclick = () => go('settings');
bar.insertBefore(profile, level); bar.append(gear);
const NAMES = ['Racer', 'Ace', 'Ghost', 'Falcon', 'Viper', 'Shah'];
profile.onclick = () => { d.name = NAMES[(NAMES.indexOf(d.name || 'Racer') + 1) % NAMES.length]; G.save(); render(); };
const room = showroom(G.scene);
const today = () => new Date().toDateString();
const reward = n => { d.coins += n; G.save(); G.refresh(); render(); };
function item(text, label, enabled, fn) {
  const row = document.createElement('div'); row.className = 'item'; row.innerHTML = `<span>${text}</span>`;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.disabled = !enabled; b.onclick = fn; row.append(b); }
  page.append(row);
}
function render() {
  const s = menu.dataset.s; page.innerHTML = '';
  level.textContent = `Level ${1 + Math.floor(d.stats.km / 5)}`;
  profile.textContent = '👤 ' + (d.name || 'Racer');
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  room(!menu.classList.contains('hidden'));
  if (s === 'achieve') for (const [t, k, goal] of AWARDS) item(`${d.stats[k] >= goal ? '🏆' : '🔒'} ${t}<br><small>${Math.min(goal, Math.floor(d.stats[k]))}/${goal}</small>`);
  if (s === 'shop') CARS.forEach((c, i) => { if (!c.hidden && !d.owned.includes(i)) item(`${c.name}<br><small>🪙 ${c.price}</small>`, 'View', true, () => { go('garage'); G.pick(i); }); });
  if (s === 'missions') MISSIONS.forEach(([t, k, goal, coins], i) => {
    const done = d.claimed.includes(i);
    item(`${t}<br><small>${Math.min(goal, Math.floor(d.stats[k]))}/${goal}</small>`, done ? 'Claimed' : `Claim ${coins}`, !done && d.stats[k] >= goal, () => { d.claimed.push(i); reward(coins); });
  });
  if (s === 'daily') { const got = d.daily === today(); item('Daily reward', got ? 'Come back tomorrow' : 'Claim 750', !got, () => { d.daily = today(); reward(750); }); }
  if (s === 'stats') for (const [t, v] of [['Races', d.stats.runs], ['Distance', d.stats.km.toFixed(1) + ' km'], ['Near misses', d.stats.near], ['Best score', d.best], ['Cars owned', `${d.owned.filter(i => !CARS[i].hidden).length}/${CARS.filter(c => !c.hidden).length}`]]) item(`${t}: <b>${v}</b>`);
}
function go(s) { if (s !== 'garage') G.home(); menu.dataset.s = s; render(); }

// Spec bars above the upgrade buttons
const specs = document.createElement('div'); specs.className = 'stat';
$('carInfo').after(specs);
new MutationObserver(() => {
  const s = G.specs();
  specs.innerHTML = [['Speed', s.top * 3.6 / 400], ['Acceleration', s.accel / 13], ['Handling', s.handling / 1.3], ['Braking', s.braking / 26]]
    .map(([n, v]) => `${n}<i style="--v:${Math.min(100, v * 100)}%"></i>`).join('');
}).observe($('carInfo'), { childList: true });

// Drag to rotate the showroom car
let px = null;
addEventListener('pointerdown', e => { if (!menu.classList.contains('hidden') && !e.target.closest('button,#side,#page')) px = e.clientX; });
addEventListener('pointermove', e => { if (px !== null) { G.orbit += (px - e.clientX) * 0.01; px = e.clientX; G.dragging = true; } });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { px = null; G.dragging = false; });
$('garageBtn').addEventListener('click', () => go('garage'));
new MutationObserver(render).observe(menu, { attributes: true, attributeFilter: ['class'] });
go('home'); G.refresh();

// Loading screen
const load = $('load'), fill = load.querySelector('.fill'), pct = load.querySelector('small');
let p = 0;
const t = setInterval(() => {
  p = Math.min(100, p + 4); fill.style.width = p + '%'; pct.textContent = p + '%';
  if (p === 100) { clearInterval(t); load.style.opacity = 0; setTimeout(() => load.remove(), 700); }
}, 70);
