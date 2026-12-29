// 치마가 다리에 걸리지 않는지 본다. 실제 걸음과 몸과 천을 그래픽 카드 없이 돌린다.
//   node --test tests/cloth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { Act } from '../src/human/act.js';
import { Wear } from '../src/human/wear.js';
import { HERO } from '../src/human/looks.js';
import { BONE, BONES, REST, FINGERS, HAND_AXES, skinWeights } from '../src/human/skeleton.js';
import { SWORD, toHung, carried } from '../src/human/belt.js';
import { bodyOf } from '../src/human/body.js';
import { NOWHERE, TRAVELLER } from './dressed.mjs';
import { forgeKnight } from '../src/human/armor/knight.js';
import { STUFF } from '../src/human/armor/forge.js';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { buildTrees } from '../src/world/trees.js';
import { heightAt } from '../src/world/terrain.js';
import { Random, noise2 } from '../src/core/random.js';
import { Space } from '../src/game/space.js';
import { Folk } from '../src/game/folk.js';
import { Village } from '../src/sim/village.js';
import { RUN } from '../src/game/player.js';
import { quatConj, quatRotate } from '../src/core/math.js';

/** 뼈 bone을 따르는 자리 w(m)를 쉬는 자세의 자리(cm)로 되돌린다. 체형 때문에 뼈마다 굵기와 길이의 배율이 다르다. */
const unposed = (M, bone, w) => { const o = BONE[bone] * 12, d = [0, 1, 2].map((r) => w[r] - M[o + r * 4 + 3]); return [0, 1, 2].map((q) => 100 * (M[o + q] * d[0] + M[o + 4 + q] * d[1] + M[o + 8 + q] * d[2]) / (M[o + q] ** 2 + M[o + 4 + q] ** 2 + M[o + 8 + q] ** 2)); };
const flat = () => 0; let clock = 0;
const wind = (x, y, z, w) => { const k = 0.55 + 0.75 * noise2(clock * 0.55, x * 0.05 + z * 0.05, 11); w[0] = 0.75 * k; w[1] = 0; w[2] = -0.66 * k; }, air = { wind, floor: flat }; // 게임의 바람처럼 세졌다 약해진다

/** 두 배 넘게 늘어난 실의 수. 치마가 다리에 걸리면 걸린 자락이 길게 당겨진다. */
const torn = ({ x, a, b, rest, rows, cols }) => { let n = 0; for (let k = 0; k < (rows - 1) * cols * 2; k++) { const i = a[k], j = b[k]; if (Math.hypot(x[i] - x[j], x[i + 1] - x[j + 1], x[i + 2] - x[j + 2]) > 2 * rest[k]) n++; } return n; };

/** 치마를 입은 사람을 걷거나 뛰게 한 뒤 멈춰 세우고, 걸린 실의 수를 돌려준다. pace(t)는 빠르기(m/s), frame(t)는 한 장의 시간(초), coarse(t)는 천을 성기게 셈하는 정도다. */
function walk(look, { seconds, pace, frame, coarse = () => 1 }) {
  const person = new Person(NOWHERE, look); person.wear = new Wear(person, look.cloth, look.wear.slots); const motion = new Motion(person), pos = [0, 0, 0]; motion.place(pos, 0, flat); const skirt = person.wear.sheets.find((s) => s.wrap).cloth; let v = 0;
  for (let t = 0; t < seconds;) { const dt = frame(t); t += dt; v += (pace(t) - v) * Math.min(1, dt * 5); if (v < 0.02) v = 0; pos[2] += v * dt; skirt.coarse = coarse(t); clock = t; motion.update(dt, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(dt, air); }
  return torn(skirt);
}

test('달리다가 화면이 느려져도 주인공의 치마가 다리에 걸리지 않는다', () => {
  for (const start of [1.5, 1.62, 1.74, 1.86]) for (const slow of [1 / 20, 1 / 22]) { const n = walk(HERO, { seconds: 7, pace: (t) => (t < 4 ? 4.3 : 0), frame: (t) => (t > start && t < start + 1 ? slow : 1 / 60) }); assert.ok(n < 3, `${start}초부터 1초 동안 ${Math.round(1 / slow)}장으로 느려진 뒤 실 ${n}개가 늘어났다`); }
});

/** 똑바로 달리는 나그네의 망토를 등 뒤에서 보고, 아랫단 두 모서리가 몸에 견줘 옆으로 움직이는 빠르기(m/s)를 장마다 모은다. */
function flick(seconds, start) {
  const person = new Person(NOWHERE, TRAVELLER); person.wear = new Wear(person, TRAVELLER.cloth, TRAVELLER.wear.slots); const motion = new Motion(person, TRAVELLER.motion), pos = [0, 0, 0], dt = 1 / 60, out = []; motion.place(pos, 0, flat); const { x, rows, cols } = person.wear.sheets.find((s) => !s.wrap).cloth, ends = [(rows - 1) * cols * 3, (rows * cols - 1) * 3]; let v = 0, was = null; clock = start;
  for (let n = 0; n < seconds * 60; n++) { clock += dt; v += (RUN - v) * Math.min(1, dt * 5); pos[2] += v * dt; motion.update(dt, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(dt, air); const now = ends.map((k) => x[k]); if (was && n > 120) out.push(Math.max(...now.map((u, i) => Math.abs(u - was[i]))) / dt); was = now; }
  return out;
}

/** 빠르기 speed(m/s)로 갈 때 기사의 치마가 엇갈린 허리띠 겉으로 나온 가장 큰 거리(cm). 골반에서 본 방향과 높이마다 띠와 천의 바깥 반지름을 견준다. */
function overBelt(speed) {
  const person = new Person(NOWHERE, HERO); person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); const motion = new Motion(person, { seed: 3, ...HERO.motion }), { cloth } = person.wear.sheets[0], { cols } = cloth, straps = new Set(['hips', 'spine', 'thighL', 'thighR'].map((n) => BONE[n])), pos = [0, 0, 0]; let most = -Infinity;
  const belt = forgeKnight(HERO.shape).verts.filter((v) => Object.keys(STUFF)[v.mat] === 'strap' && v.p[1] > 94 && v.p[1] < 105 && v.w.every(([b]) => straps.has(b))); assert.ok(belt.length > 500, `허리띠의 점이 ${belt.length}개뿐이다`); motion.place(pos, 0, flat);
  for (let i = 0; i < 240; i++) {
    pos[2] += speed / 60; clock += 1 / 60; motion.update(1 / 60, { pos: [...pos], vel: [0, speed], yaw: 0, ground: flat }); person.update(1 / 60, air); if (i < 120 || i % 10) continue;
    const M = person.pose.matrices, ring = new Map(), cell = (w) => { const [x, y, z] = unposed(M, 'hips', w); return [`${Math.round(Math.atan2(x, z + 1) * 30 / Math.PI)},${Math.round(y)}`, Math.hypot(x, z + 1)]; }, put = (b, q) => [0, 4, 8].map((r) => M[b * 12 + r] * q[0] + M[b * 12 + r + 1] * q[1] + M[b * 12 + r + 2] * q[2] + M[b * 12 + r + 3]);
    for (const v of belt) { const at = [0, 0, 0]; for (const [b, k] of v.w) put(b, v.p.map((x) => x / 100)).forEach((x, r) => { at[r] += k * x; }); const [k, r] = cell(at); ring.set(k, Math.max(ring.get(k) ?? 0, r)); }
    const dot = (j, c) => cloth.x.subarray((j * cols + (c % cols)) * 3); for (let j = 0; j < 5; j++) for (let c = 0; c < cols; c++) for (let n = 0; n < 16; n++) { const u = (n % 4) / 4, t = Math.floor(n / 4) / 4, [a, b, d, e] = [dot(j, c), dot(j, c + 1), dot(j + 1, c), dot(j + 1, c + 1)], [k, r] = cell([0, 1, 2].map((q) => (a[q] * (1 - u) + b[q] * u) * (1 - t) + (d[q] * (1 - u) + e[q] * u) * t)); if (ring.has(k)) most = Math.max(most, r + 0.1 - ring.get(k)); }
  }
  return most;
}

test('기사가 서거나 걸을 때 치마의 윗단이 허리띠를 뚫고 나오지 않는다', () => { for (const [name, v] of [['서기', 0], ['걷기', 1.38]]) { const most = overBelt(v); assert.ok(most < 0.8, `${name}: 치마가 띠 겉으로 ${most.toFixed(1)}cm 나왔다`); } });

test('기사가 앉으면 앞자락이 배 앞에 접히지 않고 두 허벅지 위로 나뉘어 펴지며, 일어서면 다시 늘어진다', () => {
  for (const high of [0.42, 0.46, 0.50]) {
    const person = new Person(NOWHERE, HERO); person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); const motion = new Motion(person, { seed: 3, ...HERO.motion }), act = new Act({ side: 1, seed: 3 }), seat = { pos: [0, high, -0.36] }, skirt = person.wear.sheets[0].cloth; motion.place([0, 0, 0], 0, flat);
    const go = (seconds, sit) => { act.set({ sit: !!sit }); for (let i = 0; i < seconds * 60; i++) { clock += 1 / 60; motion.update(1 / 60, { pos: [0, 0, 0], vel: [0, 0], yaw: 0, ground: flat, sit, act: (...a) => act.apply(...a) }); person.update(1 / 60, air); } };
    const hem = (i) => { const { x, cols, rows } = skirt, o = ((i + cols) % cols) * 3, e = o + (rows - 1) * cols * 3; return { ahead: (x[e + 2] - x[o + 2]) * 100, up: (x[e + 1] - x[o + 1]) * 100 }; };
    go(1); go(4, seat); for (const i of [-3, 3]) { const { ahead } = hem(i); assert.ok(ahead > 12, `높이 ${high}m: 앉은 앞자락이 ${ahead.toFixed(1)}cm밖에 펴지지 않는다`); }
    go(3); assert.equal(torn(skirt), 0); for (const i of [-3, 0, 3]) { const { up } = hem(i); assert.ok(up < -24, `높이 ${high}m: 일어선 앞자락이 ${(-up).toFixed(1)}cm만 늘어진다`); }
  }
});

test('달리며 뒤로 치는 팔꿈치가 망토 모서리를 옆으로 튕기지 않는다', () => {
  const all = [0, 37.3, 74.6].flatMap((start) => flick(10, start)).sort((a, b) => a - b), fast = all[Math.floor(all.length * 0.9)]; assert.ok(fast < 1.35, `모서리가 옆으로 움직이는 빠르기의 상위 10%가 ${fast.toFixed(2)}m/s다`);
});

/** 옆바람 side(m/s)를 맞으며 달릴 때 망토 아랫단의 한가운데가 왼쪽으로 쏠린 평균(m). */
function lean(side) {
  const person = new Person(NOWHERE, TRAVELLER); person.wear = new Wear(person, TRAVELLER.cloth, TRAVELLER.wear.slots); const motion = new Motion(person, TRAVELLER.motion), pos = [0, 0, 0], dt = 1 / 60, gale = { wind: (x, y, z, w) => { w[0] = side; w[1] = w[2] = 0; }, floor: flat }; motion.place(pos, 0, flat); const { x, rows, cols } = person.wear.sheets.find((s) => !s.wrap).cloth; let v = 0, sum = 0, count = 0;
  for (let n = 0; n < 12 * 60; n++) { v += (RUN - v) * Math.min(1, dt * 5); pos[2] += v * dt; motion.update(dt, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(dt, gale); if (n < 60) continue; let least = 9, most = -9; for (let k = (rows - 1) * cols * 3; k < rows * cols * 3; k += 3) { least = Math.min(least, x[k] - pos[0]); most = Math.max(most, x[k] - pos[0]); } sum += (least + most) / 2; count++; }
  return sum / count;
}

test('옆바람이 세도 달리는 망토가 한쪽으로 쏠린 채 굳지 않는다', () => {
  const push = (lean(1.3) - lean(-1.3)) / 2; assert.ok(push < 0.032, `옆바람이 아랫단을 평균 ${(push * 100).toFixed(1)}cm 밀었다`); // 칼집 때문에 바람이 없어도 조금 치우쳐 있어 양쪽 바람의 차이로 본다
});

test('한 장 만에 뒤돌아 세워도 망토가 앞으로 넘어와 걸리지 않는다', () => {
  const person = new Person(NOWHERE, TRAVELLER); person.wear = new Wear(person, TRAVELLER.cloth, TRAVELLER.wear.slots); const motion = new Motion(person, TRAVELLER.motion), dt = 1 / 60; motion.place([0, 0, 0], 0, flat); const { x, rows, cols } = person.wear.sheets.find((s) => !s.wrap).cloth, middle = ((rows - 1) * cols + (cols >> 1)) * 3 + 2;
  for (const yaw of [0, Math.PI, 0]) { motion.place([0, 0, 0], yaw, flat); for (let n = 0; n < 60; n++) { clock += dt; motion.update(dt, { pos: [0, 0, 0], vel: [0, 0], yaw, ground: flat }); person.update(dt, air); const ahead = x[middle] * Math.cos(yaw); assert.ok(ahead < 0, `${n}번째 장에 망토 아랫단이 몸 앞으로 ${(ahead * 100).toFixed(0)}cm 나왔다`); } }
});

/** 실제 마을의 주민들을 카메라 뒤에 두고 저녁을 보내게 한다. 치마가 0.5초보다 오래 걸려 있던 시간(초)을 사람마다 센다. */
async function evening(seconds, seed) {
  const world = NOWHERE, scene = { drawables: new Set(), lights: [] }, town = buildBuildings(world, scene, heightAt), props = buildProps(world, scene, heightAt), trees = await buildTrees(world, scene, heightAt);
  const ground = (x, z) => Math.max(heightAt(x, z), town.floorAt(x, z)), space = new Space({ heightAt: ground }).add([...town.colliders, ...props.colliders, ...trees.colliders]), village = new Village({ doors: town.doors, seats: props.seats, colliders: space.solids, seed }); Person.create = async (w, extractor, look) => { const p = new Person(w, look); if (look.cloth) p.wear = new Wear(p, look.cloth, look.wear.slots); return p; };
  const folk = await Folk.create(world, scene, null, village, ground, { faces: {} }), view = { position: [0, 5, 400], forward: [0, 0, 1] }, caught = {}, since = {}, dt = 1 / 60;
  for (let n = 0; n < seconds * 60; n++) {
    village.update(dt, { pos: [400, 400], yaw: 0, speed: 0 }); folk.update(dt, view, scene, { wind, floor: ground }); clock += dt; if (n % 6) continue;
    for (const { data, person } of folk.list) { const skirt = data.visible && person.wear?.sheets.find((s) => s.wrap)?.cloth; if (!skirt || torn(skirt) < 4) { since[data.id] = 0; continue; } if ((since[data.id] = (since[data.id] ?? 0) + 0.1) > 0.5) caught[data.id] = +((caught[data.id] ?? 0) + 0.1).toFixed(1); }
  }
  return caught;
}

// 앞의 것은 여관 앞 단을 오르던 주인의 치마가 0.6초, 뒤의 것은 대장장이의 치마가 18초 동안 다리 양옆으로 갈라져 있던 저녁이다
for (const [start, seed] of [[60, 7], [17, 13]]) test(`카메라 뒤에서 저녁을 보낸 주민의 치마도 다리에 걸리지 않는다(${seed})`, async () => { clock = start; assert.deepEqual(await evening(120, seed), {}); });

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const GEAR = { sheath: ['칼', 'L', 1], pouch: ['주머니', 'R', -1], flask: ['물병', 'R', -1] };

/** 그 사람이 조작에 따라 방향을 틀고 걷고 뛰고 멈추게 하며 치마와 허리에 찬 것을 지켜본다. 망토는 빼고 셈한다. */
function stroll(look, seconds, seed) {
  const R = new Random(seed), person = new Person(NOWHERE, look), motion = new Motion(person, look.motion), pos = [0, 0, 0], dt = 1 / 60; person.wear = new Wear(person, look.cloth, look.wear.slots); person.wear.sheets.splice(1); const set = carried(look), none = () => Object.fromEntries(Object.keys(set).map((k) => [k, 0])); person.wear.shell = null; motion.place(pos, 0, flat);
  const { x: X, cols, rows } = person.wear.sheets[0].cloth, seen = { frames: 0, slow: 0, flipped: 0, rested: 0, messy: 0, through: none(), arm: none(), away: none() }; let v = 0, yaw = 0, spin = 0, want = 0, pace = 0, left = 0, still = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (left-- <= 0) { const k = R.next(); pace = k < 0.35 ? 0 : k < 0.65 ? 1.4 : 4.2; want = yaw + [0, 0.8, -0.8, 1.6, -1.6, 3.1][Math.floor(R.next() * 6)]; left = Math.floor(R.range(40, 200)); }
    // player.js가 몸을 돌리고 빠르기를 바꾸는 규칙이다
    const off = pace ? want - yaw : 0, most = lerp(v < 0.3 ? 5.2 : 3.8, 3.4, ramp(1.5, 4, v)), goal = pace * lerp(1, 0.12, ramp(0.7, 2.3, Math.abs(off))); spin = lerp(spin, clamp(off * 6.5, -most, most), 1 - Math.exp(-dt / 0.055)); yaw += spin * dt; v += clamp(goal - v, -lerp(3.6, 7, ramp(1.5, 3.5, v)) * dt, lerp(3, 3.4, ramp(1.4, 3, goal)) * dt);
    pos[0] += Math.sin(yaw) * v * dt; pos[2] += Math.cos(yaw) * v * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel: [Math.sin(yaw) * v, Math.cos(yaw) * v], yaw, ground: flat }); person.update(dt, air); still = v < 0.05 ? still + dt : 0; if (i % 3) continue; seen.frames++;
    const M = person.pose.matrices, into = (bone) => (w) => unposed(M, bone, w), all = (f) => Array.from({ length: cols * rows }, (_, k) => f(X.subarray(k * 3))), hips = all(into('hips')), hem = Array.from({ length: cols }, (_, c) => X[((rows - 1) * cols + c) * 3 + 1]);
    if (v < 2) { seen.slow++; if (hem.filter((y, c) => y > X[(4 * cols + c) * 3 + 1] - 0.05).length >= 3) seen.flipped++; } // 뛸 때는 들린 무릎이 단을 높이 올린다
    if (still > 1) { seen.rested++; if (hips.some((p, k) => p[1] > hips[k % cols][1] + 1) || Math.max(...hem) - Math.min(...hem) > 0.12) seen.messy++; } // 허리띠 위로 올라탔거나 단이 들쭉날쭉하다
    for (const bone of Object.keys(set)) {
      const [, side, sign] = GEAR[bone];
      const inside = into(bone), P = all(inside); let deep = Infinity; for (let j = 0; j < rows - 1; j++) for (let c = 0; c < cols; c++) { const [a, b, d, e] = [[c, j], [(c + 1) % cols, j], [c, j + 1], [(c + 1) % cols, j + 1]].map(([u, w]) => P[u + w * cols]); if (a[0] * sign < 8) continue; for (let k = 0; k < 9; k++) { const s = (k % 3) / 3, t = Math.floor(k / 3) / 3; deep = Math.min(deep, toHung(bone, a.map((_, r) => (a[r] * (1 - s) + b[r] * s) * (1 - t) + (d[r] * (1 - s) + e[r] * s) * t), set)); } } if (deep < -0.3) seen.through[bone]++; seen.away[bone] += Math.max(deep, 0);
      const at = (n) => { const o = BONE[n] * 12, r = REST[BONE[n]]; return inside([0, 4, 8].map((k) => M[o + k] * r[0] + M[o + k + 1] * r[1] + M[o + k + 2] * r[2] + M[o + k + 3])); }, E = at(`fore${side}`), W = at(`hand${side}`); let arm = Infinity; for (let u = 0; u <= 1.5; u += 0.125) arm = Math.min(arm, toHung(bone, E.map((q, k) => q + (W[k] - q) * u), set) - (5 - 1.4 * Math.min(u, 1)) * person.pose.girth(BONE[`fore${side}`])); if (arm < -1.5) seen.arm[bone]++; // 소매가 눌리는 만큼은 겹쳐도 된다
    }
  }
  return seen;
}

for (const [who, look, seed] of [['기사', HERO, 1], ['기사', HERO, 6], ['나그네', TRAVELLER, 2]]) test(`${who}가 방향을 틀고 뛰고 멈춰도 치마가 걸리지 않고, 허리에 찬 것이 치마와 팔을 뚫지 않는다(씨 ${seed})`, () => {
  const s = stroll(look, 45, seed), part = (n, all) => n / all, say = (n, all) => `${(100 * n / all).toFixed(1)}%`; assert.ok(s.rested > 60, `멈춰 선 장이 모자란다(${s.rested})`);
  assert.equal(s.messy, 0, `멈춰 선 지 1초가 넘었는데 ${s.rested}장 가운데 ${s.messy}장에서 치맛자락이 걸려 있다`); assert.ok(part(s.flipped, s.slow) < 0.01, `천천히 움직인 장의 ${say(s.flipped, s.slow)}에서 치맛단이 뒤집혀 있다`);
  for (const bone of Object.keys(s.arm)) { const [name] = GEAR[bone]; assert.ok(part(s.through[bone], s.frames) < 0.03, `${say(s.through[bone], s.frames)}의 장에서 ${name}이(가) 치마를 뚫는다`); assert.ok(part(s.arm[bone], s.frames) < 0.02, `${say(s.arm[bone], s.frames)}의 장에서 팔이 ${name}와(과) 겹친다`); const away = s.away[bone] / s.frames; assert.ok(away < 2, `${name}이(가) 치마에서 평균 ${away.toFixed(1)}cm 떠 있다`); }
});

/** 가만히 선 seconds초 동안 두 팔이 허리에 찬 것에 가장 가까이 온 거리(cm)와 치마가 걸린 장의 수. */
function waiting(look, seconds, seed) {
  const person = new Person(NOWHERE, look), motion = new Motion(person, { seed, ...look.motion }), dt = 1 / 60; person.wear = new Wear(person, look.cloth, look.wear.slots); motion.place([0, 0, 0], 0, flat); const set = carried(look), near = Object.fromEntries(Object.keys(set).map((k) => [k, Infinity])), { x: X, cols, rows } = person.wear.sheets[0].cloth, sides = new Set(); let messy = 0;
  for (let i = 0; i < seconds * 60; i++) {
    clock = i * dt; motion.update(dt, { pos: [0, 0, 0], vel: [0, 0], yaw: 0, ground: flat }); person.update(dt, air); if (i < 120 || i % 3) continue; const M = person.pose.matrices; sides.add(motion.weightSide);
    const hem = Array.from({ length: cols }, (_, c) => X[((rows - 1) * cols + c) * 3 + 1]); if (Math.max(...hem) - Math.min(...hem) > 0.12) messy++;
    for (const bone of Object.keys(set)) { const [, side] = GEAR[bone], g = BONE[bone] * 12, k = M[g] ** 2 + M[g + 4] ** 2 + M[g + 8] ** 2, at = (n) => { const o = BONE[n] * 12, r = REST[BONE[n]], d = [0, 4, 8].map((q) => M[o + q] * r[0] + M[o + q + 1] * r[1] + M[o + q + 2] * r[2] + M[o + q + 3] - M[g + q + 3]); return [0, 1, 2].map((q) => 100 * (M[g + q] * d[0] + M[g + 4 + q] * d[1] + M[g + 8 + q] * d[2]) / k); }, E = at(`fore${side}`), W = at(`hand${side}`); for (let u = 0; u <= 1.5; u += 0.125) near[bone] = Math.min(near[bone], toHung(bone, E.map((q, n) => q + (W[n] - q) * u), set) - 5 + 1.4 * Math.min(u, 1)); }
  }
  return { near, messy, sides: sides.size };
}

test('기사가 가만히 서서 기댄 다리를 바꿔도 팔이 허리에 찬 것을 누르지 않고 치마가 걸리지 않는다', () => {
  const { near, messy, sides } = waiting(HERO, 60, 3); assert.equal(sides, 2, '한쪽 다리로만 섰다'); assert.equal(messy, 0, `${messy}장에서 치맛단이 들쭉날쭉하다`); for (const [bone, gap] of Object.entries(near)) assert.ok(gap > -1.5, `팔이 ${GEAR[bone][0]}을(를) ${(-gap).toFixed(1)}cm 누른다`); // 소매가 눌리는 만큼은 겹쳐도 된다
});

/** 3초 걷고 멈추기를 되풀이하는 동안, 멈춘 지 1초가 넘은 장마다 치맛단의 자리. hands가 거짓이면 치마가 손을 모른다. */
function hems(look, seconds, seed, hands) {
  const person = new Person(NOWHERE, hands ? look : { ...look, habit: 'back' }), motion = new Motion(person, { seed, ...look.motion }), pos = [0, 0, 0], dt = 1 / 60, seen = []; person.wear = new Wear(person, look.cloth, look.wear.slots); motion.place(pos, 0, flat); const { x: X, cols, rows } = person.wear.sheets[0].cloth; let v = 0, still = 0;
  for (let i = 0; i < seconds * 60; i++) { v += clamp((i / 60 % 9 < 3 ? 1.35 : 0) - v, -2.7 * dt, 3 * dt); pos[2] += v * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(dt, air); still = v < 0.05 ? still + dt : 0; if (still > 1 && i % 6 === 0) seen.push(X.slice((rows - 1) * cols * 3)); }
  return seen;
}

test('기사가 걷다 멈춰 팔을 늘어뜨려도 손이 치맛단을 걸어 올리지 않는다', () => {
  for (const seed of [1, 3]) { const free = hems(HERO, 27, seed, false); let most = 0; hems(HERO, 27, seed, true).forEach((hem, n) => { for (let k = 0; k < hem.length; k += 3) most = Math.max(most, Math.hypot(...[0, 1, 2].map((q) => hem[k + q] - free[n][k + q]))); }); assert.ok(most < 0.03, `손이 치맛단을 ${(most * 100).toFixed(1)}cm 밀었다(씨 ${seed})`); }
});

/** 바지와 장화를 입은 왼다리의 겉면까지 거리(cm). s는 쉬는 자세의 자리다. */
const LEG = ['thighL', 'shinL', 'footL'].map((n) => REST[BONE[n]].map((v) => v * 100)), { leg } = bodyOf(HERO.shape), TOP = HERO.shape.bootTop;
const SNUG = HERO.shape.snug ?? 0, clothedLeg = (s) => (s[0] < 0 ? Infinity : leg(s)) - (s[1] < TOP - 8 ? 1.7 - 0.85 * SNUG : s[1] < TOP ? 2.3 - 1.4 * SNUG : 0.75 - 0.45 * SNUG + (1.25 - 1.05 * SNUG) * (1 - ramp(TOP + 3, TOP + 15, s[1])) + 0.5 - 0.3 * SNUG); // 장화, 접은 장화 목, 불룩한 바짓단과 주름. 몸에 붙는 옷(snug)은 그만큼 얇다(human_body.wgsl의 trouserSDF와 bootSDF)

for (const [name, v, turn] of [['걸을 때', 1.35, 0], ['달릴 때', 4.3, 0], ['완만히 돌며 달릴 때', 4.3, 0.4], ['급히 돌며 달릴 때', 4.3, 1.5]]) test(`${name} 바지와 장화가 치마를 뚫지 않고, 두 다리 사이에 낀 치맛단이 늘어나지 않는다`, () => {
  const person = new Person(NOWHERE, HERO), motion = new Motion(person, HERO.motion), pos = [0, 0, 0], dt = 1 / 60; person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); motion.place(pos, 0, flat); const skirt = person.wear.sheets[0].cloth, { x: X, cols, rows } = skirt; let yaw = 0, pace = 0, seen = 0, through = 0, deep = 0, pulled = 0;
  for (let i = 0; i < 300; i++) {
    pace += (v - pace) * dt * 5; yaw += turn * dt; pos[0] += Math.sin(yaw) * pace * dt; pos[2] += Math.cos(yaw) * pace * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel: [Math.sin(yaw) * pace, Math.cos(yaw) * pace], yaw, ground: flat }); person.update(dt, air); if (i < 60) continue; const M = person.pose.matrices; if (torn(skirt)) pulled++;
    for (let k = cols; k < cols * rows; k++) for (const sign of [1, -1]) for (const bone of ['thigh', 'shin']) {
      const s = unposed(M, bone + (sign > 0 ? 'L' : 'R'), X.subarray(k * 3, k * 3 + 3)); s[0] *= sign; if ((s[1] >= LEG[1][1]) !== (bone === 'thigh') || s[1] > LEG[0][1] - 8 || s[1] < 14) continue; seen++; const into = -clothedLeg(s); if (into > 0.2) through++; deep = Math.max(deep, into);
    }
  }
  assert.ok(seen > 1e5, `본 점이 모자란다(${seen})`); assert.ok(through / 240 < 0.1, `한 장에 천의 점 ${(through / 240).toFixed(2)}개가 다리 속에 있고 가장 깊은 것은 ${deep.toFixed(1)}cm다`); // 두 무릎이 스칠 때 사이에 낀 천은 한 장쯤 깊이 들어가므로 깊이로는 가르지 않는다
  assert.equal(pulled, 0, `240장 가운데 ${pulled}장에서 치마의 실이 두 배 넘게 늘어났다`);
});

test('기사의 칼집과 물병은 달리면 흔들리고 멈추면 잦아들며, 칼집은 왼다리를 뚫지 않는다', () => {
  const person = new Person(NOWHERE, HERO), motion = new Motion(person, HERO.motion), pos = [0, 0, 0], dt = 1 / 60; person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); motion.place(pos, 0, flat); const hung = Object.fromEntries(person.wear.riders.map((r) => [BONES[r.bone].name, r])), swept = { sheath: [0, 0], flask: [0, 0] }; let pace = 0, near = Infinity;
  for (let i = 0; i < 420; i++) {
    pace += clamp((i < 300 ? 4.3 : 0) - pace, -7 * dt, 4 * dt); pos[2] += pace * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel: [0, pace], yaw: 0, ground: flat }); person.update(dt, air); if (i < 120 || i >= 300) continue;
    for (const [name, r] of Object.entries(swept)) { r[0] = Math.min(r[0], hung[name].lean); r[1] = Math.max(r[1], hung[name].lean); }
    const M = person.pose.matrices, at = (bone, q) => { const o = BONE[bone] * 12; return [0, 4, 8].map((k) => M[o + k] * q[0] + M[o + k + 1] * q[1] + M[o + k + 2] * q[2] + M[o + k + 3]); };
    for (let t = 24; t <= 98; t += 3) for (const e of [-2.4, 0, 2.4]) { const w = at('sheath', SWORD.hilt.map((h, k) => (h + SWORD.way[k] * t + SWORD.edge[k] * e) / 100)); for (const [k, bone] of ['thighL', 'shinL', 'footL'].entries()) { const s = unposed(M, bone, w); if (s[1] < LEG[0][1] - 8 && (k === 0 || s[1] < LEG[k][1]) && (k === 2 || s[1] >= LEG[k + 1][1])) near = Math.min(near, clothedLeg(s) - 1.1); } }
  }
  const deg = (r) => r.map((v) => +(v * 180 / Math.PI).toFixed(1)); assert.ok(swept.sheath[1] - swept.sheath[0] > 0.05 && swept.flask[1] - swept.flask[0] > 0.15, `칼집은 ${deg(swept.sheath)}도, 물병은 ${deg(swept.flask)}도 사이에서만 움직인다`);
  for (const [name, r] of Object.entries(hung)) assert.ok(Math.abs(r.lean) < 0.03, `멈춘 지 1초가 넘었는데 ${name}이 ${deg([r.lean])}도 기울어 있다`); assert.ok(near > 0, `칼집이 왼다리를 ${(-near).toFixed(1)}cm 뚫는다`);
});

for (const [name, v, turn] of [['걸을 때', 1.45, 0], ['돌며 걸을 때', 1.45, 0.8], ['달릴 때', 4.3, 0]]) test(`${name} 기사의 왼손이 칼집을 뚫지 않고 매끄럽게 비켜 간다`, () => {
  const person = new Person(NOWHERE, HERO), motion = new Motion(person, HERO.motion), pos = [0, 0, 0], dt = 1 / 60, set = carried(HERO); person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); motion.place(pos, 0, flat); let pace = 0, yaw = 0, near = Infinity, jolt = 0; const was = [];
  const hand = FINGERS.flatMap((f, i) => [0, 1, 2].flatMap((j) => [0.5, 1].map((t) => [`f${i}${j}L`, REST[BONE.handL].map((w, k) => w + [0, 1, 2].reduce((s, a) => s + HAND_AXES[a][k] * (f.pts[j][a] + t * (f.pts[j + 1][a] - f.pts[j][a])), 0) / 100), f.r])));
  for (let i = 0; i < 480; i++) {
    pace += (v - pace) * dt * 5; yaw += turn * dt; const vel = [Math.sin(yaw) * pace, Math.cos(yaw) * pace]; pos[0] += vel[0] * dt; pos[2] += vel[1] * dt; clock = i * dt; motion.update(dt, { pos: [...pos], vel, yaw, ground: flat }); person.update(dt, air); if (i < 120) continue;
    const M = person.pose.matrices; for (const [bone, q, r] of hand) { const h = BONE[bone] * 12, w = [0, 4, 8].map((k) => M[h + k] * q[0] + M[h + k + 1] * q[1] + M[h + k + 2] * q[2] + M[h + k + 3]); near = Math.min(near, toHung('sheath', unposed(M, 'sheath', w), set) - r); }
    const chest = person.pose.worldP[BONE.chest], at = quatRotate(quatConj(person.pose.worldQ[BONE.chest]), person.pose.worldP[BONE.handL].map((w, k) => w - chest[k])); was.push(at); if (was.length > 2) { const [a, b, c] = was.slice(-3); jolt = Math.max(jolt, Math.hypot(...a.map((w, k) => w - 2 * b[k] + c[k])) * 100); }
  }
  assert.ok(near > 0, `왼손이 칼집을 ${(-near).toFixed(1)}cm 뚫는다`); assert.ok(jolt < 2.5, `왼손의 빠르기가 한 장에 ${jolt.toFixed(1)}cm 바뀐다`);
});

test('갑옷이 없는 사람의 칼과 주머니는 저마다의 뼈를, 팔토시는 팔을 따라 움직인다', () => {
  const trunk = ([b]) => ['hips', 'spine', 'chest', 'sheath', 'pouch'].includes(BONES[b].name), at = (n) => REST[BONE[n]]; let hung = 0, cuff = 0;
  for (const [bone, [name, , sign]] of Object.entries(GEAR).slice(0, 2)) for (let x = 0.12; x < 0.28; x += 0.006) for (let y = 0.76; y < 1.09; y += 0.01) for (let z = -0.14; z < 0.13; z += 0.01) { const p = [x * sign, y, z], far = toHung(bone, p.map((v) => v * 100)); if (far > 0.2) continue; hung++; assert.deepEqual(skinWeights(p, 4).map(([b]) => BONES[b].name), [bone], `${name}의 ${p.map((v) => v.toFixed(2))}가 다른 뼈를 따라간다`); }
  for (let t = 0; t < 0.46; t += 0.05) for (let a = 0; a < 6.28; a += 0.4) { const [E, W] = [at('foreL'), at('handL')], c = W.map((v, i) => v + (E[i] - v) * t), p = [c[0] + 0.052 * Math.cos(a), c[1] + 0.013 * Math.cos(a), c[2] + 0.052 * Math.sin(a)]; cuff++; assert.ok(!skinWeights(p, 4).some(trunk), `팔토시의 ${p.map((v) => v.toFixed(2))}가 몸통을 따라간다`); }
  assert.ok(hung > 200 && cuff > 100, `본 점이 모자란다(${hung}, ${cuff})`);
});
