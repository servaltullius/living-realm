// 구워 둔 몸과 옷(assets/folk/*/wear.gz)이 온전하고, 화면에서 사람의 자리에 놓이는지 본다.
//   node --test tests/attire.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Likeness } from '../src/human/likeness.js';
import { FOLK } from '../src/human/looks.js';
import { Pose, BONE, BONES, skinWeights } from '../src/human/skeleton.js';
import { lerp } from '../src/core/math.js';
import { bodyOf } from '../src/human/body.js';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { Wear } from '../src/human/wear.js';
import { NOWHERE, read, trousers } from './dressed.mjs';

const DRESSED = Object.entries(FOLK).filter(([, look]) => look.attire), PATTERNS = JSON.parse(await readFile(new URL('../tools/body/wear.json', import.meta.url), 'utf8')); // PATTERNS는 사람마다 지을 옷이다
/** 가만히 선 뼈대로 옮긴 점들(m). */
const shown = (look, vertices, count) => { const pose = new Pose().fit(look); pose.solve(); const M = pose.pack(look.scale), f = new Float32Array(vertices.buffer), out = new Float32Array(count * 3); for (let v = 0; v < count; v++) for (let k = 0; k < 4; k++) { const w = vertices[v * 44 + 24 + k] / 255, b = vertices[v * 44 + 20 + k] * 12; if (w) for (let r = 0; r < 3; r++) out[v * 3 + r] += w * (M[b + r * 4] * f[v * 11] + M[b + r * 4 + 1] * f[v * 11 + 1] + M[b + r * 4 + 2] * f[v * 11 + 2] + M[b + r * 4 + 3]); } return { p: out, pose }; };

for (const [who, look] of DRESSED) test(`${who}: 구운 몸과 옷이 온전하고 제자리에 놓인다`, async () => {
  const attire = await read(look); const lost = ['hands', ...Object.keys(PATTERNS[who].cloth)].filter((name) => !attire.names.includes(name)); assert.deepEqual(lost, [], '옷본에 있는 옷이 구운 자료에 없다');
  for (const name of attire.names) {
    const { vertices, index, count } = attire.join([name]), { p, pose } = shown(look, vertices, count), tall = pose.worldP[BONE.head][1] * look.scale;
    assert.ok(index.every((v) => v < count), `${name}: 면이 없는 점을 가리킨다`);
    for (let v = 0; v < count; v++) { const o = v * 44; assert.equal(vertices[o + 24] + vertices[o + 25] + vertices[o + 26] + vertices[o + 27], 255, `${name}: ${v}번째 점의 뼈 비중이 1이 아니다`); for (let k = 0; k < 4; k++) assert.ok(vertices[o + 20 + k] < BONES.length, `${name}: 없는 뼈를 따른다`); }
    for (let v = 0; v < count; v++) { const [x, y, z] = p.subarray(v * 3, v * 3 + 3); assert.ok(Math.abs(x) < 0.5 && Math.abs(z) < 0.36 && y > 0.12 && y < tall + 0.02, `${name}: ${v}번째 점이 몸을 벗어났다 (${[x, y, z].map((n) => n.toFixed(3))})`); }
    // 한 변이 길게 늘어난 면은 천이 엉뚱한 자리에 끌려간 것이다. 바지는 치마 속 엉덩이 밑에서 골짜기로 들인 만큼(hull.mjs) 더 늘어난다
    let long = 0; for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const a = index[t + k] * 3, b = index[t + ((k + 1) % 3)] * 3; long = Math.max(long, Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2])); } assert.ok(long < (name === 'trousers' ? 0.07 : 0.045), `${name}: 면의 변이 ${(long * 100).toFixed(1)}cm로 늘어났다`);
  }
});

for (const [who, look] of DRESSED) test(`${who}: 소매가 몸통에 붙지 않는다`, async () => { // 팔을 들면 붙은 천이 물갈퀴처럼 늘어난다
  const { vertices, index, count } = (await read(look)).join(['shirt']), { p, pose } = shown(look, vertices, count), [shoulder, hip] = [BONE.armL, BONE.hips].map((b) => pose.worldP[b][1] * look.scale), pit = lerp(shoulder, hip, 0.62), group = new Int32Array(count).map((_, v) => v), root = (v) => { while (group[v] !== v) v = group[v] = group[group[v]]; return v; };
  for (let t = 0; t < index.length; t += 3) if ([0, 1, 2].every((k) => p[index[t + k] * 3 + 1] < pit)) for (const k of [1, 2]) group[root(index[t + k])] = root(index[t]);
  const share = (v, names) => { let sum = 0; for (let k = 0; k < 4; k++) if (names.includes(vertices[v * 44 + 20 + k])) sum += vertices[v * 44 + 24 + k]; return sum / 255; }, sleeve = new Set(), body = new Set(), FORE = [BONE.foreL, BONE.foreR], CORE = [BONE.hips, BONE.spine];
  for (let v = 0; v < count; v++) if (p[v * 3 + 1] < pit) { if (share(v, FORE) > 0.9) sleeve.add(root(v)); if (share(v, CORE) > 0.9) body.add(root(v)); }
  assert.ok(sleeve.size > 0 && body.size > 0, '소매나 몸통을 찾지 못했다'); assert.ok([...sleeve].every((g) => !body.has(g)), '겨드랑이 아래에서 소매와 몸통이 한 천으로 이어졌다');
});

/** 쉬는 자세의 점(cm) */
const places = (vertices, count) => { const f = new Float32Array(vertices.buffer); return Array.from({ length: count }, (_, v) => [0, 1, 2].map((k) => f[v * 11 + k] * 100)); };

for (const [who, look] of DRESSED) test(`${who}: 윗옷이 허리띠를 뚫지 않는다`, async () => { // 허리띠는 human_body.wgsl의 gearSDF에서 몸통 밖 2.76~3.24cm, 높이 101.2±2.25cm다
  const attire = await read(look), { vertices, count } = attire.join(attire.names.filter((n) => ['shirt', 'vest', 'cowl'].includes(n))), { torso } = bodyOf(look.shape), arms = [BONE.armL, BONE.armR, BONE.foreL, BONE.foreR, BONE.handL, BONE.handR], apart = (v) => [0, 1, 2, 3].some((k) => vertices[v * 44 + 24 + k] && arms.includes(vertices[v * 44 + 20 + k]));
  const hung = (q) => (look.shape.knife ?? 1) > 0.5 && skinWeights(q.map((x) => x / 100), 4).some(([b]) => b === BONE.pouch || b === BONE.sheath); // 주머니와 칼집이 달린 데는 띠가 그것을 따라 휜다
  const torn = places(vertices, count).filter((q, v) => Math.abs(q[1] - 101.2 - 0.08 * q[2]) < 2 && !apart(v) && Math.abs(torso(q) - 3) < 0.2 && !hung(q)).length; assert.ok(torn <= 4, `가죽 속에 든 점이 ${torn}개다`);
});

for (const [who, look] of DRESSED) test(`${who}: 조끼의 어깨끈이 구겨지지 않고 제 너비로 어깨를 넘는다`, async () => { // 옷본의 너비는 3.8~5.5cm다. 살 그물의 이음새에 부딪혀 1.4cm로 구겨진 적이 있다
  const attire = await read(look); if (!attire.names.includes('vest')) return; const { vertices, count } = attire.join(['vest']), f = new Float32Array(vertices.buffer), at = (v) => f.subarray(v * 11, v * 11 + 3); let top = 0; for (let v = 0; v < count; v++) top = Math.max(top, at(v)[1]);
  for (const side of [-1, 1]) for (let z = -0.05; z < 0.035; z += 0.01) { let near = 1, far = 0; for (let v = 0; v < count; v++) { const [x, y, deep] = at(v); if (x * side > 0.03 && y > top - 0.05 && Math.abs(deep - z) < 0.006) { near = Math.min(near, x * side); far = Math.max(far, x * side); } } assert.ok(far - near > 0.04, `${side < 0 ? '오른쪽' : '왼쪽'} 어깨끈의 너비가 ${((far - near) * 100).toFixed(1)}cm다`); }
});
for (const [who, look] of DRESSED) test(`${who}: 앞섶의 끈과 단추가 몸을 지나 등으로 나오지 않는다`, async () => { // 벌어진 앞섶을 지나 등판에 자리를 잡은 적이 있다
  const attire = await read(look), tied = attire.names.filter((n) => n === 'lace' || n === 'button'); if (!tied.length) return; const { vertices, count } = attire.join(tied), { p } = shown(look, vertices, count); let back = 0; for (let v = 0; v < count; v++) if (p[v * 3 + 2] < 0.03) back++; assert.equal(back, 0);
});
for (const [who, look] of DRESSED.filter(([, look]) => look.cloth?.skirt)) for (const [way, turn] of [['곧게', 0], ['돌며', 1.2]]) test(`${who}: ${way} 걸을 때 바지가 치마를 뚫고 나오지 않는다`, async () => { // 치마는 두 다리 사이로 내려앉고, 흔드는 손에 밀린다. 두 가지 모두 바지가 드러난 적이 있다
  const attire = await read(look), legs = trousers(look, attire); if (!legs) return; let seen = 0;
  const person = new Person(NOWHERE, look), motion = new Motion(person, { seed: 3, ...look.motion }), wear = (person.wear = new Wear(person, look.cloth, look.wear.slots)), { cloth } = wear.sheets[0], pos = [0, 0, 0], ground = () => 0, wind = (x, y, z, w) => { w[0] = 0.5; w[1] = 0; w[2] = -0.4; }; let yaw = 0, speed = 0; motion.place(pos, 0, ground);
  for (let i = 0; i < 300; i++) {
    speed += (1.3 - speed) / 15; if (i > 90) yaw += turn / 60; const vel = [Math.sin(yaw) * speed, Math.cos(yaw) * speed]; pos[0] += vel[0] / 60; pos[2] += vel[1] / 60; motion.update(1 / 60, { pos: [...pos], vel, yaw, ground }); person.update(1 / 60, { wind, floor: ground }); if (i < 100 || i % 5) continue;
    const { count, out } = legs(person, cloth); seen += count; assert.equal(out, null, `${i}번째 장에서 쉬는 자세의 (${out})이 치마 밖에 있다`);
  }
  assert.ok(seen > 1000, '치마 속의 바지를 거의 보지 못했다');
});

for (const [who, look] of DRESSED) test(`${who}: 손톱이 열 개이고 손이 비치지 않는다`, async () => { // 살 a의 y는 0.5-거리*2다. 0.5를 넘는 점이 손톱 안쪽이다
  const { vertices, index, count } = (await read(look)).join(['hands']), nail = (v) => vertices[v * 44 + 29] > 134, group = new Int32Array(count).map((_, v) => v), root = (v) => { while (group[v] !== v) v = group[v] = group[group[v]]; return v; };
  for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[0, 1], [1, 2]]) if (nail(index[t + a]) && nail(index[t + b])) group[root(index[t + a])] = root(index[t + b]);
  assert.equal(new Set(Array.from({ length: count }, (_, v) => v).filter(nail).map(root)).size, 10);
  const thick = Array.from({ length: count }, (_, v) => (vertices[v * 44 + 32] / 255) * 2.4).sort((a, b) => a - b)[count >> 1]; assert.ok(thick > 0.9, `손의 두께가 ${thick.toFixed(2)}cm다. 얇게 적히면 해를 등진 손이 붉게 비친다`);
});

for (const [who, look] of DRESSED) test(`${who}: 목 아래의 살이 구운 자리에 놓이고 방향이 바르다`, async () => {
  const dir = new URL(`../${look.likeness}/`, import.meta.url), l = new Likeness(JSON.parse(await readFile(new URL('face.json', dir), 'utf8')), await Likeness.unpack(await readFile(new URL('face.gz', dir)))), { ids, places } = (await read(look)).neck, was = l.array('head.p'); assert.ok(ids.length > 1000, '옮길 살이 없다');
  l.settleOn({ ids, places }); let far = 0, high = -Infinity; ids.forEach((v, k) => { high = Math.max(high, was[v * 3 + 1]); far = Math.max(far, Math.hypot(...[0, 1, 2].map((a) => places[k * 3 + a] - was[v * 3 + a]))); for (let a = 0; a < 3; a++) assert.equal(l.points[v * 3 + a], places[k * 3 + a]); });
  assert.ok(far < 0.08, `살이 ${(far * 100).toFixed(1)}cm나 옮겨 갔다`); for (let v = 0; v < was.length / 3; v++) { const n = [0, 1, 2].map((a) => l.normals[v * 4 + a] / 32767); assert.ok(Math.abs(Math.hypot(...n) - 1) < 0.02, `${v}번째 방향의 길이가 1이 아니다`); }
});
