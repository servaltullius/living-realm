// 구워 둔 주인공의 얼굴(assets/hero)이 제대로 움직이는지 본다. 눈이 꼭 감기는지, 눈꺼풀이 눈알을 뚫지 않는지, 속눈썹과 눈썹이 살을 따라가는지, 표정이 사람처럼 저마다의 때에 움직이는지 잰다.
//   node --test tests/face.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Likeness } from '../src/human/likeness.js';
import { Mood, lidAt, lidsFor, SHUT, BLINK } from '../src/human/mood.js';
import { Random } from '../src/core/random.js';
import { HEAD_AT } from '../src/human/skeleton.js';
import { bodyOf } from '../src/human/body.js';
import { HERO } from '../src/human/looks.js';
import { underArmor } from '../src/human/armor/knight.js';
import { measured, sampled } from '../src/human/field.js';

const [SHEET, WHO] = await Promise.all(['hero_sheet', 'hero'].map(async (name) => JSON.parse(await readFile(new URL(`../tools/face/${name}.json`, import.meta.url), 'utf8'))));
const DIR = new URL(`../${process.env.LIKENESS ?? 'assets/hero'}/`, import.meta.url), raw = await readFile(new URL('face.bin', DIR)), meta = JSON.parse(await readFile(new URL('face.json', DIR), 'utf8'));
const open = () => new Likeness(structuredClone(meta), raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), face = open(), names = face.names, mix = (o) => { for (const k of Object.keys(o)) assert.ok(names.includes(k), `없는 표정: ${k}`); return names.map((n) => o[n] ?? 0); };
const P = face.array('head.p'), T = face.array('head.index');

/** 눈알 가운데 c에서 angles(도) 쪽으로 뻗은 선들이 삼각형들과 만나는 가장 먼 거리(cm). 만나지 않으면 0이다. */
function reach(triangles, angles) {
  return angles.map(([x, y]) => {
    const d = [Math.sin(x / 57.3), Math.sin(y / 57.3), 0]; d[2] = Math.sqrt(1 - d[0] ** 2 - d[1] ** 2); let far = 0;
    for (const [p, q, r] of triangles) { const e = q.map((v, k) => v - p[k]), f = r.map((v, k) => v - p[k]), h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], a = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(a) < 1e-9) continue; const s = p.map((v) => -v), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / a; if (u < 0 || u > 1) continue; const g = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], w = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / a; if (w < 0 || u + w > 1) continue; far = Math.max(far, (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / a); }
    return far;
  });
}
const COLUMNS = [], STEP = 2; for (let x = -28; x <= 28; x += 4) { const column = []; for (let y = 24; y >= -36; y -= STEP) column.push([x, y]); COLUMNS.push(column); }
/** 눈알이 눈꺼풀 밖으로 보이는 곳. 세로줄마다 위에서 아래로 훑어, 보이는 칸의 수와 보이는 토막의 수를 돌려준다. */
function opening(eye, values) {
  const c = meta.eyes[eye].at, near = (p, i, d = [0, 0, 0]) => [0, 1, 2].map((k) => (p[i * 3 + k] + d[k] - c[k]) * 100), split = (index, at) => { const out = []; for (let t = 0; t < index.length; t += 3) { const tri = [at(index[t]), at(index[t + 1]), at(index[t + 2])]; if (tri[0][2] > 0 && Math.hypot(...tri[0]) < 4.5) out.push(tri); } return out; };
  const kind = ['eyeLeft', 'eyeRight'][eye], globe = face.array(`${kind}.p`), ball = split(face.array(`${kind}.index`), (i) => near(globe, i)), moved = new Map(), skin = split(T, (v) => { if (!moved.has(v)) moved.set(v, near(P, v, Math.hypot(...near(P, v)) < 4 ? face.shift(v, values) : undefined)); return moved.get(v); });
  let cells = 0, pieces = 0; for (const column of COLUMNS) { const eyeAt = reach(ball, column), skinAt = reach(skin, column), seen = column.map((_, i) => eyeAt[i] > skinAt[i]); cells += seen.filter(Boolean).length; pieces = Math.max(pieces, seen.filter((v, i) => v && !seen[i - 1]).length); } return { cells, pieces };
}

const VERTS = Array.from({ length: P.length / 3 }, (_, i) => [0, 1, 2].map((k) => (P[i * 3 + k] - HEAD_AT[k]) * 100)), OPEN = face.array('head.n');
const PIVOT = [0, -1.3, 2.6], rad = (v) => v / 57.29578;  // tools/face/fit.py의 카메라와 같다
/** 그림 하나를 본 카메라에서 살의 점들이 그림에 놓이는 자리(cm). */
function onSheet(view) {
  const { turn, pitch, roll, scale, at } = SHEET.found[view], [cn, sn, ct, st, cp, sp, cr, sr] = [SHEET.nod, turn, pitch, roll].flatMap((v) => [Math.cos(rad(v)), Math.sin(rad(v))]);
  return VERTS.map((v) => { let [x, y, z] = v.map((c, k) => c - PIVOT[k]); [y, z] = [y * cn - z * sn, y * sn + z * cn]; [x, z] = [x * ct - z * st, x * st + z * ct]; [y, z] = [y * cp - z * sp, y * sp + z * cp]; [x, y] = [x * cr - y * sr, x * sr + y * cr]; const near = scale * SHEET.distance / (SHEET.distance - z); return [x * near + at[0], y * near + at[1]]; });
}
/** 점에서 꺾인 선까지의 거리. */
const toLine = ([x, y], line) => { let best = Infinity; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]], d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / Math.max(d[0] ** 2 + d[1] ** 2, 1e-9))); best = Math.min(best, Math.hypot(a[0] + d[0] * t - x, a[1] + d[1] * t - y)); } return best; };
const FACE_ONLY = VERTS.map(([x, y, z]) => !(Math.abs(x) > 6.7 && z < 1.5) && !(z < -1.6 * (y + 8) && y < -8)), OUTLINE = { outlineL: [0, -3], outlineR: [0, -3], chin: [0, -3], profile: [-4, -4], under: [-4, -4] };
/** 선의 점마다 바깥쪽으로 가장 멀리 나간 살이 선에서 벗어난 거리. */
function beyond(flat, goals, inside) {
  return goals.map((g, i) => {
    const a = goals[Math.max(0, i - 1)], b = goals[Math.min(goals.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]); let out = [(b[1] - a[1]) / long, (a[0] - b[0]) / long]; if ((g[0] - inside[0]) * out[0] + (g[1] - inside[1]) * out[1] < 0) out = out.map((v) => -v);
    let far = -Infinity; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const p = T[t + k], q = T[t + (k + 1) % 3]; if (!FACE_ONLY[p] || !FACE_ONLY[q]) continue; const [u, v] = [p, q].map((j) => (flat[j][0] - g[0]) * -out[1] + (flat[j][1] - g[1]) * out[0]); if (u * v >= 0) continue; const s = u / (u - v), [m, n] = [p, q].map((j) => (flat[j][0] - g[0]) * out[0] + (flat[j][1] - g[1]) * out[1]), reach = m + (n - m) * s; if (Math.abs(reach) < 2.5) far = Math.max(far, reach); }
    return Math.abs(far);
  });
}

/** 쌍꺼풀이 끝난 방향으로 0.6cm 더 간 자리. 그림의 쌍꺼풀은 눈꼬리 밖의 그늘까지 한 줄로 이어진다 */
const onward = (line) => { const a = line.at(-4), b = line.at(-1), k = 0.6 / Math.hypot(b[0] - a[0], b[1] - a[1]); return [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k]; };

test('눈꺼풀, 콧구멍, 입술, 귀의 선이 시안의 앞, 비스듬히, 옆 그림과 맞는다', () => {
  const all = []; for (const [view, lines] of Object.entries(SHEET.lines)) { const flat = onSheet(view); for (const [name, goals] of Object.entries(lines)) { if (!SHEET.vertices[name] || /^(brow|helixIn|tragus|antitragus)/.test(name)) continue; const line = SHEET.vertices[name].map((i) => flat[i]); if (name.startsWith('crease')) line.push(onward(line)); const off = goals.map((g) => toLine(g, line)), mean = off.reduce((s, v) => s + v) / off.length; all.push(...off); assert.ok(mean < 0.13, `${view} ${name}: 평균 ${mean.toFixed(3)}cm 어긋난다`); } }  // 눈썹은 털의 윤곽으로 따로 보고, 귓속의 선은 머리칼에 가려 그림에서 흐릿하다
  const mean = all.reduce((s, v) => s + v) / all.length; assert.ok(all.length > 150 && mean < 0.05, `점 ${all.length}개의 평균 ${mean.toFixed(3)}cm`);
});

test('얼굴의 바깥선이 시안의 세 그림과 맞고 좌우가 고르다', () => {
  for (const [view, lines] of Object.entries(SHEET.lines)) { const flat = onSheet(view); for (const [name, goals] of Object.entries(lines)) { if (!OUTLINE[name]) continue; const off = beyond(flat, goals, view === 'quarter' ? [-1, -3.5] : OUTLINE[name]), mean = off.reduce((s, v) => s + v) / off.length; assert.ok(mean < 0.12 && Math.max(...off) < 0.4, `${view} ${name}: 평균 ${mean.toFixed(3)}, 최대 ${Math.max(...off).toFixed(3)}cm 어긋난다`); } }
  const edge = (side, h) => { let far = 0; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const p = T[t + k], q = T[t + (k + 1) % 3], u = VERTS[p][1] - h, v = VERTS[q][1] - h; if (u * v < 0 && FACE_ONLY[p] && FACE_ONLY[q]) far = Math.max(far, side * (VERTS[p][0] + (VERTS[q][0] - VERTS[p][0]) * u / (u - v))); } return far; };
  for (const y of [-1, -3, -5, -7]) assert.ok(Math.abs(edge(1, y) - edge(-1, y)) < 0.3, `눈에서 ${-y}cm 아래의 좌우 ${edge(-1, y).toFixed(2)}, ${edge(1, y).toFixed(2)}cm`);
});

test('볼, 광대, 이마, 관자놀이의 살이 접히거나 패이지 않고 매끈하다', () => {
  // 0.2~0.4cm 떨어진 두 점의 살이 1cm마다 몇 도 꺾이는지 잰다. 스캔한 네 사람은 볼의 99%가 32도, 광대의 가운데값이 28도를 넘지 않았다. 점마다 당겨 깨진 얼굴은 59도와 42도였다
  const areas = { 볼: [0.99, 42, (x, y, z) => z > 2 && x > 3.2 && x < 6 && y > -6.5 && y < -1.8], 광대: [0.5, 34, (x, y, z) => z > 2 && x > 4.8 && x < 6.6 && y > -2.5 && y < 0], 이마: [0.99, 30, (x, y, z) => z > 0 && x < 5 && y > 3 && y < 7], 관자놀이: [0.99, 24, (x, y, z) => z > 1.5 && z < 6 && x > 5 && x < 7.2 && y > 0 && y < 5] };
  for (const [name, [share, most, inside]] of Object.entries(areas)) {
    const spots = VERTS.flatMap((v, i) => (OPEN[i * 4 + 3] > 0.3 * 32767 && inside(Math.abs(v[0]), v[1], v[2]) ? [[...v, ...[0, 1, 2].map((k) => OPEN[i * 4 + k] / 32767)]] : [])), bends = [];
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) { const p = spots[i], q = spots[j], d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (d > 0.2 && d < 0.4) bends.push(Math.acos(Math.min(1, p[3] * q[3] + p[4] * q[4] + p[5] * q[5])) * 57.3 / d); }
    bends.sort((a, b) => a - b); const bend = bends[Math.floor(bends.length * share)]; assert.ok(bends.length > 500 && bend < most, `${name}: 1cm에 ${bend?.toFixed(0)}도 꺾인다`);
  }
});

test('눈은 한 덩어리로 열리고, 감을수록 좁아져 끝에는 빈틈이 없다', () => {
  for (const [eye, name] of [[0, 'blinkL'], [1, 'blinkR']]) {
    let last = Infinity; for (const w of [0, 0.35, 0.7, 1]) { const { cells, pieces } = opening(eye, mix({ [name]: w })); if (!w) assert.ok(cells > 60, `${name}: 뜬 눈이 ${cells}칸만 보인다`); assert.ok(pieces <= 1, `${name} ${w}: 눈알이 눈꺼풀을 뚫고 ${pieces}토막으로 보인다`); assert.ok(cells <= last, `${name} ${w}: 감는데 더 열린다(${last} → ${cells})`); last = cells; } assert.equal(last, 0, `${name}: 감은 눈에서 ${last}칸이 보인다`);
  }
});

test('웃거나 놀라거나 눈길을 돌려도 눈알이 눈꺼풀을 뚫지 않는다', () => { for (const values of [{ smileL: 0.45, smileR: 0.45, cheek: 0.35, squint: 0.2 }, { wide: 0.12, browIn: 0.4 }, { lookDown: 0.6 }, { lookUp: 0.6 }]) { const { cells, pieces } = opening(0, mix(values)); assert.ok(pieces === 1 && cells > 25, `${JSON.stringify(values)}: ${pieces}토막, ${cells}칸`); } });

test('접혀 있던 눈꺼풀은 눈을 감으면 그늘에서 나오고, 쌍꺼풀 골의 색은 눈 둘레에만 있다', () => {
  const mark = face.array('head.mark'), n = face.array('head.n'), at = face.array('head.p'); let folds = 0, open = 0, shut = 0, stray = 0; for (let v = 0; v * 4 < mark.length; v++) { if (mark[v * 4 + 2] < 128) continue; folds++; open += n[v * 4 + 3] / 32767; shut += mark[v * 4 + 3] / 255; if (meta.eyes.every((e) => Math.hypot(...[0, 1, 2].map((k) => at[v * 3 + k] - e.at[k])) > 0.024)) stray++; }
  assert.equal(stray, 0); assert.ok(folds > 100 && open / folds < 0.5 && shut / folds > open / folds + 0.25, `골의 점 ${folds}개, 하늘이 보이는 정도 ${(open / folds).toFixed(2)} → ${(shut / folds).toFixed(2)}`);
});
test('위나 아래를 보다가 깜빡여도 꼭 감긴다', () => {
  for (const pitch of [-0.35, 0.35]) for (const seed of [1, 2]) { const mood = new Mood(new Random(seed), meta.gaze, { warm: 1 }); let shut = null; for (let i = 0; i < 60 * 40 && !shut; i++) { const o = mood.step(1 / 60, { pitch, breath: i / 40 }); if (i > 120 && o.blinkL === 1 && o.blinkR === 1) shut = mix(o); } assert.ok(shut, '40초 동안 다 감은 장이 없다'); const { cells } = opening(0, shut); assert.equal(cells, 0, `눈길 ${pitch}: 감은 눈에서 ${cells}칸이 보인다`); }
});

test('눈동자는 똑바로 앞을 본다', () => { ['eyeLeft', 'eyeRight'].forEach((kind, k) => { const p = face.array(`${kind}.p`), uv = face.array(`${kind}.uv`), c = meta.eyes[k].at; let near = 1, at = 0; for (let i = 0; i < uv.length / 2; i++) { const r = Math.hypot(uv[i * 2] - 0.5, uv[i * 2 + 1] - 0.5); if (r < near && p[i * 3 + 2] > c[2]) { near = r; at = i; } } const d = [0, 1, 2].map((q) => p[at * 3 + q] - c[q]), off = Math.acos(d[2] / Math.hypot(...d)) * 57.3; assert.ok(off < 1.2, `${kind}: 그림의 눈동자가 ${off.toFixed(1)}도 비껴 있다`); }); });

test('앞을 볼 때 윗눈꺼풀이 홍채의 위를 덮는다', () => {
  const l = open(); l.shift(0, l.now); const eye = meta.eyes[0], at = (down) => { l.express(mix(lidsFor(meta.gaze, down))); return l.lidline(eye, 'upper')[1]; }, straight = at(0);
  assert.ok(straight < eye.iris - 0.06, `눈꺼풀 ${straight.toFixed(2)}cm, 홍채의 위 ${eye.iris}cm: 부릅뜬 눈이다`); assert.ok(straight > 0.25, `눈꺼풀 ${straight.toFixed(2)}cm: 졸린 눈이다`); assert.ok(at(-0.3) > straight && at(0.3) < straight, '눈꺼풀이 눈길을 따라가지 않는다');
});

test('눈꺼풀 그늘의 높이는 움직인 눈꺼풀을 따라간다', () => { const l = open(); l.shift(0, l.now); const eye = meta.eyes[0], line = (o) => { l.express(mix(o)); return [l.lidline(eye, 'upper')[1], l.lidline(eye, 'lower')[1]]; }, [top, low] = line({}); assert.ok(top > 0.15 && top < 0.6 && low < -0.4 && low > -1); const shut = line({ blinkL: 1 }); assert.ok(Math.abs(shut[0] - shut[1]) < 0.12, `감은 눈의 위아래가 ${(shut[0] - shut[1]).toFixed(2)}cm 떨어졌다`); assert.ok(line({ lookDown: 1 })[0] < top - 0.5); });

test('속눈썹과 눈썹의 뿌리가 움직인 살에 붙어 있다', () => {
  for (const kind of ['lashes', 'brows']) {
    const l = open(), root = l.array(`${kind}.root`), data = new Float32Array(root.length * 16), h = l.strands(kind), values = mix({ blinkL: 1, blinkR: 1, browIn: 0.6, smileL: 0.4 }); l.express(values); l.shift(0, l.now); l.carry({ kind, root, data }); let off = 0, moved = 0;
    for (let s = 0; s < root.length; s++) { const v = root[s], d = l.shift(v, l.now), hair = [0, 1, 2].map((k) => h.pts[s * h.points * 4 + k]), skin = [0, 1, 2].map((k) => P[v * 3 + k]); moved = Math.max(moved, Math.hypot(...d)); off = Math.max(off, Math.hypot(...hair.map((x, k) => x + data[s * 16 + k] - skin[k] - d[k]))); }
    assert.ok(moved > 0.002, `${kind}: 살이 움직이지 않아 시험이 되지 않는다`); assert.ok(off < 0.004, `${kind}: 뿌리가 살에서 ${(off * 1000).toFixed(1)}mm 떨어졌다`);
  }
});

test('속눈썹은 눈꺼풀이 도는 만큼 아래로 돈다', () => {
  const l = open(), root = l.array('lashes.root'), data = new Float32Array(root.length * 16), h = l.strands('lashes'), tip = (s) => { const o = s * h.points * 4, e = o + (h.points - 1) * 4; return [0, 1, 2].map((k) => h.pts[e + k] - h.pts[o + k]); }; l.express(mix({ blinkL: 1, blinkR: 1 })); l.shift(0, l.now); l.carry({ kind: 'lashes', root, data }); let up = 0, turned = 0;
  for (let s = 0; s < root.length; s++) { if (P[root[s] * 3 + 1] < meta.eyes[0].at[1] - 0.002) continue; up++; const d = tip(s), q = data.subarray(s * 16 + 4, s * 16 + 8), x = [q[1] * d[2] - q[2] * d[1] + q[3] * d[0], q[2] * d[0] - q[0] * d[2] + q[3] * d[1], q[0] * d[1] - q[1] * d[0] + q[3] * d[2]], y = d[1] + 2 * (q[2] * x[0] - q[0] * x[2]); if (y < d[1]) turned++; }
  assert.ok(up > 100, `위 속눈썹이 ${up}올뿐이다`); assert.ok(turned > up * 0.98, `위 속눈썹 ${up}올 가운데 ${turned}올만 내려왔다`);
});

test('눈썹은 사람 파일에 적은 윤곽 안에 나고 두 쪽이 고르다', () => {
  const { line } = WHO.style, nod = (WHO.level * Math.PI) / 180, b = face.strands('brows'), at = (x, k) => { const i = Math.max(1, line.findIndex((v) => v[0] >= x)), [a, c] = [line[i - 1], line[i]]; return a[k] + ((c[k] - a[k]) * (x - a[0])) / (c[0] - a[0]); }, first = line[0][0], last = line.at(-1)[0];
  const sides = [[], []]; for (let i = 0; i < b.pts.length; i += 4) { const p = [0, 1, 2].map((k) => (b.pts[i + k] - HEAD_AT[k]) * 100), x = Math.abs(p[0]); if (x > first && x < last) sides[p[0] > 0 ? 0 : 1].push([x, p[1] * Math.cos(nod) - (p[2] - 7) * Math.sin(nod)]); }
  for (const list of sides) { const inside = list.filter(([x, y]) => y > at(x, 1) - 0.03 && y < at(x, 2) + 0.03).length / list.length; assert.ok(inside > 0.965, `눈썹의 ${((1 - inside) * 100).toFixed(0)}%가 윤곽 밖에 있다`); assert.ok(Math.max(...list.map(([x]) => x)) > last - 0.3, '눈썹 꼬리가 짧다'); }
  for (let x = 1.5; x < 5; x += 0.5) { const near = sides.flat().filter((v) => Math.abs(v[0] - x) < 0.25).map((v) => v[1]).sort((a, b) => a - b), thick = (near[Math.floor(near.length * 0.92)] - near[Math.floor(near.length * 0.08)]) / (at(x, 2) - at(x, 1)); assert.ok(thick > 0.55, `가운데에서 ${x}cm인 곳의 눈썹이 윤곽의 ${(thick * 100).toFixed(0)}% 굵기뿐이다`); }
  for (let x = 1.5; x < 5; x += 0.5) { const [l, r] = sides.map((list) => { const near = list.filter((v) => Math.abs(v[0] - x) < 0.25); return near.reduce((t, v) => t + v[1], 0) / near.length; }); assert.ok(Math.abs(l - r) < 0.12, `가운데에서 ${x}cm인 곳의 두 눈썹 높이가 ${Math.abs(l - r).toFixed(2)}cm 다르다`); }
});

test('위 속눈썹은 끝이 뿌리보다 위에 있어 앞에서 볼 때 눈을 덮지 않는다', () => {
  const l = face.strands('lashes'), N = l.points, at = (s, i) => [0, 1, 2].map((k) => (l.pts[(s * N + i) * 4 + k] - HEAD_AT[k]) * 100), nod = (WHO.level * Math.PI) / 180, [inner, outside] = ['nookL', 'tailL'].map((name) => SHEET.at.front[name]), between = (x) => inner[1] + ((outside[1] - inner[1]) * (x - inner[0])) / (outside[0] - inner[0]);  // 두 눈꺼풀은 눈구석과 눈꼬리를 잇는 선에서 갈린다. 눈꼬리 끝에서는 위아래가 한 자리에서 나므로 뺀다
  const upper = [], lower = []; for (let s = 0; s < l.strands; s++) { const a = at(s, 0), b = at(s, N - 1); if (Math.abs(a[0]) > outside[0] - 0.12) continue; (a[1] * Math.cos(nod) - (a[2] - 7) * Math.sin(nod) > between(Math.abs(a[0])) ? upper : lower).push([Math.abs(a[0]), b[1] - a[1], (Math.abs(b[0]) - Math.abs(a[0]))]); }
  const middle = upper.filter(([x]) => x > 2.6 && x < 3.8); assert.ok(middle.length > 60 && middle.filter(([, up]) => up > 0.2).length / middle.length > 0.95, '눈 가운데의 속눈썹이 서지 않는다'); assert.ok(lower.every(([, up]) => up < 0), '아래 속눈썹이 위로 섰다');
  const outer = upper.filter(([x]) => x > 4.2); assert.ok(outer.reduce((t, v) => t + v[2], 0) / outer.length > 0.3, '눈꼬리의 속눈썹이 바깥으로 뻗지 않는다');
});

test('옷 속의 머리칼은 밖으로 밀려난다', () => {
  const wall = -8.5, body = { d: (p) => (p[2] - wall) * -1, n: () => [0, 0, -1] }, free = face.strands('hair'), pushed = face.strands('hair', { body }); let was = 0, now = 0; // 등 뒤에 선 평평한 벽을 옷으로 친다. 벽보다 앞(+z)이 옷 속이다
  for (let i = 0; i < free.pts.length; i += 4) { const below = (h) => (h.pts[i + 1] - HEAD_AT[1]) * 100 < -14 && (h.pts[i + 2] - HEAD_AT[2]) * 100 > wall + 0.05; if (below(free)) was++; if (below(pushed)) now++; }
  assert.ok(now <= was * 0.01, `옷 속에 든 점이 ${was}개에서 ${now}개로만 줄었다`);
});

test('땋은 머리는 옷에 밀려도 꼬임이 풀리지 않는다', () => {
  const wall = 6, body = { d: (p) => (p[1] < -9 ? wall - Math.abs(p[2]) : 9) * -1, n: (p) => [0, 0, Math.sign(p[2]) || 1] }, free = face.braids(), pushed = face.braids({ body }), group = face.array('braids.group'), N = free.points, seen = new Map(); let far = 0, loose = 0;
  assert.ok(free.pts.every(Number.isFinite) && free.strands > 10000); for (let s = 0; s < free.hairs; s++) for (let i = 0; i < N; i++) { // 한 갈래의 같은 자리에 있는 올은 모두 똑같이 밀린다
    const o = (s * N + i) * 4, d = [0, 1, 2].map((k) => (pushed.pts[o + k] - free.pts[o + k]) * 100), key = group[s] * N + i, first = seen.get(key); if (!first) { seen.set(key, d); far = Math.max(far, Math.hypot(...d)); } else loose = Math.max(loose, Math.hypot(...d.map((v, k) => v - first[k])));
  }
  assert.ok(far > 0.5, `벽에 밀린 거리가 ${far.toFixed(2)}cm뿐이다`); assert.ok(loose < 0.001, `한 갈래의 올이 ${loose.toFixed(3)}cm 어긋났다`);
});

test('은 장식은 땋은 머리를 두르고, 옷에 밀리거나 바람에 흔들려도 그 자리에 붙어 있다', () => {
  const wall = 6, body = { d: (p) => (p[1] < -9 ? wall - Math.abs(p[2]) : 9) * -1, n: (p) => [0, 0, Math.sign(p[2]) || 1] }, group = face.array('braids.group'); let rings = 0;
  for (const h of [face.braids(), face.braids({ body })]) {
    const N = h.points, at = (s, i) => [0, 1, 2].map((k) => h.pts[(s * N + i) * 4 + k] * 100), sway = (s) => h.info[s * 4 + 3]; assert.ok(h.strands > h.hairs, '은 장식이 없다');
    for (let s = 0; s < h.hairs; s += 97) assert.ok(h.info[s * 4 + 2] < 1, '머리칼이 은실로 그려진다');
    for (let s = h.hairs; s < h.strands; s++) {
      assert.ok(h.info[s * 4 + 2] >= 1, '은실이 머리칼로 그려진다'); const loop = Array.from({ length: N }, (_, i) => at(s, i)), mid = [0, 1, 2].map((k) => loop.reduce((t, p) => t + p[k], 0) / N), size = Math.min(...loop.map((p) => Math.hypot(...p.map((v, k) => v - mid[k]))));
      // 가장 가까운 땋은 머리의 줄과 그 줄이 그 높이에서 바람에 흔들리는 만큼
      let near = { gap: 9 }; for (let q = 0; q < h.hairs; q += 5) for (let i = 0; i < N; i += 1) { const p = at(q, i), gap = Math.hypot(...p.map((v, k) => v - mid[k])); if (gap < near.gap) near = { gap, i, q }; }
      const line = [], turn = group[near.q]; for (let q = 0; q < h.hairs; q++) if (group[q] === turn) line.push(at(q, near.i)); const heart = [0, 1, 2].map((k) => line.reduce((t, p) => t + p[k], 0) / line.length), off = Math.hypot(...heart.map((v, k) => v - mid[k]));
      assert.ok(Math.abs(sway(s) - (near.i / (N - 1)) ** 2 * sway(near.q)) < 0.03, `은실이 땋은 머리와 따로 흔들린다: ${sway(s).toFixed(3)}`);
      if (size > 0.45) { rings++; assert.ok(off < 0.3, `고리의 가운데가 땋은 머리에서 ${off.toFixed(2)}cm 벗어났다`); const inside = line.filter((p) => Math.hypot(...p.map((v, k) => v - heart[k])) < size + 0.12).length / line.length; assert.ok(inside > 0.85, `땋은 머리의 ${((1 - inside) * 100).toFixed(0)}%가 고리를 뚫는다`); } else assert.ok(near.gap < 0.6, `매듭이 머리에서 ${near.gap.toFixed(2)}cm 떠 있다`);
    }
  }
  assert.ok(rings >= 18, `고리의 은실이 ${rings}개뿐이다`);
});

test('목과 어깨의 살은 갑옷 속에 머문다', () => {
  const at = HEAD_AT.map((v) => v * 100), { torso } = bodyOf(HERO.shape), flesh = sampled(measured((q) => torso(q.map((v, k) => v + at[k])) + 0.2)), under = underArmor(HERO.shape, at), l = open(), outside = (p) => { let worst = 0; for (let i = 0; i < p.length; i += 3) { const c = [0, 1, 2].map((k) => p[i + k] * 100 - at[k]); if (c[1] > -26 && c[1] < -13) worst = Math.max(worst, under.d(c)); } return worst; };
  l.fit(flesh, under); assert.ok(outside(P) > 1, '맞추기 전에도 살이 갑옷 속에 있어 시험이 되지 않는다'); assert.ok(outside(l.points) < 0.35, `살이 한계를 ${outside(l.points).toFixed(2)}cm 넘었다`);
});

test('목과 가슴의 살이 몸에 맞게 옮겨 가고 얼굴은 그대로 있다', () => {
  // 목을 지름 11cm 기둥으로, 가슴과 두 어깨를 공 셋으로 치고 매끄럽게 잇는다. 단위는 cm, 원점은 두 눈 사이다
  const meet = (...d) => -4 * Math.log(d.reduce((s, v) => s + Math.exp(-v / 4), 0)), solid = ([x, y, z]) => meet(Math.hypot(x, z + 4) - 5, ...[[0, 11], [9, 8], [-9, 8]].map(([c, r]) => Math.hypot(x - c, y + 33, z + 5) - r)), body = { d: solid, n: (p) => { const g = [0, 1, 2].map((k) => solid(p.map((v, i) => v + (i === k ? 0.1 : 0))) - solid(p)), l = Math.hypot(...g) || 1; return g.map((v) => v / l); } };
  const l = open(); l.fit(body); const at = (p, i) => [0, 1, 2].map((k) => (p[i * 3 + k] - HEAD_AT[k]) * 100); let still = 0, jump = 0; for (let i = 0; i < P.length / 3; i++) { const [a, b] = [at(P, i), at(l.points, i)]; if (a[1] > -13) still = Math.max(still, Math.hypot(...a.map((v, k) => v - b[k]))); } assert.equal(still, 0, '얼굴이 움직였다');
  const gap = (p) => { let far = 0, n = 0; for (let i = 0; i < p.length / 3; i++) { const c = at(p, i); if (c[1] < -22 && c[1] > -27) { far += Math.abs(body.d(c)); n++; } } return far / n; }; assert.ok(gap(l.points) < gap(P) * 0.5, `몸과의 틈이 ${gap(P).toFixed(2)}cm에서 ${gap(l.points).toFixed(2)}cm로만 줄었다`);
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const [a, b] = [T[t + k], T[t + ((k + 1) % 3)]], [x, y] = [at(l.points, a), at(l.points, b)], [u, v] = [at(P, a), at(P, b)]; jump = Math.max(jump, Math.abs(Math.hypot(...x.map((q, i) => q - y[i])) - Math.hypot(...u.map((q, i) => q - v[i])))); } assert.ok(jump < 1.2, `이웃한 점 사이가 ${jump.toFixed(2)}cm 벌어졌다`);
  for (let i = 0; i < l.normals.length; i += 4) assert.ok(Math.abs(Math.hypot(l.normals[i], l.normals[i + 1], l.normals[i + 2]) / 32767 - 1) < 0.02, '방향의 길이가 1이 아니다');
});

test('깜빡임은 빨리 감고 천천히 뜬다', () => { let peak = 0, last = 0; for (let t = 0; t <= BLINK; t += 0.001) { const v = lidAt(t); assert.ok(Math.abs(v - last) < 0.03, '한꺼번에 튄다'); last = v; if (v > 0.999 && !peak) peak = t; } assert.ok(peak > 0 && peak <= SHUT + 0.002 && BLINK - peak > peak * 1.8); assert.equal(lidAt(BLINK), 0); });

/** 표정을 seconds초 동안 돌린다. each(값, 시각)을 장마다 부른다. */
function live(seconds, c, each, { seed = 3, warm = 1 } = {}) { const mood = new Mood(new Random(seed), meta.gaze, { warm }); for (let i = 0; i < seconds * 60; i++) { const near = c.near ?? false, [x, y] = mood.saccade(1 / 60, near); each(mood.step(1 / 60, { breath: (i / 60) * 1.5, ...c, yaw: x, pitch: y }), i / 60); } }

test('사람만큼 깜빡이고 표정 값은 튀지 않는다', () => {
  for (const effort of [0, 1]) for (const near of [false, true]) {
    let blinks = 0, was = 0, old = null; live(240, { effort, near }, (o) => { if (o.blinkL > 0.5 && was <= 0.5) blinks++; was = o.blinkL; for (const n of names) { assert.ok(o[n] >= 0 && o[n] <= 1, `${n}=${o[n]}`); if (old && !n.startsWith('blink')) assert.ok(Math.abs(o[n] - old[n]) < 0.12, `${n}가 한 장에 ${Math.abs(o[n] - old[n]).toFixed(2)} 튄다`); } old = { ...o }; });
    assert.ok(blinks / 4 > 8 && blinks / 4 < 26, `1분에 ${blinks / 4}번 깜빡인다`); // 쉬는 사람은 1분에 10~20번쯤이다
  }
});

test('서 있는 얼굴도 굳어 있지 않고, 부위가 저마다의 때에 움직인다', () => {
  const track = { smileL: [], cheek: [], browOutL: [] }; live(120, {}, (o) => { for (const k of Object.keys(track)) track[k].push(o[k]); }); for (const [k, v] of Object.entries(track)) assert.ok(Math.max(...v) - Math.min(...v) > 0.08, `${k}가 2분 동안 거의 멈춰 있다`);
  const lag = (a, b) => { const pace = (v) => v.slice(1).map((x, i) => x - v[i]), [p, q] = [pace(a), pace(b)]; let best = -Infinity, at = 0; for (let s = -30; s <= 30; s++) { let sum = 0; for (let i = 60; i < p.length - 60; i++) sum += p[i] * q[i + s]; if (sum > best) { best = sum; at = s; } } return at; }; assert.ok(lag(track.smileL, track.cheek) > 2, '볼이 입꼬리와 한꺼번에 움직인다');
});

test('뛰면 입이 벌어지고 숨에 맞춰 콧구멍이 움직인다', () => { const calm = [], hard = [], nose = []; live(30, { effort: 0 }, (o) => calm.push(o.jaw)); live(30, { effort: 1 }, (o, t) => { if (t > 3) { hard.push(o.jaw); nose.push(o.nostril); } }); assert.equal(Math.max(...calm), 0); assert.ok(Math.min(...hard) > 0.05); assert.ok(Math.max(...nose) - Math.min(...nose) > 0.2); });

test('가르마는 두피가 띠로 드러나지 않게 두 겹 넘게 덮여 있고, 이마 선에서 난 잔머리만 뿌리가 가늘다', () => {
  const hair = face.strands('hair', { wide: HERO.hair.wide, sprout: 0.2 }), cover = new Float32Array(9); let thin = 0, seam = 0; // 앞에서 정수리까지 4cm, 가르마 양옆 0.9cm를 0.2cm씩 나눈 줄마다 올의 넓이가 몇 겹인가
  for (let s = 0; s < hair.strands; s++) {
    const at = (i) => [0, 1, 2].map((k) => (hair.pts[(s * hair.points + i) * 4 + k] - HEAD_AT[k]) * 100), width = (i) => (hair.pts[(s * hair.points + i) * 4 + 3] % 1) * hair.info[s * 4 + 1] * 100, root = at(0); if (root[1] < 5 || root[2] < 2 || root[2] > 6 || Math.abs(root[0]) > 1) continue; seam++; if (hair.pts[s * hair.points * 4 + 3] % 1 < 0.5) thin++;
    for (let i = 0; i < 4; i++) { const p = at(i), q = at(i + 1), long = Math.hypot(...q.map((v, k) => v - p[k])), n = Math.ceil(long / 0.05); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, c = Math.floor((p[0] + (q[0] - p[0]) * t) / 0.2 + 4.5); if (c >= 0 && c < 9) cover[c] += ((long / n) * (width(i) * (1 - t) + width(i + 1) * t)) / (0.2 * 4); } }
  }
  assert.ok(Math.min(...cover) > 2, `가르마를 덮은 겹 ${[...cover].map((x) => x.toFixed(1))}`); assert.ok(thin < 0.1 * seam, `가르마에서 뿌리가 가는 올 ${thin}/${seam}`);
});

test('땋은 머리에 물린 머리끝은 모두 묶인 높이보다 위에 있어, 달려도 땋은 머리를 떠나지 않는다', () => {
  const hair = face.strands('hair'), { tied } = face.braids(); let held = 0, near = 0; for (let s = 0; s < hair.strands; s++) { const o = ((s + 1) * hair.points - 1) * 4, end = hair.pts[o + 1]; if (end > tied) held++; else if (end > tied - 0.08 && hair.pts[o + 2] < HEAD_AT[2]) near++; } // 귀 앞으로 흘린 가닥은 물리지 않는다
  assert.ok(tied > HEAD_AT[1] - 0.08 && tied < HEAD_AT[1], `묶인 높이 ${tied.toFixed(3)}m`); assert.ok(held > 0.3 * hair.strands, `물린 가닥 ${held}`); assert.ok(near < 0.003 * hair.strands, `묶인 높이 바로 아래에서 끝난 가닥 ${near}`);
});
