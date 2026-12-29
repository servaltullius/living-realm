// 시험에 세울 사람. 그래픽 카드 없이 뼈대와 천만 움직인다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HERO } from '../src/human/looks.js';
import { Attire } from '../src/human/attire.js';
import { lerp } from '../src/core/math.js';

export const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true });
/** 아무것도 그리지 않는 세계. 새김 그림도 이미 있는 것으로 친다. */
export const NOWHERE = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake, engraving: fake };
/** 망토와 긴 치마를 두르고 짧은 칼을 찬 나그네. 갑옷이 없는 옷차림과 망토를 이 사람으로 본다. */
export const TRAVELLER = {
  ...HERO, armor: undefined, build: undefined, shape: { ...HERO.shape, bootTop: 38 }, motion: { ...HERO.motion, armOut: 14 },
  cloth: { cloak: { length: 1.06, width: 1.32, weight: 1.5 }, skirt: { length: 0.52, flare: 2.05, cols: 60, rows: 14, stiff: 0.3, slot: 7 } },
};

/** 구워 둔 옷을 읽는다. */
export const read = async (look) => { const dir = new URL(`../${look.likeness}/`, import.meta.url), raw = await readFile(new URL('wear.gz', dir)), meta = JSON.parse(await readFile(new URL('wear.json', dir), 'utf8')); assert.equal(raw.length, meta.packed, '묶은 크기가 목록과 다르다'); return new Attire(meta, await Attire.unpack(raw)); };
/** 높이 y에서 자른 치마의 둘레 [x, z]. 단보다 낮으면 비어 있다. */
const girdle = ({ x, cols, rows }, y) => Array.from({ length: cols }, (_, i) => { for (let j = 1; j < rows; j++) { const a = (i + (j - 1) * cols) * 3, b = a + cols * 3; if (x[a + 1] >= y && x[b + 1] < y) { const t = (x[a + 1] - y) / (x[a + 1] - x[b + 1]); return [lerp(x[a], x[b], t), lerp(x[a + 2], x[b + 2], t)]; } } return null; });
const inside = (ring, px, pz) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) odd = !odd; } return odd; };
/** 치마에 가린 바지의 점들이 치마 안에 있는지 보는 함수. 바지를 입지 않았으면 null이다. 함수는 견준 점의 수와, 밖으로 나온 첫 점(쉬는 자세, m)을 돌려준다. */
export function trousers(look, attire) {
  if (!attire.names.includes('trousers')) return null; const { vertices, count } = attire.join(['trousers']), f = new Float32Array(vertices.buffer), under = []; for (let v = 0; v < count; v += 2) if (f[v * 11 + 1] > 0.95 - look.cloth.skirt.length) under.push(v);
  return (person, cloth) => {
    const m = person.pose.matrices, rings = new Map(); let seen = 0; for (const v of under) {
      const p = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = vertices[v * 44 + 24 + k] / 255, o = vertices[v * 44 + 20 + k] * 12; if (w) for (let r = 0; r < 3; r++) p[r] += w * (m[o + r * 4] * f[v * 11] + m[o + r * 4 + 1] * f[v * 11 + 1] + m[o + r * 4 + 2] * f[v * 11 + 2] + m[o + r * 4 + 3]); }
      const level = Math.round(p[1] * 200); if (!rings.has(level)) rings.set(level, girdle(cloth, level / 200)); const ring = rings.get(level); if (ring.includes(null)) continue; seen++; if (!inside(ring, p[0], p[2])) return { count: seen, out: [...f.subarray(v * 11, v * 11 + 3)].map((n) => n.toFixed(3)).join() };
    }
    return { count: seen, out: null };
  };
}
