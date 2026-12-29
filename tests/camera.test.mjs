// 카메라가 지붕이나 벽 너머로 넘어가 주인공을 가리지 않는지, 막힐 때 튀지 않는지 본다. 실제 마을의 모양과 카메라를 그래픽 카드 없이 돌린다.
//   node --test tests/camera.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../src/world/building/kit.js';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { BUILDINGS } from '../src/world/layout.js';
import { heightAt } from '../src/world/terrain.js';
import { Random } from '../src/core/random.js';
import { Space } from '../src/game/space.js';
import { Camera } from '../src/game/camera.js';
import { bounds } from '../src/game/bounds.js';

const SIDE = 1600, TALL = 160, CELL = 0.1, filled = new Uint32Array((SIDE * SIDE * TALL) / 32), built = []; // 마을을 10cm 칸으로 나누어 면이 지나는 칸을 채운다
const cell = (x, y, z) => { const i = Math.floor((x + 80) / CELL), j = Math.floor((z + 80) / CELL), h = Math.floor((y + 3) / CELL); return i < 0 || j < 0 || h < 0 || i >= SIDE || j >= SIDE || h >= TALL ? -1 : (i * SIDE + j) * TALL + h; }, solid = (x, y, z) => { const k = cell(x, y, z); return k >= 0 && !!((filled[k >>> 5] >>> (k & 31)) & 1); };

/** 다 지은 모양 하나를 칸에 채운다. */
function fill(kit, { label, instances }) {
  const m = instances?.data; if (!m) return; const step = kit.buf.byteLength / kit.cap / 4, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const at = (i) => { const [a, b, c] = kit.f.subarray(i * step, i * step + 3), p = [0, 4, 8].map((r) => m[r] * a + m[r + 1] * b + m[r + 2] * c + m[r + 3]); p.forEach((v, q) => { lo[q] = Math.min(lo[q], v); hi[q] = Math.max(hi[q], v); }); return p; };
  for (let t = 0; t < kit.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((q) => at(kit.idx[t + q])), long = Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))), n = Math.max(1, Math.ceil(long / 0.07)); for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const k = cell(...a.map((x, q) => x + ((b[q] - x) * u + (c[q] - x) * v) / n)); if (k >= 0) filled[k >>> 5] |= 1 << (k & 31); } }
  built.push({ label, lo, hi });
}

const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true }), world = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake }, scene = { drawables: new Set(), lights: [] };
const build = Kit.prototype.build; Kit.prototype.build = function (w, kind, o) { fill(this, o); return build.call(this, w, kind, o); }; const town = buildBuildings(world, scene, heightAt), props = buildProps(world, scene, heightAt); Kit.prototype.build = build;
const ground = (x, z) => Math.max(heightAt(x, z), town.floorAt(x, z)), space = new Space({ heightAt: ground, open: bounds }).add([...town.colliders, ...props.colliders]).shield([...town.shields, ...props.shields]);
const look = (camera, pos, yaw, speed) => { camera.mine = 5; return camera.update(1 / 60, { pos, yaw, speed, sit: false }, { turn: [0, 0], zoom: 0, auto: 0 }).position; };

/** 카메라 자리에서 주인공의 상체로 다섯 줄을 그어 모두 막히면, 어느 건물이 가렸는지 돌려준다. 기둥처럼 가는 것은 몇 줄만 막는다. */
function hidden(eye, [x, y, z]) {
  const from = [x, y + 1.35, z], d = eye.map((v, i) => v - from[i]), far = Math.hypot(...d); if (far < 0.5) return null; const f = d.map((v) => v / far), flat = Math.hypot(f[0], f[2]) || 1, right = [f[2] / flat, 0, -f[0] / flat], up = [-f[1] * f[0], 1 - f[1] * f[1], -f[1] * f[2]]; let where = null;
  for (const [a, b] of [[0.2, 0], [-0.2, 0], [0, 0.25], [0, -0.35], [0, 0]]) { let hit = null; for (let t = 0.3; t < far && !hit; t += 0.05) { const k = 1 - (t / far) * 0.6, p = from.map((v, i) => v + f[i] * t + (right[i] * a + up[i] * b) * k); if (solid(...p)) hit = p; } if (!hit) return null; where = hit; }
  return built.filter((b) => where.every((v, i) => v > b.lo[i] - 0.1 && v < b.hi[i] + 0.1)).sort((a, b) => (a.hi[0] - a.lo[0]) * (a.hi[2] - a.lo[2]) - (b.hi[0] - b.lo[0]) * (b.hi[2] - b.lo[2]))[0]?.label ?? '?';
}

test('집 둘레 어디서 어느 쪽을 보아도 지붕과 벽이 주인공을 가리지 않는다', () => {
  const camera = new Camera(space), by = {}, near = built.filter((b) => BUILDINGS.some((q) => q.id === b.label)); let views = 0, blocked = 0;
  for (let gx = -60; gx <= 60; gx += 2.1) for (let gz = -75; gz <= 75; gz += 2.1) {
    if (!near.some((b) => gx > b.lo[0] - 3 && gx < b.hi[0] + 3 && gz > b.lo[2] - 3 && gz < b.hi[2] + 3)) continue; let p = [gx, gz]; for (let k = 0; k < 4; k++) p = space.push(...p, 0.3); if (Math.hypot(p[0] - gx, p[1] - gz) > 2.1) continue; const pos = [p[0], ground(...p), p[1]];
    for (let y = 0; y < 12; y++) for (const pitch of [0.13, 0.5, 0.85, 1.15]) for (const zoom of [2, 4.5, 9]) { camera.cut((y / 12) * Math.PI * 2); camera.pitch = pitch; camera.zoom = zoom; const by1 = hidden(look(camera, pos, 0, 0), pos); views++; if (by1) { blocked++; by[by1] = (by[by1] ?? 0) + 1; } }
  }
  assert.ok(views > 50000, `시선이 ${views}개뿐이다`); assert.ok(blocked / views < 0.004, `${views}개 가운데 ${blocked}개에서 주인공이 가렸다: ${JSON.stringify(by)}`); // 등불이나 난간 기둥이 카메라 바로 앞을 지나는 일은 남는다
});

test('처마 밑으로 들어서거나 벽 모서리를 돌 때 카메라가 튀지 않는다', () => {
  const R = new Random(99), jumps = [];
  for (let n = 0; n < 500; n++) {
    const b = R.pick(BUILDINGS), a = R.range(0, Math.PI * 2), d = R.range(3, 9), pitch = R.pick([0.15, 0.45, 0.8]), speed = R.pick([1.4, 4.2]), turn = R.pick([0, 0, 1.57, -1.57, 3.14]); let p = [b.at[0] + Math.cos(a) * d, b.at[1] + Math.sin(a) * d]; for (let k = 0; k < 12; k++) p = space.push(...p, 0.3);
    const yaw = Math.atan2(b.at[0] - p[0], b.at[1] - p[1]) + R.range(-1.3, 1.3), camera = new Camera(space); camera.cut(yaw + turn); camera.pitch = pitch; let was = null;
    for (let i = 0; i < 150; i++) { const q = space.push(p[0] + (Math.sin(yaw) * speed) / 60, p[1] + (Math.cos(yaw) * speed) / 60, 0.3), pace = Math.hypot(q[0] - p[0], q[1] - p[1]) * 60; p = q; const eye = [...look(camera, [p[0], ground(...p), p[1]], yaw, Math.min(speed, pace))]; if (was && i > 3) { const far = Math.hypot(...eye.map((v, k) => v - was[k])) - pace / 60; if (far > 1) jumps.push(`${b.id} (${p.map((v) => v.toFixed(1))}) ${far.toFixed(2)}m`); } was = eye; }
  }
  assert.ok(jumps.length < 15, `한 장에 1m 넘게 튄 것이 ${jumps.length}번이다: ${jumps.slice(0, 5).join(' | ')}`); assert.ok(!jumps.some((j) => +j.match(/([\d.]+)m$/)[1] > 2), jumps.join(' | '));
});

test('이야기할 때 기둥이나 벽이 상대의 얼굴을 가리지 않는다', () => { // 문 앞과 의자 앞에서 여러 쪽으로 마주 서 본다
  const spots = [...Object.values(town.doors).flatMap((d) => [0, 0.4, 0.8, 1.2].flatMap((out) => [-0.5, 0, 0.5].map((side) => ({ at: [d.pos[0] + Math.sin(d.yaw) * out + Math.cos(d.yaw) * side, d.pos[2] + Math.cos(d.yaw) * out - Math.sin(d.yaw) * side], yaw: d.yaw, high: 1.62 })))), ...props.seats.filter((s) => s.pos).map((s) => ({ at: [s.pos[0], s.pos[2]], yaw: s.yaw ?? 0, high: 1.2 }))], bad = []; let all = 0;
  for (const { at, yaw, high } of spots) for (const off of [-0.7, -0.35, 0, 0.35, 0.7]) {
    const p = space.push(at[0] + Math.sin(yaw + off) * 1.45, at[1] + Math.cos(yaw + off) * 1.45, 0.3), pos = [p[0], ground(...p), p[1]], partner = [at[0], ground(...at) + high, at[1]], far = Math.hypot(p[0] - at[0], p[1] - at[1]); if (far < 0.9 || far > 2.2) continue;
    const camera = new Camera(space); camera.cut(yaw + off + Math.PI); let eye; for (let i = 0; i < 180; i++) eye = camera.update(1 / 60, { pos, yaw: Math.atan2(at[0] - p[0], at[1] - p[1]), speed: 0, sit: false, partner }, { turn: [0, 0], zoom: 0, auto: 0 }).position; all++;
    const d = partner.map((v, k) => v - eye[k]), l = Math.hypot(...d); for (let t = 0.15; t < l - 0.4; t += 0.04) if (solid(...eye.map((v, k) => v + (d[k] / l) * t))) { bad.push(`${at.map((v) => v.toFixed(1))} ${off}`); break; }
  }
  assert.ok(all > 300, `자리가 ${all}곳뿐이다`); assert.ok(bad.length <= all * 0.004, `${all}곳 가운데 ${bad.length}곳에서 상대가 가렸다: ${bad.slice(0, 12).join(' | ')}`);
});
