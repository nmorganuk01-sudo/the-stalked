// Every sound is synthesised, so there are no audio files to download.
export class Sound {
  constructor() { this.ctx = null; this.master = 1; this.voiceVol = 1; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = this.master;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; this.out.connect(lim).connect(c.destination);
    const b = this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a dark outdoor echo
    const ir = c.createBuffer(2, c.sampleRate * 2.2, c.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); for (let i = 0; i < e.length; i++) e[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 2.8) * .5; }
    this.echo = c.createConvolver(); this.echo.buffer = ir; const eg = c.createGain(); eg.gain.value = .28; const el = c.createBiquadFilter(); el.frequency.value = 1500; this.echo.connect(el).connect(eg).connect(this.out);
    this.wind(); this.nextAmb = 3;
  }
  set(master, voice) { this.master = master; this.voiceVol = voice; if (this.ctx) this.out.gain.setTargetAtTime(master, this.ctx.currentTime, .05); }
  wind() { const c = this.ctx; this.air = c.createGain(); this.air.connect(this.out); for (const [f, g, r, pan] of [[240, .16, .07, -.6], [420, .07, .11, .6], [110, .2, .04, 0]]) { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = .5 + Math.random() * .3; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = .8; const v = c.createGain(); v.gain.value = g; const l = c.createOscillator(); l.frequency.value = r; const lg = c.createGain(); lg.gain.value = g * .6; l.connect(lg).connect(v.gain); l.start(); const p = c.createStereoPanner(); p.pan.value = pan; s.connect(b).connect(v).connect(p).connect(this.air); s.start(); } }
  // the forest goes quiet when something is close
  hush(k) { if (this.ctx) this.air.gain.setTargetAtTime(1 - k, this.ctx.currentTime, .9); }
  crack(s, at = 0, g = .8) { this.burst(s, { f: 1900 + Math.random() * 1600, q: 3, g, a: .001, d: .03, at }); this.burst(s, { f: 420, type: 'lowpass', g: g * .7, a: .001, d: .06, at }); }
  wet(s, at = 0, g = .6) { for (let i = 0; i < 4; i++) this.burst(s, { f: 260 + Math.random() * 500, f2: 900 + Math.random() * 900, q: 4, g: g * (.5 + Math.random() * .5), a: .015, d: .09, at: at + i * .05 }); }
  rip(pos) { if (!this.ctx) return; const s = this.sink(pos, 2.5); for (let i = 0; i < 12; i++) this.burst(s, { f: 900 + Math.random() * 2600, q: 1.5, g: .5, a: .002, d: .035, at: i * .028 }); this.burst(s, { f: 700, f2: 2400, q: 1, g: .7, a: .22, d: .12 }); this.crack(s, .3, 1.3); this.wet(s, .32, .9); this.wet(s, .7, .5); }
  scream(pos, seed = 0) { if (!this.ctx) return; const s = this.sink(pos, 5), b = 390 + (seed % 3) * 95; for (const m of [1, 2.02, 3.01]) { this.tone(s, { f: b * m, f2: b * m * 1.75, type: 'sawtooth', g: .15 / m, a: .16, d: .35, wob: 22 * m, wobF: 33 }); this.tone(s, { f: b * m * 1.75, f2: b * m * .7, type: 'sawtooth', g: .17 / m, a: .05, d: 1.25, wob: 48 * m, wobF: 27, at: .3 }); } this.burst(s, { f: 1700, f2: 1100, q: 1.4, g: .4, a: .12, d: 1.3 }); }
  shift(pos, to, dur) { if (!this.ctx) return; const s = this.sink(pos, 3.5); for (let t = .1; t < dur; t += .07 + Math.random() * .17) { this.crack(s, t, .5 + Math.random() * .6); if (Math.random() < .55) this.wet(s, t + .03, .6); } this.burst(s, { f: 300, f2: 1800, q: 1, g: .8, a: dur * .45, d: .4 }); this.tone(s, { f: to === 'monster' ? 240 : 80, f2: to === 'monster' ? 55 : 210, type: 'sawtooth', g: .3, a: .4, d: dur - .4, wob: 70, wobF: 37 }); this.tone(s, { f: 46, f2: 30, g: .7, a: .1, d: .9, at: dur * .5 }); }
  whisper(s) { for (let i = 0; i < 6 + Math.random() * 5; i++) this.burst(s, { f: 1700 + Math.random() * 2600, f2: 1500 + Math.random() * 2000, q: 5, g: .28, a: .03, d: .06 + Math.random() * .1, at: i * (.11 + Math.random() * .06) }); }
  listener(pos, f, u) { if (!this.ctx) return; const l = this.ctx.listener; if (l.positionX) { l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z; } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); } }
  panner(pos, ref = 2, max = 60, roll = 1.3) { const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = max; p.rolloffFactor = roll; if (pos) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } return p; }
  sink(pos, ref, echo = true) { const p = pos ? this.panner(pos, ref) : this.ctx.createGain(); p.connect(this.out); if (echo) p.connect(this.echo); return p; }
  burst(to, { f = 800, q = 1, type = 'bandpass', g = .5, a = .004, d = .1, at = 0, f2 }) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise; const b = c.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d); b.Q.value = q; const v = c.createGain(); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(.0008, t + a + d); s.connect(b).connect(v).connect(to); s.start(t, Math.random() * 2); s.stop(t + a + d + .05); }
  tone(to, { f = 80, f2, type = 'sine', g = .4, a = .01, d = .4, at = 0, wob = 0, wobF = 20 }) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); if (wob) { const l = c.createOscillator(), lg = c.createGain(); l.type = 'sawtooth'; l.frequency.value = wobF; lg.gain.value = wob; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + a + d); } const v = c.createGain(); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(.0008, t + a + d); o.connect(v).connect(to); o.start(t); o.stop(t + a + d + .05); }
  step(pos, kind, speed) {
    if (!this.ctx || kind === 'reaper') return; const v = Math.min(1, .25 + speed / 6), s = this.sink(pos, kind === 'human' ? 1.3 : 2.6);
    if (kind === 'stalker') { this.tone(s, { f: 62, f2: 30, g: .85 * v, d: .22 }); this.burst(s, { f: 260, type: 'lowpass', g: .6 * v, d: .16 }); }
    if (kind === 'wendigo') { this.tone(s, { f: 74, f2: 38, g: .55 * v, d: .14 }); for (let i = 0; i < 3; i++) this.burst(s, { f: 1500 + Math.random() * 900, q: 5, g: .3 * v, d: .03, at: .02 + i * .035 }); }
    for (let i = 0; i < 3; i++) this.burst(s, { f: 1100 + Math.random() * 2300, q: .9, g: (kind === 'human' ? .22 : .3) * v * (.5 + Math.random()), d: .05 + Math.random() * .05, at: i * .03 * Math.random() });
  }
  rustle(pos, g = .25) { if (this.ctx) for (let i = 0; i < 5; i++) this.burst(this.sink(pos, 1.5), { f: 2500 + Math.random() * 2500, q: .7, g: g * Math.random(), d: .12, at: i * .05 }); }
  land(pos) { if (!this.ctx) return; const s = this.sink(pos, 2.5); this.tone(s, { f: 90, f2: 40, g: .6, d: .18 }); this.burst(s, { f: 900, g: .5, d: .15 }); }
  grab(pos) { if (this.ctx) this.burst(this.sink(pos, 1), { f: 700, q: 1.5, g: .35, d: .08 }); }
  breath(pos, kind) { if (!this.ctx) return; const s = this.sink(pos, 1.6); if (kind === 'wendigo') for (let i = 0; i < 11; i++) this.burst(s, { f: 800 + i * 50, q: 9, g: .35, d: .02, at: i * (.05 + Math.random() * .03) }); const f = kind === 'reaper' ? 620 : kind === 'wendigo' ? 260 : 330; this.burst(s, { f, f2: f * 1.7, q: 2.2, g: .5, a: .55, d: .35 }); this.burst(s, { f: f * 1.5, f2: f * .7, q: 2.5, g: .75, a: .35, d: .9, at: 1.05 }); if (kind === 'stalker') this.tone(s, { f: 48, f2: 36, type: 'sawtooth', g: .12, a: .4, d: .9, wob: 9, wobF: 24, at: 1.05 }); }
  call(pos, kind) {
    if (!this.ctx) return; const s = this.sink(pos, 6);
    if (kind === 'reaper') { for (const m of [1, 1.06, 1.5]) this.tone(s, { f: 190 * m, f2: 120 * m, g: .12, a: 1.1, d: 2.2, wob: 5, wobF: 5 }); this.burst(s, { f: 1500, f2: 600, q: 6, g: .25, a: 1, d: 2 }); }
    else if (kind === 'wendigo') { this.tone(s, { f: 520, f2: 1150, type: 'sawtooth', g: .16, a: .5, d: .9, wob: 60, wobF: 29 }); this.tone(s, { f: 1150, f2: 240, type: 'sawtooth', g: .16, a: .2, d: 1.6, wob: 90, wobF: 23, at: 1.1 }); this.burst(s, { f: 900, f2: 2600, q: 3, g: .4, a: .6, d: 1.8 }); }
    else { this.tone(s, { f: 95, f2: 52, type: 'sawtooth', g: .3, a: .3, d: 1.5, wob: 26, wobF: 31 }); this.burst(s, { f: 500, f2: 200, q: 1.5, g: .4, a: .2, d: 1.4 }); }
  }
  attack(pos, kind) { if (!this.ctx) return; const s = this.sink(pos, 3); this.burst(s, { f: 500, f2: 2600, q: 1.2, g: .5, a: .08, d: .16 }); this.tone(s, { f: kind === 'stalker' ? 130 : 210, f2: 60, type: 'sawtooth', g: .25, d: .4, wob: 40, wobF: 43 }); }
  caught(mine) { if (!this.ctx) return; const s = this.sink(null); if (!mine) { this.tone(s, { f: 70, f2: 38, g: .5, a: .02, d: 1.8 }); this.burst(s, { f: 700, f2: 300, q: 3, g: .12, a: .3, d: 1.6 }); return; } for (const m of [1, 1.07, 1.414, 1.51, 2.03]) this.tone(s, { f: 380 * m, f2: 520 * m, type: 'sawtooth', g: .11, d: 1.3, wob: 30, wobF: 37 }); this.tone(s, { f: 75, f2: 26, g: .9, d: 1.8 }); this.burst(s, { f: 2500, f2: 300, g: .6, d: .9 }); }
  heart(k) { if (!this.ctx) return; const s = this.sink(null, 1, false); this.tone(s, { f: 58, f2: 40, g: .55 * k, d: .13 }); this.tone(s, { f: 52, f2: 36, g: .4 * k, d: .14, at: .2 }); }
  release() { if (!this.ctx) return; const s = this.sink(null); this.tone(s, { f: 41, f2: 34, type: 'sawtooth', g: .35, a: 1.2, d: 3.5, wob: 6, wobF: 11 }); this.tone(s, { f: 233, f2: 220, g: .1, a: 1.5, d: 3 }); this.tone(s, { f: 247, f2: 220, g: .1, a: 1.5, d: 3 }); }
  end(win) { if (!this.ctx) return; const s = this.sink(null); (win ? [110, 165, 220, 277] : [98, 104, 147, 155]).forEach((f, i) => this.tone(s, { f, type: 'triangle', g: .18, a: .6 + i * .25, d: 4 })); }
  click() { if (this.ctx) this.burst(this.sink(null, 1, false), { f: 500, q: 3, g: .25, d: .04 }); }
  // owls, snapping twigs, creaks and things that might be footsteps
  ambience(dt, pos, hunt, alone) {
    if (!this.ctx) return; this.nextAmb -= dt; if (this.nextAmb > 0) return; this.nextAmb = hunt ? 3 + Math.random() * 8 : 5 + Math.random() * 13;
    if (hunt && alone && Math.random() < .3) { const a = Math.random() * 6.283, d = 1.2 + Math.random() * 2.5, s = this.sink({ x: pos.x + Math.cos(a) * d, y: pos.y, z: pos.z + Math.sin(a) * d }, 1.6), k = Math.random(); if (k < .5) this.whisper(s); else if (k < .75) for (let i = 0; i < 4; i++) this.burst(s, { f: 1500, g: .35, d: .06, at: i * .32 }); else this.burst(s, { f: 420, f2: 700, q: 2, g: .4, a: .5, d: .5 }); return; }
    if (hunt && Math.random() < .12) { const a = Math.random() * 6.283; this.scream({ x: pos.x + Math.cos(a) * 38, y: pos.y + 2, z: pos.z + Math.sin(a) * 38 }, Math.random() * 3 | 0); return; }
    const a = Math.random() * 6.283, d = 9 + Math.random() * 25, s = this.sink({ x: pos.x + Math.cos(a) * d, y: pos.y + Math.random() * 5, z: pos.z + Math.sin(a) * d }, 5), k = Math.random();
    if (k < .22) for (const at of [0, .42, .6]) this.tone(s, { f: 390, f2: 350, g: .16, a: .06, d: at ? .2 : .32, at });
    else if (k < .5) for (let i = 0; i < 2 + Math.random() * 2; i++) this.burst(s, { f: 1500 + Math.random() * 1500, q: 2, g: .8, a: .001, d: .035, at: i * .11 * Math.random() });
    else if (k < .7) this.tone(s, { f: 210, f2: 150, type: 'sawtooth', g: .07, a: .3, d: .8, wob: 50, wobF: 17 });
    else if (k < .9) for (let i = 0; i < 4; i++) this.burst(s, { f: 1300, g: .45, d: .08, at: i * .55 }); else this.tone(s, { f: 640, f2: 280, g: .1, a: .4, d: 1.3, wob: 14, wobF: 7 });
  }
}
