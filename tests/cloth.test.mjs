// 치마가 다리에 걸리지 않는지 본다. 실제 걸음과 몸과 천을 그래픽 카드 없이 돌린다.
//   node --test tests/cloth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { Wear } from '../src/human/wear.js';
import { HERO } from '../src/human/looks.js';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { buildTrees } from '../src/world/trees.js';
import { heightAt } from '../src/world/terrain.js';
import { noise2 } from '../src/core/random.js';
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
