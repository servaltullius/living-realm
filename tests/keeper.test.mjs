// 마을의 기억을 적고 읽는 일. 창이 여럿이거나 저장이 막히거나 글이 깨져도 적힌 기억을 잃지 않는다.
//   node --test tests/keeper.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keeper } from '../src/game/keeper.js';

/** 창들이 함께 쓰는 저장 자리. full에 든 이름은 적지 못하고, stuck이면 지우지 못한다. */
function shelf(start = {}) { const at = new Map(Object.entries(start)), full = new Set(); return { at, full, stuck: false, text: (k) => at.get(k) ?? null, put: (k, v) => (full.has(k) ? false : (at.set(k, v), true)), drop(k) { if (this.stuck) return false; at.delete(k); return true; } }; }
const stage = (s) => JSON.parse(s.at.get('memory')).stages.fish, take = (k) => k.memory.move('accept', 'fish'), wait = (k, seconds) => { for (let t = 0; t < seconds; t += 0.1) k.update(0.1); };

test('바뀐 기억은 2초 안에 적히고, 다시 켜면 이어진다', () => { const s = shelf(), a = new Keeper(s); a.update(0.1); take(a); wait(a, 2.2); assert.equal(stage(s), 'taken'); const b = new Keeper(s); assert.equal(b.memory.stages.fish, 'taken'); assert.equal(b.memory.visit, 2); assert.equal(b.unread, false); });

test('다른 창이 이어 간 기억을 덮어쓰거나, 지운 기억을 되살리지 않는다', () => {
  const s = shelf(), a = new Keeper(s), b = new Keeper(s); take(a); a.save(); assert.equal(a.trouble, null); b.save(); assert.equal(stage(s), 'taken'); assert.match(b.trouble, /다른 창/); take(b); wait(b, 9); b.save(); assert.equal(s.at.get('memory'), a.text);
  const c = new Keeper(s); c.save(); a.save(); assert.equal(s.at.get('memory'), c.text, '나중에 켠 창이 이어받는다'); assert.match(a.trouble, /다른 창/); assert.ok(c.forget()); c.save(); assert.equal(s.at.size, 0); a.save(); wait(a, 9); assert.equal(s.at.size, 0); assert.equal(new Keeper(s).memory.stages.fish, 'open');
});

test('적지 못하면 알리고, 자리가 나면 다시 적는다', () => { const s = shelf(), a = new Keeper(s); a.save(); s.full.add('memory'); take(a); a.save(); assert.match(a.trouble, /저장할 수 없습니다/); assert.equal(stage(s), 'open'); s.full.clear(); wait(a, 2.2); assert.equal(stage(s), 'taken'); assert.equal(a.trouble, null); });

test('깨진 기억은 치워 둔 다음에만 덮어쓴다', () => {
  const s = shelf({ memory: '{깨짐' }); s.full.add('memory.lost'); const a = new Keeper(s); assert.ok(a.unread); take(a); wait(a, 5); a.save(); assert.equal(s.at.get('memory'), '{깨짐'); assert.match(a.trouble, /저장할 수 없습니다/);
  s.full.clear(); wait(a, 2.2); assert.equal(s.at.get('memory.lost'), '{깨짐'); assert.equal(stage(s), 'taken'); assert.equal(a.trouble, null);
});

test('지우지 못했으면 지웠다고 하지 않는다', () => { const s = shelf(), a = new Keeper(s); take(a); a.save(); s.stuck = true; assert.equal(a.forget(), false); assert.equal(stage(s), 'taken'); a.save(); assert.equal(a.trouble, null); s.stuck = false; assert.ok(a.forget()); assert.equal(s.at.size, 0); });
