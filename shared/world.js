// The forest layout. Server and every client build the same map from the same seed,
// so only the seed is ever sent over the network.
export const RADIUS = 130;
export const CLIMB_MAX = 8;
export const MONSTERS = {
  stalker: { name: 'The Stalker', price: 0, eye: 2.45, walk: 2.5, run: 5.3, reach: 2.2, reachY: 3.7, climb: false, blurb: 'Tall. Patient. Long arms and heavy steps.' },
  wendigo: { name: 'The Wendigo', price: 3000, eye: 2.2, walk: 2.7, run: 5.5, reach: 2.2, reachY: 3.4, climb: true, shift: true, blurb: 'Wears the skin of your friends. Climbs.' },
  reaper: { name: 'The Reaper', price: 3000, eye: 2.3, walk: 2.9, run: 6.1, reach: 2.8, reachY: 4.4, climb: false, blurb: 'The fastest. You will not hear its feet.' }
};
export const HUMAN = { eye: 1.65, walk: 2.2, run: 4.7 };
// How far each side can see, in metres. Nothing is visible past this.
export const FOG = { player: 5, monster: 4 };
// Limbs are bits: 1 left arm, 2 right arm, 4 left leg, 8 right leg. The third hit kills.
export const HITS = 3, SHIFT_MS = 2600, SHIFT_REST = 4000;
export const legs = lost => [1, .6, .33][(lost >> 2 & 1) + (lost >> 3 & 1)];

export function rng(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const smooth = t => t * t * (3 - 2 * t);

export function makeWorld(seed) {
  const r = rng(seed), ph = r() * 50, W = { seed, trees: [], bushes: [], rocks: [], logs: [], fences: [], cabins: [], caves: [], camps: [], ferns: [] };
  const raw = (x, z) => 2.4 * Math.sin(x * .031 + ph) * Math.cos(z * .027) + 1.1 * Math.sin(x * .071 + z * .053 + ph) + .3 * Math.sin(x * .19) * Math.cos(z * .23);
  const sites = [];
  W.height = (x, z) => {
    let h = raw(x, z);
    for (const s of sites) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < s.flat + 7) h = s.h + (h - s.h) * smooth(Math.max(0, Math.min(1, (d - s.flat) / 7)));
    }
    return h;
  };
  W.pathDist = (x, z) => Math.min(
    Math.abs(z - 30 * Math.sin(x / 38 + ph)) / Math.hypot(1, 30 / 38 * Math.cos(x / 38 + ph)),
    Math.abs(x - 35 * Math.sin(z / 45 + ph)) / Math.hypot(1, 35 / 45 * Math.cos(z / 45 + ph)));

  const place = (kind, flat, list, x, z) => {
    for (let i = 0; x === undefined || i === 0; i++) {
      const a = r() * 6.283, d = 42 + r() * (RADIUS - 66);
      const px = x ?? Math.cos(a) * d, pz = z ?? Math.sin(a) * d;
      if (x === undefined && i < 400 && sites.some(s => Math.hypot(s.x - px, s.z - pz) < 27)) continue;
      const s = { kind, x: px, z: pz, h: raw(px, pz), flat, rot: r() * 6.283 };
      sites.push(s); list.push(s); return;
    }
  };
  place('camp', 5, W.camps, 0, 0);
  for (let i = 0; i < 3; i++) place('cave', 6, W.caves);
  for (let i = 0; i < 5; i++) place('cabin', 5, W.cabins);
  for (let i = 0; i < 3; i++) place('camp', 4, W.camps);

  // Colliders are capsules on the ground plane: segment a->b, radius r, solid up to `top`.
  const grid = new Map(), CELL = 8, key = (i, j) => i * 1000 + j;
  const add = (ax, az, bx, bz, rad, top, extra) => {
    const c = { ax, az, bx, bz, r: rad, top, ...extra };
    for (let i = Math.floor((Math.min(ax, bx) - rad - 1) / CELL); i <= Math.floor((Math.max(ax, bx) + rad + 1) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - rad - 1) / CELL); j <= Math.floor((Math.max(az, bz) + rad + 1) / CELL); j++) {
        const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
      }
  };
  const local = (s, x, z) => [s.x + x * Math.cos(s.rot) + z * Math.sin(s.rot), s.z - x * Math.sin(s.rot) + z * Math.cos(s.rot)];
  const wall = (s, x1, z1, x2, z2, rad, top) => { const a = local(s, x1, z1), b = local(s, x2, z2); add(...a, ...b, rad, s.h + top, { wall: true }); };
  W.local = local;
  for (const s of W.cabins) { // 5 x 4 m, door in the +z wall
    wall(s, -2.5, -2, 2.5, -2, .1, 2.6); wall(s, -2.5, -2, -2.5, 2, .1, 2.6); wall(s, 2.5, -2, 2.5, 2, .1, 2.6);
    wall(s, -2.5, 2, -.65, 2, .1, 2.6); wall(s, .65, 2, 2.5, 2, .1, 2.6);
  }
  for (const s of W.caves) { wall(s, -3.2, -4, -3.2, 4, .8, 4.6); wall(s, 3.2, -4, 3.2, 4, .8, 4.6); wall(s, -3.2, -4.4, 3.2, -4.4, .8, 4.6); }

  const clear = (x, z, m) => sites.every(s => Math.hypot(s.x - x, s.z - z) > s.flat + m);
  const S = 5, N = Math.ceil(RADIUS / S) + 1;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const x = (i + r() * .8) * S, z = (j + r() * .8) * S, keep = r(), q = r(), hr = r(), rot = r() * 6.283, d = Math.hypot(x, z);
    if (d > RADIUS + 5 || (keep > .84 && d < RADIUS - 4) || W.pathDist(x, z) < 1.9 || !clear(x, z, .6)) continue;
    const climb = q < .27 && d < RADIUS - 6, dead = !climb && q > .82, leafy = !climb && q > .27 && q < .47, big = hr ** 1.7;
    // every tree gets its own girth, height, lean, squash and one of several shapes
    const t = { x, z, y: W.height(x, z), climb, dead, leafy, rot, v: Math.floor(r() * 3), lean: climb ? 0 : (r() ** 2) * (dead ? .2 : .09), leanA: r() * 6.283, sq: .82 + r() * .36,
      r: climb ? .32 + hr * .36 : dead ? .1 + big * .3 : leafy ? .07 + big * .2 : .09 + big * .36, h: climb ? 10 + r() * 9 : dead ? 3 + r() * 11 : leafy ? 5 + big * 9 + r() * 3 : 4 + big * 14 + r() * 4 };
    W.trees.push(t); add(x, z, x, z, t.r, t.y + 20, { tree: t });
  }
  const scatter = (n, m, pathMin, fn) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * (RADIUS - 3), x = Math.cos(a) * d, z = Math.sin(a) * d, p = [r(), r(), r()];
      if (W.pathDist(x, z) > pathMin && clear(x, z, m)) fn(x, z, p);
    }
  };
  scatter(950, .4, 1.6, (x, z, p) => W.bushes.push({ x, z, y: W.height(x, z), s: .8 + p[0] * .65, rot: p[1] * 6.283 }));
  scatter(210, 1, 2, (x, z, p) => { const s = .5 + p[0] * p[0] * 1.3, y = W.height(x, z); W.rocks.push({ x, z, y, s, rot: p[1] * 6.283 }); add(x, z, x, z, s * .85, y + s * .8, {}); });
  scatter(85, 2, 2.5, (x, z, p) => {
    const L = 3 + p[0] * 5, a = p[1] * 3.1416, rad = .3 + p[2] * .22, dx = Math.cos(a) * L / 2, dz = Math.sin(a) * L / 2;
    const l = { ax: x - dx, az: z - dz, bx: x + dx, bz: z + dz, r: rad }; l.ay = W.height(l.ax, l.az); l.by = W.height(l.bx, l.bz);
    W.logs.push(l); add(l.ax, l.az, l.bx, l.bz, rad, (l.ay + l.by) / 2 + rad * 1.9, {});
  });
  scatter(12, 3, 3, (x, z, p) => {
    const a = p[0] * 6.283;
    for (let k = 0; k < 6; k++) {
      if (r() < .28) continue;
      const ax = x + Math.cos(a) * k * 2.4, az = z + Math.sin(a) * k * 2.4, bx = ax + Math.cos(a) * 2.3, bz = az + Math.sin(a) * 2.3;
      if (!clear(ax, az, 2) || W.pathDist(ax, az) < 2) continue;
      const ay = W.height(ax, az), by = W.height(bx, bz);
      W.fences.push({ ax, az, bx, bz, ay, by, tilt: (r() - .5) * .3 }); add(ax, az, bx, bz, .08, (ay + by) / 2 + 1.1, {});
    }
  });
  scatter(3200, .2, 1.1, (x, z, p) => W.ferns.push({ x, z, y: W.height(x, z), s: .5 + p[0] * .8, rot: p[1] * 6.283 }));

  const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  const closest = (c, x, z) => {
    const dx = c.bx - c.ax, dz = c.bz - c.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l)) : 0;
    return [c.ax + dx * t, c.az + dz * t];
  };
  // Push a body of radius pr out of anything solid. Returns the corrected [x, z].
  W.resolve = (x, z, pr, footY) => {
    for (let it = 0; it < 3; it++) for (const c of near(x, z)) {
      if (footY > c.top - .28) continue;
      const [cx, cz] = closest(c, x, z), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), m = c.r + pr;
      if (d < m) { const k = d > 1e-4 ? (m - d) / d : m; x += (d > 1e-4 ? dx : 1) * k; z += dz * k; }
    }
    const d = Math.hypot(x, z); if (d > RADIUS) { x *= RADIUS / d; z *= RADIUS / d; }
    return [x, z];
  };
  // Height of whatever you would be standing on (ground, a rock or a log).
  W.floor = (x, z, footY) => {
    let h = W.height(x, z);
    for (const c of near(x, z)) if (!c.tree && !c.wall && c.top > h && footY >= c.top - .3) { const [cx, cz] = closest(c, x, z); if (Math.hypot(x - cx, z - cz) < c.r) h = c.top; }
    return h;
  };
  W.climbTree = (x, z, reach) => {
    let best = null, bd = reach;
    for (const c of near(x, z)) if (c.tree?.climb) { const d = Math.hypot(c.ax - x, c.az - z) - c.r; if (d < bd) { bd = d; best = c.tree; } }
    return best;
  };
  // Is there a building or cave wall between two points?
  W.blocked = (x1, z1, x2, z2) => {
    for (let i = 0; i <= 12; i++) { const x = x1 + (x2 - x1) * i / 12, z = z1 + (z2 - z1) * i / 12; for (const c of near(x, z)) if (c.wall) { const [cx, cz] = closest(c, x, z); if (Math.hypot(x - cx, z - cz) < c.r) return true; } }
    return false;
  };
  return W;
}
