const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { transform, unpatch, EDITS, HELPER } = require('../tools/patch-peek-path.cjs');
const DIRS = ['app/site/next/js', 'app/site/_assets/r20261021-1/next/js'];
const read = (dir, name) => fs.readFileSync(path.join(__dirname, '..', dir, name), 'utf8');

for (const name of Object.keys(EDITS)) {
  test(`${name}: both copies carry the peek route patch, and re-running it changes nothing`, () => {
    const s = read(DIRS[0], name);
    assert.equal(read(DIRS[1], name), s);
    assert.equal(transform(name, s), s);
    assert.equal(transform(name, unpatch(name, s)), s);
  });
  test(`${name}: the patched bundle still parses as a module`, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aim-peek-path-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, name.replace(/\.js$/, '.mjs')); fs.writeFileSync(file, read(DIRS[0], name));
    const run = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
  });
}
test('the aid is listed, labelled, translated, and off by default in Easy and other drills', () => {
  const s = read(DIRS[0], 'OkAdunfX.js');
  assert.ok(s.includes('fa=["killOrder","aimLine","nextBotXray","peekPath","minimapBots"]'));
  assert.ok(s.includes('rs={headLines:!1,killOrder:!1,aimLine:!1,nextBotXray:!1,peekPath:!1,minimapBots:!1}'));
  assert.ok(s.includes('/* peek-path-v1: off until asked for */peekPath:!1},other:rs}'));
  assert.ok(s.includes('peekPath:!0,minimapBots:!0}'), '"All on" includes it');
  assert.ok(s.includes('peekPath:{label:"Peek route",hint:"'));
  const hint = EDITS['OkAdunfX.js'].find(([a]) => a.startsWith('minimapBots:{label'))[1].match(/hint:"([^"]+)"/)[1];
  for (const f of ['ja', 'ko', 'ru', 'zh']) {
    const strings = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'i18n', f + '.json'), 'utf8'));
    assert.ok(strings['Peek route'], f + ': label');
    assert.ok(strings[hint], f + ': hint');
  }
});

// The route planner on a made-up map, with the real heap and Dijkstra from the bundle.
const bundle = read(DIRS[0], 'OkAdunfX.js');
const slice = (from, to) => { const a = bundle.indexOf(from), b = bundle.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return bundle.slice(a, b); };
const dy = new Function(slice('class dy{', 'function Ei(') + 'return dy;')();
const _i = new Function('dy', slice('function _i(', 'const Vo=') + 'return _i;')(dy);
const { plan: peekPlan, smooth } = new Function('dy', '_i', HELPER + 'return { plan: __aimPeekPlan, smooth: __ppSmooth };')(dy, _i);
const run = gen => { for (;;) { const r = gen.next(); if (r.done) return r.value; } };
const EYE = 1.6;
// Free space on a 0.5 m grid: a corridor x 0..6, z 0..10 opening north into a room x -14..20, z 10..16.
// The walls either side of the corridor block sight; bots stand in the room behind those corners.
function world(solids) {
  const blocked = (x, z) => x < -14 || x >= 20 || z < 0 || z >= 16 || solids.some(r => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1);
  const S = 0.5, xs = [], zs = [], id = new Map();
  for (let x = -14 + S / 2; x < 20; x += S) for (let z = S / 2; z < 16; z += S) if (!blocked(x, z)) { id.set(`${x},${z}`, xs.length); xs.push(x); zs.push(z); }
  const n = xs.length, out = Array.from({ length: n }, () => []);
  for (let v = 0; v < n; v++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const w = id.get(`${xs[v] + dx * S},${zs[v] + dz * S}`);
    if (w === undefined || (dx && dz && (id.get(`${xs[v] + dx * S},${zs[v]}`) === undefined || id.get(`${xs[v]},${zs[v] + dz * S}`) === undefined))) continue;
    out[v].push([w, Math.hypot(dx, dz) * S / 5.4]);
  }
  const csr = lists => { const start = new Int32Array(n + 1), to = [], cost = []; lists.forEach((l, v) => { start[v + 1] = start[v] + l.length; for (const [w, c] of l) to.push(w), cost.push(c); }); return [start, Int32Array.from(to), Float64Array.from(cost)]; };
  const rev = Array.from({ length: n }, () => []); out.forEach((l, v) => l.forEach(([w, c]) => rev[w].push([v, c])));
  const [edgeStart, edgeTo, edgeCost] = csr(out), [revStart, revFrom, revCost] = csr(rev);
  const G = { count: n, x: Float64Array.from(xs), y: new Float64Array(n), z: Float64Array.from(zs), edgeStart, edgeTo, edgeCost, revStart, revFrom, revCost };
  const node = (x, z) => { let b = -1, d = Infinity; for (let v = 0; v < n; v++) { const e = Math.hypot(xs[v] - x, zs[v] - z); if (e < d) d = e, b = v; } return b; };
  // 2D sight: the segment must not cross any solid block.
  const sight = (a, b) => solids.every(r => !segHitsBox(a.x, a.z, b.x, b.z, r));
  return { G, node, sight };
}
function segHitsBox(x0, z0, x1, z1, r) {
  let t0 = 0, t1 = 1; const dx = x1 - x0, dz = z1 - z0;
  for (const [p, q] of [[-dx, x0 - r.x0], [dx, r.x1 - x0], [-dz, z0 - r.z0], [dz, r.z1 - z0]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p; if (p < 0) { if (t > t1) return false; t0 = Math.max(t0, t); } else { if (t < t0) return false; t1 = Math.min(t1, t); }
  }
  return t0 < t1;
}
const EAST = { x0: 6, x1: 20, z0: 0, z1: 10 }, WEST = { x0: -14, x1: 0, z0: 0, z1: 10 };
const head = (x, z) => ({ x, y: EYE, z });
const eyeOf = (G, v) => ({ x: G.x[v], y: EYE, z: G.z[v] });
const sees = (w, v, h) => w.sight(eyeOf(w.G, v), h) || w.sight(eyeOf(w.G, v), { ...h, y: h.y - 0.35 });
// Where the plain shortest walk towards the bot first sees it (what the kill order planner's route does).
function firstSightOnShortestWalk(w, from, h) {
  const target = w.node(h.x, h.z), f = _i(w.G, [target]);
  for (let v = from, i = 0; i < 9999; v = f.next[v], i++) if (sees(w, v, h)) return v;
  throw new Error('never sees the bot');
}

test('one bot behind a corner: the swing goes wide instead of hugging the corner', () => {
  const w = world([EAST, WEST]), { G } = w, bot = head(18, 13), start = w.node(5.25, 0.75);
  const [leg] = run(peekPlan(G, w.sight, EYE, start, [{ id: 'a', head: bot, from: -1 }], new Map()));
  assert.equal(leg.path[0], start);
  assert.equal(leg.path.at(-1), leg.spot);
  assert.ok(sees(w, leg.spot, bot), 'the spot opens the angle');
  for (const v of leg.path.slice(0, -1)) assert.ok(!sees(w, v, bot), 'hidden until the swing');
  const corner = (v) => Math.hypot(G.x[v] - 6, G.z[v] - 10);
  const tight = firstSightOnShortestWalk(w, start, bot);
  assert.ok(corner(leg.spot) > corner(tight) + 1.5, `wide: ${corner(leg.spot).toFixed(2)} m from the corner vs ${corner(tight).toFixed(2)} m on the shortest walk`);
  assert.ok(leg.corner && Math.hypot(leg.corner.x - 6, leg.corner.z - 10) < 0.6, 'the pre-aim dot sits on the corner edge');
  assert.equal(leg.corner.y, bot.y, 'at head height');
});

test('two bots: each swing opens exactly one, and the walk there stays hidden from both', () => {
  const w = world([EAST, WEST]), { G } = w, bots = [{ id: 'east', head: head(18, 13), from: -1 }, { id: 'west', head: head(-12, 13), from: -1 }];
  const legs = run(peekPlan(G, w.sight, EYE, w.node(3, 0.75), bots, new Map()));
  assert.deepEqual(legs.map(l => l.id), ['east', 'west']);
  legs.forEach((leg, k) => {
    assert.ok(!leg.forced);
    assert.ok(sees(w, leg.spot, bots[k].head), `${leg.id}: spot opens its angle`);
    for (const later of bots.slice(k + 1)) assert.ok(!sees(w, leg.spot, later.head), `${leg.id}: spot keeps ${later.id} hidden`);
    for (const v of leg.path.slice(0, -1)) for (const b of bots.slice(k)) assert.ok(!sees(w, v, b.head), `${leg.id}: hidden on the way`);
    if (k) assert.equal(leg.path[0], legs[k - 1].spot, 'legs join up');
  });
});

test('a bot already in view needs no walk, and one that cannot be opened alone falls back to the planner spot', () => {
  const w = world([EAST]), { G } = w, start = w.node(3, 5);
  const open = run(peekPlan(G, w.sight, EYE, start, [{ id: 'x', head: head(3, 14), from: -1 }], new Map()));
  assert.deepEqual(open[0].path, [start]);
  // Two bots on the same spot: every spot that sees the first sees the second too.
  const target = w.node(10, 13);
  const [first] = run(peekPlan(G, w.sight, EYE, start, [{ id: 'a', head: head(18, 13), from: target }, { id: 'b', head: head(18, 13), from: -1 }], new Map()));
  assert.ok(first.forced);
  assert.equal(first.spot, target);
});

test('sight checks are cached per bot across re-plans', () => {
  const w = world([EAST, WEST]), cache = new Map(); let calls = 0;
  const sight = (a, b) => (calls++, w.sight(a, b));
  const bots = [{ id: 'east', head: head(18, 13), from: -1 }];
  run(peekPlan(w.G, sight, EYE, w.node(3, 0.75), bots, cache));
  const firstRun = calls; calls = 0;
  run(peekPlan(w.G, sight, EYE, w.node(3, 0.75), bots, cache));
  assert.ok(calls < firstRun / 3, `re-plan used ${calls} sight checks vs ${firstRun}`);
});

test('line smoothing keeps both ends', () => {
  const pts = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }];
  const s = smooth(pts);
  assert.deepEqual(s[0], pts[0]); assert.deepEqual(s.at(-1), pts[2]);
  assert.ok(s.length > pts.length);
});
