// Survivors and monsters. Every body is a real skinned mesh (public/models) posed from joint
// points each frame, so arms follow real VR hands and legs follow real ground speed.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX, strandTex, softTex } from './forest.js';
import { rng } from '/shared/world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), Q = (x = 0, y = 0, z = 0, o = 'YXZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, o)), clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const SUITS = [['Moss', 0x5d6b3c], ['Autumn', 0x7a5a32], ['Pine', 0x3d5240], ['Ash', 0x6b6a5f]];
const TINT = [0xffffff, 0x8d6450, 0xf2dcc6];               // skin tone of the three faces

/* ---------- body data ---------- */
const [H, BUF] = await Promise.all([fetch('/models/bodies.json').then(r => r.json()), fetch('/models/bodies.bin').then(r => r.arrayBuffer())]);
const BN = H.bones, BI = Object.fromEntries(BN.map((b, i) => [b, i])), NV = H.verts, SI = new Uint8Array(BUF, H.si, NV * 4), SW = new Uint8Array(BUF, H.sw, NV * 4), IDX = new Uint16Array(BUF, H.index, H.groups[0] * 3 + H.groups[1] * 3 + H.groups[2] * 3);
const tex = (f, srgb) => { const t = new THREE.TextureLoader().load('/models/' + f + '.jpg'); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const MAP = Object.fromEntries(['human', 'stalker', 'wendigo', 'reaper'].map(k => [k, { map: tex(k, true), bumpMap: tex(k + '_h') }]));
const eyeTex = (iris, white, vein, pupil = .1) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), R = rng(3); g.fillStyle = white; g.fillRect(0, 0, 128, 128); g.strokeStyle = vein; for (let i = 0; i < 46; i++) { let a = R() * 6.283, d = 62; g.lineWidth = .4 + R() * .9; g.beginPath(); g.moveTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); while (d > 24 + R() * 14) { a += (R() - .5) * .25; d -= 4; g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); } g.stroke(); } const gr = g.createRadialGradient(64, 64, 2, 64, 64, 15); gr.addColorStop(0, iris[0]); gr.addColorStop(.8, iris[1]); gr.addColorStop(1, '#14100c'); g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 14.5, 0, 7); g.fill(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; g.strokeStyle = `rgba(255,240,200,${R() * .22})`; g.beginPath(); g.moveTo(64 + Math.cos(a) * 6, 64 + Math.sin(a) * 6); g.lineTo(64 + Math.cos(a) * 13, 64 + Math.sin(a) * 13); g.stroke(); } g.fillStyle = '#020202'; g.beginPath(); g.arc(64, 64, 128 * pupil * .5, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(59, 58, 2, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const EYE = { human: [['#8a7a4a', '#4c3a20'], ['#7d9aa8', '#3c5260'], ['#5c3a22', '#2c1a0e']].map(i => new THREE.MeshStandardMaterial({ map: eyeTex(i, '#d8cfc6', 'rgba(170,40,30,.6)'), roughness: .12 })) };
const GLOW = { stalker: 0xe9f0ff, wendigo: 0xffb45e, reaper: 0xff4a3a };
export const fleshTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), R = rng(8); g.fillStyle = '#6d1310'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { const x = R() * 128, y = R() * 128, k = R(); g.fillStyle = k < .5 ? `rgba(40,2,2,${.2 + R() * .4})` : k < .85 ? `rgba(170,38,30,${.15 + R() * .35})` : `rgba(222,176,130,${.2 + R() * .4})`; g.beginPath(); g.ellipse(x, y, 2 + R() * 12, 1 + R() * 3, R() * 3, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
export const FLESH = new THREE.MeshStandardMaterial({ map: fleshTex, roughness: .22, bumpMap: fleshTex, bumpScale: 1.5 }), BONE = new THREE.MeshStandardMaterial({ color: 0xa08f6c, roughness: .5, bumpMap: TEX.rock.normalMap, bumpScale: .4 }), GUT = new THREE.MeshStandardMaterial({ map: fleshTex, color: 0xffb0a0, roughness: .14 });
const NECK = V();

const KIND = {};                                           // geometry and rest pose, one per body shape
function body(k) {
  if (KIND[k]) return KIND[k];
  const h = H.kinds[k], P = new Int16Array(BUF, h.pos, NV * 3), N = new Int8Array(BUF, h.nor, NV * 4), pos = new Float32Array(NV * 3), nor = new Float32Array(NV * 3); for (let i = 0; i < NV; i++) for (let j = 0; j < 3; j++) { pos[i * 3 + j] = P[i * 3 + j] / 32767 * h.scale; nor[i * 3 + j] = N[i * 4 + j] / 127; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(BUF, H.uv, NV * 2), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4, true));
  const J = Object.fromEntries(Object.entries(h.joints).map(([b, [a, c]]) => [b, { a: V(...a), b: V(...c), d: V(...c).sub(V(...a)), l: V(...c).distanceTo(V(...a)) }]));
  // which limb each vertex belongs to, for tearing pieces off
  const cut = new Uint8Array(NV), dom = new Uint8Array(NV), R = rng(31);
  for (let i = 0; i < NV; i++) { const b = dom[i] = SI[i * 4], n = BN[b], side = n.at(-1), r = /[LR]$/.test(n) && n.slice(0, -1); if (!r) continue; const arm = ['ua', 'la', 'hand', 'th', 'fa', 'fb'].includes(r), bit = (arm ? 1 : 4) << (side === 'R' ? 1 : 0); if (r === 'ua' || r === 'ul') { const j = J[n]; const t = ((pos[i * 3] - j.a.x) * j.d.x + (pos[i * 3 + 1] - j.a.y) * j.d.y + (pos[i * 3 + 2] - j.a.z) * j.d.z) / (j.l * j.l); if (t < (arm ? .4 : .42) + (R() - .5) * .1) continue; } cut[i] = bit; }
  return KIND[k] = { k, g, pos, nor, J, cut, dom, eye: h.eye.map(e => V(...e)), lost: {} };
}
// index buffer without the missing limbs, keeping the skin / cloth / eye groups
function indexWithout(B, bits) { const out = [], gr = []; let o = 0; for (const n of H.groups) { const s = out.length; for (let i = o * 3; i < (o + n) * 3; i += 3) if (!((B.cut[IDX[i]] | B.cut[IDX[i + 1]] | B.cut[IDX[i + 2]]) & bits)) out.push(IDX[i], IDX[i + 1], IDX[i + 2]); gr.push([s, out.length - s]); o += n; } return [out, gr]; }
function shaped(B, bits) { if (B.lost[bits]) return B.lost[bits]; const g = new THREE.BufferGeometry(); for (const a in B.g.attributes) g.setAttribute(a, B.g.attributes[a]); const [ix, gr] = indexWithout(B, bits); g.setIndex(ix); gr.forEach(([s, n], i) => g.addGroup(s, n, i)); g.boundingSphere = new THREE.Sphere(V(0, 1.2, 0), 3); return B.lost[bits] = g; }

/* ---------- loose strands: ghillie suits, fur, rags ---------- */
const strandGeo = {};
function strands(k) {
  if (strandGeo[k]) return strandGeo[k];
  const B = body(k), hum = k[0] === 'h', R = rng(k.charCodeAt(1) * 7 + k.length), eye = B.eye[0], P = B.pos, list = [], a = V(), b = V(), c = V(), n = V();
  const area = [], tri = []; let tot = 0; for (let i = 0; i < IDX.length; i += 3) { a.fromArray(P, IDX[i] * 3); b.fromArray(P, IDX[i + 1] * 3); c.fromArray(P, IDX[i + 2] * 3); const A = b.clone().sub(a).cross(c.clone().sub(a)).length(); if (A < 1e-9) continue; tot += A; area.push(tot); tri.push(i); }
  const pick = () => { const t = R() * tot; let lo = 0, hi = area.length - 1; while (lo < hi) { const m = lo + hi >> 1; area[m] < t ? lo = m + 1 : hi = m; } return tri[lo]; };
  const pos = [], nor = [], uv = [], col = [], si = [], sw = [], ix = [], src = []; const want = hum ? 1500 : k === 'wendigo' ? 1050 : k === 'reaper' ? 620 : 150; let made = 0;
  for (let tries = 0; made < want && tries < 60000; tries++) {
    const i = IDX[pick()], bn = BN[B.dom[i]], r = bn.replace(/[LR]$/, ''); a.fromArray(P, i * 3); n.fromArray(B.nor, i * 3); let L, w, d;
    const head = r === 'head' || r === 'jaw', back = a.z > eye.z + .085, crown = a.y > eye.y + (hum ? .062 : .045);
    if (hum) { if (['hand', 'th', 'fa', 'fb', 'foot', 'toe'].includes(r) || head && !(crown || back) || r === 'neck' && !back) continue; if (r === 'll' && a.y < .2) continue; L = head ? (a.z < eye.z + .075 ? .045 + R() * .035 : .12 + R() * .12) : .13 + R() * .17; w = .035 + R() * .055; }
    else if (k === 'wendigo') { if (!['chest', 'neck', 'ua', 'head', 'spine'].includes(r) || head && !(back && a.y > eye.y - .1) || n.z < -.25 && r !== 'neck' || r === 'spine' && (n.z < .3 || R() < .5)) continue; L = .12 + R() * .2; w = .03 + R() * .04; }
    else if (k === 'reaper') { if (!['chest', 'neck', 'ua', 'head', 'spine'].includes(r) || head && !(crown && a.z > eye.z + .055 || back) || r === 'spine' && R() < .6 || (r === 'chest' || r === 'spine') && n.z < -.2 && R() < .85) continue; L = head ? .22 + R() * .3 : r === 'ua' ? .25 + R() * .4 : .45 + R() * .75; w = .05 + R() * .08; }
    else { if (!head || !(crown && a.z > eye.z + .07 || back)) continue; L = .2 + R() * .32; w = .01 + R() * .016; }
    d = V((R() - .5) * .5, -1, (R() - .5) * .5); if (r === 'ua' || r === 'la' || hum && r === 'ul' || hum && r === 'll') d.multiplyScalar(.35).addScaledVector(B.J[bn].d, 1 / B.J[bn].l); if (head && !back) d.z -= hum ? .25 : .1; d.addScaledVector(n, .3 + R() * .35).normalize();
    const s = n.clone().cross(d); if (s.lengthSq() < 1e-4) continue; s.normalize().multiplyScalar(w); const o = pos.length / 3, u = R() * .7, sh = (hum ? .42 : .3) + R() * .85, hue = [sh * (.9 + R() * .25), sh * (.92 + R() * .16), sh * (.82 + R() * .2)];
    const out = s.clone().cross(d).dot(n) < 0 ? 1 : -1, rows = hum ? 3 : 5; for (let j = 0; j < rows; j++) { const t = j / (rows - 1), p = a.clone().addScaledVector(d, L * t).addScaledVector(n, -.012 + L * .15 * Math.sin(t * 2.4) + t * .012); p.y -= L * .22 * t * t; for (const q of [-1, 1]) { const f = p.clone().addScaledVector(s, q * out * (t ? 1 - t * .3 : .35)); pos.push(f.x, f.y, f.z); const m = n.clone().multiplyScalar(.8).add(V(0, .35, 0)).normalize(); nor.push(m.x, m.y, m.z); uv.push(u + (q + 1) * .15, 1 - t * .97); const dk = 1 - (1 - t) * .45; col.push(hue[0] * dk, hue[1] * dk, hue[2] * dk); for (let e = 0; e < 4; e++) { si.push(SI[i * 4 + e]); sw.push(SW[i * 4 + e]); } } }
    for (let j = 0; j < rows - 1; j++) { const q = o + j * 2; ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); src.push(B.cut[i], B.cut[i]); } made++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(sw), 4, true)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(V(0, 1.2, 0), 3);
  return strandGeo[k] = { g, ix, src, lost: { 0: g } };
}
function strandsWithout(S, bits) { if (S.lost[bits]) return S.lost[bits]; const g = new THREE.BufferGeometry(); for (const a in S.g.attributes) g.setAttribute(a, S.g.attributes[a]); const ix = []; for (let t = 0; t < S.ix.length / 3; t++) if (!(S.src[t] & bits)) ix.push(S.ix[t * 3], S.ix[t * 3 + 1], S.ix[t * 3 + 2]); g.setIndex(ix); g.boundingSphere = S.g.boundingSphere; return S.lost[bits] = g; }

/* ---------- materials ---------- */
const STR = { human: null, wendigo: 0x3d3026, reaper: 0x17161b, stalker: 0x0c0b0c };
function materials(kind, suit, look) {
  if (kind === 'human') { const c = new THREE.Color(SUITS[suit]?.[1] ?? SUITS[0][1]), cl = c.clone().lerp(new THREE.Color(0xffffff), .5).multiplyScalar(1.25); return { skin: new THREE.MeshStandardMaterial({ ...MAP.human, color: TINT[look], roughness: .56, bumpScale: 1.6 }), cloth: new THREE.MeshStandardMaterial({ ...MAP.human, color: cl, roughness: .95, bumpScale: 3 }), eye: EYE.human[look], strand: new THREE.MeshStandardMaterial({ map: strandTex, color: c.clone().multiplyScalar(1.35), alphaTest: .4, side: THREE.DoubleSide, roughness: 1, vertexColors: true }) }; }
  const m = new THREE.MeshStandardMaterial({ ...MAP[kind], roughness: kind === 'reaper' ? .5 : .42, bumpScale: 4.5 }); return { skin: m, cloth: m, eye: new THREE.MeshBasicMaterial({ map: eyeTex(['#ffffff', '#cfd6d8'], '#b9bcb4', 'rgba(120,20,10,.8)', kind === 'wendigo' ? .06 : .03), color: GLOW[kind] }), strand: new THREE.MeshStandardMaterial({ map: strandTex, color: STR[kind], alphaTest: .4, side: THREE.DoubleSide, roughness: kind === 'stalker' ? .4 : 1, vertexColors: true }) };
}
// grey outline: stamp the body into the stencil buffer, then draw a slightly fatter copy around it
const mask = new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp });
const rim = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, vertexShader: `#include <common>
#include <skinning_pars_vertex>
void main(){
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vec4 m = modelViewMatrix*vec4(transformed,1.); m.xyz += normalize(normalMatrix*objectNormal)*(.02+.0025*-m.z); gl_Position = projectionMatrix*m; }`, fragmentShader: 'void main(){ gl_FragColor = vec4(.34,.36,.38,1.); }' });

/* ---------- extras ---------- */
export const eyes = (gap, size, color = 0xffffff) => { const g = new THREE.Group(), cm = new THREE.MeshBasicMaterial({ color, fog: false, transparent: true }), hm = new THREE.SpriteMaterial({ map: softTex, color, blending: THREE.AdditiveBlending, transparent: true, opacity: .5, depthWrite: false, fog: false }); for (const s of [-1, 1]) { const c = new THREE.Mesh(eyes.g ||= new THREE.SphereGeometry(1, 8, 6), cm); c.position.x = s * gap; c.scale.setScalar(size); const h = new THREE.Sprite(hm); h.position.x = s * gap; h.scale.setScalar(size * 9); g.add(c, h); } g.fade = k => { cm.opacity = k; hm.opacity = k * .5; }; return g; };
const tube = (pts, r, seg = 10, taper = true) => { const cv = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(cv, seg, r, 7, false); if (taper) { const p = g.attributes.position, v = V(), c = V(); for (let i = 0; i <= seg; i++) { cv.getPointAt(i / seg, c); const k = Math.max(.06, 1 - (i / seg) ** 1.4); for (let j = 0; j < 8; j++) { const n = i * 8 + j; v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k).add(c); p.setXYZ(n, v.x, v.y, v.z); } } g.computeVertexNormals(); } return g; };
export const antlers = side => { const l = [], R = rng(12 + side), s = side, main = [V(s * .05, .12, .03), V(s * .12, .22, .1), V(s * .24, .33, .13), V(s * .36, .47, .08), V(s * .4, .64, -.04), V(s * .33, .8, -.15)], cv = new THREE.CatmullRomCurve3(main); l.push(tube(main, .021, 22)); for (const [t, L, dx, up, fw] of [[.1, .19, .1, .5, -1], [.3, .3, .1, 1, -.75], [.5, .27, .55, 1, -.35], [.68, .24, .8, .75, .2], [.84, .15, .7, .6, -.3]]) { const p = cv.getPointAt(t), d = V(s * dx + (R() - .5) * .2, up, fw).normalize(); l.push(tube([p, p.clone().addScaledVector(d, L * .45).add(V(s * .03, -.02, 0)), p.clone().addScaledVector(d, L).add(V(-s * .01, L * .3, 0))], .013 - t * .004, 8)); } return mergeGeometries(l); };
// torn end of a limb: ragged meat, a snapped bone and hanging strips
export function stump(r) { const g = new THREE.Group(), R = rng(Math.round(r * 999)), m = (q => { q.deleteAttribute('normal'); return mergeVertices(q, 1e-4); })(new THREE.IcosahedronGeometry(1, 3)), p = m.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 9 + p.getZ(i) * 7) * .16 + Math.sin(p.getY(i) * 13) * .1; p.setXYZ(i, p.getX(i) * r * k, p.getY(i) * r * .55 * k, p.getZ(i) * r * k); } m.computeVertexNormals(); g.add(new THREE.Mesh(m, FLESH)); const b = new THREE.Mesh(new THREE.CylinderGeometry(r * .13, r * .3, r * 1.5, 7), BONE); b.position.y = r * .85; b.rotation.z = .12; g.add(b); for (let i = 0; i < 6; i++) { const a = i + R(), L = r * (1 + R() * 1.7), e = V(Math.cos(a) * r * 1.0, L * .8, Math.sin(a) * r * 1.0); g.add(new THREE.Mesh(tube([V(Math.cos(a) * r * .75, 0, Math.sin(a) * r * .75), e.clone().multiplyScalar(.6), e], r * .15, 5), i % 2 ? FLESH : GUT)); } return g; }

/* ---------- posing helpers ---------- */
const mA = new THREE.Matrix4(), xa = V(), ya = V(), za = V();
const basis = (dir, pole) => { ya.copy(dir).normalize(); za.copy(pole).addScaledVector(ya, -pole.dot(ya)); if (za.lengthSq() < 1e-6) za.set(ya.y, ya.z, ya.x); za.normalize(); xa.crossVectors(ya, za); return new THREE.Quaternion().setFromRotationMatrix(mA.makeBasis(xa, ya, za)); };
function ik(a, c, l1, l2, pole) {
  const d = c.clone().sub(a); let L = d.length(); const max = (l1 + l2) * .998, min = Math.abs(l1 - l2) + .03; if (L > max || L < min) { const n = clamp(L, min, max); if (L < 1e-4) d.set(0, -1, 0); c = a.clone().addScaledVector(d.normalize(), n); L = n; } else d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return [a.clone().addScaledVector(d, x).addScaledVector(p, h), c, p];
}
const BACK = V(0, 0, 1), FRONT = V(0, 0, -1), rot = (q, v) => v.clone().applyQuaternion(q);

export class Avatar {
  constructor(kind, suit = 0, look = 0) {
    this.kind = kind; this.suit = suit; this.look = look; this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); this.phase = Math.random() * 6; this.t = Math.random() * 9; this.speed = 0; this.attack = 0; this.outline = null; this.lost = 0; this.warp = 0; this.blood = 0; this.scream = 0; this.stumps = [];
    const key = kind === 'human' ? 'h' + look : kind, B = this.B = body(key); this.mat = materials(kind, suit, look); this.base = { skin: this.mat.skin.color.clone(), cloth: this.mat.cloth.color.clone(), strand: this.mat.strand.color.clone() };
    this.b = {}; const bones = BN.map(n => { const o = new THREE.Bone(); o.position.copy(B.J[n].a); this.inner.add(o); return this.b[n] = o; }), inv = BN.map(n => new THREE.Matrix4().makeTranslation(B.J[n].a.clone().negate()));
    this.skel = new THREE.Skeleton(bones, inv); const mk = (g, m) => { const o = new THREE.SkinnedMesh(g, m); o.bind(this.skel, new THREE.Matrix4()); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.inner.add(o); return o; };
    this.mesh = mk(shaped(B, 0), [this.mat.skin, this.mat.cloth, this.mat.eye]); this.str = mk(strands(key).g, this.mat.strand); this.key = key;
    // rest frames
    this.rest = {}; for (const s of 'LR') { for (const n of ['ua', 'la']) this.rest[n + s] = basis(B.J[n + s].d, BACK).invert(); for (const n of ['ul', 'll']) this.rest[n + s] = basis(B.J[n + s].d, FRONT).invert(); const hd = B.J['hand' + s].d.clone().normalize(), th = B.J['th' + s].a.clone().sub(B.J['hand' + s].a), palm = hd.clone().cross(th).multiplyScalar(s === 'L' ? 1 : -1).normalize(); this.rest['ax' + s] = hd.clone().cross(palm).normalize(); }
    if (kind === 'wendigo') { this.horns = [-1, 1].map(s => { const m = new THREE.Mesh(antlers(s), BONE); m.castShadow = true; m.position.copy(B.eye[0].clone().add(B.eye[1]).multiplyScalar(.5)).sub(B.J.head.a).add(V(0, -.02, .05)); this.b.head.add(m); return m; }); }
    if (kind !== 'human') { const hm = new THREE.SpriteMaterial({ map: softTex, color: GLOW[kind], blending: THREE.AdditiveBlending, transparent: true, opacity: .3, depthWrite: false, fog: false }); for (const e of B.eye) { const s = new THREE.Sprite(hm); s.position.copy(e).sub(B.J.head.a).add(V(0, 0, -.03)); s.scale.setScalar(.085); s.onBeforeRender = (r, sc, cam) => { const d = s.getWorldPosition(V()).distanceTo(V().setFromMatrixPosition(cam.matrixWorld)); hm.opacity = .42 * clamp((5.4 - d) / 2.4, 0, 1); }; this.b.head.add(s); } this.halo = hm; }
  }
  set(n, p, q) { const o = this.b[n]; o.position.copy(p); o.quaternion.copy(q); o.scale.setScalar(1); }
  child(par, n) { const o = this.b[par]; return this.B.J[n].a.clone().sub(this.B.J[par].a).applyQuaternion(o.quaternion).add(o.position); }
  setLost(bits) { if (bits === this.lost) return; this.lost = bits; this.mesh.geometry = shaped(this.B, bits); this.str.geometry = strandsWithout(strands(this.key), bits); this.stumps.forEach(s => s.removeFromParent()); this.stumps = []; ['uaL', 'uaR', 'ulL', 'ulR'].forEach((n, i) => { if (!(bits & 1 << i)) return; const j = this.B.J[n], s = stump(i < 2 ? .052 : .082); s.position.copy(j.d).multiplyScalar(i < 2 ? .4 : .42); s.quaternion.setFromUnitVectors(UP, j.d.clone().normalize()); this.b[n].add(s); this.stumps.push(s); }); if (this.outline) { this.setOutline(false); this.setOutline(true); } }
  // s: {speed, yaw, pitch, hh, flags, hands:[6]|null, y offset handled by caller}
  update(dt, s) {
    this.t += dt; this.speed += (s.speed - this.speed) * Math.min(1, dt * 8); this.attack = Math.max(0, this.attack - dt * 1.7); this.scream = Math.max(0, this.scream - dt * .7); this.root.rotation.y = s.yaw;
    const stride = { human: 1.35, stalker: 2.1, wendigo: 1.75, reaper: 2.5 }[this.kind], old = this.phase; this.phase += this.speed * dt / stride * 3.1416; this.stepped = Math.floor(this.phase / 3.1416) !== Math.floor(old / 3.1416) && this.speed > .4;
    let hands = null; if (s.hands) { const c = Math.cos(-s.yaw), n = Math.sin(-s.yaw); hands = [0, 3].map(i => V(s.hands[i] * c + s.hands[i + 2] * n, s.hands[i + 1], -s.hands[i] * n + s.hands[i + 2] * c)); }
    this[this.kind](s, hands);
    if (this.warp > 0) this.distort(); this.stumps.forEach(x => x.children.forEach((c, i) => { if (i > 1) c.rotation.x = Math.sin(this.t * 5 + i) * .12; }));
    const k = Math.min(1, this.blood); for (const m of ['skin', 'cloth', 'strand']) if (this.mat[m] !== this.mat.skin || m === 'skin') this.mat[m].color.copy(this.base[m]).lerp(BLOODY, k * .8); this.mat.skin.roughness = (this.kind === 'human' ? .56 : .42) - k * .3;
  }
  // bones swelling, cracking and jerking under the skin
  distort() { const k = this.warp, t = this.t; BN.forEach((n, i) => { const o = this.b[n], f = Math.sin(t * (17 + i * 2.3) + i * 4) * Math.sin(t * 5.1 + i), big = 1 + k * (.16 + .3 * Math.max(0, f)); o.scale.set(big, 1 + k * .1 * Math.sin(t * 9 + i * 2), big); o.quaternion.multiply(Q(k * .13 * Math.sin(t * 31 + i * 7), k * .1 * Math.sin(t * 27 + i * 3), k * .16 * Math.sin(t * 23 + i * 5))); }); }
  // spine from hips up; leans are absolute forward angles. Returns the eye point relative to the hips
  torso(hip, lean, hq, sway = 0) { const J = this.B.J, L = ['hips', 'spine', 'chest', 'neck']; L.forEach((n, i) => this.set(n, i ? this.child(L[i - 1], n) : hip, Q(-lean[i], sway * (i === 2 ? 1.6 : i === 0 ? -1 : .2), sway * .3 * (i - 1)))); this.set('head', this.child('neck', 'head'), hq); return rot(hq, this.B.eye[0].clone().add(this.B.eye[1]).multiplyScalar(.5).sub(J.head.a)).add(this.b.head.position); }
  jaw(open) { this.set('jaw', this.child('head', 'jaw'), this.b.head.quaternion.clone().multiply(Q(-open))); }
  placeTorso(eyeAt, lean, hq, sway) { const e = this.torso(V(), lean, hq, sway), hip = eyeAt.clone().sub(e); if (hip.y < .12) hip.y = .12; this.torso(hip, lean, hq, sway); return hip; }
  arm(s, t, pole, curl = .35, twist = 0) { const J = this.B.J, a = this.child('chest', 'ua' + s), [e, h, p] = ik(a, t, J['ua' + s].l, J['la' + s].l, pole); this.set('ua' + s, a, basis(e.clone().sub(a), p).multiply(this.rest['ua' + s])); this.set('la' + s, e, basis(h.clone().sub(e), p).multiply(this.rest['la' + s])); const q = this.b['la' + s].quaternion.clone(); if (twist) q.premultiply(new THREE.Quaternion().setFromAxisAngle(h.clone().sub(e).normalize(), twist)); this.set('hand' + s, h, q); const ax = this.rest['ax' + s], f = n => new THREE.Quaternion().setFromAxisAngle(ax, n); this.set('th' + s, this.child('hand' + s, 'th' + s), q.clone().multiply(f(curl * .35))); this.set('fa' + s, this.child('hand' + s, 'fa' + s), q.clone().multiply(f(curl))); this.set('fb' + s, this.child('fa' + s, 'fb' + s), q.clone().multiply(f(curl * 2.1))); }
  leg(s, foot, pole, pitch = 0) { const J = this.B.J, a = this.child('hips', 'ul' + s), [k, f, p] = ik(a, foot, J['ul' + s].l, J['ll' + s].l, pole); this.set('ul' + s, a, basis(k.clone().sub(a), p).multiply(this.rest['ul' + s])); this.set('ll' + s, k, basis(f.clone().sub(k), p).multiply(this.rest['ll' + s])); const q = Q(pitch); this.set('foot' + s, f, q); this.set('toe' + s, this.child('foot' + s, 'toe' + s), Q(Math.min(0, pitch) * .2)); }
  walk(len, lift, spread, bend = 1) { const k = Math.min(1, this.speed / 1.4), J = this.B.J; ['L', 'R'].forEach((s, i) => { const a = this.phase + i * 3.1416, sd = i ? 1 : -1, sw = Math.sin(a), up = Math.max(0, Math.cos(a)); const f = V(sd * spread, J['foot' + s].a.y + up * lift * k, this.b.hips.position.z - .02 - sw * len * k + (1 - k) * (i ? .07 : -.05)); this.leg(s, f, V(sd * .12, 0, -1), k * (-Math.max(0, -sw) * .7 * bend + Math.max(0, sw) * .3 * up)); }); }
  human(s, hands) {
    const climb = s.flags & 2, L = this.lost, nl = (L >> 2 & 1) + (L >> 3 & 1), hh = clamp(s.hh, nl > 1 ? .3 : .5, 1.7), run = clamp((this.speed - 1.2) / 3.2, 0, 1), D = Math.max(0, 1.62 - hh), bob = Math.abs(Math.sin(this.phase)) * (.035 + (nl === 1 ? .08 : 0)) * Math.min(1, this.speed), br = Math.sin(this.t * (1.6 + run * 4)) * .012, le = nl > 1 ? 1.35 : Math.min(1.15, D * 1.05) + run * .2 + (nl ? .25 : 0) + this.warp * -.35 * Math.sin(this.t * 2), hq = Q(clamp(s.pitch, -1.1, 1.1) * .9 + this.warp * .5, 0, Math.sin(this.t * .5) * .03);
    const hip = this.placeTorso(V(0, hh - .01 + bob * .4, -.09), [le * .45 + br, le * .8, le + br, le * .5 - s.pitch * .3], hq, Math.sin(this.phase) * .07 * Math.min(1, this.speed)); this.jaw(.03 + run * .1 + this.scream * .55 + this.warp * .6);
    if (climb) ['L', 'R'].forEach((k, i) => this.leg(k, V((i ? 1 : -1) * .16, hip.y - .55 + Math.sin(this.t * 3 + i * 3.1) * .12, -.2), V((i ? 1 : -1) * .5, 0, -1), .2)); else if (nl > 1) ['L', 'R'].forEach((k, i) => this.leg(k, V((i ? 1 : -1) * .14, .08, hip.z + .8), V((i ? 1 : -1) * .3, -1, 0), -1)); else this.walk(.2 + run * .3, .12 + run * .2, .1);
    ['L', 'R'].forEach((k, i) => { const sd = i ? 1 : -1, a = this.phase + (1 - i) * 3.1416, sh = this.child('chest', 'ua' + k), hurt = L & 1 << i; let t, curl = .45; if (hands) t = hands[i]; else if (climb) { t = V(sd * .16, hh + .22 + Math.sin(this.t * 3 + i * 3.14) * .15, -.34); curl = 1; } else if (nl > 1) t = V(sd * .3, .06, -.55 - Math.sin(a) * .18); else t = V(sd * (.27 - run * .07), hip.y + .02 + run * (.2 + Math.max(0, Math.sin(a)) * .22), sh.z - .1 - Math.sin(a) * (.12 + run * .3)); if (L && !hands && !climb && nl < 2 && !hurt && L & 3) t = this.child('chest', 'ua' + (i ? 'L' : 'R')).add(V(sd * .06, -.12, -.1)); if (this.warp) t.add(V(Math.sin(this.t * 19 + i) * .12, Math.sin(this.t * 23 + i * 2) * .1 + .15, Math.sin(this.t * 17) * .1).multiplyScalar(this.warp)); this.arm(k, t, V(sd * .6, -.55, .7), curl + this.warp * .6); });
  }
  monsterArms(hands, o) { // o: hang(y), out, trail, curl
    const J = this.B.J, hit = Math.sin(Math.min(1, this.attack) * 3.14), run = clamp(this.speed / 5, 0, 1); ['L', 'R'].forEach((k, i) => { const sd = i ? 1 : -1, sh = this.child('chest', 'ua' + k), a = this.phase + (1 - i) * 3.1416, len = J['ua' + k].l + J['la' + k].l; let t = V(sd * (Math.abs(sh.x) + o.out + Math.sin(this.t * .7 + i) * .03), o.hang + run * o.lift + Math.sin(this.t * .9 + i * 2) * .04, sh.z - o.fwd - Math.sin(a) * run * o.swing + run * o.trail); if (hands) t = sh.clone().add(hands[i].clone().sub(V(sd * .2, 1.35 + (this.eyeY - 1.62), -.02)).multiplyScalar(len / .56)); if (hit > 0) t.lerp(V(sd * .13, 1.25, -len - .5), hit); if (this.warp) t.add(V(Math.sin(this.t * 21 + i) * .3, Math.sin(this.t * 25 + i * 2) * .3, Math.sin(this.t * 18) * .2).multiplyScalar(this.warp)); this.arm(k, t, V(sd * .75, -.25, .8), o.curl - hit * .25 + Math.sin(this.t * 1.3 + i * 2) * .1); });
  }
  gaze(s, tilt) { const tw = Math.sin(this.t * 1.7) > .96 ? Math.sin(this.t * 40) * .22 : 0; return Q(clamp(s.pitch, -1, 1) * .9 - this.attack * .15, tw * .5, Math.sin(this.t * .43) * tilt + tw); }
  beast(s, hands, o) { const run = clamp(this.speed / 5, 0, 1), br = Math.sin(this.t * o.breath) * .025, l = o.lean.map((x, i) => x + run * o.run[i] + br * (i + 1) * .4); this.eyeY = o.eye - run * o.duck + Math.abs(Math.sin(this.phase)) * .05 * run; this.placeTorso(V(Math.sin(this.phase) * .03 * run, this.eyeY, -.2 - run * .28), l, this.gaze(s, o.tilt), Math.sin(this.phase) * .11 * Math.min(1, this.speed / 2)); this.jaw(o.jaw + Math.max(0, Math.sin(this.t * .8)) * .07 + this.attack * .5 + this.scream * .6 + this.warp * .5); if (s.flags & 2) ['L', 'R'].forEach((k, i) => this.leg(k, V((i ? 1 : -1) * .25, this.b.hips.position.y - .85 + Math.sin(this.t * 4 + i * 3.1) * .2, -.25), V((i ? 1 : -1) * .7, .2, -1), .3)); else this.walk(...o.gait); this.monsterArms(s.flags & 2 && !hands ? [V(-.2, 2.1 + Math.sin(this.t * 4) * .2, -.3), V(.2, 2.1 - Math.sin(this.t * 4) * .2, -.3)] : hands, o); }
  stalker(s, hands) { this.beast(s, hands, { eye: 2.45, duck: .2, breath: 1.25, lean: [.05, .25, .5, .75], run: [.2, .3, .35, .1], tilt: .16, jaw: .16, gait: [.62, .34, .14], hang: .85, out: .1, fwd: .12, lift: .35, swing: .55, trail: 0, curl: .3 }); }
  wendigo(s, hands) { this.beast(s, hands, { eye: 2.12, duck: .22, breath: 1.7, lean: [.15, .4, .75, .85], run: [.2, .3, .3, .1], tilt: .22, jaw: .2, gait: [.6, .34, .17, 1.3], hang: .8, out: .14, fwd: .3, lift: .3, swing: .6, trail: 0, curl: .45 }); }
  reaper(s, hands) { this.beast(s, hands, { eye: 2.32, duck: .3, breath: .9, lean: [0, .12, .3, .55], run: [.35, .45, .55, .2], tilt: .1, jaw: .12, gait: [.85, .42, .11], hang: .62, out: .1, fwd: .06, lift: .75, swing: .15, trail: .75, curl: .22 }); }
  setOutline(on) {
    if (on && !this.outline) this.outline = [mask, rim].map((m, i) => { const o = new THREE.SkinnedMesh(this.mesh.geometry, m); o.bind(this.skel, new THREE.Matrix4()); o.frustumCulled = false; o.renderOrder = 50 + i; this.inner.add(o); return o; });
    if (!on && this.outline) { this.outline.forEach(o => o.removeFromParent()); this.outline = null; }
  }
  dispose() { this.root.removeFromParent(); this.skel.dispose(); for (const m of new Set([this.mat.skin, this.mat.cloth, this.mat.strand])) m.dispose(); if (this.kind !== 'human') { this.mat.eye.map.dispose(); this.mat.eye.dispose(); this.halo.dispose(); } this.horns?.forEach(h => h.geometry.dispose()); this.stumps.forEach(s => s.children.forEach(c => c.geometry.dispose())); }
}
const BLOODY = new THREE.Color(0x4a0503);

/* ---------- loose body parts ---------- */
const PART = { head: b => ['head', 'jaw', 'neck'].includes(b), top: b => /^(chest|ua.|la.|hand.|th.|fa.|fb.)$/.test(b), bottom: b => /^(hips|ul.|ll.|foot.|toe.)$/.test(b), spine: b => b === 'spine', all: () => true };
const pieces = {};
// a rigid piece of a body, centred on its own joint. what: limb bit, or a PART name
export function piece(kind, suit, look, what, shared) {
  const key = kind === 'human' ? 'h' + look : kind, B = body(key), id = key + what, S = strands(key);
  if (!pieces[id]) {
    const inP = v => typeof what === 'number' ? !!(B.cut[v] & what) : PART[what](BN[B.dom[v]]), ix = [], gr = []; let o = 0; for (const n of H.groups) { const s = ix.length; for (let i = o * 3; i < (o + n) * 3; i += 3) if (inP(IDX[i]) && inP(IDX[i + 1]) && inP(IDX[i + 2])) ix.push(IDX[i], IDX[i + 1], IDX[i + 2]); gr.push([s, ix.length - s]); o += n; }
    const j = B.J[typeof what === 'number' ? { 1: 'uaL', 2: 'uaR', 4: 'ulL', 8: 'ulR' }[what] : { head: 'head', top: 'chest', bottom: 'hips', spine: 'spine', all: 'hips' }[what]], lim = typeof what === 'number', c = lim ? j.a.clone().addScaledVector(j.d, .42) : j.a, make = (src, index, groups) => { const g = new THREE.BufferGeometry(), map = new Map(), p = [], n = [], u = [], cl = [], out = index.map(i => { if (!map.has(i)) { map.set(i, map.size); p.push(src.position.getX(i) - c.x, src.position.getY(i) - c.y, src.position.getZ(i) - c.z); n.push(src.normal.getX(i), src.normal.getY(i), src.normal.getZ(i)); u.push(src.uv.getX(i), src.uv.getY(i)); if (src.color) cl.push(src.color.getX(i), src.color.getY(i), src.color.getZ(i)); } return map.get(i); }); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); if (cl.length) g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(out); groups?.forEach(([s, k], i) => k && g.addGroup(s, k, i)); return g; };
    const sx = []; const SA = S.g.attributes; for (let t = 0; t < S.ix.length / 3; t++) { const v = S.ix[t * 3], b = BN[SA.skinIndex.getX(v)]; if (lim ? S.src[t] & what : PART[what](b)) sx.push(S.ix[t * 3], S.ix[t * 3 + 1], S.ix[t * 3 + 2]); }
    pieces[id] = { g: make(B.g.attributes, ix, gr), s: sx.length ? make(SA, sx) : null, dir: lim ? j.d.clone().normalize() : UP.clone(), len: lim ? B.J[what < 4 ? 'laL' : 'llL'].l + j.l * .58 : .3 };
  }
  const P = pieces[id], g = new THREE.Group(), m = shared || materials(kind, suit, look); g.add(new THREE.Mesh(P.g, [m.skin, m.cloth, m.eye])); if (P.s) g.add(new THREE.Mesh(P.s, m.strand)); g.children.forEach(o => { o.castShadow = o.receiveShadow = true; }); g.userData = { dir: P.dir, len: P.len, mats: m };
  if (typeof what === 'number') { const st = stump(what < 4 ? .05 : .078); st.quaternion.setFromUnitVectors(UP, P.dir.clone().negate()); g.add(st); } if (what === 'head') { const st = stump(.055); st.rotation.x = Math.PI; st.position.y = -.09; g.add(st); }
  return g;
}

/* ---------- first-person hands: the real hand and forearm, fingers curled ---------- */
const handGeo = {};
export function ownHand(kind, side, look = 0, suit = 0, torn = false) {
  const g = new THREE.Group(); if (torn) { const s = stump(.05); s.rotation.x = -Math.PI / 2; s.position.z = .24; g.add(s); return g; }
  const key = kind === 'human' ? 'h' + look : kind, s = side < 0 ? 'L' : 'R', B = body(key), id = key + s;
  if (!handGeo[id]) {
    const J = B.J, hd = J['hand' + s].d.clone().normalize(), th = J['th' + s].a.clone().sub(J['hand' + s].a), palm = hd.clone().cross(th).multiplyScalar(side < 0 ? 1 : -1).normalize(), ax = hd.clone().cross(palm).normalize(), c = J['hand' + s].a, curl = kind === 'human' ? .5 : .3, M = {}, T = (p, q) => new THREE.Matrix4().compose(p, q, V(1, 1, 1)), F = n => new THREE.Quaternion().setFromAxisAngle(ax, n), I = V();
    const about = (p, q) => T(p.clone(), q).multiply(new THREE.Matrix4().makeTranslation(p.clone().negate())); M.hand = new THREE.Matrix4(); M.la = M.hand; M.th = about(J['th' + s].a, F(curl * .4)); M.fa = about(J['fa' + s].a, F(curl)); M.fb = M.fa.clone().multiply(about(J['fb' + s].a, F(curl * 1.6)));
    // forearm straight behind the hand
    M.la = about(c, new THREE.Quaternion().setFromUnitVectors(J['la' + s].d.clone().normalize(), hd));
    const m2 = new THREE.Matrix4().makeBasis(ax.clone().multiplyScalar(-1), palm.clone().multiplyScalar(-1), hd.clone().negate()); if (m2.determinant() < 0) m2.makeBasis(ax.clone(), palm.clone().multiplyScalar(-1), hd.clone().negate()); const R = m2.clone().transpose(), names = ['la', 'hand', 'th', 'fa', 'fb'], mine = i => names.some(n => BN[B.dom[i]] === n + s) && (() => { if (BN[B.dom[i]] !== 'la' + s) return true; const j = J['la' + s], t = V().fromArray(B.pos, i * 3).sub(j.a).dot(j.d) / j.l / j.l; return t > (kind === 'human' ? .15 : .45); })();
    const p = [], n = [], u = [], map = new Map(), ix = [], gr = []; let o = 0; const v = V(), w = V(), acc = V(); for (const k of H.groups) { const st = ix.length; for (let i = o * 3; i < (o + k) * 3; i += 3) { const T3 = [IDX[i], IDX[i + 1], IDX[i + 2]]; if (!T3.every(mine)) continue; for (const q of T3) { if (!map.has(q)) { map.set(q, map.size); acc.set(0, 0, 0); let sum = 0; for (let e = 0; e < 4; e++) { const nm = BN[SI[q * 4 + e]].slice(0, -1), wt = SW[q * 4 + e]; if (!wt || !M[nm]) continue; acc.addScaledVector(v.fromArray(B.pos, q * 3).applyMatrix4(M[nm]), wt); sum += wt; } acc.divideScalar(sum || 1).sub(c).applyMatrix4(R); p.push(acc.x, acc.y, acc.z); u.push(B.g.attributes.uv.getX(q), B.g.attributes.uv.getY(q)); } ix.push(map.get(q)); } } gr.push([st, ix.length - st]); o += k; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); G.setIndex(ix); G.computeVertexNormals(); gr.forEach(([a, k], i) => k && G.addGroup(a, k, i)); handGeo[id] = G;
  }
  const m = materials(kind, suit, look), o = new THREE.Mesh(handGeo[id], [m.skin, m.cloth, m.eye]); o.position.z = kind === 'human' ? .06 : .16; g.add(o); g.userData.mats = m; return g;
}
export const warm = () => { ['h0', 'h1', 'h2', 'stalker', 'wendigo', 'reaper'].forEach(strands); };
