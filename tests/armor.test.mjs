// 주인공의 갑옷(src/human/armor)이 제대로 빚어졌는지 본다. 그물이 온전한지, 몸에 묻히거나 뜨지 않는지, 새김 그림이 제자리에 있는지 잰다.
//   node --test tests/armor.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgeKnight, overArmor, slimmed } from '../src/human/armor/knight.js';
import { STUFF } from '../src/human/armor/forge.js';
import { engrave, spot, SIZE } from '../src/human/armor/ornament.js';
import { BONE, BONES, Pose, REST } from '../src/human/skeleton.js';
import { HERO } from '../src/human/looks.js';
import { add, cross, dot, mul, quatAxis, quatRotate, sub } from '../src/core/math.js';

const suit = forgeKnight(HERO.shape), { verts, idx } = suit, body = slimmed(HERO.shape), name = Object.keys(STUFF), share = (n, all) => `${((100 * n) / all).toFixed(2)}%`;
const heavy = (v) => BONES[v.w.reduce((a, b) => (b[1] > a[1] ? b : a))[0]].name;

test('갑옷의 그물에 빈 값이 없고, 겉면이 노멀과 같은 쪽을 본다', () => {
  assert.ok(verts.length > 5e4 && verts.length < 2e5, `꼭짓점 ${verts.length}개`); assert.ok(idx.every((i) => i >= 0 && i < verts.length));
  for (const v of verts) { assert.ok([...v.p, ...v.n, v.edge, v.trim, ...v.uv].every(Number.isFinite)); assert.ok(Math.abs(Math.hypot(...v.n) - 1) < 1e-3); }
  const wrong = {}, all = {}; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => verts[idx[i + k]]), n = cross(sub(b.p, a.p), sub(c.p, a.p)); if (Math.hypot(...n) < 1e-5) continue; const k = name[a.mat]; all[k] = (all[k] ?? 0) + 1; if (dot(n, a.n) + dot(n, b.n) + dot(n, c.n) < 0) wrong[k] = (wrong[k] ?? 0) + 1; }
  for (const k of name) { assert.ok(all[k] > 0, `${k}(으)로 만든 것이 없다`); assert.ok((wrong[k] ?? 0) / all[k] < 0.015, `${k}: 뒤집힌 면 ${share(wrong[k], all[k])}`); }
});

test('묶은 자료의 뼈 비중은 언제나 더해서 1이다', () => {
  const { vertex, index } = suit.pack(); assert.equal(vertex.length, verts.length * 44); assert.equal(index.length, idx.length);
  for (let o = 0; o < vertex.length; o += 44) { assert.equal(vertex[o + 24] + vertex[o + 25] + vertex[o + 26] + vertex[o + 27], 255); for (let k = 0; k < 4; k++) if (vertex[o + 24 + k]) assert.ok(vertex[o + 20 + k] < BONES.length); }
});

test('몸에 닿는 것은 살 속에 묻히지 않고, 매단 것은 허리에서 멀리 뜨지 않는다', () => {
  let deep = 0, n = 0; for (const v of verts) { const b = heavy(v), d = /^(hips|spine|chest)$/.test(b) ? body.torso(v.p) : /^(thigh|knee|shin)/.test(b) ? body.leg(v.p) : null; if (d === null || (v.p[1] > 143 && Math.hypot(v.p[0], v.p[2]) < 9)) continue; /* 목 깃의 아랫단은 일부러 몸속에서 끝난다 */ n++; if (d < -0.2) deep++; } assert.ok(n > 2e4); assert.ok(deep / n < 0.005, `살 속에 든 점 ${share(deep, n)}`);
  for (const [bone, far] of [['pouch', 4], ['flask', 5]]) { const near = Math.min(...verts.filter((v) => heavy(v) === bone && v.p[1] < 101).map((v) => body.torso(v.p))); assert.ok(near > 0.8 && near < far, `${bone}: 몸에서 ${near.toFixed(1)}cm`); }
});

test('좌우에 하나씩인 판은 서로 거울에 비친 모양이다', () => {
  const box = (side) => { const lo = [99, 999, 99], hi = [-99, -99, -99]; for (const v of verts) if (name[v.mat] === 'steel' && /^(clav|cap|arm|elbow|fore|knee|shin)/.test(heavy(v)) && heavy(v).endsWith(side)) { const p = [Math.abs(v.p[0]), v.p[1], v.p[2]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } } return [...lo, ...hi]; };
  const [L, R] = [box('L'), box('R')]; L.forEach((x, k) => assert.ok(Math.abs(x - R[k]) < 0.01, `${x} ${R[k]}`)); assert.ok(L[3] > 25 && L[4] > 150 && L[1] < 50);
});

test('팔을 뒤로 젖히면 둥근 어깨판과 겹판이 차례로 따라 기운다', () => {
  const pose = new Pose(), share = (v, b) => v.w.find(([i]) => i === BONE[b])?.[1] ?? 0, steel = verts.filter((v) => name[v.mat] === 'steel' && share(v, 'capL')), dome = steel.filter((v) => share(v, 'chest')), rows = [...new Set(steel.map((v) => share(v, 'rollL').toFixed(2)))].filter((w) => +w).sort().map((w) => steel.filter((v) => share(v, 'rollL').toFixed(2) === w));
  const middle = (list) => { let c = [0, 0, 0]; for (const v of list) for (const [i, w] of v.w) c = add(c, mul(add(pose.worldP[i], quatRotate(pose.worldQ[i], sub(mul(v.p, 0.01), REST[i]))), w / list.length)); return sub(c, pose.worldP[BONE.armL]); };
  const parts = [dome, ...rows]; assert.equal(parts.length, 4); pose.reset(); pose.solve(); const rest = parts.map(middle); pose.local[BONE.armL] = quatAxis([1, 0, 0], 1.05); pose.solve(); const now = parts.map(middle), lean = [];
  for (let k = 0; k < 4; k++) { const turn = Math.atan2(now[k][2], now[k][1]) - Math.atan2(rest[k][2], rest[k][1]); lean.push((Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180) / Math.PI); }
  const says = lean.map((a) => a.toFixed(0)).join(', '); assert.ok(lean[0] > 15, `60도 젖힐 때 기운 각 ${says}`); for (let k = 1; k < 4; k++) assert.ok(lean[k] > lean[k - 1] && lean[k] - lean[k - 1] < 20, `60도 젖힐 때 기운 각 ${says}`);
});

test('무릎을 끝까지 접어도 무릎판의 아랫단은 정강이에 붙어 있고, 겹판 사이가 벌어지지 않는다', () => {
  const pose = new Pose(), share = (v, b) => v.w.find(([i]) => i === BONE[b])?.[1] ?? 0, K = REST[BONE.shinL], front = verts.filter((v) => name[v.mat] === 'steel' && Math.abs(v.p[0] - K[0] * 100) < 1.5 && v.p[2] > 0), parts = [front.filter((v) => share(v, 'kneeL') === 1), front.filter((v) => share(v, 'kneeL') === 0.5), front.filter((v) => share(v, 'shinL') === 1 && v.p[1] > 38)];
  assert.ok(parts.every((p) => p.length > 20), `앞에서 본 판의 점 ${parts.map((p) => p.length)}`); const place = (v) => { let c = [0, 0, 0]; for (const [i, w] of v.w) c = add(c, mul(add(pose.worldP[i], quatRotate(pose.worldQ[i], sub(mul(v.p, 0.01), REST[i]))), w)); return sub(c, pose.worldP[BONE.shinL]); };
  for (const bent of [0, 60, 114]) {
    pose.reset(); pose.local[BONE.shinL] = quatAxis([1, 0, 0], (bent * Math.PI) / 180); pose.solve(); const span = parts.map((p) => { const a = p.map(place).map((c) => (Math.atan2(-c[1], c[2]) * 180) / Math.PI); return [Math.min(...a), Math.max(...a)]; }), says = `${bent}도에서 판이 덮는 각 ${span.map((s) => s.map((x) => x.toFixed(0)).join('~')).join(', ')}`;
    for (let k = 1; k < 3; k++) assert.ok(span[k][0] < span[k - 1][1] - 2 && span[k][1] > span[k - 1][1], says); // 무릎 축에서 앞쪽을 0도로, 아래로 센 각
  }
});

test('머리칼은 어깨판과 선 깃과 목 둘레의 사슬을 피한다', () => {
  const at = [0, 166.8, 1.4], cover = overArmor(verts, { d: (q) => body.torso(q.map((v, k) => v + at[k])) }, at); let sunk = 0, n = 0;
  for (const v of verts) { if (v.p[1] < 128 || Math.abs(v.p[0]) > 21 || !['steel', 'mail'].includes(name[v.mat]) || !/^(chest|clav|cap|neck|arm)/.test(heavy(v))) continue; n++; if (cover.d(v.p.map((x, k) => x - at[k])) > 0.7) sunk++; } assert.ok(n > 5000); assert.ok(sunk / n < 0.01, `거리보다 튀어나온 점 ${share(sunk, n)}`);
  const up = cover.n([18, 151 - at[1], 0]); assert.ok(up[1] > 0.7, `어깨 위의 바깥쪽 ${up}`);
});

test('새김 그림은 무늬마다 제자리에 금을 남긴다', () => {
  const data = engrave(), gold = (part, x, y) => { const [u, v] = spot(part, x, y), r = 6; let most = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) most = Math.max(most, data[4 * (Math.round(v * SIZE[1] + j) * SIZE[0] + Math.round(u * SIZE[0] + i))]); return most; }; assert.equal(data.length, SIZE[0] * SIZE[1] * 4);
  for (const [part, x, y] of [['breast', 9.5, 17.5], ['breast', 0, 7], ['cap', 0, 12.6], ['arm', 5.6, 0], ['hem', 2.2, 4.4]]) assert.ok(gold(part, x, y) > 200, `${part} (${x}, ${y})에 금이 없다`); for (const [part, x, y] of [['breast', 20, 10], ['hem', 10, 14]]) assert.ok(gold(part, x, y) < 30, `${part} (${x}, ${y})에 뜻밖의 금이 있다`);
});
