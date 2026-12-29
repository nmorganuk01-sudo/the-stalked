// Proximity voice: a direct WebRTC link between players, played through a 3D panner.
export class Voice {
  constructor(sound, send) { this.sound = sound; this.send = send; this.peers = new Map(); this.stream = null; this.level = 0; this.muted = false; this.ice = []; this.asked = null; }
  mic() { return this.asked ||= (async () => { try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } }); const c = this.sound.ctx, a = this.an = c.createAnalyser(); a.fftSize = 1024; c.createMediaStreamSource(this.stream).connect(a); this.buf = new Float32Array(1024); this.applyMute(); } catch { this.stream = null; } })(); }
  applyMute() { this.stream?.getAudioTracks().forEach(t => t.enabled = !this.muted); }
  setMuted(m) { this.muted = m; this.applyMute(); }
  loudness(dt) { let l = 0; if (this.an && !this.muted) { this.an.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; l = Math.min(1, Math.max(0, Math.sqrt(s / 1024) - .008) * 6); } this.level = Math.max(l, this.level - dt * 2.5); return this.level; }
  async sync(ids, me) { await this.mic(); for (const id of this.peers.keys()) if (!ids.includes(id)) this.drop(id); for (const id of ids) if (id !== me && !this.peers.has(id) && me < id) this.open(id, true); }
  open(id, offer) {
    const pc = new RTCPeerConnection({ iceServers: this.ice }), p = { pc, q: [] }; this.peers.set(id, p);
    if (this.stream) this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream)); else if (offer) pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.onicecandidate = e => e.candidate && this.send({ t: 'rtc', to: id, d: { c: e.candidate } });
    pc.ontrack = e => { const c = this.sound.ctx, el = p.el = new Audio(); el.srcObject = e.streams[0] || new MediaStream([e.track]); el.muted = true; el.play().catch(() => {}); /* Chrome needs an element attached before WebAudio gets samples */ p.src = c.createMediaStreamSource(el.srcObject); p.lp = c.createBiquadFilter(); p.lp.type = 'lowpass'; p.pan = this.sound.panner(null, 1.4, 40, 1.7); p.g = c.createGain(); p.g.gain.value = 0; p.src.connect(p.lp).connect(p.pan).connect(p.g).connect(this.sound.out); p.g.connect(this.sound.echo); };
    if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.send({ t: 'rtc', to: id, d: { s: pc.localDescription } })).catch(() => {});
    return p;
  }
  async signal(id, d) {
    await this.mic(); let p = this.peers.get(id); if (d.s?.type === 'offer') { if (p) this.drop(id); p = this.open(id, false); } if (!p) return;
    try { if (d.s) { await p.pc.setRemoteDescription(d.s); p.ready = true; for (const c of p.q) await p.pc.addIceCandidate(c); p.q = []; if (d.s.type === 'offer') { await p.pc.setLocalDescription(await p.pc.createAnswer()); this.send({ t: 'rtc', to: id, d: { s: p.pc.localDescription } }); } } else if (d.c) p.ready ? await p.pc.addIceCandidate(d.c) : p.q.push(d.c); } catch (e) { console.warn('voice', e.message); }
  }
  // pos null = lobby (everyone audible); audible=false silences someone, e.g. a caught player
  place(id, pos, ear, audible) { const p = this.peers.get(id); if (!p?.pan) return; const t = this.sound.ctx.currentTime, at = pos || ear, d = pos ? Math.hypot(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z) : 0; p.pan.positionX.setTargetAtTime(at.x, t, .05); p.pan.positionY.setTargetAtTime(at.y, t, .05); p.pan.positionZ.setTargetAtTime(at.z, t, .05); p.lp.frequency.setTargetAtTime(Math.max(700, 9000 - d * 330), t, .1); p.g.gain.setTargetAtTime(audible && d < 32 ? this.sound.voiceVol * 1.4 : 0, t, .05); }
  drop(id) { const p = this.peers.get(id); if (!p) return; p.pc.close(); p.g?.disconnect(); if (p.el) p.el.srcObject = null; this.peers.delete(id); }
  close() { for (const id of [...this.peers.keys()]) this.drop(id); }
}
