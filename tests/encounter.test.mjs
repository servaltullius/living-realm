// 주인공이 실제 마을에서 말을 걸고 부탁을 들어주고 소문이 도는 것을 화면 없이 빠르게 해 본다.
//   node --test tests/encounter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAVORS, Memory, VILLAGERS } from '../src/sim/memory.js';
import { Input } from '../src/game/input.js';
import { Random } from '../src/core/random.js';
import { FPS, SOMEWHERE, hypot, play, seats, summary, town, village, watch } from './town.mjs';

const leave = (_, choices) => choices.length - 1, choose = (re) => (_, choices) => { const n = choices.findIndex((c) => re.test(c)); return n < 0 ? choices.length - 1 : n; };

test('부탁 셋을 실제로 걸어 다니며 끝까지 해낸다', () => {
  const v = village(7), p = play(v), { memory } = v;
  assert.ok(p.meetUp('fisher'), '헤이크에게 말을 걸지 못했다'); assert.equal(v.mind('fisher').body.carry, 'fish'); p.talk(choose(/걱정|제가 갖다드릴게요/)); assert.equal(memory.carry, 'fish'); assert.equal(v.mind('fisher').body.carry, null, '물고기는 하나다'); p.frame(); assert.equal(p.player.carry, 'fish');
  assert.ok(p.meetUp('innkeeper'), '고르단에게 말을 걸지 못했다'); p.talk(choose(/물고기예요/)); assert.equal(memory.stages.fish, 'done'); p.frame(); assert.equal(p.player.carry, null); assert.equal(v.mind('innkeeper').body.carry, 'fish'); for (let k = 0; k < 120 * FPS && v.mind('innkeeper').inside !== 'inn'; k++) p.frame(); assert.equal(v.mind('innkeeper').inside, 'inn', '고르단이 물고기를 여관에 들여놓는다'); assert.equal(v.mind('innkeeper').body.carry, null);
  assert.ok(p.meetUp('elder')); assert.equal(v.mind('elder').body.carry, 'bucket'); p.talk(choose(/물통은 왜|길어다 드릴게요/)); assert.equal(memory.carry, 'bucket');
  const spot = p.meet.target('water').at; p.go(() => [spot[0], spot[2]], () => p.meet.focus?.kind === 'well', 90); assert.equal(p.meet.focus?.kind, 'well', '우물이 골라지지 않는다'); p.frame(1 / FPS, { press: ['KeyE'] }); for (let k = 0; k < 12 * FPS && memory.stages.water !== 'ready'; k++) p.frame(); assert.equal(memory.stages.water, 'ready');
  assert.ok(p.meetUp('elder')); p.talk(choose(/물 길어/)); assert.equal(memory.stages.water, 'done'); assert.equal(v.mind('elder').body.carry, 'bucket');
  assert.ok(p.meetUp('farmwife')); p.talk(choose(/누구 찾|제가 전할게요/)); assert.equal(memory.stages.word, 'taken'); assert.ok(p.meetUp('farmer')); p.talk(choose(/수프/)); assert.equal(memory.stages.word, 'done'); for (let k = 0; k < 150 * FPS && v.mind('farmer').inside !== 'farm'; k++) p.frame(); assert.equal(v.mind('farmer').inside, 'farm', '오르빈이 저녁을 먹으러 간다');
});

test('물건은 받는 사람이 돌아서서 팔을 내민 다음에 넘어간다', () => { // 말을 아무리 빨리 넘겨도 그렇다
  const v = village(7), p = play(v), pick = (re) => { const { talk } = p.meet; return talk.chosen !== null ? ['KeyE'] : talk.wait <= 0 ? [`Digit${Math.max(0, talk.choices.findIndex((c) => re.test(c))) + 1}`] : []; };
  for (const [id, re, taker] of [['fisher', /걱정|제가 갖다드릴게요/, p.player], ['innkeeper', /물고기예요/, v.mind('innkeeper').body]]) {
    assert.ok(p.meetUp(id)); const lefts = []; for (let k = 0; p.meet.talk && k < 60 * FPS; k++) { p.frame(1 / FPS, { press: pick(re) }); if (taker.reach) { assert.equal(taker.reach.item, 'fish'); assert.equal(taker.carry, null); assert.ok(Math.abs(v.mind(id).body.turn) < 0.8, '돌아서는 중에 팔을 내밀었다'); lefts.push(taker.reach.left); } }
    assert.equal(taker.carry, 'fish'); assert.equal(taker.reach, null); assert.ok(lefts.length > 0.55 * FPS, `팔을 ${lefts.length}장만 내밀었다`); assert.ok(lefts.every((n, i) => n > 0 && n <= 1 && (i === 0 || n < lefts[i - 1])), '남은 몫이 1에서 0으로 줄지 않았다');
  }
});

test('아무 때나 말을 걸고 두드리고 앉아도 아무도 부딪히거나 끊기거나 갇히지 않는다', () => {
  let talks = 0, knocks = 0, sits = 0;
  for (const seed of [1, 2, 3]) {
    const v = village(seed), p = play(v), r = new Random(seed + 50), idle = { left: 0 }; let plan = null;
    const step = (dt) => {
      const press = []; let move = [0, 0]; const { meet, player } = p;
      if (meet.talk) { plan = null; if (meet.talk.chosen === null && meet.talk.wait < -0.3 && r.next() < 0.1) press.push(`Digit${r.int(1, meet.talk.choices.length)}`); }
      else if (idle.left > 0) { idle.left -= dt; if (idle.left <= 0 && player.seat) move = [0, 1]; }
      else if (meet.focus && r.next() < 0.15) { press.push('KeyE'); if (meet.focus.kind === 'talk') talks++; else if (meet.focus.kind === 'door') { knocks++; idle.left = r.range(3, 14); } else { sits++; idle.left = r.range(5, 15); } }
      else if (!plan || (plan.left -= dt) < 0) { const who = r.pick(v.minds), door = r.pick(Object.values(town.doors)), seat = r.pick(seats), roll = r.next(), to = roll < 0.65 ? () => [...who.body.pos] : roll < 0.85 ? () => [door.pos[0] + Math.sin(door.yaw) * 1.9, door.pos[2] + Math.cos(door.yaw) * 1.9] : () => [seat.pos[0], seat.pos[2]]; plan = { to, left: r.range(8, 25) }; player.goTo(to(), { lookAt: [to()[0], 1, to()[1]], done: () => {} }); }
      if (plan) p.aim(plan.to()); p.frame(dt, { move, press }, () => {}); return { pos: [player.pos[0], player.pos[2]], yaw: player.yaw, speed: player.speed };
    };
    const { faults, counts } = watch(v.residents, (dt, me) => v.update(dt, me), 900, step); assert.equal(faults.length, 0, `씨앗 ${seed}: ${faults.length}번 ${summary(faults)}`); assert.ok(counts.longest < 12, `씨앗 ${seed}: 나아가지 못한 가장 긴 시간 ${counts.longest.toFixed(1)}초`);
    for (const m of v.minds) { assert.ok(!m.guest || p.meet.talk, `${m.def.id}가 이야기가 끝났는데도 멈춰 있다`); assert.ok(!m.talk || v.talks.has(m.talk), `${m.def.id}가 끝난 이야기에 붙들려 있다`); }
  }
  assert.ok(talks > 40 && knocks > 5 && sits > 3, `말 걸기 ${talks}, 두드리기 ${knocks}, 앉기 ${sits}`);
});

test('소문은 함께 이야기한 사람에게만 퍼지고, 저녁이 가는 동안 마을에 번진다', () => {
  const spread = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const v = village(seed), { memory } = v; const tell = memory.tell.bind(memory); memory.tell = (a, b, deed) => { const x = v.mind(a), y = v.mind(b), new_ = tell(a, b, deed); if (new_) assert.ok(hypot(x.body.body[0] - y.body.body[0], x.body.body[1] - y.body.body[1]) < 2.5, `${a}와 ${b}는 멀리 있다`); return new_; };
    memory.move('accept', 'fish'); const deed = memory.move('finish', 'fish'), knows = () => VILLAGERS.filter((id) => memory.knows(id, deed)).length, far = { pos: [400, 400], yaw: 0, speed: 0 }; const at = {}; for (let n = 0; n < 40 * 60 * FPS; n++) { v.update(1 / FPS, far); if (n % (60 * FPS) === 0) at[n / (60 * FPS)] = knows(); } spread.push([at[5], at[10], at[20], knows()]);
  }
  const mean = (k) => spread.reduce((s, x) => s + x[k], 0) / spread.length; assert.ok(mean(1) > 2.5 && mean(3) > 5, JSON.stringify(spread)); assert.ok(spread.every((s) => s[0] < 8), '한순간에 다 알지는 못한다');
});

test('문을 두드리면 안에 있던 사람이 나와 기다리고, 빈집은 조용하다', () => {
  const v = village(5), p = play(v); let tried = 0;
  for (const mind of v.minds) { for (let k = 0; k < 30 * FPS; k++) v.update(1 / FPS, { pos: [400, 400], yaw: 0, speed: 0 }); for (let k = 0; k < 400 * FPS && !(mind.resting); k++) v.update(1 / FPS, { pos: [400, 400], yaw: 0, speed: 0 }); if (!mind.resting) continue; const door = mind.inside; assert.equal(v.knock(door, [mind.def.id]), mind); let out = 0; for (let k = 0; k < 12 * FPS && !mind.body.visible; k++) { v.update(1 / FPS, { pos: [400, 400], yaw: 0, speed: 0 }); out = k / FPS; } assert.ok(mind.body.visible, `${mind.def.id}가 나오지 않는다`); assert.ok(out < 8, `${out.toFixed(1)}초`); tried++; }
  assert.ok(tried >= 5, `${tried}명`); for (const m of v.minds) m.resting = false; assert.equal(v.knock('h2'), null);
});

test('거절은 가까이 있던 사람만 알게 되고, 집에 가려지면 모른다', () => {
  const v = village(7), id = (m) => m.def.id, far = { pos: [400, 400], yaw: 0, speed: 0 }; for (let n = 0; n < 30 * FPS; n++) v.update(1 / FPS, far); const [a, b, c] = v.minds.filter((m) => m.body.visible && m.def.id !== 'fisher'); const at = [6, 26];
  v.update(1 / FPS, { pos: at, yaw: 0, speed: 0 }); for (const [m, pos] of [[a, [8, 27]], [b, [6, 40]], [c, [14, 9]]]) { m.body.pos = pos; m.body.visible = true; m.body.seat = null; }
  const seen = v.minds.filter((m) => v.sees(m, Infinity, 5)).map(id); assert.ok(seen.includes(id(a)) && !seen.includes(id(b)) && !seen.includes(id(c)), seen.join()); v.settle('refuse', 'fish'); const [deed] = v.memory.deeds; assert.ok(v.memory.knows(id(a), deed)); assert.ok(!v.memory.knows(id(b), deed) && !v.memory.knows(id(c), deed)); assert.ok(v.memory.knows('fisher', deed));
});

test('집이 가로막으면 가까워도 보지 못한다', () => {
  const v = village(7); let blocked = 0; const [m] = v.minds; m.body.visible = true; m.body.seat = null;
  for (const door of Object.values(town.doors)) { const s = Math.sin(door.yaw), c = Math.cos(door.yaw), front = [door.pos[0] + s * 1.5, door.pos[2] + c * 1.5], back = [door.pos[0] - s * 9.5, door.pos[2] - c * 9.5], beside = [front[0] + s * 4, front[1] + c * 4]; m.body.pos = front; m.body.yaw = door.yaw; const see = (pos) => { v.player = { pos, yaw: 0, speed: 0 }; return v.sees(m, Infinity, 12); }; assert.ok(see(beside), `${door.id} 앞마당은 보인다`); if (!see(back)) blocked++; }
  assert.ok(blocked >= 11, `열세 집 가운데 ${blocked}채가 가린다`);
});

test('문턱을 넘거나 의자에 앉는 중인 사람에게는 말을 걸 수 없다', () => {
  const v = village(7), p = play(v), far = { pos: [400, 400], yaw: 0, speed: 0 }; let crossing = 0, offered = 0;
  for (let n = 0; n < 300 * FPS; n++) { v.update(1 / FPS, far); for (const m of v.minds) { if (!m.body.visible) continue; const [x, z] = m.body.pos; p.player.pos = [x + 1, 0, z]; p.aim([x, z]); const focus = p.meet.look(); if (m.stepping) { crossing++; assert.ok(!(focus?.kind === 'talk' && focus.id === m.def.id), `${m.def.id}`); } else if (focus?.id === m.def.id) offered++; } }
  assert.ok(crossing > 200 && offered > 2000, `문턱 ${crossing}장, 말을 걸 수 있는 ${offered}장`);
});

test('껐다 켜면 부탁과 소문이 이어지고 물건도 손에 있다', () => {
  const v = village(7), p = play(v); assert.ok(p.meetUp('fisher')); p.talk(choose(/걱정|제가 갖다드릴게요/)); const memory = Memory.read(JSON.stringify(v.memory)), w = village(7, memory), q = play(w); q.frame(); assert.equal(q.player.carry, 'fish'); assert.equal(w.mind('fisher').body.carry, null, '물고기가 둘이 되지 않는다'); assert.ok(q.meetUp('fisher')); assert.match(q.talk(leave)[0], /물고기는 아직/); assert.ok(q.meetUp('innkeeper')); q.talk(choose(/물고기예요/)); assert.equal(memory.stages.fish, 'done');
});

test('부탁이 어느 때 끝나도 받은 사람은 제 볼일을 보러 간다', () => { // 비질하고 돌아가는 길에 물건을 받아도 그 자리에 멈추지 않는다
  const goal = { fish: 'inn', water: 'h5', word: 'farm' }; let done = 0, sweeping = 0;
  for (const seed of [3, 7]) {
    const v = village(seed), r = new Random(seed), run = (seconds, until = () => false) => { for (let k = 0; k < seconds * FPS; k++) { if (until()) return true; v.update(1 / FPS, SOMEWHERE); } return until(); };
    for (let n = 0; n < 45; n++) {
      run(r.range(5, 45)); const favor = r.pick(Object.keys(FAVORS)), mind = v.mind(FAVORS[favor].to); if (!run(200, () => mind.free)) assert.fail(`${mind.def.id}에게 말을 걸 수 없다`); if (mind.body.action === 'work') sweeping++;
      v.memory.stages[favor] = FAVORS[favor].fill ? 'ready' : 'taken'; mind.receive(); run(2); mind.release(v.settle('finish', favor)); assert.ok(run(200, () => mind.inside === goal[favor] && !mind.errand), `씨앗 ${seed}, ${n}번째: ${mind.def.id}가 ${goal[favor]}에 들어가지 않는다`); done++;
    }
  }
  assert.ok(done === 90 && sweeping > 3, `${done}번 가운데 비질하던 때가 ${sweeping}번`);
});

test('이야기하던 짝이 떠나면 그 이야기는 끝난다', () => { // 남은 사람이 주인공과 말하는 중이어도 그렇다
  let cases = 0;
  for (const seed of [7, 8, 9]) {
    const v = village(seed), step = () => v.update(1 / FPS, SOMEWHERE); for (let k = 0; k < 900 * FPS && cases < 9; k++) {
      step(); const talk = [...v.talks].find((t) => t.minds.length === 2 && t.minds.every((m) => m.free && m.body.seat)); if (!talk) continue; const [a, b] = talk.minds; a.receive(); let left = 200 * FPS; while (b.talk === talk && left--) step(); assert.ok(left > 0, '짝이 떠나지 않는다'); step(); assert.ok(!a.talk || v.talks.has(a.talk), `${a.def.id}가 끝난 이야기에 붙들려 있다`); a.release(); cases++; for (let n = 0; n < 30 * FPS; n++) { step(); for (const m of v.minds) assert.ok(!m.talk || v.talks.has(m.talk), `${m.def.id}가 끝난 이야기에 붙들려 있다`); }
    }
  }
  assert.ok(cases > 3, `${cases}번`);
});

test('문을 한 번 두드리면 한 사람만 나온다', () => {
  const v = village(5); let tried = 0; for (let n = 0; n < 60 && tried < 4; n++) {
    for (let k = 0; k < 20 * FPS; k++) v.update(1 / FPS, SOMEWHERE); const home = Object.keys(v.doors).map((id) => [id, v.minds.filter((m) => m.inside === id && m.resting && !m.summons)]).find(([, l]) => l.length > 1); if (!home) continue; const [id, list] = home, away = v.minds.find((m) => m.inside !== id), want = list.at(-1);
    assert.equal(v.knock(id, [away.def.id, want.def.id]), want, '찾는 사람이 먼저다'); assert.deepEqual(v.minds.filter((m) => m.summons), [want]); tried++;
  }
  assert.ok(tried > 1, `${tried}번`);
});

test('물을 긷다가 자리를 뜨면 물통이 차지 않는다', () => {
  for (const leave of ['KeyF', 'move']) {
    const v = village(7), p = play(v); v.memory.move('accept', 'water'); const spot = p.meet.target('water').at; p.go(() => [spot[0], spot[2]], () => p.meet.focus?.kind === 'well', 90); p.frame(1 / FPS, { press: ['KeyE'] }); for (let k = 0; k < 8 * FPS && !p.meet.filling; k++) p.frame(); assert.ok(p.meet.filling > 0, '물을 긷지 않는다');
    for (let k = 0; k < FPS; k++) p.frame(); if (leave === 'KeyF') p.frame(1 / FPS, { press: ['KeyF'] }); else p.frame(1 / FPS, { move: [0, 1] }); for (let k = 0; k < 9 * FPS; k++) p.frame(); assert.equal(v.memory.stages.water, 'taken', leave); assert.equal(p.meet.filling, 0);
  }
});

test('게임패드의 방향 단추는 한 번에 한 칸, 휠은 한 칸에 하나씩 대답을 옮긴다', () => {
  const none = { addEventListener() {} }, pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }, was = ['window', 'document', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries({ window: none, document: {}, navigator: { getGamepads: () => [pad] } })) Object.defineProperty(globalThis, k, { value, configurable: true });
  try {
    const v = village(7), p = play(v), input = new Input(none); assert.ok(p.meetUp('fisher')); const { talk } = p.meet, turn = (frames) => { for (let k = 0; k < frames; k++) p.meet.update(1 / 60, input.read(1 / 60)); return talk.at; }; turn(40); assert.equal(talk.choices.length, 3); assert.equal(talk.at, 0);
    pad.buttons[13].pressed = true; assert.equal(turn(30), 1); pad.buttons[13].pressed = false; assert.equal(turn(5), 1); pad.buttons[12].pressed = true; assert.equal(turn(30), 0); pad.buttons[12].pressed = false;
    input.wheel = 1; assert.equal(turn(5), 1); for (let k = 0; k < 10; k++) { input.wheel = 0.1; turn(1); } assert.equal(talk.at, 2, '조금씩 굴리는 휠도 모여서 한 칸이다');
  } finally { for (const [k, d] of was) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
});
