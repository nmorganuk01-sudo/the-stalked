// Plays accelerated rounds against a real server with three fake players. Run: npm test
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { WebSocket } from 'ws';
import { makeWorld } from '../shared/world.js';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stalked-')), PORT = 3999;
const boot = () => spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HIDE_SECS: 1, ROUND_SECS: 5, COUNTDOWN_SECS: 1 }, stdio: 'ignore' });
let srv = boot(), fails = 0; const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, n) => { console.log((c ? 'ok    ' : 'FAIL  ') + n); if (!c) fails++; };
const client = token => new Promise(res => {
  const ws = new WebSocket(`ws://localhost:${PORT}`), c = { ws, log: [], send: m => ws.send(JSON.stringify(m)), last: t => c.log.filter(m => m.t === t).at(-1) };
  ws.on('open', () => c.send({ t: 'hello', token })); ws.on('message', d => { const m = JSON.parse(d); c.log.push(m); if (m.t === 'me') res(c); });
});
const pose = (p, l = 0, y = 0) => ({ t: 's', p, y, i: 0, h: 1.6, f: 0, l, a: null });
try {
  await wait(700);
  const A = await client(), B = await client(), C = await client(), all = [A, B, C];
  A.send({ t: 'claim' }); A.send({ t: 'claim' }); A.send({ t: 'buy', id: 'reaper' }); await wait(100);
  ok(A.last('me').dc === 100, 'daily reward pays 100 DC once'); ok(A.last('err')?.m.includes('Not enough'), 'shop refuses an unaffordable monster');
  all.forEach(c => c.send({ t: 'quick' })); await wait(100);
  ok(new Set(all.map(c => c.last('lobby').code)).size === 1, 'matchmaking puts everyone in one lobby');
  await wait(1200);
  const mon = all.find(c => c.last('round').role === 'monster'), sur = all.filter(c => c !== mon), W = makeWorld(A.last('round').seed), cave = W.caves[0];
  ok(sur.length === 2, 'exactly one random monster'); ok(mon.last('snap').ps.length === 0, 'monster is not told hiding positions');
  const s0 = sur[0].last('round').pos; sur[0].send(pose([s0[0] + 60, s0[1], s0[2]])); await wait(80); ok(!!sur[0].last('fix'), 'teleport is rejected');
  sur[0].send(pose([s0[0], s0[1] + 5, s0[2]])); await wait(50); ok(sur[0].log.filter(m => m.t === 'fix').length > 1, 'flying is rejected');
  await wait(900); ok(!!mon.last('hunt'), 'monster released after the hide phase');
  // walk the monster to the survivors at a legal speed
  const walk = async (c, from, to, stop) => { let [x, z] = from; for (;;) { const dx = to[0] - x, dz = to[1] - z, d = Math.hypot(dx, dz); if (d < stop) return [x, z]; const s = Math.min(.28, d); x += dx / d * s; z += dz / d * s; c.send(pose([x, W.height(x, z), z])); await wait(50); } };
  const t = Math.hypot(cave.x, cave.z); console.log('      (cave is ' + t.toFixed(0) + ' m away)');
  await wait(5600);
  ok(A.last('end').winner === 'survivors', 'survivors win when the timer runs out'); const r0 = A.last('end').rows;
  ok(r0.filter(r => r.role === 'survivor').every(r => r.dc === 175) && r0.find(r => r.role === 'monster').dc === 25, 'survival pays out');
  srv.kill(); await wait(300);
  // Saved progress survives a restart, then a longer round to test voice and catching.
  srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HIDE_SECS: 1, ROUND_SECS: 60 }, stdio: 'ignore' }); await wait(700);
  const before = A.last('me').dc, D = await client(A.last('welcome').token), E = await client();
  ok(D.last('me').dc === before && before > 100, 'coins are saved across a restart');
  D.send({ t: 'create', open: false }); await wait(50); E.send({ t: 'join', code: D.last('lobby').code }); await wait(50); D.send({ t: 'start' }); await wait(1300);
  const m2 = D.last('round').role === 'monster' ? D : E, s2 = m2 === D ? E : D, W2 = makeWorld(D.last('round').seed), c2 = W2.caves[0], sp = s2.last('round').pos;
  let [x, z] = [c2.x, c2.z]; while (Math.hypot(sp[0] - x, sp[2] - z) > 2.6) { const dx = sp[0] - x, dz = sp[2] - z, d = Math.hypot(dx, dz); x += dx / d * .27; z += dz / d * .27; m2.send(pose([x, W2.height(x, z), z], 0, Math.atan2(-dx, -dz))); await wait(50); }
  await wait(100); ok(m2.last('snap').o.length === 0, 'a silent survivor has no outline');
  s2.send(pose(sp, .3)); await wait(150); ok(m2.last('snap').o.length === 1, 'talking within 3 m gives an outline'); ok(s2.last('snap').o.length === 0, 'survivors are not told about outlines');
  s2.send(pose(sp, 0)); await wait(2700); ok(m2.last('snap').o.length === 0, 'outline fades after going quiet');
  const dx = sp[0] - x, dz = sp[2] - z; m2.send(pose([x + dx * .4, W2.height(x + dx * .4, z + dz * .4), z + dz * .4], 0, Math.atan2(-dx, -dz))); await wait(60); m2.send({ t: 'swing' }); await wait(100);
  ok(s2.last('rip')?.limb < 4 && !s2.last('caught'), 'first hit tears off an arm but does not kill');
  m2.send({ t: 'swing' }); await wait(950); m2.send({ t: 'swing' }); await wait(80); ok(s2.log.filter(m => m.t === 'rip').length === 1, 'a wounded survivor gets a moment to run');
  const here = [x + dx * .4, W2.height(x + dx * .4, z + dz * .4), z + dz * .4], down = { ...pose(here, 0, Math.atan2(-dx, -dz)), i: -1 }; await wait(1700); m2.send(down); await wait(60); m2.send({ t: 'swing' }); await wait(100);
  ok(s2.last('rip').limb > 3 && s2.log.filter(m => m.t === 'rip').length === 2, 'looking down tears off a leg'); await wait(150); ok(m2.last('snap').ps[0][7] >> 4 === s2.last('rip').lost, 'lost limbs are shown to other players');
  s2.send(pose([sp[0], sp[1], sp[2]])); await wait(100); const fx = s2.log.filter(m => m.t === 'fix').length; let q = [...sp]; for (let i = 0; i < 40; i++) { q[0] += .235; s2.send(pose([q[0], W2.height(q[0], q[2]), q[2]])); await wait(50); } ok(s2.log.filter(m => m.t === 'fix').length > fx, 'one leg cannot sprint at full speed');
  m2.send({ t: 'shift' }); await wait(80); ok(!m2.last('shift'), 'only the Wendigo can shapeshift');
  const v = s2.last('fix').p; let [mx, mz] = [here[0], here[2]]; for (let i = 0; i < 200 && Math.hypot(v[0] - mx, v[2] - mz) > 1.2; i++) { const ex = v[0] - mx, ez = v[2] - mz, d = Math.hypot(ex, ez); mx += ex / d * .25; mz += ez / d * .25; m2.send(pose([mx, W2.height(mx, mz), mz], 0, Math.atan2(-ex, -ez))); await wait(50); }
  await wait(900); m2.send({ t: 'swing' }); await wait(120); ok(!!s2.last('caught'), 'the third hit kills'); ok(s2.last('end')?.winner === 'monster', 'monster wins when everyone is dead');
  ok(m2.last('end').rows.find(r => r.role === 'monster').dc === 200, 'monster is paid for the catch and the win');
  // Old accounts and the Wendigo's disguise
  srv.kill(); await wait(400); const f = path.join(dir, 'players.json'), db = JSON.parse(fs.readFileSync(f)); for (const a of Object.values(db)) { a.owned = ['stalker', 'crawler', 'wraith']; a.monster = 'crawler'; } fs.writeFileSync(f, JSON.stringify(db));
  srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HIDE_SECS: 1, ROUND_SECS: 60 }, stdio: 'ignore' }); await wait(700); const X = await client(D.last('welcome').token), Y = await client(E.last('welcome').token);
  ok(X.last('me').monster === 'wendigo' && X.last('me').owned.join() === 'stalker,wendigo,reaper', 'owners of the old monsters keep the new ones');
  X.send({ t: 'create', open: false }); await wait(50); Y.send({ t: 'join', code: X.last('lobby').code }); await wait(50); X.send({ t: 'start' }); await wait(1300); const wm = X.last('round').role === 'monster' ? X : Y, ws = wm === X ? Y : X;
  ws.send({ t: 'shift' }); wm.send({ t: 'shift' }); await wait(100); ok(ws.last('shift')?.to === 'human' && ws.last('shift').as.name === ws.last('me').name, 'the Wendigo takes a survivor\'s look'); wm.send({ t: 'swing' }); await wait(80); ok(!ws.last('swing'), 'it cannot attack in disguise'); wm.send({ t: 'shift' }); await wait(80); ok(ws.log.filter(m => m.t === 'shift').length === 1, 'it cannot change back instantly'); await wait(6700); wm.send({ t: 'shift' }); await wait(80); ok(ws.last('shift').to === 'monster', 'it can turn back');
} catch (e) { console.error(e); fails++; }
srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
