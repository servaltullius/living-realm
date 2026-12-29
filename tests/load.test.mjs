// 짐을 들고 걸을 때 물통과 바구니와 물고기가 옷자락을 지나지 않는지 본다. 화면에 그리는 것과 같은 곡면으로 나눈 치마를 짐의 면과 견준다.
//   node --test tests/load.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLK, HERO } from '../src/human/looks.js';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { Act } from '../src/human/act.js';
import { Wear } from '../src/human/wear.js';
import { Hands } from '../src/human/gear.js';
import { Folk } from '../src/game/folk.js';
import { Player } from '../src/game/player.js';
import { SIGHTS } from '../src/world/layout.js';
import { BONE } from '../src/human/skeleton.js';
import { sub, cross, dot } from '../src/core/math.js';
import { NOWHERE, read, trousers } from './dressed.mjs';
import { FPS, SOMEWHERE, play, space, village } from './town.mjs';
import { Wanderer } from '../src/sim/paths.js';

const DARK = 7, FINE = 3, AXES = [0, 1, 2]; // DARK는 그릇 안을 가린 검은 판의 재질이다. 겉에서 보이지 않으므로 뺀다
/** 그물을 그래픽 카드에 올리지 않고 그대로 돌려주는 세계 */
const world = { ...NOWHERE, gpu: { vertex: (v) => v, index: (v) => v, storage: () => 0, uniform: () => 0, queue: { writeBuffer() {} } } }, scene = { drawables: new Set() };
const least = (a, b) => a.map((v, k) => Math.min(v, b[k])), most = (a, b) => a.map((v, k) => Math.max(v, b[k])), boxed = (v) => ({ v, lo: v.reduce(least), hi: v.reduce(most) });
/** 세모들을 상자로 묶어 나눈다. */
const tree = (list) => { const lo = list.map((q) => q.lo).reduce(least), hi = list.map((q) => q.hi).reduce(most); if (list.length <= 6) return { lo, hi, list }; const d = sub(hi, lo), k = d.indexOf(Math.max(...d)); list.sort((a, b) => a.lo[k] + a.hi[k] - b.lo[k] - b.hi[k]); const half = list.length >> 1; return { lo, hi, parts: [tree(list.slice(0, half)), tree(list.slice(half))] }; };
/** 짐의 그물(쥔 곳이 원점) */
const solid = ({ drawable: { vertex: [bytes], index } }) => { const f = new Float32Array(bytes.buffer), list = []; for (let i = 0; i < index.length; i += 3) if (bytes[index[i] * 44 + 28] !== DARK) list.push(boxed(AXES.map((k) => [...f.subarray(index[i + k] * 11, index[i + k] * 11 + 3)]))); return tree(list); };
/** 선분 pq가 세모를 지나나 */
const pierces = (p, q, [a, b, c]) => { const d = sub(q, p), e = sub(b, a), f = sub(c, a), h = cross(d, f), det = dot(h, e); if (Math.abs(det) < 1e-13) return false; const s = sub(p, a), u = dot(s, h) / det; if (u < 0 || u > 1) return false; const r = cross(s, e), v = dot(d, r) / det, l = dot(f, r) / det; return v >= 0 && u + v <= 1 && l > 0 && l < 1; };
const meets = (node, t) => { for (const k of AXES) if (t.hi[k] < node.lo[k] || t.lo[k] > node.hi[k]) return false; return node.parts ? node.parts.some((n) => meets(n, t)) : node.list.some(({ v }) => AXES.some((j) => pierces(t.v[j], t.v[(j + 1) % 3], v) || pierces(v[j], v[(j + 1) % 3], t.v))); };
/** 치마가 짐과 만나나. m은 짐의 자리(Gear.data), k는 사람의 크기다. 천은 cloth.wgsl처럼 알갱이 사이를 3차 곡면으로 잇는다. */
function touches({ x, cols, rows }, m, k, root) {
  const P = Array.from({ length: cols * rows }, (_, i) => AXES.map((j) => AXES.reduce((n, r) => n + (x[3 * i + r] - m[4 * r + 3]) * m[4 * r + j], 0) / (k * k))), past = (a, b) => a.map((q, i) => 2 * q - b[i]), blend = (p, w) => AXES.map((i) => p.reduce((n, q, z) => n + q[i] * w[z], 0));
  const weights = Array.from({ length: FINE }, (_, a) => { const t = a / FINE; return [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3].map((q) => q / 6); }), wide = cols * FINE, rounds = Array.from({ length: rows }, (_, j) => Array.from({ length: wide }, (_, n) => { const i = Math.floor(n / FINE), at = (d) => P[j * cols + ((i + d + cols) % cols)]; return blend([at(-1), at(0), at(1), at(2)], weights[n % FINE]); }));
  const ring = (h) => { const j = Math.floor(h / FINE); if (j === rows - 1) return rounds[j]; return rounds[j].map((q, i) => { const next = rounds[j + 1][i]; return blend([rounds[j - 1]?.[i] ?? past(q, next), q, next, rounds[j + 2]?.[i] ?? past(next, q)], weights[h % FINE]); }); };
  let last = ring(0); for (let h = 1; h <= (rows - 1) * FINE; h++) { const now = ring(h); for (let i = 0; i < wide; i++) { const l = (i + 1) % wide; if (meets(root, boxed([last[i], now[i], now[l]])) || meets(root, boxed([last[i], now[l], last[l]]))) return true; } last = now; }
  return false;
}
/** 짐을 들 사람. walk(빠르기, 초당 돌기)는 한 장(1/60초)을 걷고, take(짐)은 바꿔 든다. */
function porter(who, side) {
  const look = who === 'hero' ? HERO : FOLK[who], person = new Person(world, look), motion = new Motion(person, { seed: 3, ...look.motion }), act = new Act({ side, seed: 3, habit: look.habit }), hands = new Hands(world, scene, 3), pos = [0, 0, 0], floor = () => 0, dt = 1 / 60, wind = (x, y, z, w) => { w[0] = 0.5; w[1] = 0; w[2] = -0.4; }; let yaw = 0, pace = 0, spin = 0;
  person.wear = new Wear(person, look.cloth, look.wear.slots); motion.place(pos, 0, floor);
  return {
    look, person, cloth: person.wear.sheets[0].cloth, get gear() { return hands.held[0]; }, take(kind) { act.set({ carry: kind }); hands.hold(kind ? [kind] : []); },
    walk(speed, turn = 0) { pace += (speed - pace) / 15; spin += (turn - spin) / 12; yaw += spin * dt; const vel = [Math.sin(yaw) * pace, Math.cos(yaw) * pace]; pos[0] += vel[0] * dt; pos[2] += vel[1] * dt; motion.update(dt, { pos: [...pos], vel, yaw, ground: floor, act: (...a) => act.apply(...a) }); person.update(dt, { wind, floor }, () => hands.update(dt, person, side, yaw)); },
  };
}
/** 마을 사람들의 몸. step(id, dt)은 그 사람을 한 장 움직이고, 손에 든 짐이 치마를 지나는지 돌려준다. 짐이 없으면 null이다. */
async function townsfolk(v) {
  Person.create = async (_, extractor, look) => { const person = new Person(world, look); person.wear = new Wear(person, look.cloth, look.wear.slots); person.thin = person.shade = () => {}; person.likeness = null; return person; }; // 그래픽 카드에 올리는 일만 뺀다
  const floor = (x, z) => space.heightAt(x, z), air = { floor, wind: (x, y, z, w) => { w[0] = 0.5; w[1] = 0; w[2] = -0.4; } }, folk = await Folk.create(world, scene, null, v, floor, { faces: {} }), roots = {};
  return (id, dt) => {
    const body = folk.list.find((b) => b.data.id === id), { pos } = body.data; body.update(dt, { position: [pos[0], floor(...pos) + 1.6, pos[1] - 2], forward: [0, 0, 1] }, scene, floor, air);
    const [gear] = body.hands.held; return gear && NAMES[gear.kind] ? touches(body.person.wear.sheets[0].cloth, gear.data, body.person.scale, (roots[gear.kind] ??= solid(gear))) : null;
  };
}
/** 마을에서 저마다 드는 짐. [짐, 드는 손(1 왼쪽, -1 오른쪽)] */
const LOADS = { smith: [['bucket', -1]], farmer: [['basket', 1]], farmwife: [['basket', -1]], woodcutter: [['basket', 1]], fisher: [['fish', -1], ['bucket', -1], ['basket', -1]], shopkeeper: [['basket', 1], ['bucket', 1]], innkeeper: [['fish', -1], ['bucket', -1], ['basket', -1]], elder: [['bucket', 1]], hero: [['bucket', -1], ['fish', -1]] };
const NAMES = { bucket: '물통', basket: '바구니', fish: '물고기' }, PACE = Object.fromEntries(village().minds.map((m) => [m.def.id, m.def.pace]));

for (const [who, loads] of Object.entries(LOADS)) for (const [kind, side] of loads) test(`${who}: 들고 걷는 ${NAMES[kind]}${kind === 'bucket' ? '이' : '가'} 옷자락을 뚫지 않는다`, async () => {
  const p = porter(who, side), legs = p.look.attire ? trousers(p.look, await read(p.look)) : null, speed = PACE[who] ?? 1.35; p.take(kind); const root = solid(p.gear); let seen = 0;
  for (let i = 0; i < 300; i++) { // 곧게, 짐 반대쪽과 짐 쪽으로 돌며, 멈춘다
    p.walk(i < 270 ? speed : 0, i < 120 || i >= 270 ? 0 : (i < 195 ? -1.2 : 1.2) * side); if (i < 75 || i % 5) continue; seen++;
    assert.ok(!touches(p.cloth, p.gear.data, p.person.scale, root), `${i}번째 장에서 짐이 치마를 지난다`); if (legs) assert.equal(legs(p.person, p.cloth).out, null, `${i}번째 장에서 짐에 밀린 치마 밖으로 바지가 나왔다`);
  }
  assert.ok(seen > 40);
});

test('짐을 들고 나타난 사람의 팔은 첫 장부터 제자리에 있다', () => { // 마렌이 바구니를 든 팔을 내린 채 나타나, 팔이 올라오는 동안 바구니가 치마를 지난 적이 있다
  for (const kind of ['bucket', 'fish', 'basket']) { const p = porter('farmwife', -1), at = () => p.person.pose.worldP[BONE.handR].slice(); p.take(kind); p.walk(0); const first = at(); for (let i = 0; i < 60; i++) p.walk(0); const off = Math.hypot(...sub(at(), first)); assert.ok(off < 0.05, `${NAMES[kind]}: 손이 ${(off * 100).toFixed(1)}cm 옮겨 갔다`); }
});

test('늘어뜨린 팔로 짐을 건네받고 내려놓을 때 손이 튀지 않는다', () => { // 팔을 한 장 만에 벌려 초속 2.6m로 튄 적이 있다
  for (const kind of ['bucket', 'fish']) { const p = porter('fisher', 1), at = () => p.person.pose.worldP[BONE.handL].slice(); let was = null, far = 0; for (let i = 0; i < 240; i++) { if (i === 90) p.take(kind); if (i === 165) p.take(null); p.walk(0); const now = at(); if (i > 80) far = Math.max(far, Math.hypot(...sub(now, was)) * 60); was = now; } assert.ok(far < 1, `${NAMES[kind]}: 손이 초속 ${far.toFixed(1)}m로 움직였다`); }
});

test('짐을 맡은 채 앉았다 일어나도 짐이 치마를 지나지 않는다', () => { // 일어서기 시작하자마자 짐을 들어, 무릎에 있던 손의 물통이 두 장 동안 치마를 지난 적이 있다
  for (const kind of ['bucket', 'fish']) for (const place of village().net.seats.filter((s) => s.front)) {
    const person = new Person(world, HERO), motion = new Motion(person, { seed: 3, ...HERO.motion }), hands = new Hands(world, scene, 17), floor = (x, z) => space.heightAt(x, z), air = { floor, wind: (x, y, z, w) => { w[0] = 0.5; w[1] = 0; w[2] = -0.4; } }; person.wear = new Wear(person, HERO.cloth, HERO.wear.slots);
    const player = new Player({ person, motion, space, guide: new Wanderer(5, space.solids), sights: SIGHTS, at: place.way.at(-1), yaw: place.seat.yaw }), step = (move) => { player.update(1 / 60, { move, pressed: new Set(), run: false }, 0, []); hands.hold(player.held ? [player.held] : []); person.update(1 / 60, air, () => hands.update(1 / 60, person, player.act.side, player.yaw)); }, [gear] = (hands.hold([kind]), hands.held), root = solid(gear);
    player.carry = kind; player.auto = false; player.sit(place); for (let i = 0; i < 900 && motion.s.sit.x < 0.98; i++) step([0, 0]); assert.ok(player.seat, '앉지 못했다'); assert.equal(hands.held.length, 0, '앉아서도 짐을 들고 있다');
    let seen = 0; for (let i = 0; i < 100; i++) { step([0, 1]); if (!hands.held.length) continue; seen++; assert.ok(!touches(person.wear.sheets[0].cloth, gear.data, person.scale, root), `의자 ${place.id}: 일어서기 시작한 지 ${i}번째 장에서 ${NAMES[kind]}이 치마를 지난다`); } assert.ok(seen > 50, '일어선 뒤에도 짐을 들지 않았다');
  }
});

test('다시 든 짐은 앞서 들었을 때의 흔들림을 잇지 않는다', () => { // 내려놓은 자리와 새 자리 사이를 한 장에 옮긴 것으로 쳐 짐이 크게 흔들린 적이 있다
  const p = porter('farmer', 1); p.take('bucket'); for (let i = 0; i < 90; i++) p.walk(1.3); const { gear } = p; p.take(null); for (let i = 0; i < 90; i++) p.walk(1.3); assert.ok(Math.hypot(...gear.last) > 0); p.take('bucket'); assert.equal(p.gear, gear); p.walk(1.3); assert.ok(Math.hypot(...gear.speed) < 0.2 && Math.hypot(...gear.tilt) < 0.02, `첫 장부터 ${gear.tilt.map((v) => v.toFixed(2))}만큼 기울었다`);
});

test('저녁을 여는 이소르의 물통과 마렌의 바구니가 옷자락을 뚫지 않는다', async () => { // 처음 보이는 몇 초에 물통의 테와 바구니의 모서리가 0.1초쯤 치마에 들어간 적이 있다
  const v = village(7), step = await townsfolk(v), seen = { elder: 0, farmwife: 0 };
  for (let t = 0; t < 12 * 60; t++) { v.update(1 / 60, SOMEWHERE); for (const id in seen) { const { visible, carry } = v.mind(id).body; if (!visible || !NAMES[carry]) continue; const hit = step(id, 1 / 60); if (hit !== null) seen[id]++; assert.ok(!hit, `${id}: ${(t / 60).toFixed(2)}초에 짐이 치마를 지난다`); } }
  for (const id in seen) assert.ok(seen[id] > 200, `${id}: 짐을 든 때를 ${seen[id]}장밖에 보지 못했다`);
});

for (const hurry of [false, true]) test(`부탁한 짐을 건네받는 순간 짐이 옷자락을 지나지 않는다${hurry ? '(말을 넘길 때)' : ''}`, async () => { // 손이 허리나 무릎에 있을 때 짐이 나타나 0.2초쯤 옷을 지난 적이 있다
  const v = village(7), step = await townsfolk(v), p = play(v), update = v.update.bind(v), left = {}, had = {}, got = [];
  v.update = (dt, hero) => {
    update(dt, hero); for (const id of ['fisher', 'innkeeper', 'elder']) {
      const { attending, visible, carry } = v.mind(id).body; if (attending) left[id] = FPS; if (!visible || !(left[id]-- > 0)) { had[id] = carry; continue; } // 이야기하는 동안과 헤어진 뒤 1초를 본다
      const hit = step(id, dt); if (carry && !had[id]) got.push(`${id} ${carry}`); had[id] = carry; assert.ok(!hit, `${id}: ${carry}을 든 채 헤어진 지 ${FPS - 1 - left[id]}번째 장에서 치마를 지난다`);
    }
  };
  const say = (re) => { const at = (choices) => { const n = choices.findIndex((c) => re.test(c)); return n < 0 ? choices.length - 1 : n; }; if (!hurry) p.talk((_, choices) => at(choices)); for (let k = 0; p.meet.talk && k < 60 * FPS; k++) { const { chosen, wait, choices } = p.meet.talk; p.frame(1 / FPS, { press: chosen !== null ? ['KeyE'] : wait <= -0.2 ? [`Digit${at(choices) + 1}`] : [] }); } for (let k = 0; k < 2 * FPS; k++) p.frame(); };
  const { stages } = v.memory; assert.ok(p.meetUp('fisher')); say(/걱정|제가 갖다드릴게요/); assert.ok(p.meetUp('fisher')); say(/못/); assert.equal(stages.fish, 'refused'); assert.ok(p.meetUp('fisher')); say(/갖다/); assert.ok(p.meetUp('innkeeper')); say(/물고기예요/); assert.equal(stages.fish, 'done');
  assert.ok(p.meetUp('elder')); say(/물통은 왜|길어다 드릴게요/); const [x, , z] = p.meet.target('water').at; assert.ok(p.go(() => [x, z], () => p.meet.focus?.kind === 'well')); p.frame(1 / FPS, { press: ['KeyE'] }); for (let k = 0; k < 12 * FPS && stages.water !== 'ready'; k++) p.frame(); assert.ok(p.meetUp('elder')); say(/물 길어/); assert.equal(stages.water, 'done');
  assert.deepEqual(got, ['fisher fish', 'innkeeper fish', 'elder bucket']);
});
