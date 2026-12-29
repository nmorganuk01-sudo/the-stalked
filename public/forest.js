// Turns the shared forest layout into meshes. All textures are generated in code.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, RADIUS } from '/shared/world.js';

THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length( mvPosition.xyz );\n#endif';
export const uTime = { value: 0 }, uWind = { value: 1 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- textures ---------- */
function tileNoise(n, seed) { const r = rng(seed), g = Float32Array.from({ length: n * n }, r); return (u, v) => { u = (u % 1 + 1) % 1 * n; v = (v % 1 + 1) % 1 * n; const i = u | 0, j = v | 0, a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (x, y) => g[(y % n) * n + x % n]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; }; }
function surface(size, heightFn, ramp, strength, rep) {
  const h = new Float32Array(size * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = heightFn(x / size, y / size);
  const mk = fn => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = fn(x, y), k = (y * size + x) * 4; im.data[k] = p[0]; im.data[k + 1] = p[1]; im.data[k + 2] = p[2]; im.data[k + 3] = 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return t; };
  const at = (x, y) => h[((y + size) % size) * size + (x + size) % size];
  const map = mk((x, y) => { const v = Math.max(0, Math.min(.999, at(x, y))) * (ramp.length - 1), i = v | 0, f = v - i; return ramp[i].map((c, k) => c + (ramp[i + 1][k] - c) * f); }); map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = mk((x, y) => { const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1); return [(dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; });
  return { map, normalMap };
}
const n4 = tileNoise(4, 1), n9 = tileNoise(9, 2), n24 = tileNoise(24, 3), n60 = tileNoise(60, 4);
const fbm = (u, v) => n4(u, v) * .4 + n9(u, v) * .3 + n24(u, v) * .2 + n60(u, v) * .1;
export const TEX = {
  // deep, broken fissures between flaking plates, with lichen on the high spots
  bark: surface(512, (u, v) => { const wu = u + (n9(u, v * .7) - .5) * .09 + (n24(u, v) - .5) * .035, wv = v + (n9(v, u) - .5) * .1, cell = (nu, nv, s) => { const x = wu * nu, y = wv * nv, i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) { const p = ((i + a) % nu + nu) % nu, q = ((j + c) % nv + nv) % nv, h = Math.sin(p * 127.1 + q * 311.7 + s) * 43758.5, h2 = Math.sin(p * 269.5 + q * 183.3 + s) * 43758.5, dx = i + a + .15 + (h - Math.floor(h)) * .7 - x, dy = (j + c + .15 + (h2 - Math.floor(h2)) * .7 - y) * .55, d = Math.hypot(dx, dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } return Math.min(1, (d2 - d1) * 2.6); }; const plate = cell(15, 7, 1) ** .55, fine = cell(38, 13, 5) ** .6; return Math.min(1, plate * .5 + fine * .16 + n60(u * 3, v * 1.2) * .2 * plate + n24(u, v) * .16); }, [[13, 10, 8], [38, 31, 26], [66, 57, 48], [88, 81, 70], [104, 106, 88]], 9, [2, 7]),
  ground: surface(512, (u, v) => { const lit = n60(u * 1.5, v * 1.5) * n24(u * 3, v * 2); return Math.min(1, fbm(u, v) * .7 + lit * .5); }, [[22, 18, 12], [48, 40, 26], [74, 60, 38], [92, 84, 50]], 5, [46, 46]),
  rock: surface(256, (u, v) => Math.min(1, fbm(u, v) * .75 + Math.abs(n9(u, v) - .5) * .6), [[34, 38, 34], [70, 74, 70], [104, 106, 102], [92, 112, 78]], 8, [2, 2]),
  wood: surface(256, (u, v) => Math.min(1, (u * 5 % 1 < .05 ? 0 : .35) + n60(u * 1.4, v * .08) * .4 + n24(u, v * .2) * .25), [[10, 8, 7], [50, 42, 34], [84, 72, 58], [104, 94, 80]], 5, [1, 1])
};
function card(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const R0 = rng(77);
const needleTex = card(512, (g, s) => { // a fir branch, stem along +x
  g.lineCap = 'round'; const spray = (x, y, a, L, w) => { const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; g.strokeStyle = '#33291d'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); for (let i = 0; i < L / 2.2; i++) { const t = i / (L / 2.2), px = x + (ex - x) * t, py = y + (ey - y) * t, k = 13 + R0() * 13, bend = (R0() - .5) * .5; g.strokeStyle = `hsl(${95 + R0() * 40},${10 + R0() * 12}%,${17 + R0() * 20}%)`; g.lineWidth = 1.7; for (const q of [-1, 1]) { const b = a + q * (.75 + R0() * .35) + bend; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * k, py + Math.sin(b) * k); g.stroke(); } } };
  spray(0, s / 2, 0, s * .93, 4); for (let i = 1; i < 9; i++) for (const q of [-1, 1]) { const x = (i + R0() * .7) * s * .1, L = (1 - i / 11) * s * (.26 + R0() * .24); spray(x, s / 2, q * (.6 + R0() * .4), L, 2); } });
const leafTex = card(256, (g, s) => { for (let i = 0; i < 230; i++) { const a = R0() * 6.283, d = Math.sqrt(R0()) * s * .43, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, L = 9 + R0() * 11; g.save(); g.translate(x, y); g.rotate(R0() * 6.283); g.fillStyle = `hsl(${65 + R0() * 50},${12 + R0() * 14}%,${15 + R0() * 20}%)`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * .55, L, 0); g.quadraticCurveTo(0, L * .55, -L, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore(); } });
const fernTex = card(256, (g, s) => { g.lineCap = 'round'; for (let k = 0; k < 9; k++) { const a = -1.5708 + (k - 4) * .3, L = s * (.62 + R0() * .3); let x = s / 2, y = s - 2, d = a; for (let i = 0; i < 34; i++) { const st = L / 34; d += (k - 4) * .012; x += Math.cos(d) * st; y += Math.sin(d) * st; const w = (1 - i / 34) * 22 + 2; g.strokeStyle = `hsl(${85 + R0() * 25},${14 + R0() * 10}%,${16 + i * .5}%)`; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(d + 1.2) * w, y + Math.sin(d + 1.2) * w); g.lineTo(x, y); g.lineTo(x + Math.cos(d - 1.2) * w, y + Math.sin(d - 1.2) * w); g.stroke(); } } });
export const strandTex = card(256, (g, s) => { for (let i = 0; i < 95; i++) { const x = R0() * s, w = 2 + R0() * 6, L = s * (.45 + R0() * .55), b = (R0() - .5) * 40; const v = 95 + R0() * 120 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x - w, 0); g.quadraticCurveTo(x - w + b, L * .5, x + b, L); g.quadraticCurveTo(x + w + b, L * .5, x + w, 0); g.fill(); } });
export const softTex = card(128, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.42)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });
const beamTex = card(128, (g, s) => { const im = g.createImageData(s, s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const u = x / s * 2 - 1, a = Math.max(0, 1 - u * u) ** 2 * Math.min(1, y / s * 3) * Math.min(1, (1 - y / s) * 1.6); const k = (y * s + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = a * 255; } g.putImageData(im, 0, 0); });

/* ---------- materials ---------- */
function sway(mat, amount) {
  mat.onBeforeCompile = s => { s.uniforms.uT = uTime; s.uniforms.uW = uWind; s.vertexShader = 'uniform float uT;uniform float uW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec2 o = instanceMatrix[3].xz; float hgt = max(position.y,0.0); float ph = dot(o,vec2(.13,.17));
    float gust = .6+.4*sin(uT*.31+ph*.35); float a = ${amount.toFixed(3)}*uW*gust;
    transformed.x += a*hgt*hgt*.012*sin(uT*1.1+ph); transformed.z += a*hgt*hgt*.009*cos(uT*.9+ph*1.3);
    #ifdef USE_MAP
    transformed.y += a*.05*uv.x*sin(uT*3.1+ph+position.x*2.+position.y*1.7);
    #endif
  }
  #endif`); }; mat.customProgramCacheKey = () => 'sway' + amount; return mat; }
const std = (t, o) => new THREE.MeshStandardMaterial({ ...t, roughness: .95, metalness: 0, ...o });
const leafMat = (map, amount, color = 0xffffff) => sway(new THREE.MeshStandardMaterial({ map, color, alphaTest: .42, side: THREE.DoubleSide, roughness: .85 }), amount);
const M = {
  bark: sway(std(TEX.bark), 1), oak: std(TEX.bark, { color: 0xe0d6c8 }), needles: leafMat(needleTex, 1), leaves: leafMat(leafTex, .6), bush: leafMat(leafTex, 1.6, 0xcfe0b8), fern: leafMat(fernTex, 2), dead: sway(std(TEX.bark, { color: 0xb9b4ac }), 1), pale: sway(std(TEX.bark, { color: 0xe6e2d6 }), 1),
  rock: std(TEX.rock), wood: std(TEX.wood, { side: THREE.DoubleSide }), ground: std(TEX.ground, { vertexColors: true }), canvas: std({}, { color: 0x5d6048, side: THREE.DoubleSide }), ash: std({}, { color: 0x111111 }),
  beam: new THREE.MeshBasicMaterial({ map: beamTex, color: 0x8fb2d8, transparent: true, opacity: .05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
};

/* ---------- shapes, authored at unit size ---------- */
const bake = (g, m) => g.applyMatrix4(m), T = (p, q, s) => new THREE.Matrix4().compose(p, q, s), Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const tube = (a, b, r1, r2, n = 7, hs = 1) => { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(r2, r1, L, n, hs, true); g.translate(0, L / 2, 0); return bake(g, T(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1))); };
const upNormals = (g, c) => { const p = g.attributes.position, n = g.attributes.normal, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c); v.y = Math.abs(v.y) * .6 + .5; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; };
function rough(g, k, seed) { g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4); const p = g.attributes.position, v = V(), a = tileNoise(5, seed), b = tileNoise(13, seed + 1); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const d = v.clone().normalize(), n = a(d.x * .4 + d.y * .3 + .5, d.z * .4 + d.y * .2 + .5) - .5 + (b(d.x * .4 + .5, d.z * .4 + d.y * .3 + .5) - .5) * .4; p.setXYZ(i, v.x * (1 + n * k), v.y * (1 + n * k), v.z * (1 + n * k)); } g.computeVertexNormals(); const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * .5 + p.getY(i) * .15; uv[i * 2 + 1] = p.getZ(i) * .5 + p.getY(i) * .4; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }
const S = (() => {
  const r = rng(5), out = {};
  // a trunk with flared roots, burrs, bark ridges and a slow bend. Radius 1 at chest height, scaled per tree
  const trunk = (seed, h, r1, r2, o = {}) => {
    const { n = 14, rings = 18, bend = .5, roots = 5, burr = .1, twist = 0, top = 1 } = o, q = rng(seed), g = new THREE.CylinderGeometry(1, 1, 1, n, rings, true), p = g.attributes.position, uv = g.attributes.uv, a0 = q() * 6.3, b1 = q() * 6.3, rn = Array.from({ length: roots }, (_, i) => [i / roots * 6.283 + q() * .8, .5 + q() * .9]), N = tileNoise(9, seed + 50), ax = y => { const k = Math.max(0, y - 1.6) / h; return [Math.cos(b1) * bend * k * k * h * .3 + Math.sin(k * 7 + a0) * bend * k * .35, Math.sin(b1) * bend * k * k * h * .3 + Math.cos(k * 6 + a0) * bend * k * .35]; };
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, k = t ** 1.7, y = -.35 + k * (h + .35), a = Math.atan2(p.getZ(i), p.getX(i)); let R = r1 + (r2 - r1) * Math.min(1, Math.max(0, y) / h) ** .8; const low = Math.exp(-Math.max(0, y) * 2.6); let fl = 0; for (const [ra, rl] of rn) { const d = Math.atan2(Math.sin(a - ra), Math.cos(a - ra)); fl += rl * Math.exp(-d * d * 7); } R *= 1 + low * (.15 + fl * 1.05) + (N(a / 6.283 + .5, y * .16) - .5) * 2 * burr + (N(a / 6.283 * 2 + .5, y * .5) - .5) * burr; const [bx, bz] = ax(y), ta = a + twist * y; p.setXYZ(i, Math.cos(ta) * R + bx, y - low * fl * .1, Math.sin(ta) * R + bz); uv.setY(i, y / 12); }
    g.computeVertexNormals(); const nn = g.attributes.normal; for (let j = 0; j <= rings; j++) { const A = j * (n + 1), B = A + n, v = V(nn.getX(A) + nn.getX(B), nn.getY(A) + nn.getY(B), nn.getZ(A) + nn.getZ(B)).normalize(); nn.setXYZ(A, v.x, v.y, v.z); nn.setXYZ(B, v.x, v.y, v.z); } g.userData.at = y => { const [x, z] = ax(y); return V(x, y, z); }; return g; };
  const boughs = (list) => mergeGeometries(list.map(([y, a, L, w, droop, roll, x = 0, z = 0]) => { const g = new THREE.PlaneGeometry(L, w, 2, 1); g.translate(L / 2, 0, 0); g.rotateX(-1.5708 + roll); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - (p.getX(i) / L) ** 2 * L * .18); return bake(g, T(V(x, y, z), Q(0, a, -droop), V(1, 1, 1))); }));
  const twigs = (p, tr, q, n, y0, y1, len) => { for (let i = 0; i < n; i++) { const a = q() * 6.283, y = y0 + q() * (y1 - y0), L = len * (.3 + q() * .9), s = tr.userData.at(y), m = s.clone().add(V(Math.cos(a) * L * .6, L * (.1 - q() * .35), Math.sin(a) * L * .6)), e = m.clone().add(V(Math.cos(a + q() - .5) * L * .6, -L * q() * .35, Math.sin(a + q() - .5) * L * .6)); p.push(tube(s, m, .03, .015, 5), tube(m, e, .015, .004, 4)); if (q() < .6) p.push(tube(m, m.clone().add(V(q() - .5, q() * .3 - .25, q() - .5).multiplyScalar(L)), .01, .003, 3)); } };
  const clump = (b, sz, n) => upNormals(mergeGeometries(Array.from({ length: n }, () => { const g = new THREE.PlaneGeometry(sz, sz); return bake(g, T(b.clone().add(V((r() - .5) * .8, (r() - .5) * .8, (r() - .5) * .8)), Q(r() * 3, r() * 6, r() * 3), V(1, 1, 1))); })), b.clone().setY(b.y - 1));
  for (let v = 0; v < 3; v++) { // firs: full and low-skirted, thin and gappy, one-sided and wind-bent
    const q = rng(200 + v), tr = trunk(300 + v, 12, .2, .025, { bend: [.15, .5, 1.1][v], roots: 4 + v, burr: .07 + v * .05 }), l = [], n = [15, 10, 13][v], y0 = [1.7, 4.2, 2.6][v]; for (let k = 0; k < n; k++) { const t = k / (n - 1), y = y0 + t * (11.7 - y0), L = [3.3, 2.1, 2.9][v] * (1 - t) ** .75 + .45, c = tr.userData.at(y); for (let i = 0; i < 7; i++) { if (v === 1 && q() < .35 || v === 2 && Math.cos(i * .9 + k * .7) < -.3) continue; l.push([y + q() * .6, i * .8976 + k * .7 + q() * .5, L * (.55 + q() * .7), L * .62, .2 + q() * .4, (q() - .5) * .9, c.x, c.z]); } }
    out['fir' + v] = upNormals(boughs(l), V(0, 6, 0)); const p = [tr]; twigs(p, tr, q, 16, .9, y0 + 2, .9); out['firTrunk' + v] = mergeGeometries(p);
    // bare trees: a tall snag, a clawed fork, a shattered stump
    { const d = rng(400 + v), h = [9, 9, 3.2][v], t2 = trunk(500 + v, h, .2, [.05, .07, .15][v], { bend: [.6, 1.6, .2][v], burr: .2, twist: [.05, .16, 0][v], roots: 6 }), p = [t2]; if (v < 2) { for (let i = 0; i < 9 + v * 5; i++) { const a = d() * 6.283, y = 1.5 + d() * 7, L = .7 + d() * (1.9 + v), s = t2.userData.at(y), up = v ? .7 : .15, m = s.clone().add(V(Math.cos(a) * L * .6, up * L * .5 + d() * .3, Math.sin(a) * L * .6)), e = m.clone().add(V(Math.cos(a + d() - .5) * L * .7, up * L + (d() - .5) * .8, Math.sin(a + d() - .5) * L * .7)); p.push(tube(s, m, .06, .035, 6), tube(m, e, .035, .008, 5)); for (let k = 0; k < 3; k++) { const f = m.clone().lerp(e, .2 + d() * .7); p.push(tube(f, f.clone().add(V((d() - .5) * 1.1, (d() - .3) * .8, (d() - .5) * 1.1)), .014, .003, 4)); } } } else for (let i = 0; i < 9; i++) { const a = i * .7, s = V(Math.cos(a) * .1, 2.9, Math.sin(a) * .1); p.push(tube(s, s.clone().add(V(Math.cos(a) * .06, .3 + d() * .9, Math.sin(a) * .06)), .055, .004, 4)); } out['dead' + v] = mergeGeometries(p); }
    // slim broadleaf trees, leaning and forked
    { const d = rng(600 + v), t3 = trunk(700 + v, 9, .13, .04, { bend: 1.1 + v * .5, burr: .1, roots: 4, n: 11 }), p = [t3], bl = []; for (let i = 0; i < 7 + v * 2; i++) { const a = i * 2.4 + d(), y = 3 + d() * 5.5, L = 1 + d() * 1.8, s = t3.userData.at(y), e = s.clone().add(V(Math.cos(a) * L, L * (.5 + d() * .6), Math.sin(a) * L)); p.push(tube(s, e, .045, .012, 5)); bl.push(clump(e, 1.5 + d() * .9, 3)); } bl.push(clump(t3.userData.at(9), 2, 4)); twigs(p, t3, d, 7, .8, 3, .7); out['slimTrunk' + v] = mergeGeometries(p); out['slim' + v] = mergeGeometries(bl); }
    { // climbable giants: knots and stubs at hand height, boughs you can perch beside
      const d = rng(800 + v), t4 = trunk(900 + v, 8.5, .43, .29, { n: 20, rings: 24, bend: 0, roots: 7, burr: .1 + v * .05, twist: v * .06 }), p = [t4], blobs = []; for (let i = 0; i < 13; i++) { const a = i * 2.4 + v, y = 1 + i * .52; p.push(tube(V(Math.cos(a) * .3, y, Math.sin(a) * .3), V(Math.cos(a) * .72, y + .18, Math.sin(a) * .72), .075, .045, 7)); } for (let i = 0; i < 8 + v; i++) { const a = i * 2.4 + 1 + v * 2, y = 4.2 + i * .5, L = 2.6 + d() * 1.6 - i * .12, e = V(Math.cos(a) * L, y + (v === 2 ? .2 : 1.4) + d(), Math.sin(a) * L), mid = V(Math.cos(a + .25) * L * .5, y + .5, Math.sin(a + .25) * L * .5); p.push(tube(V(0, y, 0), mid, .17, .11, 7), tube(mid, e, .11, .03, 6)); for (let k = 0; k < 3; k++) { const f = mid.clone().lerp(e, d()); p.push(tube(f, f.clone().add(V(d() - .5, d() * .7 - .25, d() - .5).multiplyScalar(1.6)), .03, .006, 4)); } if (v !== 1 || i % 2) blobs.push(e, mid.clone().lerp(e, .55)); } blobs.push(V(0, 9.8, 0), V(1, 10.4, .6), V(-1, 9.6, -.8)); out['oakTrunk' + v] = mergeGeometries(p); out['oak' + v] = mergeGeometries(blobs.map(b => clump(b, 2.7, 4))); }
  }
  { const g = []; for (let i = 0; i < 17; i++) { const a = r() * 6.283, el = r() * 1.35, d = .62, p = V(Math.cos(a) * Math.cos(el) * d, .35 + Math.sin(el) * .75, Math.sin(a) * Math.cos(el) * d); g.push(bake(new THREE.PlaneGeometry(1.15, 1.15), T(p, Q((r() - .5) * .9, 1.5708 - a + (r() - .5), r() * 6), V(1, 1, 1)))); } out.bush = upNormals(mergeGeometries(g), V(0, 0, 0)); }
  out.fern = upNormals(mergeGeometries([0, 1.05, 2.1].map(a => { const g = new THREE.PlaneGeometry(1.1, .8); g.translate(0, .36, 0); g.rotateY(a); return g; })), V(0, -.6, 0));
  out.rock = rough(new THREE.IcosahedronGeometry(1, 5), .75, 9); out.beam = (() => { const g = new THREE.PlaneGeometry(1.5, 13), h = g.clone(); h.rotateY(1.5708); const m = mergeGeometries([g, h]); m.rotateZ(-.35); m.translate(0, 6, 0); return m; })();
  for (const g of Object.values(out)) if (!g.boundingSphere) g.computeBoundingSphere(); return out;
})();

export class Forest {
  constructor(scene, W, opt) {
    this.W = W; this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.chunks = new Map(); this.own = []; this.opt = opt;
    const C = 14, m = new THREE.Matrix4(), bins = new Map(), up = V(0, 1, 0), q = new THREE.Quaternion();
    const put = (type, x, y, z, rot, sx, sy, sz = sx, tilt) => { const k = Math.floor(x / C) + ',' + Math.floor(z / C); if (!bins.has(k)) bins.set(k, {}); const b = bins.get(k); q.setFromAxisAngle(up, rot); if (tilt) q.premultiply(tilt); (b[type] ||= []).push(m.compose(V(x, y, z), q, V(sx, sy, sz)).clone()); };
    for (const t of W.trees) {
      const lean = new THREE.Quaternion().setFromAxisAngle(V(Math.cos(t.leanA), 0, Math.sin(t.leanA)), t.lean), g = (n, base, h, spread) => { put(n, t.x, t.y, t.z, t.rot, base * t.sq, h, base / t.sq, lean); };
      if (t.climb) { const k = t.r / .43; g('oakTrunk' + t.v, k, t.h / 12); g('oak' + t.v, k * .5 + .5, t.h / 12); }
      else if (t.dead) g('dead' + t.v, t.r / .2, t.v === 2 ? .35 + t.h / 14 : t.h / 9);
      else if (t.leafy) { g('slimTrunk' + t.v, t.r / .13, t.h / 9); g('slim' + t.v, t.r / .13 * .5 + .5, t.h / 9); }
      else { g('firTrunk' + t.v, t.r / .2, t.h / 12); g('fir' + t.v, t.r / .2 * .6 + .3, t.h / 12); }
    }
    for (const b of W.bushes) put('bush', b.x, b.y - .1, b.z, b.rot, b.s, b.s * .95);
    for (const b of W.rocks) put('rock', b.x, b.y + b.s * .1, b.z, b.rot, b.s, b.s * .75, b.s * .9);
    for (const b of W.ferns) put('fern', b.x, b.y, b.z, b.rot, b.s, b.s);
    const mats = { oakTrunk: M.oak, oak: M.leaves, dead: M.dead, firTrunk: M.bark, fir: M.needles, slimTrunk: M.pale, slim: M.leaves, bush: M.bush, rock: M.rock, fern: M.fern };
    for (const [k, types] of bins) {
      const [i, j] = k.split(',').map(Number), g = new THREE.Group(); g.userData.c = [(i + .5) * C, (j + .5) * C];
      for (const [t, list] of Object.entries(types)) { const im = new THREE.InstancedMesh(S[t], mats[t.replace(/\d$/, '')], list.length); list.forEach((x, n) => im.setMatrixAt(n, x)); im.computeBoundingSphere(); im.castShadow = t !== 'beam' && t !== 'fern'; im.receiveShadow = t !== 'beam'; im.userData.small = t === 'fern'; g.add(im); this.own.push(im); }
      this.group.add(g); this.chunks.set(k, g);
    }
    this.ground(); this.sites();
    this.group.traverse(o => { if (!o.isInstancedMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  }
  mesh(g, mat, shadow = true) { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = shadow; this.group.add(o); this.own.push(g); return o; }
  ground() {
    const W = this.W, n = 6, size = (RADIUS + 25) * 2 / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const g = new THREE.PlaneGeometry(size, size, 32, 32); g.rotateX(-1.5708); const cx = (a + .5 - n / 2) * size, cz = (b + .5 - n / 2) * size, p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3), nm = g.attributes.normal, e = .4;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + cx, z = p.getZ(i) + cz, h = W.height(x, z); p.setXYZ(i, x, h, z); uv.setXY(i, x / 300, z / 300);
        const v = V(W.height(x - e, z) - W.height(x + e, z), 2 * e, W.height(x, z - e) - W.height(x, z + e)).normalize(); nm.setXYZ(i, v.x, v.y, v.z);
        const path = Math.max(0, 1 - W.pathDist(x, z) / 2.4), k = .62 + n24(x / 90, z / 90) * .5; col[i * 3] = k + path * .75; col[i * 3 + 1] = k * 1.03 + path * .62; col[i * 3 + 2] = k * .85 + path * .5;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); this.mesh(g, M.ground).castShadow = false;
    }
  }
  sites() {
    const W = this.W, box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => bake(new THREE.BoxGeometry(w, h, d), T(V(x, y, z), Q(rx, ry, rz), V(1, 1, 1))), seat = (g, s) => bake(g, T(V(s.x, s.h, s.z), Q(0, s.rot, 0), V(1, 1, 1)));
    for (const s of W.cabins) {
      const w = [box(5.1, .1, 4.1, 0, .03, 0), box(5, 2.6, .12, 0, 1.3, -2), box(.12, 2.6, 4, 2.5, 1.3, 0), box(1.85, 2.6, .12, -1.575, 1.3, 2), box(1.85, 2.6, .12, 1.575, 1.3, 2), box(1.3, .5, .12, 0, 2.35, 2),
        box(.12, 1, 4, -2.5, .5, 0), box(.12, .7, 4, -2.5, 2.25, 0), box(.12, .9, 1.4, -2.5, 1.45, -1.3), box(.12, .9, 1.4, -2.5, 1.45, 1.3), // broken window
        box(5.8, .1, 2.8, 0, 3.15, 1.15, .5), box(3.9, .1, 2.8, -.95, 3.15, -1.15, -.5), box(.14, 1.1, 2, 2.45, 2.85, 0, .78), box(.14, 1.1, 2, -2.45, 2.85, 0, .78),
        box(1.15, 2, .06, .95, 1.02, 2.5, 0, .9, .06), box(1.6, .08, .8, 1.4, .8, -1.4), box(.08, .8, .08, .7, .4, -1.1), box(.08, .8, .08, 2.1, .4, -1.1), box(.5, .06, .5, -1.4, .3, -1.2, .6, .4, .3), box(1.9, .3, .9, -1.4, .25, .9)];
      this.mesh(seat(mergeGeometries(w), s), M.wood);
    }
    for (const s of W.caves) {
      const g = new THREE.CylinderGeometry(2.7, 2.9, 9, 18, 14, true, -1.5708, 3.1416), n = tileNoise(11, 40); g.rotateX(-1.5708); g.rotateZ(0);
      const p = g.attributes.position, shell = g.clone(), sp = shell.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = Math.abs(p.getY(i)), z = p.getZ(i), k = n(z / 9 + .5, Math.atan2(y, x) / 7 + .2); p.setXYZ(i, x * (.85 + k * .3), y * (1.35 + k * .35) - .1, z); sp.setXYZ(i, x * (1.35 + k * .7), y * (1.75 + k * .8) - .3, z * 1.05); }
      g.computeVertexNormals(); shell.computeVertexNormals(); const rk = std(TEX.rock, { side: THREE.DoubleSide }); this.own.push(rk);
      this.mesh(seat(g, s), rk); this.mesh(seat(shell, s), rk);
      const bl = [], r = rng(s.x * 10 | 0); for (let i = 0; i < 22; i++) { const a = i / 22 * 3.1416, f = i % 2 ? 4.4 : 4.7, o = S.rock.clone(); bl.push(bake(o, T(V(Math.cos(a) * 3.3, Math.sin(a) * 4.7 - .1, f), Q(r() * 6, r() * 6, 0), V(.75 + r() * .4, .7 + r() * .4, .8)))); }
      for (let i = 0; i < 9; i++) bl.push(bake(S.rock.clone(), T(V((i - 4) * .85, 1 + (i % 3) * 1.4, -4.5), Q(r() * 6, r() * 6, 0), V(1.2, 1.2, .9)))); this.mesh(seat(mergeGeometries(bl), s), M.rock);
    }
    for (const s of W.camps) {
      const tent = (x, z, ry) => { const g = new THREE.BufferGeometry(), a = [-1.1, 0, -1.3, 0, 1.45, -1.3, 1.1, 0, -1.3, -1.1, 0, 1.3, 0, 1.25, 1.3, 1.1, 0, 1.3]; g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 0, 2, 1]); const f = g.toNonIndexed(); f.computeVertexNormals(); return bake(f, T(V(x, 0, z), Q(0, ry, 0), V(1, 1, 1))); };
      this.mesh(seat(mergeGeometries([tent(-2.6, -2.2, .6), tent(2.8, -1.6, -.9)]), s), M.canvas);
      const ring = []; for (let i = 0; i < 10; i++) ring.push(bake(S.rock.clone(), T(V(Math.cos(i * .628) * .55, .04, Math.sin(i * .628) * .55), Q(i, i * 2, 0), V(.16, .13, .16)))); this.mesh(seat(mergeGeometries(ring), s), M.rock);
      this.mesh(seat(mergeGeometries([tube(V(-.3, .05, 0), V(.3, .16, .1), .05, .05, 6), tube(V(0, .05, .3), V(.1, .18, -.3), .05, .05, 6)]), s), M.ash);
    }
    const logs = W.logs.map(l => { const g = tube(V(l.ax, l.ay + l.r * .75, l.az), V(l.bx, l.by + l.r * .75, l.bz), l.r, l.r * .72, 10, 3); return g; }); this.mesh(mergeGeometries(logs), M.bark.clone());
    const posts = []; for (const f of W.fences) { const L = Math.hypot(f.bx - f.ax, f.bz - f.az), a = Math.atan2(-(f.bz - f.az), f.bx - f.ax), mx = (f.ax + f.bx) / 2, mz = (f.az + f.bz) / 2, my = (f.ay + f.by) / 2; posts.push(box(.13, 1.4, .13, f.ax, f.ay + .55, f.az, f.tilt, a, f.tilt * .6), box(L, .12, .05, mx, my + .85, mz, 0, a, f.tilt * .5), box(L, .12, .05, mx, my + .42, mz, 0, a, f.tilt)); } if (posts.length) this.mesh(mergeGeometries(posts), M.wood);
  }
  update(pos, far) { for (const g of this.chunks.values()) { const d = Math.hypot(g.userData.c[0] - pos.x, g.userData.c[1] - pos.z); g.visible = d < far + 10 + 3; } }
  dispose() { this.scene.remove(this.group); this.own.forEach(o => o.dispose()); }
}
