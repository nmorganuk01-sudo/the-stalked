// Canvas-drawn panels that work the same with a mouse and with a VR controller ray.
import * as THREE from 'three';
export class Panel {
  constructor(w, h, metres) { this.w = w; this.h = h; this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.g = this.c.getContext('2d'); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, metres * h / w), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false, toneMapped: false, depthTest: false })); this.mesh.renderOrder = 60; this.items = []; this.hot = -1; this.view = null; }
  draw(view = this.view) { this.view = view; if (!view) return; this.items = []; this.g.clearRect(0, 0, this.w, this.h); view(this); this.tex.needsUpdate = true; }
  bg(a = .82) { const g = this.g; g.fillStyle = `rgba(5,9,11,${a})`; g.beginPath(); g.roundRect(0, 0, this.w, this.h, 18); g.fill(); g.strokeStyle = 'rgba(140,170,180,.22)'; g.lineWidth = 2; g.stroke(); }
  text(s, x, y, size = 30, color = '#cfd6d8', align = 'left', maxW) { const g = this.g; g.font = `${size}px Georgia, serif`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y, maxW); }
  btn(x, y, w, h, label, fn, o = {}) { const g = this.g, i = this.items.length, hot = this.hot === i && !o.off; this.items.push({ x, y, w, h, fn: o.off ? null : fn }); g.fillStyle = hot ? 'rgba(70,104,116,.95)' : o.on ? 'rgba(46,72,80,.95)' : 'rgba(20,30,34,.92)'; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill(); g.strokeStyle = o.on ? '#9fc4d0' : 'rgba(140,170,180,.35)'; g.lineWidth = 2; g.stroke(); this.text(label, x + w / 2, y + h / 2 + 1, o.size || 30, o.off ? '#5e6a6e' : '#eef3f3', 'center', w - 16); }
  step(x, y, label, val, dec, inc) { this.text(label, x, y + 27, 27); this.btn(x + 400, y, 54, 54, '−', dec); this.text(val, x + 520, y + 28, 27, '#eef3f3', 'center'); this.btn(x + 586, y, 54, 54, '+', inc); }
  point(uv) { const x = uv ? uv.x * this.w : -1, y = uv ? (1 - uv.y) * this.h : -1, i = this.items.findIndex(b => b.fn && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); if (i !== this.hot) { this.hot = i; this.draw(); } return i >= 0; }
  click() { const b = this.items[this.hot]; if (b?.fn) { b.fn(); this.hot = -1; this.draw(); return true; } }
}
