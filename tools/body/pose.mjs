// 몸을 굽는 파이썬에 게임의 뼈대를 알려 주고, 화면에 보일 자리에 놓인 그물을 게임이 읽는 쉬는 자세로 되돌린다.
//   node tools/body/pose.mjs show <사람> <둘 파일.json>          쉬는 자세로 섰을 때의 관절, 손가락 마디, 허리띠, 얼굴 그물의 자리(cm)
//   node tools/body/pose.mjs rest <사람> <그물.json> <둘 파일.json> 화면에 보일 자리의 점(cm)마다 쉬는 자세의 자리(m)와 뼈 비중
// under가 참인 옷(바지)은 섰을 때와 걸을 때 치마가 비켜 가는 몸통보다 굵은 데를 그 안으로 들인다. 치마를 뚫고 나오지 않는다.
// 게임은 쉬는 자세의 점에 체형(looks.js의 build)과 키를 곱해 화면에 놓는다. 그래서 옷은 화면에 보일 몸 위에서 늘어뜨리고, 구울 때 그 셈을 거꾸로 푼다.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FOLK } from '../../src/human/looks.js';
import { BONE, BONES, FINGERS, HAND_AXES, HEAD_AT, Pose, REST, skinWeights } from '../../src/human/skeleton.js';
import { bodyOf } from '../../src/human/body.js';
import { Likeness } from '../../src/human/likeness.js';
import { capsules } from '../../src/human/wear.js';
import { sunk, within } from './hull.mjs';
import { strides } from './walk.mjs';
import { quatZ } from '../../src/core/math.js';

const [, , what, who, ...files] = process.argv, look = FOLK[who]; if (!look) throw new Error(`모르는 사람이다: ${who}`);
// 몸집이 커서 팔이 옆구리에 붙는 사람은 wear.json의 open(도)만큼 팔을 더 벌리고 옷을 짓는다. 붙은 채로 지으면 소매와 몸통이 한 천이 된다
const pose = new Pose().fit(look), open = ((JSON.parse(readFileSync(new URL('wear.json', import.meta.url), 'utf8'))[who].open ?? 0) * Math.PI) / 180; pose.local[BONE.armL] = quatZ(open); pose.local[BONE.armR] = quatZ(-open); pose.solve(); const M = pose.pack(look.scale).slice(), cm = (p) => p.map((v) => v * 100);
const move = (b, p) => [0, 1, 2].map((r) => M[b * 12 + r * 4] * p[0] + M[b * 12 + r * 4 + 1] * p[1] + M[b * 12 + r * 4 + 2] * p[2] + M[b * 12 + r * 4 + 3]);
const shown = (list, p) => list.reduce((o, [b, w]) => { const q = move(b, p); return o.map((v, k) => v + q[k] * w); }, [0, 0, 0]);

/** 그 비중으로 화면의 q에 놓이는 쉬는 자세의 자리 */
function solveFor(list, q) {
  const m = new Float64Array(12); for (const [b, w] of list) for (let k = 0; k < 12; k++) m[k] += M[b * 12 + k] * w; const [a, b, c, x, d, e, f, y, g, h, i, z] = m, [p0, p1, p2] = [q[0] - x, q[1] - y, q[2] - z], A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [(p0 * A + p1 * (c * h - b * i) + p2 * (b * f - c * e)) / det, (p0 * B + p1 * (a * i - c * g) + p2 * (c * d - a * f)) / det, (p0 * C + p1 * (b * g - a * h) + p2 * (a * e - b * d)) / det];
}

if (what === 'show') {
  const joints = Object.fromEntries(BONES.map((b, i) => [b.name, cm(pose.worldP[i].map((v) => v * look.scale))])), [HX, HY, HZ] = HAND_AXES;
  const tips = Object.fromEntries(FINGERS.map((f, i) => [`f${i}3L`, cm(move(BONE[`f${i}2L`], REST[BONE.handL].map((v, k) => v + (HX[k] * f.pts[3][0] + HY[k] * f.pts[3][1] + HZ[k] * f.pts[3][2]) / 100)))]));
  // 허리띠의 안쪽 면. 높이마다 앞에서 왼쪽으로 돈 각 72개의 자리
  const { torso, arm, leg } = bodyOf(look.shape), ring = (high, gap) => Array.from({ length: 72 }, (_, n) => { const a = (n / 72) * Math.PI * 2, at = (r) => { const z = -0.8 + r * Math.cos(a); return [r * Math.sin(a), high + 0.08 * z, z]; }; let lo = 0, hi = 45; for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; if (torso(at(r)) < gap) lo = r; else hi = r; } const p = at(lo).map((v) => v / 100); return cm(shown(skinWeights(p, 4, undefined, (look.shape.knife ?? 1) > 0.5), p)); });
  const belt = [98.9, 100.2, 101.2, 102.2, 103.5].map((y) => ring(y, 2.75));
  // 팔토시와 장화 목의 안쪽 면. 왼쪽만 잰다. 소매와 바짓단은 이 안에 들어가야 한다
  const tube = (from, to, along, d, gap, part) => { const a = REST[BONE[from]].map((v) => v * 100), b = REST[BONE[to]].map((v) => v * 100), l = Math.hypot(...b.map((v, k) => v - a[k])), y = b.map((v, k) => (v - a[k]) / l), x = [y[1], -y[0], 0].map((v) => v / Math.hypot(y[0], y[1])), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], c = a.map((v, k) => v + y[k] * along); return Array.from({ length: 48 }, (_, n) => { const t = (n / 48) * Math.PI * 2, at = (r) => c.map((v, k) => v + r * (x[k] * Math.cos(t) + z[k] * Math.sin(t))); let lo = 0, hi = 16; for (let i = 0; i < 22; i++) { const r = (lo + hi) / 2; if (d(at(r)) < gap) lo = r; else hi = r; } const p = at(lo).map((v) => v / 100); return cm(shown(skinWeights(p, part), p)); }); };
  const reach = Math.hypot(...REST[BONE.handL].map((v, k) => v - REST[BONE.foreL][k])) * 100, knee = REST[BONE.shinL][1] * 100, top = look.shape.bootTop ?? 37, cuff = look.shape.cuff ?? 11;
  const bracer = (look.shape.bracers ?? 1) ? [0, 2, 4, 6, 8, cuff - 1, cuff + 1].map((l) => tube('foreL', 'handL', reach - l, arm, 0.35, 4)) : null, boot = [top - 6, top - 4, top - 2, top, top + 2].map((y) => tube('shinL', 'footL', knee - y, leg, 1.45, 5));
  const dir = new URL(`../../${look.likeness}/`, import.meta.url), blob = gunzipSync(readFileSync(new URL('face.gz', dir))), face = new Likeness(JSON.parse(readFileSync(new URL('face.json', dir), 'utf8')), blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength)), P = face.array('head.p'), W = face.array('head.bone'), n = P.length / 3, S = W.length / n, body = [BONE.chest, BONE.neck, BONE.head], names = ['chest', 'neck', 'head'], held = [], most = W instanceof Uint8Array ? 255 : 1, head = [];
  for (let i = 0; i < n; i++) { const w = body.map((b, k) => [b, W[i * S + k] / most]), sum = w.reduce((t, e) => t + e[1], 0); held.push(w.map(([, v], k) => [names[k], v / sum])); head.push(...cm(shown(w.map(([b, v]) => [b, v / sum]), [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]))); }
  writeFileSync(files[0], JSON.stringify({ joints, tips, belt, bracer, boot, scale: look.scale, eye: cm(move(BONE.head, HEAD_AT)), face: { points: head, bones: held, index: [...face.array('head.index')], rest: [...P].map((v) => v * 100) } }));
} else if (what === 'rest') {
  const { caps } = capsules(look.shape, 0, false), MARGIN = 0.008, SLACK = 0.002, walk = strides(look), hem = look.cloth?.skirt ? 0.95 - look.cloth.skirt.length : Infinity; // 바지를 치마의 몸통 겉에서 섰을 때는 MARGIN, 걸을 때는 SLACK만큼 안에 둔다(m). 단 아래로 드러나는 데는 그대로 둔다
  // part는 skinWeights가 보는 부위다. bones가 있으면 그 비중(뼈 이름과 무게)을 그대로 쓴다
  const jobs = JSON.parse(readFileSync(files[0], 'utf8')), laid = {}; for (const [name, { part, points, bones, under }] of Object.entries(jobs)) {
    const n = points.length / 3, rest = new Array(points.length), ids = new Array(n * 4).fill(0), weights = new Array(n * 4).fill(0); let worst = 0, out = 0, far = 0; // out은 들이고도 몸통 밖에 남은 바지의 점, far는 그 가운데 가장 먼 거리다
    for (let v = 0; v < n; v++) {
      const q = [points[v * 3] / 100, points[v * 3 + 1] / 100, points[v * 3 + 2] / 100]; let list = bones ? bones[v].map(([b, w]) => [BONE[b], w]) : skinWeights(q.map((x) => x / look.scale), part), p = solveFor(list, q);
      if (!bones) for (let k = 0; k < 40; k++) { list = skinWeights(p, part); const next = solveFor(list, q), gap = Math.hypot(...next.map((x, a) => x - p[a])); p = p.map((x, a) => x + (next[a] - x) * 0.6); if (gap < 2e-6) break; }
      p = solveFor(list, q); if (under && p[1] > hem - 0.1) { const bare = Math.max(0, hem - p[1]) * 0.5; const over = (at, still, going) => { const deep = sunk(caps, at); return deep < -0.05 ? deep : Math.max(deep + still, ...walk.map((f) => sunk(f.caps, f.place(list, at)) + going)) - bare; }; p = within(caps, p, (at) => over(at, MARGIN, SLACK), list); const left = over(p, 0, 0); if (left > 0) { out++; far = Math.max(far, left); } } for (let a = 0; a < 3; a++) rest[v * 3 + a] = p[a]; list.slice(0, 4).forEach(([b, w], k) => { ids[v * 4 + k] = b; weights[v * 4 + k] = w; }); if (!bones && !under) { const again = shown(skinWeights(p, part), p); worst = Math.max(worst, Math.hypot(...again.map((x, a) => x - q[a]))); }
    }
    laid[name] = { rest, ids, weights, worst: worst * 100, out, far: far * 100 };
  }
  writeFileSync(files[1], JSON.stringify(laid));
} else throw new Error('show나 rest를 적는다');
