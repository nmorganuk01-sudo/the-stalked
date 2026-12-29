// The Stalked: web server, lobbies, matchmaking, round rules, currency and anti-cheat.
import http from 'http'; import https from 'https'; import fs from 'fs'; import path from 'path'; import os from 'os'; import crypto from 'crypto';
import { fileURLToPath } from 'url'; import { WebSocketServer } from 'ws';
import { makeWorld, MONSTERS, HUMAN, RADIUS, CLIMB_MAX, HITS, SHIFT_MS, SHIFT_REST, legs } from './shared/world.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const num = (k, d) => Number(process.env[k] || d);
const ROUND = num('ROUND_SECS', 600), HIDE = num('HIDE_SECS', 30), COUNTDOWN = num('COUNTDOWN_SECS', 15), MIN = 2, MAX = num('MAX_PLAYERS', 10);
const PAY = { daily: 100, played: 25, survived: 150, catch: 75, monsterWin: 100 };
const VOICE = { talk: .12, radius: 3, shoutRadius: 6, hold: 2500 }; // metres, ms
const VIEW = 70, GRIP_SECS = 45, SUITS = 4;
const ICE = process.env.ICE_SERVERS ? JSON.parse(process.env.ICE_SERVERS) : [{ urls: 'stun:stun.l.google.com:19302' }];

/* ---------- saved accounts ---------- */
fs.mkdirSync(DATA, { recursive: true });
const DB = path.join(DATA, 'players.json');
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : {};
let dirty = false;
// Players who owned the old monsters keep what replaced them.
const RENAMED = { crawler: 'wendigo', wraith: 'reaper' };
for (const a of Object.values(db)) if (RENAMED[a.monster] || a.owned.some(m => RENAMED[m])) { a.owned = [...new Set(a.owned.map(m => RENAMED[m] || m))]; a.monster = RENAMED[a.monster] || a.monster; dirty = true; }
const flush = () => { if (!dirty) return; dirty = false; fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB); };
setInterval(flush, 2000);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);
const cleanName = n => String(n || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 14);

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const serve = (req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/') p = '/index.html';
  const base = p.startsWith('/three/') ? [path.join(ROOT, 'node_modules/three'), p.slice(7)] : p.startsWith('/shared/') ? [path.join(ROOT, 'shared'), p.slice(8)] : [path.join(ROOT, 'public'), p.slice(1)];
  const f = path.resolve(base[0], base[1]);
  if (!f.startsWith(base[0] + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(f, (e, d) => e ? res.writeHead(404).end('Not found') : res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache', 'permissions-policy': 'xr-spatial-tracking=(self), microphone=(self)' }).end(d));
};

/* ---------- lobbies ---------- */
const lobbies = new Map(), online = new Map(); let nextId = 1;
const send = (p, m) => { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };
const cast = (l, m) => l.players.forEach(p => send(p, m));
const me = p => send(p, { t: 'me', id: p.id, name: p.acc.name, dc: p.acc.dc, owned: p.acc.owned, monster: p.acc.monster, suit: p.acc.suit, daily: p.acc.daily !== today() });
const pay = (p, n) => { p.acc.dc += n; dirty = true; };
const code = () => { let c; do c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); while (lobbies.has(c)); return c; };
const lobbyInfo = l => cast(l, { t: 'lobby', code: l.code, open: l.open, host: l.players[0]?.id, phase: l.phase, max: MAX, starts: l.starts ? l.starts - Date.now() : null, players: l.players.map(p => ({ id: p.id, name: p.acc.name, suit: p.acc.suit })) });

function newLobby(open) { const l = { code: code(), open, players: [], phase: 'wait', starts: 0 }; lobbies.set(l.code, l); return l; }
function join(p, l) {
  if (!l) return send(p, { t: 'err', m: 'No lobby with that code' });
  if (l.players.length >= MAX) return send(p, { t: 'err', m: 'That lobby is full' });
  if (l.phase !== 'wait') return send(p, { t: 'err', m: 'That lobby is mid-round. Try again shortly' });
  leave(p); p.lobby = l; p.role = null; l.players.push(p);
  if (l.open && l.players.length >= MIN && !l.starts) l.starts = Date.now() + COUNTDOWN * 1000;
  lobbyInfo(l);
}
function leave(p) {
  const l = p.lobby; if (!l) return;
  l.players = l.players.filter(q => q !== p); p.lobby = null;
  if (!l.players.length) return lobbies.delete(l.code);
  if (l.phase === 'hide' || l.phase === 'hunt') {
    if (p === l.monster) finish(l, 'abandoned', 'The monster left the forest');
    else if (!l.players.some(q => q.role === 'survivor')) finish(l, l.caught ? 'monster' : 'abandoned', l.caught ? 'Nobody is left' : 'Everyone else left');
  } else if (l.players.length < MIN) l.starts = 0;
  lobbyInfo(l); cast(l, { t: 'gone', id: p.id });
}
function begin(l) {
  l.starts = 0; l.phase = 'hide'; l.seed = crypto.randomInt(1, 2 ** 31); l.world = makeWorld(l.seed); l.caught = 0; l.began = Date.now();
  l.monster = l.players[crypto.randomInt(l.players.length)]; l.kind = l.monster.acc.monster; l.ends = Date.now() + HIDE * 1000;
  const c = l.world.caves[0];
  l.players.forEach((p, i) => {
    const m = p === l.monster, a = i / l.players.length * 6.283;
    p.role = m ? 'monster' : 'survivor'; p.catches = 0; p.loud = 0; p.heard = 0; p.high = 0; p.slip = false; p.swing = 0; p.hands = null; p.flags = 0; p.lost = 0; p.hits = 0; p.safe = 0; p.form = m ? 'monster' : 'human'; p.shiftEnd = 0; p.hh = 1.65; p.yaw = m ? c.rot + Math.PI : 0; p.pitch = 0;
    const x = m ? c.x : Math.cos(a) * 1.7, z = m ? c.z : Math.sin(a) * 1.7;
    p.pos = [x, l.world.height(x, z), z]; p.budget = 2; p.last = Date.now();
  });
  l.players.forEach(p => send(p, { t: 'round', seed: l.seed, monster: l.monster.id, kind: l.kind, role: p.role, pos: p.pos, yaw: p.yaw, left: HIDE * 1000, players: l.players.map(q => ({ id: q.id, name: q.acc.name, suit: q.acc.suit })) }));
}
function finish(l, winner, why) {
  if (l.phase === 'end') return;
  l.phase = 'end'; l.ends = Date.now() + 14000;
  const rows = l.players.map(p => {
    let dc = 0;
    if (winner !== 'abandoned' || p.catches) {
      dc = PAY.played + (p.role === 'monster' ? p.catches * PAY.catch + (winner === 'monster' ? PAY.monsterWin : 0) : p.role === 'survivor' && winner === 'survivors' ? PAY.survived : 0);
      pay(p, dc);
    }
    return { id: p.id, name: p.acc.name, role: p.role, catches: p.catches, dc };
  });
  cast(l, { t: 'end', winner, why, rows }); l.players.forEach(me);
}

setInterval(() => {
  const now = Date.now();
  for (const l of lobbies.values()) {
    if (l.phase === 'wait') { if (l.starts && now >= l.starts) l.players.length >= MIN ? begin(l) : (l.starts = 0); continue; }
    if (l.phase === 'end') {
      if (now >= l.ends) { l.phase = 'wait'; l.monster = null; l.players.forEach(p => p.role = null); l.starts = l.open && l.players.length >= MIN ? now + COUNTDOWN * 1000 : 0; cast(l, { t: 'lobbyback' }); lobbyInfo(l); }
      continue;
    }
    if (now >= l.ends) {
      if (l.phase === 'hide') { l.phase = 'hunt'; l.ends = now + ROUND * 1000; cast(l, { t: 'hunt', left: ROUND * 1000 }); }
      else { finish(l, 'survivors', 'Dawn is coming'); continue; }
    }
    const M = l.monster, alive = l.players.filter(p => p.role === 'survivor');
    // Voices near the monster give their owner a grey outline, visible to the monster only.
    const outlined = [];
    if (l.phase === 'hunt') for (const p of alive) {
      const d = Math.hypot(p.pos[0] - M.pos[0], p.pos[1] - M.pos[1], p.pos[2] - M.pos[2]);
      const shout = Math.max(0, Math.min(1, (p.loud - .35) / .5));
      if (p.loud >= VOICE.talk && d <= VOICE.radius + (VOICE.shoutRadius - VOICE.radius) * shout) p.heard = now;
      if (now - p.heard < VOICE.hold) outlined.push(p.id);
    }
    for (const p of alive) { // nobody can sit in a tree for ever
      const up = p.pos[1] - l.world.height(p.pos[0], p.pos[2]) > 2.4;
      p.high = up ? p.high + .05 : Math.max(0, p.high - .15);
      if (p.high > GRIP_SECS && !p.slip) { p.slip = true; send(p, { t: 'slip' }); }
      if (!up && p.slip) p.slip = false;
    }
    for (const v of l.players) {
      const ps = [];
      for (const q of l.players) {
        if (q === v || q.role === 'ghost' && v.role !== 'ghost') continue;
        if (v.role === 'monster' && l.phase === 'hide') continue;      // the monster's client is never told where people hid
        if (v.role !== 'ghost' && Math.hypot(q.pos[0] - v.pos[0], q.pos[2] - v.pos[2]) > VIEW) continue; // or anything too far to see
        ps.push([q.id, ...q.pos.map(n => +n.toFixed(2)), +q.yaw.toFixed(2), +q.pitch.toFixed(2), +q.hh.toFixed(2), q.flags | q.lost << 4, q.hands]);
      }
      send(v, { t: 'snap', n: now, left: l.ends - now, alive: alive.length, grip: Math.max(0, 1 - v.high / GRIP_SECS), ps, o: v.role === 'monster' ? outlined : [] });
    }
  }
}, 50);

/* ---------- player messages ---------- */
const fin = (n, a, b) => typeof n === 'number' && Number.isFinite(n) && n >= a && n <= b;
function move(p, m) {
  const l = p.lobby; if (!l || !p.role || !['hide', 'hunt'].includes(l.phase)) return;
  if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(n => fin(n, -500, 500)) || !fin(m.y, -100, 100) || !fin(m.i, -4, 4) || !fin(m.h, .1, 5)) return;
  const now = Date.now(), dt = Math.min(.5, (now - p.last) / 1000); p.last = now;
  p.loud = fin(m.l, 0, 1) ? m.l : 0;
  const [x, y, z] = m.p, kind = MONSTERS[l.kind];
  let ok = true;
  if (p.role !== 'ghost') {
    const top = p.role === 'monster' ? (p.form === 'human' ? HUMAN.run : kind.run) : HUMAN.run * legs(p.lost), d = Math.hypot(x - p.pos[0], z - p.pos[2]), g = l.world.height(x, z), up = y - g;
    p.budget = Math.min(2.5, p.budget + top * 1.2 * dt) - d;
    if (p.budget < 0) ok = false;                                         // speed or teleport hack
    if (Math.hypot(x, z) > RADIUS + 1.5 || up < -1.2) ok = false;         // out of bounds or underground
    if (y - p.pos[1] > 1.2 + 9 * dt) ok = false;
    if (p.lost & 3 && up > 2.8 && y > p.pos[1] + .05) ok = false;           // climbing needs two arms
    const mayClimb = p.role === 'survivor' || kind.climb;
    if (up > 2.8 && !(mayClimb && up < CLIMB_MAX + 2 && l.world.climbTree(x, z, 1.8))) ok = false; // flying
    if (p.role === 'monster' && l.phase === 'hide' && Math.hypot(x - l.world.caves[0].x, z - l.world.caves[0].z) > 2) ok = false;
  }
  if (!ok) { p.budget = Math.max(p.budget, .5); return send(p, { t: 'fix', p: p.pos }); }
  p.pos = [x, y, z]; p.yaw = m.y; p.pitch = m.i; p.hh = m.h; p.flags = m.f & 15;
  p.hands = Array.isArray(m.a) && m.a.length === 6 && m.a.every(n => fin(n, -5, 5)) ? m.a.map(n => +n.toFixed(2)) : null;
}
function swing(p) {
  const l = p.lobby, now = Date.now(); if (!l || p !== l.monster || l.phase !== 'hunt' || now - p.swing < 900) return;
  if (p.form === 'human' || now < p.shiftEnd) return;                       // no claws in a borrowed body
  p.swing = now; cast(l, { t: 'swing' });
  const k = MONSTERS[l.kind];
  const near = l.players.filter(q => q.role === 'survivor' && now >= q.safe).map(q => ({ q, dx: q.pos[0] - p.pos[0], dz: q.pos[2] - p.pos[2], dy: q.pos[1] - p.pos[1] })).map(o => ({ ...o, d: Math.hypot(o.dx, o.dz) })).sort((a, b) => a.d - b.d);
  for (const { q, dx, dz, dy, d } of near) {
    const facing = d < .8 || (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > .35;
    if (d > k.reach || !facing || dy > k.reachY || dy < -3 || l.world.blocked(p.pos[0], p.pos[2], q.pos[0], q.pos[2])) continue;
    if (++q.hits < HITS) {
      // Looking down goes for a leg, otherwise an arm. The nearer side goes first.
      const aim = p.pos[1] + k.eye + Math.tan(Math.max(-1.4, Math.min(1.4, p.pitch))) * Math.max(d, .5) - q.pos[1], low = aim < q.hh * .5;
      const side = -dx * Math.cos(q.yaw) + dz * Math.sin(q.yaw) < 0 ? 0 : 1; // 0 = the victim's left
      const order = low ? [4 << side, 8 >> side, 1 << side, 2 >> side] : [1 << side, 2 >> side, 4 << side, 8 >> side], limb = order.find(b => !(q.lost & b));
      q.lost |= limb; q.safe = now + 2500;
      if (q.lost & 3 && q.pos[1] - l.world.height(q.pos[0], q.pos[2]) > 1) send(q, { t: 'slip' });
      cast(l, { t: 'rip', id: q.id, name: q.acc.name, limb, lost: q.lost, pos: q.pos, from: p.pos });
      break;
    }
    q.role = 'ghost'; q.loud = 0; p.catches++; l.caught++;
    cast(l, { t: 'caught', id: q.id, name: q.acc.name, pos: q.pos, lost: q.lost, yaw: q.yaw, from: p.pos });
    if (!l.players.some(s => s.role === 'survivor')) finish(l, 'monster', 'Nobody made it out');
    break;
  }
}
// The Wendigo puts on, or tears off, the look of one of the survivors.
function shift(p) {
  const l = p.lobby, now = Date.now(); if (!l || p !== l.monster || l.phase !== 'hunt' || !MONSTERS[l.kind].shift || now < p.shiftEnd + SHIFT_REST) return;
  p.shiftEnd = now + SHIFT_MS; p.form = p.form === 'human' ? 'monster' : 'human';
  if (p.form === 'human') { const far = l.players.filter(q => q.role === 'survivor').sort((a, b) => Math.hypot(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) - Math.hypot(a.pos[0] - p.pos[0], a.pos[2] - p.pos[2]))[0]; p.as = { id: far.id, name: far.acc.name, suit: far.acc.suit }; }
  cast(l, { t: 'shift', to: p.form, as: p.as, ms: SHIFT_MS });
}
const on = {
  quick: p => { if (p.lobby) return; join(p, [...lobbies.values()].filter(l => l.open && l.phase === 'wait' && l.players.length < MAX).sort((a, b) => b.players.length - a.players.length)[0] || newLobby(true)); },
  create: (p, m) => { if (!p.lobby) join(p, newLobby(!!m.open)); },
  join: (p, m) => { if (!p.lobby) join(p, lobbies.get(String(m.code).toUpperCase())); },
  leave: p => { leave(p); send(p, { t: 'left' }); },
  start: p => { const l = p.lobby; if (l?.phase === 'wait' && l.players[0] === p) l.players.length >= MIN ? begin(l) : send(p, { t: 'err', m: 'You need at least 2 players' }); },
  s: move, swing, shift,
  rtc: (p, m) => { const q = p.lobby?.players.find(q => q.id === m.to); if (q) send(q, { t: 'rtc', from: p.id, d: m.d }); },
  claim: p => { if (p.acc.daily === today()) return; p.acc.daily = today(); pay(p, PAY.daily); me(p); },
  buy: (p, m) => { const k = Object.hasOwn(MONSTERS, m.id) && MONSTERS[m.id]; if (!k || p.acc.owned.includes(m.id)) return; if (p.acc.dc < k.price) return send(p, { t: 'err', m: 'Not enough Dread Coins' }); pay(p, -k.price); p.acc.owned.push(m.id); p.acc.monster = m.id; me(p); },
  equip: (p, m) => { if (p.acc.owned.includes(m.id)) { p.acc.monster = m.id; dirty = true; me(p); } },
  profile: (p, m) => { if (m.name !== undefined) p.acc.name = cleanName(m.name) || p.acc.name; if (Number.isInteger(m.suit) && m.suit >= 0 && m.suit < SUITS) p.acc.suit = m.suit; dirty = true; me(p); if (p.lobby?.phase === 'wait') lobbyInfo(p.lobby); }
};
const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
wss.on('connection', ws => {
  let p = null, count = 0, windowAt = Date.now(); ws.alive = true;
  ws.on('pong', () => ws.alive = true); ws.on('error', () => {});
  ws.on('message', raw => {
    const now = Date.now(); if (now - windowAt > 1000) { windowAt = now; count = 0; } if (++count > 200) return ws.close(1008, 'Too many messages');
    let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
    if (!p) {
      if (m.t !== 'hello') return;
      let token = typeof m.token === 'string' && db[sha(m.token)] ? m.token : null;
      if (!token) { token = crypto.randomBytes(24).toString('hex'); db[sha(token)] = { name: 'Survivor' + crypto.randomInt(100, 999), dc: 0, owned: ['stalker'], monster: 'stalker', suit: 0, daily: '' }; dirty = true; }
      const id = sha(token); online.get(id)?.ws.close(4001, 'Signed in elsewhere');
      p = { ws, id: nextId++, key: id, acc: db[id], lobby: null }; online.set(id, p);
      send(p, { t: 'welcome', token, ice: ICE }); return me(p);
    }
    if (Object.hasOwn(on, m.t)) on[m.t](p, m);
  });
  ws.on('close', () => { if (!p) return; leave(p); if (online.get(p.key) === p) online.delete(p.key); });
});
setInterval(() => wss.clients.forEach(w => { if (!w.alive) return w.terminate(); w.alive = false; w.ping(); }), 30000);
const upgrade = (req, s, h) => {
  let same = true; if (req.headers.origin) try { same = new URL(req.headers.origin).host === req.headers.host; } catch { same = false; }
  if (!same) return s.destroy(); wss.handleUpgrade(req, s, h, ws => wss.emit('connection', ws));
};

/* ---------- start ---------- */
const PORT = num('PORT', 3000);
http.createServer(serve).on('upgrade', upgrade).listen(PORT, async () => {
  console.log(`\nTHE STALKED\n  This computer:  http://localhost:${PORT}`);
  if (process.env.PORT) return; // a hosting service adds https itself
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
  const C = path.join(DATA, 'cert.json'); let pem = fs.existsSync(C) ? JSON.parse(fs.readFileSync(C, 'utf8')) : null;
  if (!pem || String(pem.ips) !== String(ips)) {
    const { default: ss } = await import('selfsigned');
    const g = ss.generate([{ name: 'commonName', value: 'the-stalked.local' }], { days: 365, keySize: 2048, algorithm: 'sha256', extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...ips.map(ip => ({ type: 7, ip }))] }] });
    pem = { key: g.private, cert: g.cert, ips }; fs.writeFileSync(C, JSON.stringify(pem), { mode: 0o600 });
  }
  https.createServer({ key: pem.key, cert: pem.cert }, serve).on('upgrade', upgrade).listen(3443, () => {
    ips.forEach(ip => console.log(`  Headset on the same Wi-Fi:  https://${ip}:3443`));
    console.log('  (The headset shows a certificate warning the first time: choose Advanced, then Proceed.)\n');
  });
});
