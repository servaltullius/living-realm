// 잎의 모양이 거리마다 이어지는지 본다. 멀어지면 점이 적은 모양으로 바뀌므로 넓이가 다르면 우듬지가 그 거리에서 갑자기 성겨지거나 짙어진다.
//   node --test tests/trees.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAF_TRIANGLES } from '../src/world/plant/leafmesh.js';

const code = readFileSync(new URL('../src/gpu/wgsl/plant.wgsl', import.meta.url), 'utf8'), NAMES = ['참나무', '단풍', '자작', '개암'];
/** 셰이더에 적힌 상수의 수를 차례로 꺼내 size개씩 묶는다. */
const numbers = (name, size) => { const text = new RegExp(`const ${name} = [^;]*;`).exec(code)[0], list = [...text.matchAll(size > 1 ? new RegExp(`vec${size}f\\(([^)]*)\\)`, 'g') : /4>\(([^)]*)\)/g)].flatMap((m) => m[1].split(',').map(Number)); return Array.from({ length: list.length / size }, (_, i) => list.slice(i * size, (i + 1) * size)); };
const EDGES = numbers('LEAF_EDGES', 3), LOBES = numbers('LEAF_LOBES', 2), HEARTS = numbers('LEAF_HEARTS', 1).flat(), KITES = numbers('LEAF_KITES', 4);
/** plant.wgsl의 leafPoint와 같은 셈이다. */
function leafPoint(kind, points, i) {
  if (points === 4) { const [x, y, foot, tip] = KITES[kind]; return [[0, foot], [x, y], [0, tip], [-x, y]][i]; }
  if (i === points - 1) return [0, 1];
  if (points === 11) { if (i < 2) return [0, i ? HEARTS[kind] : 0]; const [x, y] = LOBES[kind * 4 + Math.floor((i - 2) / 2)]; return [i % 2 ? -x : x, y]; }
  if (!i) return [0, 0]; const [x, y, mid] = EDGES[kind * 12 + Math.floor((i - 1) / 3)], side = ((i - 1) % 3) - 1; return [side * x, side ? y : mid];
}
function triangles(kind, points) { const list = LEAF_TRIANGLES[points], out = []; for (let i = 0; i < list.length; i += 3) { const [a, b, c] = list.slice(i, i + 3).map((k) => leafPoint(kind, points, k)); out.push(((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2); } return out; }

test('잎은 어느 거리에서나 넓이가 같고 접힌 삼각형이 없다', () => {
  assert.equal(EDGES.length, 48); assert.equal(LOBES.length, 16); assert.equal(HEARTS.length, 4); assert.equal(KITES.length, 4);
  NAMES.forEach((name, kind) => {
    const whole = [38, 11, 4].map((points) => { const list = triangles(kind, points), way = Math.sign(list.reduce((a, b) => a + b, 0)); assert.ok(list.every((s) => s * way > -1e-6), `${name} ${points}점: 접힌 삼각형이 있다`); return Math.abs(list.reduce((a, b) => a + b, 0)); });
    for (const [k, points] of [[1, 11], [2, 4]]) assert.ok(Math.abs(whole[k] / whole[0] - 1) < 0.10, `${name} ${points}점의 넓이 ${whole[k].toFixed(3)}이 코앞의 ${whole[0].toFixed(3)}과 다르다`);
  });
});
