// 주민의 저녁을 실제 마을(집, 물건, 나무)에서 빠르게 돌려 본다.
//   node --test tests/village.test.mjs
// 그래픽 카드 없이 돈다. 건물과 물건을 짓는 함수에는 아무 일도 하지 않는 가짜 카드를 준다.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { buildTrees } from '../src/world/trees.js';
import { heightAt } from '../src/world/terrain.js';
import { SIGHTS } from '../src/world/layout.js';
import { Space } from '../src/game/space.js';
import { bounds } from '../src/game/bounds.js';
import { Player } from '../src/game/player.js';
import { Village } from '../src/sim/village.js';
import { Wanderer, planPath } from '../src/sim/paths.js';

const BODY = 0.32, FPS = 30, LOW = 0.9; // 사람의 반지름, 1초의 프레임 수, 앉을 때 몸이 닿아도 되는 가구의 높이(m)
const ACTIONS = new Set(['walk', 'stand', 'talk', 'sit', 'work', 'inside']), CARRY = new Set([null, 'basket', 'axe', 'hoe', 'bucket', 'fish']);
const hypot = Math.hypot, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), SOMEWHERE = { pos: [400, 400], yaw: 0, speed: 0 };

let town, seats, walls, space;
before(async () => {
  const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true });
  const world = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake }, scene = { drawables: new Set(), lights: [] };
  town = buildBuildings(world, scene, heightAt); const props = buildProps(world, scene, heightAt), trees = await buildTrees(world, scene, heightAt); seats = props.seats; walls = [...town.colliders, ...props.colliders, ...trees.colliders]; space = new Space({ heightAt, open: bounds }).add(walls);
});
const village = (seed = 7) => new Village({ doors: town.doors, seats, colliders: space.solids, seed });

/** 몸 가운데에서 막힌 곳의 겉까지. paths.js의 셈을 쓰지 않고 따로 잰다. */
function gap(s, x, z) {
  const dx = x - s.at[0], dz = z - s.at[1]; if (!s.half) return hypot(dx, dz) - s.r; const c = Math.cos(s.yaw), n = Math.sin(s.yaw), u = Math.abs(dx * c - dz * n) - s.half[0], v = Math.abs(dx * n + dz * c) - s.half[1];
  return u < 0 && v < 0 ? Math.max(u, v) : hypot(Math.max(0, u), Math.max(0, v));
}
/** 어느 건물이나 물건에 파묻혔나. 문턱을 넘는 사람과 의자에 앉는 사람은 그 문과 그 의자에 닿아도 된다. */
function buried([x, z]) {
  for (const s of walls) {
    if (gap(s, x, z) > BODY - 0.004) continue;
    if (Object.values(town.doors).some((d) => hypot(d.pos[0] - x, d.pos[2] - z) < 0.6)) continue; if ((s.height ?? 9) < LOW && seats.some((q) => hypot(q.pos[0] - x, q.pos[2] - z) < 1.1)) continue; return s;
  }
  return null;
}

/** 마을을 seconds초 돌리며 어긋난 것을 모은다. counts의 brush는 걷다가 남에게 몸이 스친 시간(초), longest는 걷는다면서 나아가지 못한 가장 긴 시간(초)이다. hero(dt, 주민들)는 주인공을 움직이고 { pos, yaw, speed }를 돌려준다. */
function watch(people, step, seconds, hero = () => SOMEWHERE) {
  const faults = [], seen = people.map(() => null), counts = { inn: 0, sit: 0, talk: 0, home: 0, brush: 0, longest: 0 }, crowd = []; let time = 0; const fault = (kind, r, more = '') => faults.push({ kind, time: +time.toFixed(2), who: r.id, at: r.pos.map((v) => +v.toFixed(2)), more });
  const middle = (r) => (r.action === 'sit' ? [r.seat.pos[0], r.seat.pos[2]] : r.pos), inn = town.doors.inn.pos;
  for (let n = 0; n < seconds * FPS; n++) {
    const dt = 1 / FPS, me = hero(dt, people); step(dt, me); time += dt; crowd.push(people.filter((r) => r.visible).length);
    people.forEach((r, i) => {
      const p = seen[i] ?? { ...r, pos: [...r.pos], still: 0, alone: 0, mark: [...r.pos] };
      if (!ACTIONS.has(r.action) || !CARRY.has(r.carry) || !(r.gesture >= 0 && r.gesture <= 1) || ![...r.pos, r.yaw, r.speed, r.turn, ...(r.lookAt ?? [])].every(Number.isFinite) || (r.action === 'sit') !== !!r.seat || (r.action === 'inside') === r.visible) fault('값', r, r.action);
      if (r.visible) {
        if (n % 3 === 0 && buried(r.pos)) fault('파묻힘', r);
        for (const o of people) if (o !== r && o.visible && o.id > r.id) { const a = middle(r), b = middle(o), d = hypot(a[0] - b[0], a[1] - b[1]); if (d < 2 * BODY - 0.004) fault('겹침', r, `${o.id} ${d.toFixed(2)}`); if (d < 2 * BODY + 0.03 && Math.max(r.speed, o.speed) > 0.3) counts.brush += dt; }
        if (r.speed > 1.46) fault('너무 빠름', r, r.speed.toFixed(2));
      }
      if (r.visible && p.visible) {
        if (hypot(r.pos[0] - p.pos[0], r.pos[1] - p.pos[1]) > 1.6 * dt) fault('순간이동', r, p.pos.map((v) => v.toFixed(2)).join()); if (Math.abs(wrap(r.yaw - p.yaw)) > 3.1 * dt) fault('휙 돌기', r); if (r.carry !== p.carry) fault('물건이 바뀜', r, `${p.carry} → ${r.carry}`);
      }
      if (r.visible && !p.visible && seen[i] && !Object.values(town.doors).some((d) => hypot(d.pos[0] - r.pos[0], d.pos[2] - r.pos[1]) < 0.6)) fault('허공에서 나타남', r);
      // 곁에 마주 선 사람 없이 이야기하는 시간. 끝나는 때는 둘이 조금 다르다
      if (r.action === 'talk' && !people.some((o) => o !== r && o.action === 'talk' && hypot(o.pos[0] - r.pos[0], o.pos[1] - r.pos[1]) < 1.75)) { if ((p.alone += dt) > 0.3) { fault('혼잣말', r); p.alone = 0; } } else p.alone = 0;
      // 걷는다면서 반 걸음도 나아가지 못한 시간
      if (r.action !== 'walk' || hypot(r.pos[0] - p.mark[0], r.pos[1] - p.mark[1]) > 0.4) { p.still = 0; p.mark = [...r.pos]; } else if ((p.still += dt) > 30) { fault('버벅거림', r); p.still = 0; } counts.longest = Math.max(counts.longest, p.still);
      if (r.action !== p.action) { if (r.action === 'sit') counts.sit++; if (r.action === 'talk') counts.talk++; if (r.action === 'inside') hypot(r.pos[0] - inn[0], r.pos[1] - inn[2]) < 0.6 ? counts.inn++ : counts.home++; }
      seen[i] = { visible: r.visible, action: r.action, yaw: r.yaw, carry: r.carry, pos: [...r.pos], still: p.still, alone: p.alone, mark: p.mark };
    });
  }
  return { faults, counts, crowd };
}
const summary = (faults) => JSON.stringify(faults.slice(0, 6));

/** 게임의 Player를 그대로 쓰는 주인공. 스스로 마을을 거닌다. */
function wanderingHero(at = [2.2, -50]) {
  const motion = { s: { sit: { x: 0 } }, place() {}, update(dt, c) { this.s.sit.x += ((c.sit ? 1 : 0) - this.s.sit.x) * Math.min(1, dt * 3); } }, player = new Player({ person: {}, motion, space, guide: new Wanderer(5, space.solids), sights: SIGHTS, at, yaw: 0 }), idle = { move: [0, 0], pressed: new Set(), run: false };
  const hero = (dt, people) => { player.update(dt, idle, 0, people.filter((r) => r.visible).map((r) => ({ x: r.pos[0], z: r.pos[1], r: 0.3, head: [r.pos[0], 1.5, r.pos[1]] }))); if (player.seat) hero.sat = true; hero.places.add(player.goal?.path.at(-1).map(Math.round).join()); return { pos: [player.pos[0], player.pos[2]], yaw: player.yaw, speed: player.speed }; }; hero.places = new Set(); return hero;
}

test('주인공이 거니는 20분 동안 아무도 부딪히거나 끊기거나 갇히지 않는다', () => {
  const v = village(), hero = wanderingHero(), { faults, counts, crowd } = watch(v.residents, (dt, me) => v.update(dt, me), 1200, hero);
  assert.equal(faults.length, 0, summary(faults)); assert.ok(counts.longest < 10, `나아가지 못한 가장 긴 시간 ${counts.longest.toFixed(1)}초`); assert.ok(counts.brush < 6, `남에게 스치며 걸은 시간 ${counts.brush.toFixed(1)}초`);
  assert.ok(counts.inn >= 10 && counts.home >= 8 && counts.sit >= 10 && counts.talk >= 10, JSON.stringify(counts)); assert.ok(hero.sat && hero.places.size >= 6, '주인공이 여러 곳을 다니고 의자에도 앉는다');
  const part = (a, b) => crowd.slice(a * FPS, b * FPS).reduce((x, y) => x + y, 0) / ((b - a) * FPS); for (let t = 0; t < 1200; t += 240) assert.ok(part(t, t + 240) > 3.5, `${t}초부터 네 분 동안 밖에 보이는 사람이 평균 ${part(t, t + 240).toFixed(1)}명`);
});

test('저녁의 앞쪽과 뒤쪽에 모두 여관을 드나들고 앉고 이야기한다. 모두가 한꺼번에 움직이지 않는다', () => {
  const v = village(3), step = (dt, me) => v.update(dt, me), early = watch(v.residents, step, 600).counts, late = watch(v.residents, step, 600).counts; for (const c of [early, late]) assert.ok(c.inn > 0 && c.sit > 0 && c.talk > 0 && c.home > 0, JSON.stringify(c));
  const w = village(11), was = w.residents.map((r) => r.action), starts = []; let marching = 0; for (let n = 0; n < 300 * FPS; n++) { w.update(1 / FPS, SOMEWHERE); let walking = 0; w.residents.forEach((r, i) => { if (r.action === 'walk') { walking++; if (was[i] !== 'walk') starts.push(n / FPS); } was[i] = r.action; }); if (walking === w.residents.length) marching++; }
  assert.ok(marching / FPS < 6, `여덟 명이 함께 걸은 시간 ${(marching / FPS).toFixed(1)}초`); const most = Math.max(...starts.map((t) => starts.filter((u) => u >= t && u < t + 1).length)); assert.ok(most <= 4, `1초 안에 ${most}명이 걷기 시작했다`);
});

test('씨앗이 같으면 같은 저녁이고 다르면 다른 저녁이다', () => {
  const run = (seed) => { const v = village(seed); for (let n = 0; n < 200 * FPS; n++) v.update(1 / FPS, SOMEWHERE); return JSON.stringify(v.residents.map((r) => [r.pos, r.action, r.carry])); }; assert.equal(run(5), run(5)); assert.notEqual(run(5), run(6));
});

test('주인공이 문 앞이나 길을 막아도 돌아가거나 기다리고, 겹치거나 갇히지 않는다', () => {
  const [x, , z] = town.doors.inn.pos; for (const at of [[x + 1, z], [x + 2.6, z], [2, 28], [-2, -8]]) {
    const v = village(9), me = { pos: at, yaw: 0, speed: 0 }; let near = 9; const { faults, counts } = watch(v.residents, (dt) => { v.update(dt, me); for (const r of v.residents) if (r.visible && r.action !== 'sit') near = Math.min(near, hypot(r.pos[0] - at[0], r.pos[1] - at[1])); }, 240);
    assert.equal(faults.length, 0, `${at} ${summary(faults)}`); assert.ok(near >= 2 * BODY - 0.004, `주인공에게 ${near.toFixed(2)}m까지 다가왔다`); assert.ok(counts.longest < 10, `${at} ${counts.longest}`);
  }
});

test('길 한가운데 선 사람을 멈추지 않고 부드럽게 비켜 간다', () => {
  const walk = (block) => { const v = village(), r = v.residents.find((q) => q.id === 'woodcutter'), trail = []; for (let n = 0; n < 24 * FPS; n++) { v.update(1 / FPS, { pos: block, yaw: 0, speed: 0 }); trail.push({ pos: [...r.pos], speed: r.speed }); } return trail; };
  const free = walk([400, 400]), at = free[12 * FPS].pos, near = (t) => Math.min(...t.map((q) => hypot(q.pos[0] - at[0], q.pos[1] - at[1]))), round = walk(at); assert.ok(near(free) < 0.1); assert.ok(near(round) >= 2 * BODY && near(round) < 1.6, `${near(round).toFixed(2)}m 떨어져 지나갔다`);
  const slowest = Math.min(...round.slice(4 * FPS, 20 * FPS).map((q) => q.speed)); assert.ok(slowest > 0.7, `가장 느릴 때 ${slowest.toFixed(2)}m/s`); assert.ok(hypot(round.at(-1).pos[0] - free.at(-1).pos[0], round.at(-1).pos[1] - free.at(-1).pos[1]) < 2.5, '비켜 간 뒤 제 길로 돌아왔다');
});

test('가까이 온 주인공을 이따금 쳐다본다', () => {
  const v = village(4), sitter = v.residents.find((r) => r.id === 'farmer'), [x, z] = sitter.pos, passes = 6; let looked = 0;
  for (let k = 0; k < passes; k++) {
    let seen = false;
    for (let n = 0; n < 11 * FPS; n++) { const me = [x + 1.5, z + (n / FPS - 5) * 1.3]; v.update(1 / FPS, { pos: me, yaw: 0, speed: 1.3 }); const look = sitter.lookAt; seen ||= !!look && hypot(look[0] - me[0], look[2] - me[1]) < 0.05; }
    if (seen) looked++;
  }
  assert.ok(looked > 0 && looked < passes, `${passes}번 지나가는 동안 ${looked}번 보았다`);
});

test('서서 이야기하던 사람은 주인공이 걸어오면 비켜선다', () => {
  const v = village(4), talking = () => v.residents.find((r) => r.visible && r.action === 'talk'); for (let n = 0; n < 600 * FPS && !talking(); n++) v.update(1 / FPS, SOMEWHERE);
  const r = talking(), [x, z] = r.pos; for (let n = 0; n < 1.7 * FPS; n++) v.update(1 / FPS, { pos: [x, z - 3 + (n / FPS) * 1.3], yaw: 0, speed: 1.3 });
  assert.ok(Math.abs(r.pos[0] - x) > 0.3, `옆으로 ${Math.abs(r.pos[0] - x).toFixed(2)}m`);
});

test('어긋난 것을 일부러 만들면 모두 잡아낸다', () => {
  const broken = (spoil, seconds = 60) => { const v = village(); let t = 0; return new Set(watch(v.residents, (dt, me) => { v.update(dt, me); spoil(v.residents, (t += dt)); }, seconds).faults.map((f) => f.kind)); }, [x, , z] = town.doors.inn.pos;
  assert.ok(broken(([a]) => { a.pos = [x - 4, z]; }).has('파묻힘')); assert.ok(broken((people) => { const [a, b] = people.filter((r) => r.visible && r.action !== 'sit'); b.pos = [a.pos[0] + 0.3, a.pos[1]]; }).has('겹침')); assert.ok(broken(([a], t) => { if (Math.abs(t - 20) < 0.02) a.pos = [a.pos[0] + 1, a.pos[1]]; }).has('순간이동'));
  assert.ok(broken(([a]) => { a.pos = [3, 20]; a.action = 'walk'; }).has('버벅거림')); assert.ok(broken(([a], t) => { a.carry = t > 20 ? 'axe' : null; }).has('물건이 바뀜')); assert.ok(broken(([a], t) => { a.yaw += t > 20 && t < 20.1 ? 1 : 0; }).has('휙 돌기')); assert.ok(broken(([a]) => { a.gesture = 1.5; }, 1).has('값'));
});

test('길은 막힌 곳을 비켜 매끈하게 이어진다', () => {
  const spots = [[2.2, -50], [-6.5, 33], [17, 109], [-5, -63.1], [-42, 29], [6.5, 33], [40.4, -38.5], [18.4, 83.7], [9.5, 4], [0, -90]];
  for (const a of spots) for (const b of spots) {
    if (a === b) continue; const path = planPath(a, b); assert.ok(hypot(path[0][0] - a[0], path[0][1] - a[1]) < 1e-9 && hypot(path.at(-1)[0] - b[0], path.at(-1)[1] - b[1]) < 0.6, `${a} → ${b}`); let length = 0;
    path.slice(1).forEach((p, i) => {
      const q = path[i], l = hypot(p[0] - q[0], p[1] - q[1]); length += l; assert.ok(l <= 1.001, '점 사이가 1m를 넘지 않는다'); for (let t = 0; t <= 1; t += 0.25) for (const s of walls) assert.ok(gap(s, q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t) > BODY - 0.02, `${a} → ${b}: ${p}`);
      if (i && i < path.length - 3) { const o = path[i - 1]; assert.ok(Math.abs(wrap(Math.atan2(p[0] - q[0], p[1] - q[1]) - Math.atan2(q[0] - o[0], q[1] - o[1]))) < 1.1, `${a} → ${b}: ${q}에서 꺾인다`); }
    }); assert.ok(length < hypot(a[0] - b[0], a[1] - b[1]) * 1.6 + 8, `${a} → ${b}: 돌아가는 길이 ${length.toFixed(0)}m`);
  }
  const blocked = planPath([2, 20], [-14, 33]); assert.ok(blocked.length > 5 && !buried(blocked.at(-1)), '집 안을 가리키면 집 앞에서 끝난다');
});

test('구경은 마을을 골고루 돈다', () => {
  const guide = new Wanderer(5, space.solids); guide.net.furnish(seats); let at = [2.2, -50]; const ends = new Map(), kinds = new Set();
  for (let i = 0; i < 40; i++) {
    const g = guide.next(at), end = g.path.at(-1), key = end.map((v) => Math.round(v / 3)).join(); kinds.add(g.purpose); ends.set(key, (ends.get(key) ?? 0) + 1);
    assert.ok(g.path.length > 1 && g.wait > 0 && g.path.flat().every(Number.isFinite)); assert.ok(hypot(g.path[0][0] - at[0], g.path[0][1] - at[1]) < 1e-9, '선 자리에서 이어진다');
    if (g.purpose === 'sit') assert.ok(seats.includes(g.seat) && hypot(g.seat.pos[0] - end[0], g.seat.pos[2] - end[1]) < 0.8, '의자 앞에서 끝난다'); at = end;
  }
  assert.deepEqual([...kinds].sort(), ['look', 'sit', 'stroll']); assert.ok(ends.size >= 9, `${ends.size}곳`); assert.ok(Math.max(...ends.values()) <= 9, '한 곳만 되풀이하지 않는다');
});

/** 주인공을 at에 세우고 way(초)가 주는 쪽으로 seconds초 민다. way가 null을 주면 손을 놓은 것이다. 한 장에 가장 멀리 움직인 거리를 함께 돌려준다. */
function steer(at, way, seconds, dt = 1 / 60) {
  for (let i = 0; i < 9; i++) at = space.push(...at, 0.3); const motion = { s: { sit: { x: 0 } }, place() {}, update() {} }, player = new Player({ person: {}, motion, space, guide: new Wanderer(5, space.solids), sights: SIGHTS, at, yaw: 0 }); player.auto = false; player.idle = 0; let most = 0, reached = 0;
  for (let t = 0; t < seconds; t += dt) { const yaw = way(t, player), was = player.pos; player.update(dt, { move: yaw === null ? [0, 0] : [0, 1], run: false, pressed: new Set() }, yaw ?? 0, []); most = Math.max(most, hypot(player.pos[0] - was[0], player.pos[2] - was[2])); if (player.goal?.arrived) reached++; }
  return { player, most, reached };
}

test('집과 울타리 사이에서 손을 놓아도 스스로 빠져나온다', () => {
  for (const at of [[-4.5, -37.2], [-4.3, -34.5], [-4.7, -40.5]]) { const { player, reached } = steer(at, () => null, 200); assert.ok(reached > 0, `${at}에서 나오지 못하고 ${player.pos.map((v) => v.toFixed(1))}에 있다`); }
});

test('길 찾기 지도 바깥에서 손을 놓아도 마을로 돌아온다', () => {
  for (const at of [[-88, 10], [-92, 60], [96, 20], [90, -60]]) { const { player } = steer(at, () => null, 60); assert.ok(Math.abs(player.pos[0]) < 76, `${at}에서 돌아오지 못하고 ${player.pos.map((v) => v.toFixed(1))}에 있다`); }
});

test('물가와 마을 끝을 따라 걸어도 몸이 튀지 않는다', () => {
  // [처음 자리, 미는 쪽]. 잔교 동쪽 물가, 잔교 옆 모래밭을 가로지르기, 잔교에 비껴 오르기, 농장 옆 숲의 끝자락, 남쪽 끝
  for (const [at, yaw] of [[[45, 100], 0.9], [[50, 96], 1.2], [[56, 90], 0.4], [[22, 99.3], -Math.PI / 2], [[12, 99.3], Math.PI / 2], [[18.1, 96], 0], [[17, 104], Math.PI / 2], [[17, 104], 0], [[-38, -11], Math.PI / 2], [[-28, 66], 1.9], [[36, 4], -1.6], [[2, -108], Math.PI], [[2, -108], 2.4]]) { const { most, player } = steer(at, () => yaw, 40); assert.ok(most < 0.06, `${at}에서 ${yaw} 쪽으로 걷다 한 장에 ${most.toFixed(2)}m 움직였다(${player.pos.map((v) => v.toFixed(1))})`); }
});

test('직접 움직이면 맡아 둔 의자를 바로 돌려준다', () => {
  const people = village(), { net } = people, held = () => net.seats.filter((s) => s.by instanceof Wanderer).length; let sat = false;
  const { player } = steer([-5, 36], (t, p) => (sat ? 0 : ((sat = !!p.goal?.seat), null)), 200); assert.ok(sat, '의자로 가는 일이 없었다'); assert.equal(player.goal, null); assert.equal(held(), 0);
});
