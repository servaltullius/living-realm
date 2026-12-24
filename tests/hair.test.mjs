// 긴 머리칼이 망토 속에 묻히지 않고 그 위에 얹히는지 본다. 망토를 실제로 펄럭이게 하고, 등의 머리칼이 있을 만한 자리를 셰이더(hair.wgsl의 over)와 같은 셈으로 밀어 본다.
//   node --test tests/hair.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Person } from '../src/human/person.js';
import { Wear } from '../src/human/wear.js';
import { Motion } from '../src/human/motion.js';
import { HERO } from '../src/human/looks.js';
import { RUN } from '../src/game/player.js';
import { BONE } from '../src/human/skeleton.js';
import { blank, keep, measure, read } from '../src/human/nape.js';
import { Random } from '../src/core/random.js';

const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true }), flat = () => 0;
const air = { wind: (x, y, z, w) => { w[0] = 0.7; w[1] = 0; w[2] = -0.6; }, floor: flat };

/** 가슴 좌표의 (x, y)에서 망토의 가장 바깥 z. 표를 거치지 않고 삼각형을 하나씩 본다. */
function outside({ x: X, cols, rows }, m, x, y) {
  const kk = m[2] ** 2 + m[6] ** 2 + m[10] ** 2, at = (i) => { const d = [X[i * 3] - m[3], X[i * 3 + 1] - m[7], X[i * 3 + 2] - m[11]]; return [0, 1, 2].map((q) => (m[q] * d[0] + m[4 + q] * d[1] + m[8 + q] * d[2]) / kk); }; let most = Infinity;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const k = j * cols + i; for (const [p, q, r] of [[k, k + 1, k + cols], [k + 1, k + cols + 1, k + cols]]) { const [a, b, c] = [at(p), at(q), at(r)], area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-9) continue; const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; if (v >= 0 && w >= 0 && v + w <= 1) most = Math.min(most, a[2] * (1 - v - w) + b[2] * v + c[2] * w); } }
  return most;
}

test('서 있거나 걷거나 뛰어도 등의 머리칼이 망토 속에 묻히지 않는다', () => {
  const person = new Person({ gpu: fake, renderer: fake }, HERO), motion = new Motion(person, HERO.motion), pos = [0, 0, 0], R = new Random(4); person.wear = new Wear(person, HERO.cloth, HERO.wear.slots); motion.place(pos, 0, flat); const cloak = person.wear.sheets.at(-1).cloth, table = blank(); let v = 0;
  for (const [name, pace] of [['서기', 0], ['걷기', 1.35], ['달리기', RUN], ['멈추기', 0]]) {
    let sunk = 0, buried = 0, n = 0, lifted = 0;
    for (let i = 0; i < 150; i++) {
      v += (pace - v) / 12; pos[2] += v / 60; motion.update(1 / 60, { pos: [...pos], vel: [0, v], yaw: 0, ground: flat }); person.update(1 / 60, air); if (i % 3) continue; /* 한 걸음이 21장이라 이보다 성기게 재면 뜬 높이가 자리를 고르는 씨에 따라 3mm씩 흔들린다 */ const m = person.pose.matrices.subarray(BONE.chest * 12, BONE.chest * 12 + 12); measure(cloak, m, table);
      for (let k = 0; k < 12; k++) { const x = R.range(-0.12, 0.12), y = R.range(1.25, 1.46), z = R.range(-0.15, -0.08), cape = outside(cloak, m, x, y); if (cape === Infinity) continue; n++; const laid = Math.min(z, read(table, x, y) - 0.005); if (z > cape) buried++; if (laid > cape + 0.004) sunk++; lifted += cape - laid - Math.max(0, cape - z); }
    }
    assert.ok(n > 150, `${name}: 잰 자리가 ${n}개뿐이다`); assert.ok(buried > n * 0.3, `${name}: 밀지 않아도 묻히지 않아 시험이 되지 않는다(${buried}/${n})`); assert.ok(sunk <= n * 0.02, `${name}: ${n}개 가운데 ${sunk}개가 망토 속에 있다`); assert.ok(lifted / n < 0.015, `${name}: 망토에서 평균 ${((lifted / n) * 100).toFixed(1)}cm 떠 있다`); // 깊은 주름은 건너뛰므로 자리마다 보지 않는다
  }
});

test('지난 장의 표는 따로 남아 움직임을 잇는다', () => { const t = blank(), m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], sheet = (z) => ({ x: Float32Array.from([-0.2, 1.5, z, 0.2, 1.5, z, -0.2, 1.2, z, 0.2, 1.2, z]), cols: 2, rows: 2 }); measure(sheet(-0.1), m, t); keep(t); measure(sheet(-0.3), m, t); assert.ok(Math.abs(read(t, 0, 1.35) + 0.3) < 1e-6); assert.ok(Math.abs(read(t, 0, 1.35, 1) + 0.1) < 1e-6); });
