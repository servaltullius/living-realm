// 주인공과 주민의 체형(looks.js의 build)이 사람의 비율을 지키는지, 체형을 바꿔도 걸음과 물건이 그대로인지 본다.
//   node --test tests/build.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Likeness } from '../src/human/likeness.js';
import { Pose, BONE, REST, HEAD_AT, skinWeights } from '../src/human/skeleton.js';
import { PART } from '../src/human/extract.js';
import { FAMILIES } from '../src/gpu/families.js';
import { bodyOf, reach } from '../src/human/body.js';
import { HERO, FOLK, BODY, KNIGHT, OUTFITS, equip } from '../src/human/looks.js';
import { Person } from '../src/human/person.js';
import { Motion } from '../src/human/motion.js';
import { quatRotate } from '../src/core/math.js';
import { NOWHERE } from './dressed.mjs';

const DIR = new URL('../assets/hero/', import.meta.url), raw = await readFile(new URL('face.bin', DIR)), face = new Likeness(JSON.parse(await readFile(new URL('face.json', DIR), 'utf8')), raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const stood = (look) => { const pose = new Pose().fit(look); pose.solve(); pose.pack(look.scale); return pose; }, within = (name, v, a, b) => assert.ok(v >= a && v <= b, `${name}: ${v.toFixed(3)} (허용 ${a}~${b})`);
/** 뼈 i의 행렬이 세 축을 늘리는 배율. */
const stretch = (M, i) => [0, 1, 2].map((c) => Math.hypot(M[i * 12 + c], M[i * 12 + 4 + c], M[i * 12 + 8 + c]));
/** 뼈 i의 행렬로 옮긴 쉬는 자세의 점(m). */
const moved = (M, i, p) => [0, 4, 8].map((r) => M[i * 12 + r] * p[0] + M[i * 12 + r + 1] * p[1] + M[i * 12 + r + 2] * p[2] + M[i * 12 + r + 3]);

test('주인공은 약 일곱 등신이고 다리가 키의 절반을 넘는다', () => {
  const { matrices: M } = stood(HERO), P = face.array('head.p'), H = face.strands('hair', { wide: 1, sprout: 0.2 }), S = H.pts.length / (H.strands * H.points), at = (y) => moved(M, BONE.head, [0, y, 0])[1];
  let hair = -Infinity, chin = Infinity; for (let i = 1; i < H.pts.length; i += S) if (H.pts[i + 1] > HEAD_AT[2] - 0.02) hair = Math.max(hair, H.pts[i]); // 틀어 올린 머리는 키에 넣지 않는다
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) < 0.004 && P[i + 2] > 0.10) chin = Math.min(chin, P[i + 1]); // 얼굴 가운데 선은 턱 끝에서 앞으로 10cm 나와 있고, 그 아래는 목까지 5cm로 꺼진다
  const tall = at(hair); within('등신(머리칼 끝에서 턱까지)', tall / (tall - at(chin)), 6.85, 7.15); within('고관절의 높이(키=1)', moved(M, BONE.thighL, REST[BONE.thighL])[1] / tall, 0.53, 0.56); within('무릎의 높이(키=1)', moved(M, BONE.shinL, REST[BONE.shinL])[1] / tall, 0.27, 0.32);
});

test('가슴과 골반이 넉넉하고 허리가 잘록하다', () => {
  const { matrices: M } = stood(HERO), { torso } = bodyOf(HERO.shape), put = (p) => { const o = [0, 0, 0]; for (const [i, k] of skinWeights(p, PART.tunic)) moved(M, i, p).forEach((v, r) => { o[r] += k * v; }); return o; };
  const wide = (y) => 2 * put([reach(torso, [0, y, 0], [1, 0, 0], 0) / 100, y / 100, 0])[0], over = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => wide(a + i)), hips = Math.max(...over(88, 100)), waist = Math.min(...over(102, 118)), chest = Math.max(...over(118, 132)); // 쉬는 자세의 높이(cm)
  within('허리 / 골반', waist / hips, 0.66, 0.74); within('가슴 / 골반', chest / hips, 0.80, 0.95);
});

/** seconds초 동안 가만히 선 몸의 평균. 귀가 어깨보다, 어깨가 골반보다 앞으로 나온 거리(cm)와 가슴이 앞으로 숙은 각(도) */
const upright = (look, seconds = 8) => {
  const person = new Person(NOWHERE, look), motion = new Motion(person, { seed: 3, ...look.motion }), sum = [0, 0, 0]; let n = 0; motion.place([0, 0, 0], 0, () => 0);
  for (let i = 0; i < seconds * 60; i++) { motion.update(1 / 60, { pos: [0, 0, 0], vel: [0, 0], yaw: 0, ground: () => 0 }); if (i < 120) continue; person.pose.solve(); const W = person.pose.worldP, M = person.pose.pack(look.scale), [ear, arm, hip] = [moved(M, BONE.head, [0.07, 1.665, 0.012])[2], ((W[BONE.armL][2] + W[BONE.armR][2]) / 2) * look.scale, W[BONE.hips][2] * look.scale], up = quatRotate(person.pose.worldQ[BONE.chest], [0, 1, 0]); [(ear - arm) * 100, (arm - hip) * 100, Math.atan2(up[2], up[1]) * 180 / Math.PI].forEach((v, k) => { sum[k] += v; }); n++; }
  return sum.map((v) => v / n);
};

test('가만히 서면 가슴이 펴지고 귀가 어깨 위에 놓인다', () => { // 등이 둥글고 머리가 앞으로 나오면 거북목처럼 보인다
  const [ear, arm, chest] = upright(HERO); within('귀가 어깨보다 앞으로 나온 거리(cm)', ear, -1.5, 1.5); within('어깨가 골반보다 앞으로 나온 거리(cm)', arm, -4, -1); within('가슴이 앞으로 숙은 각(도)', chest, -9, -4);
  const [slack, , round] = upright({ ...HERO, motion: { ...HERO.motion, tilt: 0, lift: 0 } }); assert.ok(slack > 1.5 && round > -4, `자세를 펴지 않아도 통과한다(${slack.toFixed(1)}cm, ${round.toFixed(1)}도)`);
});

test('장비를 벗고 입어도 몸의 치수, 뼈대, 얼굴, 자세는 그대로다', () => {
  for (const [name, { title, look }] of Object.entries(OUTFITS)) { assert.ok(title, `${name}에 이름이 없다`); for (const k of ['scale', 'headSize', 'likeness', 'build', 'motion', 'skin', 'hair', 'face']) assert.deepEqual(look[k], BODY[k], `${name}: ${k}가 몸과 다르다`); assert.deepEqual(look.shape.form, BODY.shape.form, `${name}: 맨몸의 치수가 다르다`); }
  assert.ok(BODY.bare && !BODY.armor && !BODY.cloth, '기본 몸에 장비가 붙어 있다'); assert.ok(!HERO.bare && HERO.armor && HERO.cloth, '갑옷 차림이 온전하지 않다'); assert.deepEqual(equip(BODY, KNIGHT), HERO);
  const cape = equip(BODY, { shape: { hood: 1 }, wear: 'x' }); assert.equal(cape.shape.hood, 1); assert.equal(cape.shape.feminine, BODY.shape.feminine); assert.equal(BODY.shape.hood, undefined, '장비를 입히면서 몸의 값을 바꾸었다');
});

test('주민도 머리와 목이 사람의 비율이고, 노인 말고는 거북목이 아니다', async () => { // 머리가 작고 목이 길면 마네킹처럼 보인다
  for (const [who, look] of Object.entries(FOLK)) {
    const dir = new URL(`../${look.likeness}/`, import.meta.url), l = new Likeness(JSON.parse(await readFile(new URL('face.json', dir), 'utf8')), await Likeness.unpack(await readFile(new URL('face.gz', dir)))), { matrices: M, worldP } = stood(look), P = l.array('head.p'), at = (y) => moved(M, BONE.head, [0, y, 0])[1];
    let top = -Infinity, chin = Infinity; for (let i = 0; i < P.length; i += 3) { top = Math.max(top, P[i + 1]); if (Math.abs(P[i]) < 0.006 && P[i + 2] > HEAD_AT[2] + 0.055 && P[i + 1] > HEAD_AT[1] - 0.17) chin = Math.min(chin, P[i + 1]); } const tall = at(top); // 턱 밑은 앞에서 5.5cm 안쪽으로 꺼지고, 가슴은 눈보다 17cm 넘게 아래에 있다
    within(`${who}의 등신`, tall / (tall - at(chin)), 7.2, 7.8); within(`${who}의 턱에서 목 밑까지(cm)`, (at(chin) - worldP[BONE.neck][1] * look.scale) * 100, 4, 6.2); const [ear] = upright(look); within(`${who}의 귀가 어깨보다 앞으로 나온 거리(cm)`, ear, -1.5, who === 'elder' ? 5 : 2.5);
  }
});

test('체형을 바꿔도 걸음 셈이 쓰는 다리 길이와 목 위의 얼굴 모양은 그대로다', () => {
  const { worldP: P, matrices: M } = stood(HERO), long = (a, b, Q) => Math.hypot(...Q[BONE[a]].map((v, k) => v - Q[BONE[b]][k])); for (const [a, b] of [['thighL', 'shinL'], ['shinR', 'footR']]) assert.ok(Math.abs(long(a, b, P) - long(a, b, REST)) < 1e-9, `${a}와 ${b} 사이가 달라졌다`);
  for (const k of stretch(M, BONE.head)) assert.ok(Math.abs(k - HERO.scale * HERO.headSize) < 1e-6, `머리가 축마다 다르게 늘었다(${k})`);
});

test('체형을 바꿔도 허리에 찬 물건을 놓는 행렬은 늘거나 줄지 않는다', () => {
  const pose = stood(HERO), M = pose.rigid(BONE.hips); assert.ok(Math.abs(stretch(pose.matrices, BONE.hips)[0] / HERO.scale - HERO.build.hips) < 1e-6 && HERO.build.hips !== 1, '골반의 굵기가 체형을 따르지 않는다'); for (const k of stretch(M, 0)) assert.ok(Math.abs(k - HERO.scale) < 1e-6, `물건이 ${k}배가 된다`);
});

test('배율이 모두 1인 체형은 체형이 없는 몸과 같다', () => {
  for (const [who, look] of Object.entries(FOLK)) { const a = stood({ ...look, build: undefined }), b = stood({ ...look, build: {} }); a.matrices.forEach((v, i) => assert.ok(Math.abs(v - b.matrices[i]) < 1e-6, `${who}: ${i}번째 수가 다르다`)); }
});

test('촬영 무대가 부르는 그리기 종류와 셰이더 파일이 모두 있다', async () => {
  const stage = new URL('../tools/stage/', import.meta.url), shaders = await readdir(new URL('../src/gpu/wgsl/', import.meta.url));
  for (const f of await readdir(stage)) { const list = f.endsWith('.js') && (await readFile(new URL(f, stage), 'utf8')).match(/export const families = \[([^\]]*)\]/); if (list) for (const [, name] of list[1].matchAll(/'(\w+)'/g)) assert.ok(name in FAMILIES, `${f}가 없는 종류 ${name}을 부른다`); }
  for (const [name, { shader }] of Object.entries(FAMILIES)) if (shader) assert.ok(shaders.includes(`${shader}.wgsl`), `${name}의 셰이더 ${shader}.wgsl이 없다`);
});
