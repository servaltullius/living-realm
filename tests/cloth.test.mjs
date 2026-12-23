// 치마가 다리에 걸리지 않는지 본다. 실제 걸음과 몸과 천을 그래픽 카드 없이 돌린다.
//   node --test tests/cloth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { Wear } from '../src/human/wear.js';
import { HERO } from '../src/human/looks.js';
import { BONE, BONES, REST, skinWeights } from '../src/human/skeleton.js';
import { toHung } from '../src/human/belt.js';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { buildTrees } from '../src/world/trees.js';
import { heightAt } from '../src/world/terrain.js';
import { Random, noise2 } from '../src/core/random.js';
import { Space } from '../src/game/space.js';
import { Folk } from '../src/game/folk.js';
import { Village } from '../src/sim/village.js';

const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true });
const flat = () => 0; let clock = 0;
const wind = (x, y, z, w) => { const k = 0.55 + 0.75 * noise2(clock * 0.55, x * 0.05 + z * 0.05, 11); w[0] = 0.75 * k; w[1] = 0; w[2] = -0.66 * k; }, air = { wind, floor: flat }; // 게임의 바람처럼 세졌다 약해진다

/** 두 배 넘게 늘어난 실의 수. 치마가 다리에 걸리면 걸린 자락이 길게 당겨진다. */
const torn = ({ x, a, b, rest, rows, cols }) => { let n = 0; for (let k = 0; k < (rows - 1) * cols * 2; k++) { const i = a[k], j = b[k]; if (Math.hypot(x[i] - x[j], x[i + 1] - x[j + 1], x[i + 2] - x[j + 2]) > 2 * rest[k]) n++; } return n; };

/** 치마를 입은 사람을 걷거나 뛰게 한 뒤 멈춰 세우고, 걸린 실의 수를 돌려준다. pace(t)는 빠르기(m/s), frame(t)는 한 장의 시간(초), coarse(t)는 천을 성기게 셈하는 정도다. */
function walk(look, { seconds, pace, frame, coarse = () => 1 }) {
  const person = new Person({ gpu: fake, renderer: fake }, look); person.wear = new Wear(person, look.cloth, look.wear.slots); const motion = new Motion(person), pos = [0, 0, 0]; motion.place(pos, 0, flat); const skirt = person.wear.sheets.find((s) => s.wrap).cloth; let v = 0;
  for (let t = 0; t < seconds;) { const dt = frame(t); t += dt; v += (pace(t) - v) * Math.min(1, dt * 5); if (v < 0.02) v = 0; pos[2] += v * dt; skirt.coarse = coarse(t); clock = t; motion.update(dt, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(dt, air); }
  return torn(skirt);
}

test('달리다가 화면이 느려져도 주인공의 치마가 다리에 걸리지 않는다', () => {
  for (const start of [1.5, 1.62, 1.74, 1.86]) for (const slow of [1 / 20, 1 / 22]) { const n = walk(HERO, { seconds: 7, pace: (t) => (t < 4 ? 4.3 : 0), frame: (t) => (t > start && t < start + 1 ? slow : 1 / 60) }); assert.ok(n < 3, `${start}초부터 1초 동안 ${Math.round(1 / slow)}장으로 느려진 뒤 실 ${n}개가 늘어났다`); }
});

/** 실제 마을의 주민들을 카메라 뒤에 두고 저녁을 보내게 한다. 치마가 0.5초보다 오래 걸려 있던 시간(초)을 사람마다 센다. */
async function evening(seconds, seed) {
  const world = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake }, scene = { drawables: new Set(), lights: [] }, town = buildBuildings(world, scene, heightAt), props = buildProps(world, scene, heightAt), trees = await buildTrees(world, scene, heightAt);
  const ground = (x, z) => Math.max(heightAt(x, z), town.floorAt(x, z)), space = new Space({ heightAt: ground }).add([...town.colliders, ...props.colliders, ...trees.colliders]), village = new Village({ doors: town.doors, seats: props.seats, colliders: space.solids, seed }); Person.create = async (w, extractor, look) => { const p = new Person(w, look); if (look.cloth) p.wear = new Wear(p, look.cloth, look.wear.slots); return p; };
  const folk = await Folk.create(world, null, village, ground), view = { position: [0, 5, 400], forward: [0, 0, 1] }, caught = {}, since = {}, dt = 1 / 60;
  for (let n = 0; n < seconds * 60; n++) {
    village.update(dt, { pos: [400, 400], yaw: 0, speed: 0 }); folk.update(dt, view, scene, { wind, floor: ground }); clock += dt; if (n % 6) continue;
    for (const { data, person } of folk.list) { const skirt = data.visible && person.wear?.sheets.find((s) => s.wrap)?.cloth; if (!skirt || torn(skirt) < 4) { since[data.id] = 0; continue; } if ((since[data.id] = (since[data.id] ?? 0) + 0.1) > 0.5) caught[data.id] = +((caught[data.id] ?? 0) + 0.1).toFixed(1); }
  }
  return caught;
}

test('카메라 뒤에서 저녁을 보낸 주민의 치마도 다리에 걸리지 않는다', async () => { assert.deepEqual(await evening(120, 7), {}); });

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const GEAR = [['칼집', 'sheath', 'L', 1], ['주머니', 'pouch', 'R', -1]];

/** 주인공이 조작에 따라 방향을 틀고 걷고 뛰고 멈추게 하며 치마와 허리에 찬 것을 지켜본다. 망토는 빼고 셈한다. */
function stroll(seconds, seed) {
  const R = new Random(seed), person = new Person({ gpu: fake, renderer: fake }, HERO), motion = new Motion(person, HERO.motion), pos = [0, 0, 0], dt = 1 / 60; person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); person.wear.sheets.splice(1); person.wear.shell = null; motion.place(pos, 0, flat);
  const { x: X, cols, rows } = person.wear.sheets[0].cloth, seen = { frames: 0, slow: 0, flipped: 0, rested: 0, messy: 0, through: { 칼집: 0, 주머니: 0 }, arm: { 칼집: 0, 주머니: 0 } }; let v = 0, yaw = 0, spin = 0, want = 0, pace = 0, left = 0, still = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (left-- <= 0) { const k = R.next(); pace = k < 0.35 ? 0 : k < 0.65 ? 1.4 : 4.2; want = yaw + [0, 0.8, -0.8, 1.6, -1.6, 3.1][Math.floor(R.next() * 6)]; left = Math.floor(R.range(40, 200)); }
    // player.js가 몸을 돌리고 빠르기를 바꾸는 규칙이다
    const off = pace ? want - yaw : 0, most = lerp(v < 0.3 ? 5.2 : 3.8, 3.4, ramp(1.5, 4, v)), goal = pace * lerp(1, 0.12, ramp(0.7, 2.3, Math.abs(off))); spin = lerp(spin, clamp(off * 6.5, -most, most), 1 - Math.exp(-dt / 0.055)); yaw += spin * dt; v += clamp(goal - v, -lerp(3.6, 7, ramp(1.5, 3.5, v)) * dt, lerp(3, 3.4, ramp(1.4, 3, goal)) * dt);
    pos[0] += Math.sin(yaw) * v * dt; pos[2] += Math.cos(yaw) * v * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel: [Math.sin(yaw) * v, Math.cos(yaw) * v], yaw, ground: flat }); person.update(dt, air); still = v < 0.05 ? still + dt : 0; if (i % 3) continue; seen.frames++;
    const M = person.pose.matrices, into = (bone) => { const g = M.subarray(BONE[bone] * 12, BONE[bone] * 12 + 12), k = g[0] ** 2 + g[4] ** 2 + g[8] ** 2; return (w) => { const d = [w[0] - g[3], w[1] - g[7], w[2] - g[11]]; return [0, 1, 2].map((q) => 100 * (g[q] * d[0] + g[4 + q] * d[1] + g[8 + q] * d[2]) / k); }; }, all = (f) => Array.from({ length: cols * rows }, (_, k) => f(X.subarray(k * 3))), hips = all(into('hips')), hem = Array.from({ length: cols }, (_, c) => X[((rows - 1) * cols + c) * 3 + 1]);
    if (v < 2) { seen.slow++; if (hem.filter((y, c) => y > X[(4 * cols + c) * 3 + 1] - 0.05).length >= 3) seen.flipped++; } // 뛸 때는 들린 무릎이 단을 높이 올린다
    if (still > 1) { seen.rested++; if (hips.some((p, k) => p[1] > hips[k % cols][1] + 1) || Math.max(...hem) - Math.min(...hem) > 0.12) seen.messy++; } // 허리띠 위로 올라탔거나 단이 들쭉날쭉하다
    for (const [name, bone, side, sign] of GEAR) {
      const inside = into(bone), P = all(inside); let deep = Infinity; for (let j = 0; j < rows - 1; j++) for (let c = 0; c < cols; c++) { const [a, b, d, e] = [[c, j], [(c + 1) % cols, j], [c, j + 1], [(c + 1) % cols, j + 1]].map(([u, w]) => P[u + w * cols]); if (a[0] * sign < 8) continue; for (let k = 0; k < 9; k++) { const s = (k % 3) / 3, t = Math.floor(k / 3) / 3; deep = Math.min(deep, toHung(bone, a.map((_, r) => (a[r] * (1 - s) + b[r] * s) * (1 - t) + (d[r] * (1 - s) + e[r] * s) * t))); } } if (deep < -0.3) seen.through[name]++;
      const at = (n) => { const o = BONE[n] * 12, r = REST[BONE[n]]; return inside([0, 4, 8].map((k) => M[o + k] * r[0] + M[o + k + 1] * r[1] + M[o + k + 2] * r[2] + M[o + k + 3])); }, E = at(`fore${side}`), W = at(`hand${side}`); let arm = Infinity; for (let u = 0; u <= 1.5; u += 0.125) arm = Math.min(arm, toHung(bone, E.map((q, k) => q + (W[k] - q) * u)) - 5 + 1.4 * Math.min(u, 1)); if (arm < -1.5) seen.arm[name]++; // 소매가 눌리는 만큼은 겹쳐도 된다
    }
  }
  return seen;
}

for (const seed of [1, 2, 6]) test(`방향을 틀고 뛰고 멈춰도 치마가 걸리지 않고, 허리에 찬 것이 치마와 팔을 뚫지 않는다(씨 ${seed})`, () => {
  const s = stroll(45, seed), part = (n, all) => n / all, say = (n, all) => `${(100 * n / all).toFixed(1)}%`; assert.ok(s.rested > 60, `멈춰 선 장이 모자란다(${s.rested})`);
  assert.equal(s.messy, 0, `멈춰 선 지 1초가 넘었는데 ${s.rested}장 가운데 ${s.messy}장에서 치맛자락이 걸려 있다`); assert.ok(part(s.flipped, s.slow) < 0.01, `천천히 움직인 장의 ${say(s.flipped, s.slow)}에서 치맛단이 뒤집혀 있다`);
  for (const name of ['칼집', '주머니']) { assert.ok(part(s.through[name], s.frames) < 0.03, `${say(s.through[name], s.frames)}의 장에서 ${name}이(가) 치마를 뚫는다`); assert.ok(part(s.arm[name], s.frames) < 0.06, `${say(s.arm[name], s.frames)}의 장에서 팔이 ${name}와(과) 겹친다`); }
});

test('칼과 주머니는 저마다의 뼈를, 팔토시는 팔을 따라 움직인다', () => {
  const trunk = ([b]) => ['hips', 'spine', 'chest', 'sheath', 'pouch'].includes(BONES[b].name), at = (n) => REST[BONE[n]]; let hung = 0, cuff = 0;
  for (const [name, bone, , sign] of GEAR) for (let x = 0.12; x < 0.28; x += 0.006) for (let y = 0.76; y < 1.09; y += 0.01) for (let z = -0.14; z < 0.13; z += 0.01) { const p = [x * sign, y, z], far = toHung(bone, p.map((v) => v * 100)); if (far > 0.2) continue; hung++; assert.deepEqual(skinWeights(p, 4).map(([b]) => BONES[b].name), [bone], `${name}의 ${p.map((v) => v.toFixed(2))}가 다른 뼈를 따라간다`); }
  for (let t = 0; t < 0.46; t += 0.05) for (let a = 0; a < 6.28; a += 0.4) { const [E, W] = [at('foreL'), at('handL')], c = W.map((v, i) => v + (E[i] - v) * t), p = [c[0] + 0.052 * Math.cos(a), c[1] + 0.013 * Math.cos(a), c[2] + 0.052 * Math.sin(a)]; cuff++; assert.ok(!skinWeights(p, 4).some(trunk), `팔토시의 ${p.map((v) => v.toFixed(2))}가 몸통을 따라간다`); }
  assert.ok(hung > 200 && cuff > 100, `본 점이 모자란다(${hung}, ${cuff})`);
});
