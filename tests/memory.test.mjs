// 마을의 기억과 주민의 말. 브라우저 없이 돈다.
//   node --test tests/memory.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAVORS, Memory, VILLAGERS } from '../src/sim/memory.js';
import { NAMES, atDoor, converse, goals, hail, rumor } from '../src/sim/words.js';
import { Random } from '../src/core/random.js';

const MOVES = ['accept', 'refuse', 'fill', 'finish', 'quit'], NAMED = Object.keys(FAVORS);
/** 아무 일이나 steps번 일어난 기억. each(기억)를 한 걸음마다 부른다. */
function live(seed, steps, each = () => {}) {
  const r = new Random(seed), m = new Memory();
  for (let n = 0; n < steps; n++) {
    m.clock += r.range(0, 40); const roll = r.next();
    if (roll < 0.35) { const f = r.pick(NAMED), can = MOVES.filter((k) => m.can(k, f)); if (can.length) m.move(r.pick(can), f, VILLAGERS.filter(() => r.next() < 0.2)); }
    else if (roll < 0.85) { const [a, b] = [r.pick(VILLAGERS), r.pick(VILLAGERS)], k = m.gossip(a, [a, b]); if (k) m.tell(a, b, k.deed); else if (m.deeds.length) m.tell(a, b, r.pick(m.deeds)); } // 모르는 일을 전하려고도 해 본다
    else { const id = r.pick(VILLAGERS), lines = converse(m, id, (move, f) => m.move(move, f)); let q = lines.next(); for (let k = 0; !q.done && k < 6; k++) q = lines.next(k < 5 ? r.int(0, q.value.choices.length - 1) : q.value.choices.length - 1); }
    each(m);
  }
  return m;
}
/** 아는 일마다 그 사람이 겪거나 보았거나, 그때 이미 알던 사람에게서 들었나 */
function sound(m) {
  for (const id of VILLAGERS) for (const [n, k] of m.people[id].known) {
    assert.ok(m.deeds[n], `${id}가 없는 일을 안다`); assert.ok(k.at >= m.deeds[n].at, `${id}가 일이 나기 전에 알았다`); assert.equal(k.how === 'heard', k.from !== null);
    if (k.how === 'heard') { const from = m.people[k.from].known.get(n); assert.ok(from && k.from !== id && from.at <= k.at, `${id}가 모르는 사람(${k.from})에게서 들었다`); }
    if (k.how === 'self') { const f = FAVORS[m.deeds[n].favor]; assert.ok(id === f.from || id === f.to); }
  }
  const held = NAMED.filter((f) => FAVORS[f].item && m.active(f)); assert.ok(held.length <= 1, '물건 둘을 한꺼번에 들었다'); assert.equal(m.carry, held.length ? FAVORS[held[0]].item : null);
}

test('소문은 그 일을 아는 사람에게서만 퍼지고, 손에 든 물건은 언제나 하나까지다', () => {
  let deeds = 0, heard = 0; for (let seed = 1; seed <= 200; seed++) { const m = live(seed, 60, sound); deeds += m.deeds.length; for (const id of VILLAGERS) for (const k of m.people[id].known.values()) if (k.how === 'heard') heard++; } assert.ok(deeds > 400 && heard > 800, `한 일 ${deeds}, 들은 일 ${heard}`);
});

test('할 수 없는 일은 거절하고 아무것도 바꾸지 않는다', () => {
  const m = new Memory(); m.move('accept', 'fish'); const was = JSON.stringify(m); for (const [move, f] of [['accept', 'fish'], ['refuse', 'fish'], ['accept', 'water'], ['fill', 'fish'], ['finish', 'water'], ['quit', 'word']]) assert.throws(() => m.move(move, f), `${move} ${f}`); assert.equal(JSON.stringify(m), was);
  m.move('finish', 'fish'); m.move('accept', 'water'); assert.throws(() => m.move('finish', 'water'), '빈 물통은 건넬 수 없다'); m.move('fill', 'water'); m.move('finish', 'water'); for (const move of MOVES) assert.equal(m.can(move, 'water'), false, '끝난 부탁은 되풀이되지 않는다');
});

test('적었다가 읽어도 기억이 그대로다', () => {
  const plain = (m) => { const o = JSON.parse(JSON.stringify(m)); delete o.visit; return o; };
  for (let seed = 1; seed <= 100; seed++) { const m = live(seed, 50), back = Memory.read(JSON.stringify(m)); assert.deepEqual(plain(back), plain(m)); assert.equal(back.visit, m.visit + 1); assert.equal(back.carry, m.carry); sound(back); for (const id of VILLAGERS) { assert.equal(back.regard(id), m.regard(id)); assert.equal(back.returned(id), m.met(id)); } }
});

test('기억이 없으면 새로 시작하고, 깨진 기억은 던지지 않고 알린다', () => {
  assert.equal(Memory.read(null).visit, 1); for (const text of ['', '{', 'null', '3', '[]', '{}', '"x"', '{"version":99}', '{"version":1}', '{"version":1,"clock":-1,"visit":1,"deeds":[],"stages":{},"people":{}}']) assert.equal(Memory.read(text), null, text);
  // 멀쩡한 글의 값 하나를 아무것으로나 바꾼다. 읽힌다면 적힌 것을 하나도 버리지 않아야 하고, 그 기억으로 이야기까지 할 수 있어야 한다. 모르는 이름은 게임에서 없어진 것일 수 있어 뺀다
  const junk = [null, -1, 1.5, 'x', [], {}, true, '__proto__', 1e999, 7, 0, 1, 'did', 'done', 'open'], rounded = (v) => (typeof v === 'number' ? Math.round(v) : v && typeof v === 'object' ? (Array.isArray(v) ? v.map(rounded) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rounded(x)]))) : v); let kept = 0, thrown = 0;
  for (let seed = 1; seed <= 900; seed++) {
    const r = new Random(seed), raw = JSON.parse(JSON.stringify(live(1 + (seed % 20), 50))); let at = raw; for (;;) { const keys = Object.keys(at); if (!keys.length) break; const k = r.pick(keys); if (at[k] === null || typeof at[k] !== 'object' || r.next() < 0.15) { const name = NAMED.includes(at[k]) || VILLAGERS.includes(at[k]); at[k] = r.pick(junk); if (name && typeof at[k] === 'string') at[k] = null; break; } at = at[k]; }
    const text = JSON.stringify(raw), m = Memory.read(text); if (!m) { thrown++; continue; } kept++; const back = JSON.parse(JSON.stringify(m)); assert.equal(back.visit--, raw.visit + 1); assert.deepEqual(back, rounded(JSON.parse(text)), '읽으면서 버린 것이 있다');
    for (const id of VILLAGERS) { const { text } = converse(m, id, () => {}).next().value; assert.ok(text && !/undefined|null|NaN|object/.test(text), text); } assert.ok(NAMED.filter((f) => FAVORS[f].item && m.active(f)).length <= 1);
  }
  assert.ok(kept > 100 && thrown > 300, `${kept}개를 읽고 ${thrown}개를 물렸다`);
  // 끝난 부탁이 다시 열리거나, 없던 일이 끝난 것이 되지 않는다
  const m = new Memory(); m.move('accept', 'fish'); m.move('finish', 'fish'); for (const stages of ['x', [], {}, { fish: 'open' }, { fish: 'taken' }, { fish: 'done', water: 'done' }, { fish: 'done', word: 'ready' }]) assert.equal(Memory.read(JSON.stringify({ ...m.toJSON(), stages })), null, JSON.stringify(stages)); assert.equal(Memory.read(JSON.stringify({ ...m.toJSON(), stages: { fish: 'done' } })).stages.water, 'open', '새로 생긴 부탁은 열려 있다');
});

/** 한 일을 이야기하는 말의 뼈대. 모르는 사람의 입에서 나오면 안 된다. */
const TRACE = { fish: { did: /여관까지 날라|물고기 날라 준|외상을 지웠|수프가 벌써/, refused: /헤이크 부탁을? 거절/, quit: /물고기를 (헤이크|나)한테 도로|물고기 돌려준/ }, water: { did: /우물물을 길어다|물 길어다 드린|준 물로 차를/, refused: /어르신 부탁을? 거절/, quit: /물통을 (어르신께|나한테) 도로|물통 돌려드린/ }, word: { did: /말을 (오르빈한테|저한테) 전해|말 전해 준|식기 전에 왔어요|식은 수프를/, refused: /마렌 부탁을? 거절/, quit: /못 전하겠다고|못 전하겠다던/ } };
/** 부탁한 사람은 제 이름 대신 '내'나 '제'라고 말한다. */
const plainly = (id, text) => text.replace(/(^|\s)(내|제) 부탁/g, `$1${{ fisher: '헤이크', elder: '어르신', farmwife: '마렌' }[id] ?? '누군가'} 부탁`);
/** 그 사람과 나눌 수 있는 이야기를 depth번 고르는 데까지 모두 돌린다. make()는 늘 같은 기억을 새로 만든다. each(말, 기억, 고를 말, 이야기를 시작하기 전에 알던 일) */
function everyPath(make, id, depth, each) {
  let ends = 0; const walk = (picks) => {
    const m = make(), lines = converse(m, id, (move, f) => m.move(move, f)); let q = lines.next(); for (const n of picks) q = lines.next(n);
    if (q.done) { ends++; each(q.value, m, null); return; } each(q.value.text, m, q.value.choices); const n = q.value.choices.length; if (picks.length >= depth) { return; } for (let i = 0; i < n; i++) walk([...picks, i]);
  }; walk([]); return ends;
}

test('어느 갈래로 이야기해도 말이 막히지 않고, 모르는 일은 입에 올리지 않는다', () => {
  let ends = 0; const said = new Set();
  for (let seed = 1; seed <= 240; seed++) for (const id of VILLAGERS) {
    const make = () => live(seed, seed % 30);
    ends += everyPath(make, id, 5, (text, m, choices) => {
      said.add(text); assert.ok(typeof text === 'string' && text.length > 1 && !/undefined|null|NaN|object|한테서?\s*한테/.test(text), `${id}: ${text}`); if (choices) { assert.ok(choices.length >= 2 && choices.length <= 3 && new Set(choices).size === choices.length, `${id}: ${choices}`); assert.ok(choices.every((c) => c && !/undefined/.test(c))); }
      for (const f of NAMED) for (const kind in TRACE[f]) if (TRACE[f][kind].test(plainly(id, text))) assert.ok([...m.people[id].known.keys()].some((n) => m.deeds[n].favor === f && m.deeds[n].kind === kind), `${id}가 모르는 일을 말한다: ${text}`);
    });
  }
  assert.ok(said.size > 250 && ends > 10000, `서로 다른 말 ${said.size}마디, ${ends}번 끝남`);
});

test('당사자, 소문을 들은 사람, 모르는 사람이 서로 다르게 맞고, 다시 켜도 그대로다', () => {
  for (const [kind, moves] of [['did', ['accept', 'finish']], ['refused', ['refuse']], ['quit', ['accept', 'quit']]]) {
    const m = new Memory(); let deed; for (const id of ['fisher', 'shopkeeper', 'farmer']) m.greet(id); for (const k of moves) deed = m.move(k, 'fish') ?? deed; m.tell('fisher', 'shopkeeper', deed);
    const meet = (memory, id) => converse(Memory.read(JSON.stringify(memory)), id, () => {}).next().value.text, first = (id) => { const copy = Memory.read(JSON.stringify(m)); copy.visit = m.visit; return converse(copy, id, () => {}).next().value.text; };
    const self = first('fisher'), heard = first('shopkeeper'), stranger = first('farmer'); assert.equal(new Set([self, heard, stranger]).size, 3); assert.match(self, kind === 'did' ? /외상을 지웠/ : /내 부탁을 거절|나한테 도로/); assert.match(heard, TRACE.fish[kind]); assert.match(heard, /헤이크한테 들었/); for (const k in TRACE.fish) assert.doesNotMatch(stranger, TRACE.fish[k]);
    assert.equal(meet(m, 'shopkeeper'), heard, '다시 켜도 같은 소문을 꺼낸다'); assert.equal(Math.sign(m.regard('fisher')), kind === 'did' ? 1 : -1); assert.equal(m.regard('farmer'), 0); assert.ok(Math.abs(m.regard('fisher')) > Math.abs(m.regard('shopkeeper')), '겪은 사람이 더 크게 느낀다');
    // 한 번 꺼낸 이야기는 되풀이하지 않지만, 다시 켜고 만나면 잊지 않았다고 한다
    for (const id of ['fisher', 'shopkeeper']) m.say(id, deed); assert.match(meet(m, 'shopkeeper'), /지난번에/); assert.doesNotMatch(meet(m, 'farmer'), /지난번에/);
  }
});

test('부탁마다 처음부터 끝까지 말로만 해낼 수 있다', () => {
  const say = (m, id, ...picks) => { const lines = converse(m, id, (move, f) => m.move(move, f)); let q = lines.next(); for (const n of picks) q = lines.next(n); if (!q.done) lines.next(q.value.choices.length - 1); };
  const m = new Memory(); assert.deepEqual(goals(m), []); say(m, 'fisher', 0, 0); assert.equal(m.carry, 'fish'); assert.match(goals(m)[0].text, /고르단/); say(m, 'innkeeper', 0); assert.equal(m.stages.fish, 'done');
  say(m, 'elder', 0, 0); assert.match(goals(m)[0].text, /우물/); m.move('fill', 'water'); assert.match(goals(m)[0].text, /이소르/); say(m, 'elder', 0); assert.equal(m.stages.water, 'done'); say(m, 'farmwife', 0, 0); say(m, 'farmer', 0); assert.equal(m.stages.word, 'done'); assert.deepEqual(goals(m), []); assert.equal(m.carry, null);
});

test('지나가며 하는 말은 아는 만큼만 한다', () => {
  const m = new Memory(); for (const id of VILLAGERS) assert.equal(hail(m, id), null); const deed = (m.move('accept', 'fish'), m.move('finish', 'fish')); assert.match(hail(m, 'innkeeper'), /물고기 날라 준/); assert.equal(hail(m, 'smith'), null); m.tell('innkeeper', 'smith', deed); assert.match(hail(m, 'smith'), /물고기 날라 준/);
  for (const id of VILLAGERS) { assert.ok(atDoor(m, id)); assert.ok(NAMES[id]); if (m.view(id)[0]) assert.match(rumor(id, m.view(id)[0]), /여관까지 날라/); }
});
