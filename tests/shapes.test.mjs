// 코드로 지은 건물과 물건의 면이 온전한지 본다. 방향이 없는 점은 화면에 검은 조각으로 남는다.
//   node --test tests/shapes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../src/world/building/kit.js';
import { buildBuildings } from '../src/world/buildings.js';
import { buildProps } from '../src/world/props.js';
import { heightAt } from '../src/world/terrain.js';

test('건물과 물건의 모든 점이 바라보는 방향을 가진다', () => {
  const kits = new Set(), v = Kit.prototype.v; Kit.prototype.v = function (...a) { kits.add(this); return v.apply(this, a); };
  try {
    const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true }), world = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake }, scene = { drawables: new Set(), lights: [] };
    buildBuildings(world, scene, heightAt); buildProps(world, scene, heightAt);
  } finally { Kit.prototype.v = v; }
  let points = 0, blind = 0; for (const k of kits) { const used = new Set(k.idx); for (const i of used) { const h = i * (k.buf.byteLength / k.cap / 2) + 6; points++; if (!k.i16[h] && !k.i16[h + 1] && !k.i16[h + 2]) blind++; } }
  assert.ok(points > 10000, `점이 ${points}개뿐이다`); assert.equal(blind, 0, `${points}개 가운데 ${blind}개가 방향이 없다`);
});
