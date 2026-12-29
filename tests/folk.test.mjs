// 구워 둔 주민의 얼굴(assets/folk)이 모두 읽히고, 눈이 감기고, 수염이 턱을 따라가고, 모자 밖으로 머리칼이 나오지 않는지 본다. 내려받을 크기도 잰다.
//   node --test tests/folk.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { Likeness } from '../src/human/likeness.js';
import { Attire } from '../src/human/attire.js';
import { FOLK } from '../src/human/looks.js';
import { HEAD_AT } from '../src/human/skeleton.js';

const ROOT = new URL('../', import.meta.url), at = (look, name) => new URL(`${look.likeness}/${name}`, ROOT);
const open = async (look) => { const meta = JSON.parse(await readFile(at(look, 'face.json'), 'utf8')), bytes = await readFile(at(look, 'face.gz')); assert.equal(bytes.length, meta.packed, '적어 둔 크기가 파일과 다르다'); return new Likeness(meta, await Likeness.unpack(bytes)); };
const mix = (l, o) => l.names.map((n) => o[n] ?? 0);

for (const [who, look] of Object.entries(FOLK)) test(`${who}: 얼굴이 읽히고 눈과 입과 수염이 함께 움직인다`, async () => {
  const l = await open(look), P = l.array('head.p'); l.points = P;
  for (const [i, blink] of [[0, 'blinkL'], [1, 'blinkR']]) { const eye = l.meta.eyes[i], gap = (v) => eye.upper.map((u, k) => { const y = (q) => P[q * 3 + 1] + l.shift(q, v)[1]; return (y(u) - y(eye.lower[k])) * 1000; }), wide = gap(mix(l, {}))[1], shut = gap(mix(l, { [blink]: 1 }))[1]; assert.ok(wide > 4 && wide < 13, `뜬 눈이 ${wide.toFixed(1)}mm`); assert.ok(shut < 1.2, `감은 눈이 ${shut.toFixed(1)}mm 벌어졌다`); }
  for (const kind of ['hair', 'brows', 'lashes', ...(l.has('beard') ? ['beard'] : [])]) { const { pts, strands } = l.strands(kind); assert.ok(strands > 200, `${kind} ${strands}올`); assert.ok(pts.every(Number.isFinite), `${kind}에 빈 점이 있다`); }
  if (!l.has('beard')) return;
  const root = l.array('beard.root'), low = HEAD_AT[1] - 0.08, chinned = root.some((v) => P[v * 3 + 1] < low), data = new Float32Array(root.length * 16); l.now.set(mix(l, { jaw: 1 })); l.carry({ kind: 'beard', root, data }); const q = [0, 0, 0]; let chin = 0; for (let s = 0; s < root.length; s++) { l.shift(root[s], l.now, q); for (let k = 0; k < 3; k++) assert.ok(Math.abs(data[s * 16 + k] - q[k]) < 1e-6, `${s}번째 올이 살에서 떨어진다`); chin = Math.min(chin, q[1]); }
  if (chinned) assert.ok(chin < -0.01, `입을 벌려도 수염이 ${(-chin * 1000).toFixed(0)}mm만 내려간다`);
});

test('모자에 닿은 올은 거기서 끊기고, 모자 속에서 난 올은 그리지 않는다', async () => {
  const l = await open(FOLK.farmer), hat = { d: ([, y]) => 5 - y }, all = l.strands('hair'), worn = l.strands('hair', { hat }), P = all.points; assert.ok(worn.strands > 100 && worn.strands < all.strands);
  let top = -Infinity; for (let i = 0; i < worn.strands * P; i++) top = Math.max(top, (worn.pts[i * 4 + 1] - 1.668) * 100); assert.ok(top < 5.3, `모자 속으로 ${(top - 5).toFixed(1)}cm 들어갔다`);
});

test('주인공과 주민의 얼굴을 모두 받아도 90MB를 넘지 않는다', async () => {
  let sum = 0; for (const dir of ['assets/hero', ...Object.values(FOLK).map((l) => l.likeness)]) for (const name of await readdir(new URL(`${dir}/`, ROOT))) sum += (await stat(new URL(`${dir}/${name}`, ROOT))).size; assert.ok(sum < 90e6, `${(sum / 1e6).toFixed(0)}MB`);
});

test('외모의 색은 모두 0과 1 사이의 세 수이고, 홍채의 배율은 그림을 어둡게 뭉개지 않는다', () => {
  const COLOR = /^(root|tip|color|browTip|beardTip|lash|outer|trousers|leather|darkLeather|linen|extra|cloak|metal|trim)$/;
  const walk = (value, path) => {
    if (Array.isArray(value) || value === null || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) { if (COLOR.test(key) && Array.isArray(v)) assert.ok(v.length === 3 && v.every((x) => x >= 0 && x <= 1), `${path}.${key}: ${v}`); else walk(v, `${path}.${key}`); }
  };
  for (const [who, look] of Object.entries(FOLK)) { walk(look, who); assert.ok(look.skin.eye.length === 3 && look.skin.eye.every((x) => x > 0.4 && x < 2.5), `${who}: 홍채의 배율 ${look.skin.eye}`); }
});

test('눈썹은 사람마다 올 수가 달라도 비슷한 넓이를 덮는다', async () => { // 올 수와 굵기(m)의 곱. 주인공은 0.156이다
  for (const [who, look] of Object.entries(FOLK)) { const { info, strands } = (await open(look)).strands('brows', { wide: look.face.browWide }); let cover = 0; for (let s = 0; s < strands; s++) cover += info[s * 4 + 1]; assert.ok(cover > 0.12 && cover < 0.32, `${who}: 눈썹이 덮는 정도 ${cover.toFixed(3)}`); }
});

test('얼굴과 옷 자료가 목록에 적힌 크기와 다르면 쓰지 않는다', async () => { // 덜 온 것뿐 아니라, 다른 판의 더 긴 파일도 물리친다
  const look = FOLK.smith, real = [globalThis.fetch, globalThis.createImageBitmap]; let change = (bytes) => bytes; globalThis.createImageBitmap = async () => ({}); globalThis.fetch = async (url) => { const bytes = await readFile(url); return new Response(url.pathname.endsWith('.gz') ? change(bytes) : bytes); };
  try {
    const dir = at(look, ''), shapes = { 짧은: (b) => b.subarray(0, -9), 긴: (b) => Buffer.concat([b, b.subarray(0, 9)]) }; await Likeness.fetch(dir); await Attire.load(dir);
    for (const [name, cut] of Object.entries(shapes)) { change = cut; await assert.rejects(Likeness.fetch(dir), /크기가 목록과/, `${name} 얼굴 자료를 받아들였다`); await assert.rejects(Attire.load(dir), /크기가 목록과/, `${name} 옷 자료를 받아들였다`); }
  } finally { [globalThis.fetch, globalThis.createImageBitmap] = real; }
});
