// All sounds are synthesised with WebAudio, so there are no audio files.
// engine character per car: idle pitch, rev range, second voice, brightness
const ENGINES = {
  bmw_m5_cs: [40, 115, 'square', 1], mercedes_cls63: [34, 95, 'square', 0.85], mercedes_g63: [30, 80, 'square', 0.7],
  porsche_911_gt3rs: [56, 180, 'sawtooth', 1.5], toyota_gt86: [48, 130, 'triangle', 1.1], peugeot_206: [52, 110, 'triangle', 0.9],
  mclaren_p1: [60, 170, 'sawtooth', 1.35],
};
const GEARS = [0, 60, 105, 150, 195, 240, 290, 420];

export class Sound {
  constructor() { this.muted = false; this.engine = ENGINES.bmw_m5_cs; }
  setCar(file) {
    this.engine = ENGINES[file.split('/').pop().replace('.glb', '')] || ENGINES.bmw_m5_cs;
    if (this.osc) this.osc[1][0].type = this.engine[2];
  }
  gear(kmh) { let g = 1; while (g < GEARS.length - 1 && kmh > GEARS[g]) g++; return g; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const filter = (type, f, out) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.connect(out); return n; };
    const gain = out => { const g = c.createGain(); g.gain.value = 0; g.connect(out); return g; };
    this.engGain = gain(this.master);
    this.engFilter = filter('lowpass', 600, this.engGain);
    this.osc = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 2.01]].map(([type, mult]) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = 50 * mult;
      o.connect(this.engFilter); o.start(); return [o, mult];
    });
    this.osc[1][0].type = this.engine[2];
    const loop = node => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(node); s.start(); };
    this.windGain = gain(this.master); loop(filter('bandpass', 500, this.windGain));
    this.nitroGain = gain(this.master); loop(filter('highpass', 2200, this.nitroGain));
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  update(kmh, gas, nitro, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.06);
    const g = this.gear(kmh), [idle, range, , bright] = this.engine;
    const rpm = Math.min(1, Math.max(0, (kmh - GEARS[g - 1] * 0.6) / (GEARS[g] - GEARS[g - 1] * 0.6)));
    for (const [o, mult] of this.osc) set(o.frequency, (idle + rpm * range + g * 6) * mult);
    set(this.engFilter.frequency, (350 + rpm * 900 + (gas ? 700 : 0)) * bright);
    set(this.engGain.gain, active ? 0.09 + (gas ? 0.07 : 0) : 0);
    set(this.windGain.gain, active ? Math.min(0.45, (kmh / 320) ** 2 * 0.6) : 0);
    set(this.nitroGain.gain, active && nitro ? 0.22 : 0);
  }
  burst(freq, dur, vol, type = 'lowpass') {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = type;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq / 8, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(t + dur);
  }
  // sounds for as long as the button is held
  horn(on) {
    if (!this.ctx || on === !!this.hornNodes) return;
    const c = this.ctx, t = c.currentTime;
    if (!on) {
      const [g, oscs] = this.hornNodes; this.hornNodes = null;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03);
      oscs.forEach(o => o.stop(t + 0.2));
      return;
    }
    const g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 2200; f.connect(g); g.connect(this.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.28, t + 0.02);
    this.hornNodes = [g, [415, 523].map(hz => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(t); return o; })];
  }
  click() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(440, t + 0.06);
    g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.09);
  }
  whoosh() { this.burst(2400, 0.35, 0.35, 'bandpass'); }
  crash() { this.burst(5000, 1.6, 1.1); this.burst(300, 0.9, 1.4); setTimeout(() => this.burst(3500, 0.5, 0.5, 'highpass'), 180); }
}
