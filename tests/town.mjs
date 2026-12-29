// 시험이 함께 쓰는 마을. 그래픽 카드 없이 실제 집과 물건과 나무를 짓고, 사람들을 빠르게 돌리며 어긋난 것을 찾는다.
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { buildTrees } from '../src/world/trees.js';
import { heightAt } from '../src/world/terrain.js';
import { SIGHTS } from '../src/world/layout.js';
import { Space } from '../src/game/space.js';
import { bounds } from '../src/game/bounds.js';
import { Player } from '../src/game/player.js';
import { Village } from '../src/sim/village.js';
import { Wanderer } from '../src/sim/paths.js';
import { Encounter } from '../src/game/encounter.js';

export const BODY = 0.32, FPS = 30; const LOW = 0.9; // 사람의 반지름, 1초의 프레임 수, 앉을 때 몸이 닿아도 되는 가구의 높이(m)
const ACTIONS = new Set(['walk', 'stand', 'talk', 'sit', 'work', 'inside']), CARRY = new Set([null, 'basket', 'axe', 'hoe', 'bucket', 'fish']);
export const hypot = Math.hypot, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), SOMEWHERE = { pos: [400, 400], yaw: 0, speed: 0 };

/** 가짜 카드로 지은 마을. { town, seats, walls, space } */
export let town, seats, walls, space;
{
  const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true });
  const world = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake }, scene = { drawables: new Set(), lights: [] };
  town = buildBuildings(world, scene, heightAt); const props = buildProps(world, scene, heightAt), trees = await buildTrees(world, scene, heightAt); seats = props.seats; walls = [...town.colliders, ...props.colliders, ...trees.colliders]; space = new Space({ heightAt, open: bounds }).add(walls);
}
export const village = (seed = 7, memory = undefined) => new Village({ doors: town.doors, seats, colliders: space.solids, seed, memory });

/** 몸 가운데에서 막힌 곳의 겉까지. paths.js의 셈을 쓰지 않고 따로 잰다. */
export function gap(s, x, z) {
  const dx = x - s.at[0], dz = z - s.at[1]; if (!s.half) return hypot(dx, dz) - s.r; const c = Math.cos(s.yaw), n = Math.sin(s.yaw), u = Math.abs(dx * c - dz * n) - s.half[0], v = Math.abs(dx * n + dz * c) - s.half[1];
  return u < 0 && v < 0 ? Math.max(u, v) : hypot(Math.max(0, u), Math.max(0, v));
}
/** 어느 건물이나 물건에 파묻혔나. 문턱을 넘는 사람과 의자에 앉는 사람은 그 문과 그 의자에 닿아도 된다. */
export function buried([x, z]) {
  for (const s of walls) {
    if (gap(s, x, z) > BODY - 0.004) continue;
    if (Object.values(town.doors).some((d) => hypot(d.pos[0] - x, d.pos[2] - z) < 0.6)) continue; if ((s.height ?? 9) < LOW && seats.some((q) => hypot(q.pos[0] - x, q.pos[2] - z) < 1.1)) continue; return s;
  }
  return null;
}

/** 마을을 seconds초 돌리며 어긋난 것을 모은다. counts의 brush는 걷다가 남에게 몸이 스친 시간(초), longest는 걷는다면서 나아가지 못한 가장 긴 시간(초)이다. hero(dt, 주민들)는 주인공을 움직이고 { pos, yaw, speed }를 돌려준다. */
export function watch(people, step, seconds, hero = () => SOMEWHERE) {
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
        if (hypot(r.pos[0] - p.pos[0], r.pos[1] - p.pos[1]) > 1.6 * dt) fault('순간이동', r, p.pos.map((v) => v.toFixed(2)).join()); if (Math.abs(wrap(r.yaw - p.yaw)) > 3.1 * dt) fault('휙 돌기', r); if (r.carry !== p.carry && !p.attending) fault('물건이 바뀜', r, `${p.carry} → ${r.carry}`);
      }
      if (r.visible && !p.visible && seen[i] && !Object.values(town.doors).some((d) => hypot(d.pos[0] - r.pos[0], d.pos[2] - r.pos[1]) < 0.6)) fault('허공에서 나타남', r);
      // 곁에 마주 선 사람 없이 이야기하는 시간. 끝나는 때는 둘이 조금 다르다
      if (r.action === 'talk' && !r.attending && !p.attending && !people.some((o) => o !== r && o.action === 'talk' && hypot(o.pos[0] - r.pos[0], o.pos[1] - r.pos[1]) < 1.75)) { if ((p.alone += dt) > 0.3) { fault('혼잣말', r); p.alone = 0; } } else p.alone = 0;
      // 걷는다면서 반 걸음도 나아가지 못한 시간
      if (r.action !== 'walk' || hypot(r.pos[0] - p.mark[0], r.pos[1] - p.mark[1]) > 0.4) { p.still = 0; p.mark = [...r.pos]; } else if ((p.still += dt) > 30) { fault('버벅거림', r); p.still = 0; } counts.longest = Math.max(counts.longest, p.still);
      if (r.action !== p.action) { if (r.action === 'sit') counts.sit++; if (r.action === 'talk') counts.talk++; if (r.action === 'inside') hypot(r.pos[0] - inn[0], r.pos[1] - inn[2]) < 0.6 ? counts.inn++ : counts.home++; }
      seen[i] = { visible: r.visible, attending: r.attending, action: r.action, yaw: r.yaw, carry: r.carry, pos: [...r.pos], still: p.still, alone: p.alone, mark: p.mark };
    });
  }
  return { faults, counts, crowd };
}
export const summary = (faults) => JSON.stringify(faults.slice(0, 6));

/** 화면 없이 움직이는 게임의 Player */
export function makePlayer(at) {
  const motion = { s: { sit: { x: 0 } }, place() {}, update(dt, c) { this.s.sit.x += ((c.sit ? 1 : 0) - this.s.sit.x) * Math.min(1, dt * 3); } }; return new Player({ person: {}, motion, space, guide: new Wanderer(5, space.solids), sights: SIGHTS, at, yaw: 0 });
}
const others = (people) => people.filter((r) => r.visible).map((r) => ({ x: r.pos[0], z: r.pos[1], r: 0.3, head: [r.pos[0], 1.5, r.pos[1]] }));
/** 스스로 마을을 거니는 주인공 */
export function wanderingHero(at = [2.2, -50]) {
  const player = makePlayer(at), idle = { move: [0, 0], pressed: new Set(), run: false };
  const hero = (dt, people) => { player.update(dt, idle, 0, others(people)); if (player.seat) hero.sat = true; hero.places.add(player.goal?.path.at(-1).map(Math.round).join()); return { pos: [player.pos[0], player.pos[2]], yaw: player.yaw, speed: player.speed }; }; hero.places = new Set(); return hero;
}

/**
 * 화면과 소리가 없는 한 판. 게임과 같은 순서로 만남(Encounter), 마을, 주인공이 돈다.
 * frame(dt, { move, press: [자판] })가 한 장이고, camera는 늘 aim이 가리키는 쪽을 본다. said에는 화면에 뜬 알림이 쌓인다.
 */
export function play(v, at = [2.2, -50]) {
  const player = makePlayer(at), said = [], game = { player, village: v, space, camera: { yaw: 0, mine: 1 }, view: { position: [0, 3, 0] }, tell: (t) => said.push(t) }, meet = (game.encounter = new Encounter(game)); player.auto = false;
  const frame = (dt = 1 / FPS, { move = [0, 0], press = [], wheel = 0 } = {}, step = v.update.bind(v)) => { const input = meet.update(dt, { move, look: [0, 0], zoom: wheel, wheel, run: false, pressed: new Set(press) }); step(dt, { pos: [player.pos[0], player.pos[2]], yaw: player.yaw, speed: player.speed }); player.update(dt, input, game.camera.yaw, others(v.residents)); };
  const aim = ([x, z]) => { game.camera.yaw = Math.atan2(x - player.pos[0], z - player.pos[2]); };
  /** 마당을 가로질러 가까운 곳까지 걸어간다. until이 참이면 그친다. */
  const go = (to, until = () => false, limit = 90) => { player.goTo(to(), { lookAt: [to()[0], 1, to()[1]], done: () => {} }); for (let t = 0; t < limit && !until(); t += 1 / FPS) { if (Math.round(t * FPS) % (2 * FPS) === 0 || !player.goal) player.goTo(to(), { lookAt: [to()[0], 1, to()[1]], done: () => {} }); aim(to()); frame(); } player.drop(); return until(); };
  /** 그 사람에게 가서 말을 건다. 집 안에 있으면 문을 두드린다. 말을 걸었으면 참이다. */
  const meetUp = (id, limit = 200) => {
    const mind = v.mind(id), near = (p, r) => hypot(player.pos[0] - p[0], player.pos[2] - p[1]) < r;
    for (let t = 0; t < limit; t += 4) {
      if (mind.inside) { const door = town.doors[mind.inside], out = [door.pos[0] + Math.sin(door.yaw) * 1.9, door.pos[2] + Math.cos(door.yaw) * 1.9]; if (!go(() => out, () => near(out, 0.6) || !mind.inside, 60) || !mind.inside) continue; aim([door.pos[0], door.pos[2]]); frame(1 / FPS); if (meet.focus?.kind === 'door') frame(1 / FPS, { press: ['KeyE'] }); for (let k = 0; k < 9 * FPS && !mind.free; k++) frame(); }
      else if (go(() => mind.body.pos, () => near(mind.body.body, 2.1) && mind.free, 30)) { aim(mind.body.body); frame(); if (meet.focus?.kind === 'talk' && meet.focus.id === id) { frame(1 / FPS, { press: ['KeyE'] }); if (meet.talk) return true; } }
    }
    return false;
  };
  /** 이야기가 끝날 때까지 pick(말, 고를 말들)이 주는 차례를 고른다. */
  const talk = (pick) => { const heard = []; for (let k = 0; meet.talk && k < 400 * FPS; k++) { const { talk: t } = meet; if (t.chosen === null && t.wait <= -0.2) { heard.push(t.text); frame(1 / FPS, { press: [`Digit${pick(t.text, t.choices) + 1}`] }); } else frame(); } return heard; };
  return { game, player, meet, said, frame, aim, go, meetUp, talk };
}
