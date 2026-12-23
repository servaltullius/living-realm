// 길가 물건, 울타리, 등불. 자리는 layout.js가 정하고, 모양은 건물과 같은 손(building/kit.js)으로 만든다.
// 물건마다 제 좌표로 쌓는다. 원점은 놓인 자리의 땅, 앞은 +z다. spot은 땅 높이를 묻고 막힌 곳, 앉을 자리, 불빛을 적는 창구다.
import { Random, noise2 } from '../core/random.js';
import { TAU, cross, dot, lerp, norm, smoothstep, sub } from '../core/math.js';
import { Instances } from '../gpu/mesh.js';
import { MAT } from '../gpu/materials.js';
import { Kit, FACE } from './building/kit.js';
import { Gable, deck, shingles, ridgeBoards } from './building/roof.js';
import { around, rubble, stoneTint } from './building/stone.js';
import { BUILDINGS, FENCES, LANTERNS, PROPS, ROADS, SQUARE, fromBuilding, nearestRoad, toBuilding } from './layout.js';

const X = [1, 0, 0], UP = [0, 1, 0], OUT = [0, 0, 1];
const SEAT = 0.45; // 앉는 면의 높이
// 색은 0.5가 재질의 원래 색이다
const GREY = [0.215, 0.195, 0.165], BROWN = [0.155, 0.112, 0.075], DARK = [0.16, 0.122, 0.088], FRESH = [0.60, 0.49, 0.345], STRAW = [0.56, 0.47, 0.31], ROPE = [0.44, 0.375, 0.275];
const STONE = { stone: [0.45, 0.43, 0.395] };

/** 같은 나무라도 토막마다 밝기와 빛깔이 다르다. */
const vary = (R, c, s = 0.16) => { const g = 1 + R.bell() * s, w = R.bell() * 0.022; return [c[0] * g + w, c[1] * g, c[2] * g - w]; };
const iron = (k, s = 1) => k.use(MAT.iron, [0.27 * s, 0.225 * s, 0.195 * s]);
/** [t, 값] 목록 사이를 잇는다. */
const along = (list, t) => { let i = 1; while (i < list.length - 1 && t > list[i][0]) i++; const [a, p] = list[i - 1], [b, q] = list[i]; return lerp(p, q, Math.min(1, Math.max(0, (t - a) / (b - a)))); };

// ── 둥근 것 ────────────────────────────────────────────────────────────
/** 둘레가 이어진 면. P(a, j, out)이 각도 a와 j번째 단의 [x, y, z, u, v]를 쓴다. 바깥은 (각도 방향) x (단 방향)이다. */
function loft(k, nu, nv, P, brush = null) {
  const w = nu + 1, t = new Float64Array(w * nv * 5), o = [0, 0, 0, 0, 0], base = k.count;
  for (let j = 0, q = 0; j < nv; j++) for (let i = 0; i < w; i++, q += 5) { P((i / nu) * TAU, j, o); t[q] = o[0]; t[q + 1] = o[1]; t[q + 2] = o[2]; t[q + 3] = o[3]; t[q + 4] = o[4]; }
  for (let j = 0, q = 0; j < nv; j++) for (let i = 0; i < w; i++, q += 5) {
    const a = (j * w + (i ? i - 1 : nu - 1)) * 5, b = (j * w + (i < nu ? i + 1 : 1)) * 5, c = j ? q - w * 5 : q, d = j < nv - 1 ? q + w * 5 : q;
    let ax = t[b] - t[a], ay = t[b + 1] - t[a + 1], az = t[b + 2] - t[a + 2]; if (ax * ax + ay * ay + az * az < 1e-10) { const e = (j ? -w : w) * 5; ax = t[b + e] - t[a + e]; ay = t[b + e + 1] - t[a + e + 1]; az = t[b + e + 2] - t[a + e + 2]; } // 한 점으로 모인 꼭대기는 이웃 단의 둘레를 빌린다
    const bx = t[d] - t[c], by = t[d + 1] - t[c + 1], bz = t[d + 2] - t[c + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    if (brush) brush(t[q], t[q + 1], t[q + 2], j); k.v(t[q], t[q + 1], t[q + 2], x * l, y * l, z * l, t[q + 3], t[q + 4]);
  }
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu; i++) { const p = base + j * w + i; k.idx.push(p, p + 1, p + w + 1, p, p + w + 1, p + w); }
}
/** 세로축으로 돌린 그릇과 테. profile은 바깥 아래에서 위로, 안쪽은 다시 아래로 적는다. grain은 무늬의 크기로, 0이면 무늬 없는 흙과 물의 겉이다. */
const turned = (k, profile, sides = 16, brush = null, grain = 1) => loft(k, sides, profile.length, (a, j, o) => { const [r, y] = profile[j]; o[0] = Math.cos(a) * r; o[1] = y; o[2] = -Math.sin(a) * r; o[3] = a * Math.max(r, 0.02) * grain; o[4] = (y + r) * grain; }, brush);

/** 통나무, 가지, 밧줄, 쇠막대. pts를 따라 굵기 r(0..1)로 잇는다. ends는 1 앞 끝, 2 뒤 끝의 잘린 면이다. */
function pole(k, pts, r, o = {}) {
  const { sides = 9, rough = 0, ends = 0, shade = 0.42, brush = null } = o, n = pts.length, seed = k.R.range(0, 300), uo = k.R.range(0, 1), vo = k.R.range(0, 1), F = []; let u = null, run = 0;
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); if (i) run += Math.hypot(...sub(pts[i], pts[i - 1])); const e = u ? dot(u, t) : 0; u = u ? norm([u[0] - t[0] * e, u[1] - t[1] * e, u[2] - t[2] * e]) : norm(cross(Math.abs(t[1]) > 0.9 ? X : UP, t));
    F.push({ p: pts[i], t, u, v: cross(t, u), run, r: typeof r === 'function' ? r(i / (n - 1)) : r });
  }
  const ring = (a, j, q) => { const f = F[j], c = Math.cos(a), s = Math.sin(a), h = rough ? f.r * (1 + rough * (0.65 * noise2(c * 0.9 + seed, s * 0.9 + f.run * 1.6) + 0.35 * noise2(c * 2.3 + seed + 50, s * 2.3 + f.run * 5))) : f.r; for (let i = 0; i < 3; i++) q[i] = f.p[i] + (f.u[i] * c + f.v[i] * s) * h; q[3] = uo + a * F[0].r; q[4] = vo + f.run; };
  loft(k, sides, n, ring, brush); if (!ends) return;
  const q = [0, 0, 0, 0, 0]; k.use(MAT.endgrain, [shade, shade * 0.93, shade * 0.85], 0.05);
  for (const [bit, j, g] of [[1, 0, -1], [2, n - 1, 1]]) {
    if (!(ends & bit)) continue; const f = F[j], c = k.v(...f.p, f.t[0] * g, f.t[1] * g, f.t[2] * g, 0.25, 0.25);
    for (let i = 0; i < sides; i++) { ring((i / sides) * TAU, j, q); const d = sub(q, f.p); k.v(q[0], q[1], q[2], f.t[0] * g, f.t[1] * g, f.t[2] * g, 0.25 + dot(d, f.u) * 1.3, 0.25 + dot(d, f.v) * 1.3); } for (let i = 0; i < sides; i++) { const a = c + 1 + i, b = c + 1 + ((i + 1) % sides); if (g > 0) k.idx.push(c, a, b); else k.idx.push(c, b, a); }
  }
}
/** 두 점 사이를 조금 휘게 잇는 점들. */
const bow = (a, b, n, bend, dir) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), s = Math.sin(Math.PI * t) * bend; return [0, 1, 2].map((c) => lerp(a[c], b[c], t) + dir[c] * s); });
/** 틀의 xz면에 누운 고리. */
const ringAt = (y, r, n = 18, squash = 1) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return [Math.cos(a) * r, y, -Math.sin(a) * r * squash]; });

/** 곧게 펴서 쌓은 것을 반지름 r인 원으로 만다. from번째 꼭짓점부터 x는 둘레 길이, z는 바깥쪽이다. */
function curl(k, from, r) {
  for (let i = from; i < k.count; i++) { const o = i * 9, h = o * 2 + 6, a = k.f[o] / r, q = r + k.f[o + 2], s = Math.sin(a), c = Math.cos(a), nx = k.i16[h], nz = k.i16[h + 2]; k.f[o] = s * q; k.f[o + 2] = c * q; k.i16[h] = nx * c + nz * s; k.i16[h + 2] = nz * c - nx * s; }
  for (const c of [0, 2]) { k.min[c] = Infinity; k.max[c] = -Infinity; for (let i = 0; i < k.count; i++) { const v = k.f[i * 9 + c]; if (v < k.min[c]) k.min[c] = v; if (v > k.max[c]) k.max[c] = v; } }
}

// ── 짚 ────────────────────────────────────────────────────────────────
/** 겉면 S(a, t) → [x, y, z]를 짚으로 덮는다. t는 밑에서 꼭대기로 간다. n은 삐져나온 올의 수, wild는 빗겨 내리지 않고 아무렇게나 던져진 정도(0..1)다. */
function straw(k, S, n, o = {}) {
  const { R } = k, { nu = 40, nv = 20, tone = STRAW, len = [0.12, 0.34], seed = R.range(0, 200), low = 0.55, wild = 0, height = 1, loose = k } = o, C = [0, 0, 0];
  k.use(MAT.thatch, tone); loft(k, nu, nv, (a, j, q) => { const t = j / (nv - 1), p = S(a, t); q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; if (wild > 0.5) { q[3] = seed + p[0] * 0.8 + p[1] * 0.6; q[4] = p[2] + p[1]; } else { q[3] = seed + (a / TAU) * 14.286; q[4] = -1.6 * height * (t + 0.34 * t ** 3); } }, (x, y, z, j) => { const t = j / (nv - 1), g = (0.86 + 0.24 * noise2(x * 2.1 + seed, z * 2.1 + y * 1.4)) * (1 - 0.45 * wild); k.paint(tone[0] * g, tone[1] * g, tone[2] * g, 0, low + (1 - low) * smoothstep(0, 0.22, t)); });
  loose.use(MAT.thatch, tone); for (let i = 0; i < n; i++) {
    const a = R.range(0, TAU), t = 1 - Math.sqrt(R.next()) * 0.995, p = S(a, t), d = sub(S(a, Math.max(0, t - 0.03)), S(a, Math.min(1, t + 0.03))), e = sub(S(a + 0.05, t), S(a - 0.05, t)), N = norm(cross(d, e)), D = norm(d), E = norm(e), out = R.next() < 0.05 ? R.range(0.25, 0.7) : R.range(0.01, 0.09), w = R.range(-Math.PI, Math.PI) * wild + R.bell() * 0.5, side = Math.sin(w), fall = Math.cos(w); for (let c = 0; c < 3; c++) C[c] = D[c] * fall + E[c] * side + N[c] * out;
    const g = R.range(0.55, 1.45), y = R.range(0.88, 1.08); loose.paint(tone[0] * g, tone[1] * g * y, tone[2] * g * y * 0.96, 0, 0.7 + 0.3 * Math.min(1, t * 5)); loose.wisp([p[0] - C[0] * 0.05, p[1] - C[1] * 0.05, p[2] - C[2] * 0.05], norm(C), R.range(...len), R.range(0.003, 0.0065), N);
  }
}
/** 땅에 흩어진 짚. */
function litter(k, spot, n, place, tone = STRAW) {
  const { R } = k; k.use(MAT.thatch, tone); for (let i = 0; i < n; i++) { const [x, z] = place(R), a = R.range(0, TAU), g = R.range(0.6, 1.3); k.paint(tone[0] * g, tone[1] * g, tone[2] * g, 0, 0.8); k.wisp([x, spot.ground(x, z) + R.range(0.004, 0.018), z], norm([Math.cos(a), R.range(-0.02, 0.10), Math.sin(a)]), R.range(0.08, 0.26), R.range(0.004, 0.007), UP); }
}

// ── 통과 그릇 ───────────────────────────────────────────────────────────
/** 널을 이어 붙인 둥근 판. side가 1이면 위, -1이면 아래를 본다. */
function disc(k, y, r, n, tone, side = 1) {
  const { R } = k, a = R.range(0, TAU), w = (r * 2) / n; k.within([0, y, 0], [Math.cos(a), 0, Math.sin(a)], [0, side, 0], () => {
    for (let i = 0; i < n; i++) { const x0 = -r + w * i, x1 = -r + w * (i + 1), lo = [], hi = []; for (let j = 0; j <= 4; j++) { const x = lerp(x0, x1, j / 4), h = Math.sqrt(Math.max(0, r * r - x * x)); lo.push([x, -h]); hi.unshift([x, h]); } k.use(MAT.board, vary(R, tone, 0.2)); k.prism([...lo, ...hi], 0, 0.018 + R.range(0, 0.004), 0.003); }
  });
}
/** 쪽널을 둥글게 세운다. at(t)는 높이에 따른 반지름이다. */
function staves(k, h, at, n, tone, wear = 0.1) {
  const { R } = k, turn = R.range(0, TAU), half = Math.PI / n, col = [-1, -0.84, 0.84, 1];
  for (let s = 0; s < n; s++) {
    const a = turn + (s / n) * TAU, c = vary(R, tone, 0.24), jut = R.range(-0.0025, 0.003), top = R.range(-0.004, 0.004), uo = R.range(0, 1.2), vo = R.range(0, 1.2), r1 = at(0.5); k.use(MAT.board, c, wear);
    k.patch(4, 8, (i, j, p) => { const t = j / 7, b = a + col[i] * half, q = at(t) + jut - (i % 3 ? 0 : 0.0065); p[0] = Math.sin(b) * q; p[1] = t * (h + top); p[2] = Math.cos(b) * q; p[3] = uo + col[i] * half * r1; p[4] = vo + t * h; }, (i, j) => { const g = j ? 1 : 0.72; k.paint(c[0] * g, c[1] * g, c[2] * g, wear + (j < 2 ? 0.16 : 0), i % 3 ? 1 : 0.45); });
  }
}
/** 테 하나. 쇠띠이거나 버들가지를 여러 겹 두른 것이다. */
function hoop(k, y, r, slope, withy, size = 1) {
  const { R } = k; if (withy) { for (let i = 0; i < 4; i++) { k.use(MAT.barkOak, vary(R, [0.40, 0.31, 0.23], 0.3)); const q = y + (i - 1.5) * 0.0145 * size; pole(k, ringAt(q, r + slope * (q - y) + 0.005 * size, 20), 0.0078 * size, { sides: 5 }); } return; }
  iron(k, R.range(0.45, 0.75)); const b = 0.019 * size, e = slope * b; turned(k, [[r - e - 0.002, y - b], [r - e + 0.0045, y - b], [r + e + 0.0045, y + b], [r + e - 0.002, y + b]], 24);
}
/** 배가 부른 통. 밑동이 원점이고 y로 선다. */
function barrel(k, o = {}) {
  const { R } = k, { h = 0.84, r = 0.31, tone = BROWN, open = false, withy = R.next() < 0.4 } = o, end = r * 0.79, at = (t) => end + (r - end) * (1 - (2 * t - 1) ** 2), n = Math.round((TAU * r) / 0.108); staves(k, h, at, n, tone, 0.12);
  for (const t of [0.045, 0.135, 0.30, 0.70, 0.865, 0.955]) hoop(k, t * h, at(t), ((at(t + 0.02) - at(t - 0.02)) / (0.04 * h)), withy, Math.min(1, h / 0.82));
  const lip = open ? h - 0.34 : h - 0.045, dim = tone.map((v) => v * 0.75); k.use(MAT.board, dim); turned(k, [[at(1) - 0.002, h - 0.003], [at(1) - 0.006, h], [at(1) - 0.022, h], [at(lip / h) - 0.024, h - 0.02], [at(lip / h) - 0.024, lip]], 24, (_x, y) => k.paint(...dim, 0.05, Math.max(0.2, 1 - (h - y) * 3)));
  if (open) { k.use(MAT.windowDark, [0.4, 0.42, 0.44], 0, 0.55); turned(k, [[at(lip / h) - 0.02, lip + 0.03], [0.001, lip + 0.03]], 20); } else disc(k, h - 0.055, end - 0.018, 5, tone);
  disc(k, 0.050, end - 0.012, 5, tone, -1);
  return h;
}
/** 물동이. 손잡이는 swing만큼 기울어 눕는다. */
function bucket(k, o = {}) {
  const { R } = k, { h = 0.26, r0 = 0.118, r1 = 0.148, swing = 1.25, fill = 0.72 } = o, at = (t) => lerp(r0, r1, t); staves(k, h, at, 11, DARK, 0.16); for (const t of [0.14, 0.82]) hoop(k, t * h, at(t), (r1 - r0) / h, false);
  k.use(MAT.board, DARK, 0.1, 0.6); turned(k, [[r1 - 0.002, h - 0.002], [r1 - 0.006, h + 0.001], [r1 - 0.016, h], [at(fill) - 0.017, h * fill]], 18); k.use(MAT.windowDark, [0.4, 0.42, 0.44], 0, 0.6); turned(k, [[at(fill) - 0.016, h * fill], [0.001, h * fill]], 16);
  iron(k); const c = Math.cos(swing), s = Math.sin(swing), bail = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI, q = Math.sin(a) * (r1 + 0.05); return [Math.cos(a) * (r1 + 0.008), h - 0.03 + q * c, q * s]; }); pole(k, bail, 0.0048, { sides: 5 }); return bail[6];
}

// ── 짐 ────────────────────────────────────────────────────────────────
/** 널로 짠 상자. 밑면 가운데가 원점이다. */
function crate(k, w, h, d, o = {}) {
  const { R } = k, tone = o.tone ?? vary(R, GREY, 0.2), rows = Math.max(2, Math.round(h / 0.15)), bh = h / rows;
  around(k, { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 }, (_face, L) => {
    for (let i = 0; i < rows; i++) { k.use(MAT.board, vary(R, tone, 0.22), 0.14 * (i === 0)); const y = (i + 0.5) * bh, e = R.bell() * 0.004; k.plank([0.002, y + e, -0.012], [L - 0.002, y - e, -0.012], bh - R.range(0.004, 0.013), 0.020, OUT, { seg: 0.5 }); }
    for (const x of [0.038, L - 0.038]) { k.use(MAT.board, vary(R, tone, 0.2), 0.08); k.plank([x, -0.004, 0.009], [x + R.bell() * 0.003, h + 0.002, 0.009], 0.066, 0.021, OUT, { seg: 0.5 }); iron(k, 0.8); for (let i = 0; i < rows; i++) for (const s of [-0.24, 0.24]) k.knob(x + s * 0.05, (i + 0.5 + s) * bh, 0.0195, 0.0048, 0.0025); }
  });
  k.use(MAT.board, DARK, 0, 0.3); k.quad([-w / 2, 0.012, d / 2], [w / 2, 0.012, d / 2], [w / 2, 0.012, -d / 2], [-w / 2, 0.012, -d / 2]);
  if (o.open) return h; const n = Math.max(3, Math.round(d / 0.15)), bw = (d + 0.03) / n; for (let i = 0; i < n; i++) { k.use(MAT.board, vary(R, tone, 0.22), 0.1); const z = -d / 2 - 0.015 + (i + 0.5) * bw, e = R.bell() * 0.006; k.plank([-w / 2 - 0.012 + R.bell() * 0.005, h + 0.012, z + e], [w / 2 + 0.012 + R.bell() * 0.005, h + 0.012, z - e], bw - R.range(0.003, 0.011), 0.021, UP, { seg: 0.5 }); }
  for (const x of [-w * 0.33, w * 0.33]) { k.use(MAT.board, vary(R, tone, 0.2), 0.08); k.plank([x, h + 0.033, -d / 2 - 0.008], [x, h + 0.033, d / 2 + 0.008], 0.066, 0.021, UP, { seg: 0.5 }); iron(k, 0.8); k.within([x, h + 0.043, 0], X, UP, () => { for (let i = 0; i < n; i++) k.knob(R.bell() * 0.012, d / 2 + 0.015 - (i + 0.5) * bw, 0, 0.0048, 0.0025); }); }
  return h + 0.044;
}
const APPLE = [[0.62, 0.085, 0.045], [0.52, 0.055, 0.04], [0.66, 0.26, 0.06], [0.60, 0.46, 0.09], [0.42, 0.40, 0.08]];
/** 가로 w, 세로 d인 자리에 수북이 쌓은 사과. */
function apples(k, w, d, y, heap) {
  const { R } = k, s = 0.073; for (let z = -d / 2 + s / 2, row = 0; z < d / 2 - s * 0.3; z += s * 0.88, row++) for (let x = -w / 2 + s * (row & 1 ? 1 : 0.5); x < w / 2 - s * 0.3; x += s) {
    const px = x + R.bell() * 0.008, pz = z + R.bell() * 0.008, r = R.range(0.031, 0.039), py = y + heap * (1 - (2 * x / w) ** 2) * (1 - (2 * z / d) ** 2) + R.bell() * 0.012 + (heap ? 0.014 * noise2(x * 9 + 329, z * 8) : 0), c = R.pick(APPLE), t = norm([R.bell() * 0.9, 1, R.bell() * 0.9]), u = norm(cross(OUT, t)); k.use(MAT.leaf, c);
    k.within([px, py, pz], u, cross(u, t), () => { loft(k, 11, 8, (a, j, o) => { const b = (j / 7) * Math.PI, q = Math.sin(b) * r * 1.06 + 0.0006, dip = r * 0.34 * Math.exp(-((Math.sin(b) / 0.32) ** 2)); o[0] = Math.cos(a) * q; o[1] = -Math.cos(b) * (r - dip); o[2] = -Math.sin(a) * q; o[3] = a * 0.002; o[4] = b * 0.002; }, (ax, ay, az) => { const g = 0.86 + 0.30 * noise2(ax * 60 + x * 90, az * 60 + ay * 30), e = smoothstep(0.4, 1, ay / r) * 0.35; k.paint(lerp(c[0], 0.5, e) * g, lerp(c[1], 0.42, e) * g, lerp(c[2], 0.12, e) * g); }); k.use(MAT.timber, DARK); pole(k, [[0, r * 0.5, 0], [0.002, r * 0.95, 0.001], [0.006, r * 1.35, 0]], 0.0014, { sides: 4 }); });
  }
}
/** 목을 묶은 자루. 밑면이 원점이다. */
function sack(k, h, r, o = {}) {
  const { R } = k, tone = o.tone ?? vary(R, [0.20, 0.155, 0.10], 0.2), lean = o.lean ?? [R.bell() * 0.08, R.bell() * 0.08], seed = R.range(0, 200), rows = 34, body = [[0, 0.74], [0.035, 0.93], [0.14, 1.06], [0.34, 1.08], [0.55, 0.98], [0.70, 0.76], [0.79, 0.46], [0.845, 0.27], [0.885, 0.27], [0.93, 0.40], [1, 0.52]], neck = Math.round(9 + R.range(0, 3)), at = (t) => [lean[0] * t * t, lean[1] * t * t];
  const slump = R.range(0.16, 0.26), face = R.range(0, TAU); k.use(MAT.cloth, tone); loft(k, 44, rows + 2, (a, j, p) => {
    const t = Math.min(1, j / (rows - 1)), inside = j - rows + 1, c = Math.cos(a), s = Math.sin(a), n1 = noise2(c * 1.1 + seed, s * 1.1 + t * 2.4), pull = smoothstep(0.38, 0.82, t);
    // 목으로 당겨진 주름, 무게에 눌려 접힌 자리, 네 귀의 처진 솔기
    const gather = pull * (0.10 * Math.sin(a * neck + seed + 3 * n1) + 0.06 * Math.sin(a * (neck * 2 - 1) + seed * 2 - 2 * n1)), crease = 0.075 * Math.exp(-(((t - slump - 0.09 * n1) / 0.028) ** 2)) * (0.4 + 0.6 * Math.cos(a - face)) + 0.045 * Math.exp(-(((t - slump * 2.1 - 0.12 * n1) / 0.024) ** 2)) * (0.5 - 0.5 * Math.cos(a - face + 1)), ear = 0.10 * Math.exp(-t * 11) * Math.max(0, Math.cos(2 * (a - face))) ** 3;
    let q = r * along(body, t) * (1 + 0.13 * n1 + 0.055 * noise2(c * 2.6 + seed, s * 2.6 + t * 6) + gather - Math.max(0, crease) + ear); if (inside > 0) q *= inside === 1 ? 0.7 : 0.05;
    const e = at(t); p[0] = c * q * 1.10 + e[0]; p[1] = t * h * (1 - 0.05 * Math.max(0, n1)) - (inside > 0 ? inside * 0.05 : 0) + (t > 0.9 ? 0.03 * noise2(c * 2 + seed, s * 2) : 0) - 0.018 * smoothstep(0.1, 0, t); p[2] = -s * q * 0.90 + e[1]; p[3] = a * r; p[4] = t * h * 1.2;
  }, (x, y, z, j) => { const g = (0.62 + 0.38 * smoothstep(0, 0.34, y / h)) * (1 - 0.22 * Math.max(0, noise2(x * 7 + seed, z * 7 + y * 5))); k.paint(tone[0] * g, tone[1] * g, tone[2] * g, 0, j >= rows ? 0.3 : 1); });
  k.use(MAT.rope, ROPE); for (const y of [0.852, 0.872]) { const e = at(y); pole(k, ringAt(y * h, r * 0.30, 14).map((p) => [p[0] + e[0], p[1], p[2] + e[1]]), 0.0065, { sides: 5 }); }
}

// ── 장작 ───────────────────────────────────────────────────────────────
/** 장작의 단면. form은 0 통나무, 1 반쪽, 2 네 쪽이다. 가운데가 원점이고, pts는 껍질 쪽 둘레 [x, y, 각], heart는 쪼갠 모서리다. */
function split(R, r, form, roll) {
  const n = form ? 5 : 11, span = form === 0 ? TAU : form === 1 ? Math.PI : Math.PI / 2, big = r * [1, 1.42, 1.86][form], mid = form === 0 ? 0 : form === 1 ? 0.42 * big : 0.60 * big, seed = R.range(0, 300), heart = [Math.sin(roll) * mid, -Math.cos(roll) * mid], pts = [];
  for (let i = 0; i <= n; i++) { const a = roll + Math.PI / 2 - span / 2 + (span * i) / n, q = big * (1 + 0.09 * noise2(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4)); pts.push([heart[0] + Math.cos(a) * q, heart[1] + Math.sin(a) * q, a]); } if (!form) pts[n] = [pts[0][0], pts[0][1], pts[0][2] + TAU];
  return { form, n, big, heart, pts };
}
/** 장작 한 토막. 틀의 z를 따라 눕는다. */
function billet(k, len, { form, n, big, heart, pts }) {
  const { R } = k, birch = R.next() < 0.22, old = R.range(0.5, 1.08);
  const hz = len / 2, tw = [R.bell() * 0.008, R.bell() * 0.008], face = (a, b, na, nb, u0, u1) => { const q = k.v(a[0] - tw[0], a[1] - tw[1], -hz, na[0], na[1], 0, u1, 0); k.v(b[0] - tw[0], b[1] - tw[1], -hz, nb[0], nb[1], 0, u0, 0); k.v(b[0] + tw[0], b[1] + tw[1], hz, nb[0], nb[1], 0, u0, len); k.v(a[0] + tw[0], a[1] + tw[1], hz, na[0], na[1], 0, u1, len); k.idx.push(q, q + 1, q + 2, q, q + 2, q + 3); };
  k.use(birch ? MAT.barkBirch : MAT.barkOak, vary(R, birch ? [0.46, 0.44, 0.41] : [0.50, 0.44, 0.38], 0.2), 0.1); const uo = R.range(0, 1); for (let i = 0; i < n; i++) { const a = pts[i], b = pts[i + 1]; face(a, b, [Math.cos(a[2]), Math.sin(a[2])], [Math.cos(b[2]), Math.sin(b[2])], uo + b[2] * big, uo + a[2] * big); }
  const wood = vary(R, [FRESH[0] * old, FRESH[1] * old, FRESH[2] * old], 0.18); if (form) { k.use(MAT.timber, wood); for (const [a, b] of [[pts[n], heart], [heart, pts[0]]]) { const e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...e) || 1, N = [e[1] / l, -e[0] / l]; face(a, b, N, N, 0, l); } }
  // 마구리는 갓 켠 것과 오래 바랜 것이 섞이고, 껍질 쪽이 짙다
  const g = R.next() < 0.45 ? vary(R, [0.27, 0.255, 0.235], 0.35) : vary(R, [0.50 * old, 0.405 * old, 0.29 * old], 0.3), edge = g.map((v, i) => v * [0.62, 0.56, 0.50][i]); const ring = form ? [heart, ...pts] : pts.slice(0, n), zoom = (0.207 / big) * R.range(0.72, 1.1), spin = R.range(0, TAU), zc = Math.cos(spin) * zoom, zs = Math.sin(spin) * zoom, cu = 0.25 + R.bell() * 0.012, cv = 0.25 + R.bell() * 0.012;
  for (const s of [1, -1]) { k.use(MAT.endgrain, g); const o = k.v(heart[0] + (form ? 0.001 : 0) + tw[0] * s, heart[1] + tw[1] * s, hz * s, 0, 0, s, cu, cv); k.use(MAT.endgrain, edge); for (const p of ring) { const dx = p[0] - heart[0], dy = p[1] - heart[1]; k.v(p[0] + tw[0] * s, p[1] + tw[1] * s, hz * s, 0, 0, s, cu + dx * zc - dy * zs, cv + dx * zs + dy * zc); } const m = ring.length; for (let i = form ? 1 : 0; i < (form ? m - 1 : m); i++) { const a = o + 1 + i, b = o + 1 + ((i + 1) % m); if (s > 0) k.idx.push(o, a, b); else k.idx.push(o, b, a); } }
}
const CELL = 0.008;
/** 폭 w 안에 하나씩 내려놓은 장작의 단면과 자리. 단면의 아랫선이 쌓인 윗선에 닿을 때까지 내리므로 뜨거나 파고들지 않는다. limit(x)보다 높이 쌓지 않는다. */
function stack(R, w, limit, r0, r1) {
  const top = new Float64Array(Math.round(w / CELL) + 1), list = [];
  for (let miss = 0; miss < 14 && list.length < 240;) {
    const r = R.range(r0, r1), form = R.next() < 0.30 ? 0 : R.next() < 0.4 ? 1 : 2; let best = null;
    for (let turn = form ? 4 : 1; turn > 0; turn--) { // 쪼갠 토막은 몇 번 돌려 보아 틈이 적은 쪽으로 놓는다
      const shape = split(R, r, form, R.range(0, TAU)), ring = form ? [shape.heart, ...shape.pts] : shape.pts, xs = ring.map((p) => p[0]), first = Math.ceil(Math.min(...xs) / CELL), m = Math.floor(Math.max(...xs) / CELL) - first + 1, lo = new Float64Array(m).fill(Infinity), hi = new Float64Array(m).fill(-Infinity);
      ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], [a, b] = p[0] < q[0] ? [p, q] : [q, p]; for (let c = Math.max(0, Math.ceil(a[0] / CELL) - first); c < m && (c + first) * CELL <= b[0]; c++) { const y = lerp(a[1], b[1], ((c + first) * CELL - a[0]) / Math.max(1e-9, b[0] - a[0])); lo[c] = Math.min(lo[c], y); hi[c] = Math.max(hi[c], y); } });
      for (let at = 0; at + m <= top.length; at++) { let y = -Infinity, gap = 0; for (let c = 0; c < m; c++) y = Math.max(y, top[at + c] - lo[c]); for (let c = 0; c < m; c++) gap += y + lo[c] - top[at + c]; const score = y + (1.5 * gap) / m; if (!best || score < best.score) best = { score, shape, at, y, hi, x: (at - first) * CELL - w / 2 }; }
    }
    if (best.y + Math.max(...best.hi) > limit(best.x)) { miss++; continue; } best.hi.forEach((h, c) => { top[best.at + c] = best.y + h; }); list.push(best);
  }
  return list;
}

// ── 물건 ───────────────────────────────────────────────────────────────
function well(k, spot) {
  const { R } = k, r1 = 0.78, r0 = 0.47, H = 0.72; let from = k.count; rubble(k, 0, TAU * r1, -0.22, H, 0, STONE, { mossy: 0.60, size: 0.86 }); curl(k, from, r1);
  k.use(MAT.plaster, [0.19, 0.17, 0.14], 0, 0.5); turned(k, [[r1 - 0.036, -0.25], [r1 - 0.036, H]], 28); k.use(MAT.masonry, [0.40, 0.385, 0.35], 0.3); turned(k, [[r0, H + 0.02], [r0, 0.45], [r0, 0.2], [r0, 0.05]], 24, (_x, y) => k.paint(0.40, 0.385, 0.35, 0.35, 0.10 + 0.6 * (y / H) ** 1.6)); k.use(MAT.windowDark, [0.25, 0.28, 0.28], 0, 0.22); turned(k, [[r0 + 0.01, 0.10], [0.001, 0.10]], 20);
  // 닳은 덮개돌
  from = k.count; const mid = 0.635, L = TAU * mid; for (let u = 0; u < L - 0.05;) { let w = R.range(0.30, 0.46); if (L - u - w < 0.24) w = L - u; k.use(MAT.slab, stoneTint(R, STONE, 1.05), 0.34 + R.range(-0.2, 0.12)); k.block([u + w / 2, H + 0.052 + R.range(-0.006, 0.006), R.range(-0.008, 0.010)], [w / 2 - 0.005, 0.054, 0.192], FACE.ALL, { round: 0.026, irregular: 0.05 }); u += w; } curl(k, from, mid); const rim = H + 0.106;
  // 발에 닳은 판석
  for (const [q0, q1, d0, d1, lost] of [[1.00, 1.05, 0.13, 0.17, 0.04], [1.33, 1.42, 0.11, 0.17, 0.42]]) for (let turn = R.range(0, 0.4), end = turn + TAU - 0.12; turn < end;) {
    const w = R.range(0.13, 0.25), q = R.range(q0, q1), a = turn + w / q, x = Math.sin(a) * q, z = Math.cos(a) * q; turn = a + (w + R.range(0.004, 0.03)) / q; if (turn > end || R.next() < lost) continue; k.use(MAT.slab, stoneTint(R, STONE, 0.88), 0.16); k.within([x, spot.ground(x, z) - R.range(0.024, 0.044), z], [Math.cos(a), R.bell() * 0.03, -Math.sin(a)], norm([Math.sin(a), R.bell() * 0.04, Math.cos(a)]), () => k.block([0, 0, 0], [w, 0.052, R.range(d0, d1)], FACE.ALL & ~FACE.B, { round: 0.03, irregular: 0.22 }));
  }
  // 기둥과 지붕
  const px = r1 + 0.055, top = 2.24, tone = [0.31, 0.27, 0.205]; for (const s of [-1, 1]) {
    const g = spot.ground(s * px, 0); k.use(MAT.timber, vary(R, tone), 0.18); k.hewn([s * (px + 0.02), g - 0.12, 0], [s * (px - 0.03), top + 0.02, R.bell() * 0.012], 0.155, 0.15, OUT, { caps: 0, wane: 0.026, bend: R.bell() * 0.014 }); k.use(MAT.timber, vary(R, tone), 0.05); k.hewn([s * (px - 0.03), top, -0.70], [s * (px - 0.03), top + R.bell() * 0.01, 0.70], 0.12, 0.13, UP, { wane: 0.022 });
    for (const t of [-1, 1]) { k.use(MAT.timber, vary(R, tone), 0.05); k.hewn([s * (px - 0.03), top - 0.50, t * 0.05], [s * (px - 0.03), top - 0.05, t * 0.50], 0.075, 0.085, X, { caps: 0, lift: 0, seg: 0.2, wane: 0.014 }); }
  }
  for (const z of [-0.60, 0.60]) { k.use(MAT.timber, vary(R, tone)); k.hewn([-1.10, top + 0.10, z], [1.10, top + 0.10, z], 0.11, 0.11, UP, { wane: 0.02 }); }
  const roof = new Gable({ x0: -0.98, x1: 0.98, half: 0.66, wallY: top + 0.21, pitch: 0.80, over: 0.24, verge: 0.16, sag: 0.05, flare: 0.05, rough: 0.7, seed: 41 }), st = { wood: tone, under: [0.29, 0.25, 0.19], roof: [0.48, 0.45, 0.42] }, a = [], b = [];
  for (const side of [1, -1]) { deck(k, roof, side, st); shingles(k, roof, side, st, { mossy: 0.46, expose: 0.15 }); for (let i = 0; i < 5; i++) { const x = lerp(roof.x0 + 0.05, roof.x1 - 0.05, i / 4); roof.at(side, x, 0.02, -0.075, a); roof.at(side, x, roof.S - 0.02, -0.075, b); k.use(MAT.timber, vary(R, tone), 0, 0.85); k.hewn(a, b, 0.06, 0.075, [0, roof.c, roof.s * side], { caps: 1, wane: 0.01 }); } }
  ridgeBoards(k, roof, st); for (const s of [-1, 1]) for (const side of [1, -1]) { roof.at(side, s * 1.13, -0.03, -0.045, a); roof.at(side, s * 1.13, roof.S - 0.01, -0.045, b); k.use(MAT.board, vary(R, GREY), 0.14); k.plank(a, b, 0.026, 0.135, [0, roof.c, roof.s * side], { seg: 0.5, caps: 1 }); }
  // 물레와 밧줄, 물동이
  const ay = 1.32, spin = 0.9; k.use(MAT.timber, vary(R, [0.40, 0.32, 0.23])); pole(k, [[-px - 0.13, ay, 0], [-0.3, ay, 0], [0.3, ay, 0], [px + 0.15, ay, 0]], 0.068, { sides: 14, rough: 0.05, ends: 3 }); iron(k); const c = Math.cos(spin), s = Math.sin(spin), ex = px + 0.14; pole(k, [[ex - 0.05, ay, 0], [ex + 0.05, ay, 0], [ex + 0.07, ay - 0.02 * c, 0.02 * s], [ex + 0.07, ay - 0.30 * c, 0.30 * s], [ex + 0.09, ay - 0.32 * c, 0.32 * s], [ex + 0.13, ay - 0.32 * c, 0.32 * s]], 0.011, { sides: 7 }); k.use(MAT.timber, [0.44, 0.35, 0.25]); pole(k, [[ex + 0.11, ay - 0.32 * c, 0.32 * s], [ex + 0.17, ay - 0.32 * c, 0.32 * s], [ex + 0.25, ay - 0.32 * c, 0.32 * s]], (t) => 0.017 + 0.005 * Math.sin(t * Math.PI), { ends: 3, sides: 8 });
  k.use(MAT.rope, ROPE); const coil = []; for (let i = 0; i <= 118; i++) { const w = (i / 118) * TAU * 9; coil.push([-0.13 + i * 0.0023 + (i % 23 === 0 ? 0.002 : 0), ay + Math.cos(w) * 0.080, Math.sin(w) * 0.080]); } pole(k, coil, 0.0125, { sides: 5 });
  const bx = 0.30, bz = 0.56; let hold; k.within([bx, rim, bz], norm([0.8, 0, 0.6]), norm([-0.6, 0, 0.8]), () => { const p = bucket(k, { swing: -0.55, fill: 0.8 }); hold = k.point(p); }); const e = coil[118], slack = []; for (let i = 0; i <= 14; i++) { const t = i / 14, q = 4 * t * (1 - t); slack.push([lerp(e[0], hold[0], t ** 1.5) + 0.02 * q, lerp(e[1], hold[1], t) - 0.19 * q * (0.5 + 0.5 * t), lerp(e[2] + 0.078, hold[2], t ** 1.7)]); } k.use(MAT.rope, ROPE); pole(k, [[e[0], e[1], e[2]], ...slack], 0.0125, { sides: 6 }); pole(k, ringAt(0, 0.018, 10).map((p) => [hold[0] + p[0], hold[1] + p[2], hold[2]]), 0.010, { sides: 5 });
  spot.post(0, 0, 0.9, 1.0); for (const q of [-1, 1]) spot.post(q * px, 0, 0.12, 2.6);
}

/** 가까이 내려다보는 상판의 널. 결을 건물의 널보다 촘촘하게 좁힌다. */
function tabletop(k, ...args) { const from = k.count; k.hewn(...args); for (let i = from * 9; i < k.count * 9; i += 9) if (k.u32[i + 8] === MAT.board) { k.f[i + 5] *= 1.7; k.f[i + 6] *= 1.35; } }
/** 두툼한 널 하나에 다리 넷을 박은 의자. 원점 앞뒤로 길이 L이 x를 따라 눕는다. */
function stool(k, ground, L, w, h, x = 0, z = 0) {
  const { R } = k, tone = vary(R, [0.34, 0.285, 0.21], 0.12), base = ground(x, z), top = base + h, t = 0.066; k.use(MAT.board, vary(R, tone.map((v) => v * 0.86), 0.12), 0.04); tabletop(k, [x - L / 2, top - t / 2, z + R.bell() * 0.01], [x + L / 2, top - t / 2, z + R.bell() * 0.01], w, t, UP, { wane: 0.017, seg: 0.25, rough: 0.9 });
  for (const s of [-1, 1]) for (const q of [-1, 1]) { const ax = x + s * (L / 2 - 0.23), az = z + q * w * 0.27, bx = ax + s * R.range(0.07, 0.11), bz = az + q * R.range(0.05, 0.09); k.use(MAT.timber, vary(R, tone, 0.2), 0.12); pole(k, [[bx, ground(bx, bz) - 0.03, bz], [(ax + bx) / 2, base + h * 0.45, (az + bz) / 2], [ax, top - 0.02, az]], (v) => 0.024 + 0.010 * v, { sides: 9, rough: 0.10 }); k.use(MAT.endgrain, [0.40, 0.35, 0.28]); k.within([ax, top + 0.0008, az], X, UP, () => k.knob(0, 0, 0, 0.024, 0.0012)); }
  return top;
}
function bench(k, spot) { const L = 1.72, y = stool(k, spot.ground, L, 0.31, SEAT); for (const x of [-0.40, 0.40]) spot.seat(x, y, -0.02, 0); spot.solid(0, 0, L / 2, 0.16, SEAT); }

function mug(k, full) {
  const { R } = k, tone = vary(R, [0.42, 0.31, 0.20], 0.2), h = 0.125; staves(k, h, (t) => 0.047 - 0.006 * t, 9, tone, 0); for (const t of [0.14, 0.80]) { iron(k, 1.5); turned(k, [[0.0455 - 0.006 * t, h * t - 0.006], [0.0485 - 0.006 * t, h * t - 0.006], [0.0485 - 0.006 * t, h * t + 0.006], [0.0455 - 0.006 * t, h * t + 0.006]], 14); }
  k.use(MAT.board, tone, 0, 0.6); turned(k, [[0.041, h - 0.001], [0.034, h], [0.032, h * 0.6], [0.001, h * 0.6]], 14); if (full) { k.use(MAT.leaf, [0.62, 0.55, 0.42]); turned(k, [[0.034, h * 0.88], [0.028, h * 0.95], [0.012, h * 0.96], [0.0005, h * 0.955]], 12, null, 0); }
  k.use(MAT.timber, tone); pole(k, [[0.036, h * 0.88, 0], [0.052, h * 0.91, 0], [0.065, h * 0.89, 0], [0.074, h * 0.79, 0], [0.078, h * 0.62, 0], [0.076, h * 0.46, 0], [0.068, h * 0.32, 0], [0.055, h * 0.25, 0], [0.040, h * 0.22, 0]], 0.0075, { sides: 6 });
}
function bowl(k, r, inside) {
  const tone = vary(k.R, [0.44, 0.31, 0.19], 0.2), h = r * 0.62; k.use(MAT.timber, tone); turned(k, [[r * 0.44, 0], [r * 0.5, h * 0.08], [r * 0.84, h * 0.48], [r, h], [r * 0.985, h * 1.03], [r * 0.93, h], [r * 0.78, h * 0.55], [r * 0.4, h * 0.22], [0.001, h * 0.18]], 20); if (inside) { k.use(MAT.leaf, inside); turned(k, [[r * 0.84, h * 0.68], [r * 0.5, h * 0.72], [0.001, h * 0.73]], 16, null, 0); }
}
function jug(k) {
  k.use(MAT.leaf); const p = [[0.052, 0], [0.058, 0.006], [0.086, 0.06], [0.094, 0.10], [0.086, 0.145], [0.056, 0.185], [0.043, 0.205], [0.045, 0.235], [0.054, 0.25], [0.049, 0.252], [0.038, 0.225], [0.036, 0.19], [0.001, 0.18]]; turned(k, p.flatMap(([r, y], i) => { if (!i || i > 9) return [[r, y]]; const [q, h] = p[i - 1]; return [0.25, 0.5, 0.75, 1].map((t) => [lerp(q, r, t) + (t < 1 ? 0.0008 * (t === 0.5 ? 1 : -1) + 0.004 * Math.sin(t * Math.PI) * (i > 1 && i < 5 ? 1 : 0) : 0), lerp(h, y, t)]); }), 26, (x, y, z, j) => { const g = (y > 0.13 ? 1 : 1.5) * (1 + 0.22 * noise2(x * 22, z * 22 + y * 9) + 0.10 * Math.sin(y * 420)); k.paint(0.33 * g, 0.175 * g, 0.095 * g, 0, j > 37 ? 0.35 : 1); }, 0); k.use(MAT.leaf, [0.33, 0.175, 0.095]); pole(k, [[0.046, 0.235, 0], [0.085, 0.245, 0], [0.118, 0.205, 0], [0.116, 0.15, 0], [0.086, 0.12, 0]], 0.0095, { sides: 7 });
}
function table(k, spot) {
  const { R } = k, L = 2.05, W = 0.80, H = 0.755, tone = vary(R, [0.34, 0.28, 0.205], 0.1), n = 4, bw = W / n; for (let i = 0; i < n; i++) { k.use(MAT.board, vary(R, tone.map((v) => v * 0.86), 0.24), 0.03); const e = R.bell() * 0.02, z = -W / 2 + (i + 0.5) * bw; tabletop(k, [-L / 2 + e, H - 0.026 + R.bell() * 0.003, z], [L / 2 + e + R.bell() * 0.01, H - 0.026 + R.bell() * 0.003, z], bw - R.range(0.003, 0.009), 0.050, UP, { wane: 0.007, rough: 0.5, seg: 0.4 }); }
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - 0.36); k.use(MAT.timber, vary(R, tone), 0); k.hewn([x, H - 0.095, -W / 2 + 0.06], [x, H - 0.095, W / 2 - 0.06], 0.10, 0.085, UP, { wane: 0.014 });
    for (const q of [-1, 1]) { const z = q * 0.27, g = spot.ground(x, z); k.use(MAT.timber, vary(R, tone), 0.12); k.hewn([x + s * 0.03, g - 0.03, z * 1.12], [x, H - 0.13, q * 0.16], 0.085, 0.075, X, { caps: 0, wane: 0.014 }); } k.use(MAT.timber, vary(R, tone), 0.05); k.hewn([x + s * 0.02, 0.23, -0.29], [x + s * 0.02, 0.23, 0.29], 0.06, 0.07, UP, { wane: 0.012 });
  }
  k.use(MAT.timber, vary(R, tone)); k.hewn([-L / 2 + 0.22, 0.27, 0], [L / 2 - 0.22, 0.27, 0], 0.055, 0.085, UP, { wane: 0.012 });
  for (const q of [-1, 1]) { const y = stool(k, spot.ground, 1.86, 0.27, SEAT, 0, q * 0.70); for (const x of [-0.44, 0.44]) spot.seat(x, y, q * 0.71, q > 0 ? Math.PI : 0); }
  const put = (x, z, turn, fn) => k.within([x, H, z], [Math.cos(turn), 0, -Math.sin(turn)], [Math.sin(turn), 0, Math.cos(turn)], fn); put(-0.52, 0.20, 0.6, () => mug(k, true)); put(0.36, 0.24, 2.4, () => mug(k, false)); put(0.58, -0.20, 4.0, () => mug(k, true)); put(-0.30, -0.23, 1, () => bowl(k, 0.088, [0.30, 0.18, 0.08])); put(0.66, 0.16, 1, () => bowl(k, 0.080, null)); put(0.02, 0.05, 2.2, () => jug(k));
  put(-0.10, 0.27, 0.3, () => { k.use(MAT.board, vary(R, FRESH, 0.2)); k.plank([-0.16, 0.011, 0], [0.16, 0.011, 0], 0.17, 0.020, UP, {}); k.use(MAT.leaf, [0.46, 0.26, 0.11]); loft(k, 26, 22, (a, j, o) => { const t = j / 21, b = t * Math.PI, q = Math.sin(b) ** 0.7 * 0.058 + 0.0005, c = Math.cos(a), s = Math.sin(a), cut = Math.max(0, s) * 0.010 * Math.sin(t * 22) ** 6; o[0] = -0.115 + 0.20 * t; o[1] = Math.max(0.021, 0.047 + s * (q * 0.72 - cut) * (s < 0 ? 0.72 : 1)); o[2] = -c * q; o[3] = 0.001 * a; o[4] = 0.001 * t; }, (x, y, z) => { const g = (0.62 + 5 * (y - 0.02)) * (1 + 0.35 * noise2(x * 60, z * 60 + y * 40)); k.paint(0.46 * g, 0.27 * g, 0.12 * g); }); iron(k, 2.4); k.within([0.09, 0.0215, 0.055], X, UP, () => k.prism([[-0.07, -0.012], [0.05, -0.012], [0.075, 0.004], [-0.07, 0.010]], 0, 0.002)); });
  spot.solid(0, 0, L / 2, W / 2, H); for (const q of [-1, 1]) spot.solid(0, q * 0.70, 0.93, 0.13, SEAT);
}

function barrels(k, spot) {
  const { R } = k, tones = [BROWN, [0.19, 0.145, 0.10], [0.155, 0.132, 0.105]], stand = (x, z, o) => { const g = spot.ground(x, z) - 0.012, e = [R.bell() * 0.02, R.bell() * 0.02], y = norm([e[0], 1, e[1]]), a = norm(cross(y, OUT)); let h; k.within([x, g, z], a, cross(a, y), () => { h = barrel(k, { tone: R.pick(tones), ...o }); }); spot.post(x, z, o.r, h); return g + h; };
  const h0 = stand(0, 0, { r: 0.32, h: 0.88 }); stand(0.69, 0.10, { r: 0.30, h: 0.82, open: R.next() < 0.6 }); if (R.next() < 0.7) { const a = R.range(0, TAU); k.within([0.02, h0 - 0.045, 0.01], [Math.cos(a), 0, -Math.sin(a)], [Math.sin(a), 0, Math.cos(a)], () => barrel(k, { h: 0.40, r: 0.155, tone: R.pick(tones) })); }
  // 옆으로 누인 통과 괴어 놓은 나무
  const lay = R.range(-0.25, 0.25) + 0.2, r = 0.30, x = 0.30, z = 0.78, d = [Math.cos(lay), 0, -Math.sin(lay)], g = spot.ground(x, z), roll = R.range(0, TAU), zz = [Math.sin(lay) * Math.cos(roll), Math.sin(roll), Math.cos(lay) * Math.cos(roll)]; k.within([x - d[0] * 0.41, g + r - 0.012, z - d[2] * 0.41], cross(d, zz), zz, () => barrel(k, { h: 0.82, r, tone: R.pick(tones), withy: true }));
  for (const s of [-1, 1]) { const wx = x + d[0] * 0.12 + d[2] * s * -0.21, wz = z + d[2] * 0.12 + d[0] * s * 0.21; k.use(MAT.timber, vary(R, GREY)); k.within([wx, spot.ground(wx, wz) + 0.03, wz], d, [-d[2], 0, d[0]], () => k.block([0, 0, 0], [0.10, 0.045, 0.05], FACE.ALL, { round: 0.008, irregular: 0.2 })); }
  spot.solid(x, z, 0.42, 0.30, 0.6, lay); const q = [-0.52, 0.46]; k.within([q[0], spot.ground(...q), q[1]], X, OUT, () => bucket(k, { fill: 0.5 }));
}

function crates(k, spot) {
  const { R } = k, set = (x, z, turn, y, w, h, d, o) => { let top; k.within([x, y ?? spot.ground(x, z) - 0.006, z], [Math.cos(turn), 0, -Math.sin(turn)], [Math.sin(turn), 0, Math.cos(turn)], () => { top = crate(k, w, h, d, o); if (o?.open) apples(k, w - 0.05, d - 0.05, h - 0.085, 0.090); }); return top; };
  const a = set(0, 0, 0.08, null, 0.80, 0.50, 0.56); spot.solid(0, 0, 0.42, 0.30, 0.95, 0.08); set(-0.05, -0.01, -0.22, a + spot.ground(0, 0) - 0.006, 0.60, 0.36, 0.44); set(0.80, 0.14, -0.30, null, 0.62, 0.34, 0.46, { open: true }); spot.solid(0.80, 0.14, 0.33, 0.25, 0.42, -0.30);
  for (const [x, z, h, r, lean] of [[-0.72, 0.18, 0.66, 0.225, [0.07, -0.05]], [-0.38, 0.57, 0.58, 0.215, [0.02, -0.06]]]) k.within([x, spot.ground(x, z) - 0.01, z], X, OUT, () => sack(k, h, r, { lean })); spot.post(-0.60, 0.34, 0.32, 0.6);
  for (let i = 0; i < 3; i++) { const x = 0.55 + R.bell() * 0.35, z = 0.55 + R.bell() * 0.12; k.within([x, spot.ground(x, z) + 0.026, z], X, OUT, () => apples(k, 0.074, 0.074, 0, 0)); }
}

function wheel(k, x, y, g, r) {
  const { R } = k, tone = [0.31, 0.26, 0.195], phase = R.range(0, 1), mud = (_x, h) => { const m = smoothstep(-0.10, -r, h) * 0.75; k.paint(lerp(tone[0], 0.23, m), lerp(tone[1], 0.17, m), lerp(tone[2], 0.12, m), 0.08); };
  k.within([x, y, 0], [0, 0, -g], [g, 0, 0], () => {
    for (let s = 0; s < 6; s++) { k.use(MAT.timber, tone); const w = 0.033, h = 0.042, m = r - 0.012 - h + R.range(-0.0015, 0.0015), sq = (v) => Math.sign(v) * Math.abs(v) ** 0.34; loft(k, 12, 9, (a, j, o) => { const t = ((s + j / 8) / 6) * TAU + phase, q = m + sq(Math.cos(a)) * h; o[0] = Math.cos(t) * q; o[1] = Math.sin(t) * q; o[2] = -sq(Math.sin(a)) * w; o[3] = a * 0.035; o[4] = t * r + s * 0.37; }, mud); }
    iron(k, 0.9); loft(k, 8, 37, (a, j, o) => { const t = (j / 36) * TAU, q = r - 0.006 + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.4 * 0.006; o[0] = Math.cos(t) * q; o[1] = Math.sin(t) * q; o[2] = -Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.4 * 0.030; o[3] = a * 0.02; o[4] = t * r; }, (_x, h) => { const m = smoothstep(0, -r, h); k.paint(lerp(0.27, 0.30, m), lerp(0.225, 0.21, m), lerp(0.195, 0.15, m)); });
    for (let i = 0; i < 12; i++) { const t = ((i + 0.5) / 12) * TAU + phase, c = Math.cos(t), s = Math.sin(t); k.use(MAT.timber, vary(R, tone, 0.14), 0.05); k.hewn([c * 0.07, s * 0.07, 0.035], [c * (r - 0.088), s * (r - 0.088), 0], 0.036, 0.050, OUT, { caps: 0, taper: 0.8, wane: 0.010, seg: 0.5, rough: 0.5 }); }
    const axes = [X, OUT, [0, -1, 0]]; k.use(MAT.timber, vary(R, tone)); k.lathe([0, 0, 0.02], [[0.066, -0.13], [0.080, -0.12], [0.106, -0.03], [0.106, 0.04], [0.078, 0.13], [0.072, 0.145], [0.030, 0.147]], 18, axes); iron(k); for (const [q, h] of [[0.089, -0.085], [0.089, 0.095]]) k.lathe([0, 0, 0.02], [[q - 0.006, h - 0.016], [q + 0.003, h - 0.016], [q + 0.001, h + 0.016], [q - 0.008, h + 0.016]], 18, axes); k.lathe([0, 0, 0.02], [[0.029, 0.14], [0.029, 0.20], [0.024, 0.205], [0.001, 0.205]], 10, axes); k.rod([[0, -0.055, 0.195], [0, 0.065, 0.195]], 0.0065, 6);
  });
}
/** 소 두 마리가 메는 멍에. 가운데가 원점이고 x를 따라 눕는다. */
function yoke(k, hung) {
  const { R } = k; k.use(MAT.timber, vary(R, [0.42, 0.34, 0.24])); const pts = Array.from({ length: 21 }, (_, i) => { const x = lerp(-0.70, 0.70, i / 20), n = Math.exp(-(((Math.abs(x) - 0.42) / 0.15) ** 2)); return [x, 0.055 * n - 0.01, 0]; }); pole(k, pts, (t) => 0.046 + 0.018 * Math.exp(-(((t - 0.5) / 0.12) ** 2)) - 0.016 * smoothstep(0.42, 0.5, Math.abs(t - 0.5)), { sides: 11, rough: 0.05, ends: 3 });
  if (hung) for (const s of [-1, 1]) { k.use(MAT.barkOak, [0.50, 0.38, 0.28]); pole(k, Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI; return [s * 0.42 + Math.cos(a) * 0.135, i < 1 || i > 13 ? 0.10 : 0.10 - Math.sin(a) * 0.42, 0]; }), 0.0125, { sides: 7 }); } iron(k); pole(k, ringAt(0, 0.040, 14).map((p) => [0, -0.075 + p[0], p[2]]), 0.0085, { sides: 6 });
}
/** 수레. 하나 걸러 하나는 멍에를 땅에 내려놓고 짚을 실었다. */
function cart(k, spot, nth) {
  const { R } = k, r = 0.61, half = 0.66, gl = spot.ground(-half, 0), gr = spot.ground(half, 0), axle = (gl + gr) / 2 + r - 0.015, down = nth % 2 === 1, reach = 2.72, tip = spot.ground(0, reach) + (down ? 0.09 : 0.60), sn = (axle + 0.05 - tip) / reach, fwd = norm([0, -sn, 1]), side = norm([half * 2, gr - gl, 0]), tone = vary(R, [0.275, 0.24, 0.19], 0.14); wheel(k, half + 0.02, gr + r - 0.015, 1, r); wheel(k, -half - 0.02, gl + r - 0.015, -1, r);
  k.within([0, axle, 0], side, norm(sub(fwd, side.map((v) => v * dot(fwd, side)))), () => {
    k.use(MAT.timber, vary(R, tone), 0.05); k.hewn([-half + 0.08, 0, 0], [half - 0.08, 0, 0], 0.11, 0.12, UP, { wane: 0.014 }); k.use(MAT.timber, vary(R, tone), 0.05); k.hewn([0, 0.115, -0.95], [0, 0.05, reach + 0.12], 0.095, 0.105, UP, { wane: 0.018, lift: 0.07, taper: 0.72 });
    for (const s of [-1, 1]) { k.use(MAT.timber, vary(R, tone), 0.06); k.hewn([s * 0.45, 0.11, -1.08], [s * 0.45, 0.11, 1.02], 0.075, 0.10, UP, { wane: 0.014 }); k.use(MAT.timber, vary(R, tone)); k.hewn([s * 0.44, 0.10, 0.86], [s * 0.02, 0.112, 1.80], 0.055, 0.070, UP, { wane: 0.012, caps: 0 }); } for (const z of [-0.98, -0.32, 0.34, 0.95]) { k.use(MAT.timber, vary(R, tone), 0.04, 0.8); k.hewn([-0.53, 0.187, z], [0.53, 0.187, z], 0.065, 0.055, UP, { wane: 0.01 }); }
    for (let i = 0; i < 6; i++) { const x = -0.44 + i * 0.176, e = R.range(-0.04, 0.04); k.use(MAT.board, vary(R, tone, 0.2), 0.05); k.plank([x, 0.226, -1.10 + e], [x + R.bell() * 0.006, 0.226, 1.04 + e], 0.168, 0.024, UP, { seg: 0.7 }); }
    // 옆널과 말뚝. 바깥으로 조금 벌어진다
    for (const s of [-1, 1]) for (const [h, w] of [[0.33, 0.155], [0.515, 0.135]]) { k.use(MAT.board, vary(R, tone, 0.2), 0.08); const x = s * (0.50 + (h - 0.2) * 0.16), e = R.range(-0.03, 0.03); k.plank([x, h + R.bell() * 0.008, -1.06 + e], [x, h + R.bell() * 0.008, 1.02 + e], 0.024, w, norm([-0.16 * s, 1, 0]), { seg: 0.6, lift: 0 }); }
    for (const s of [-1, 1]) for (const z of [-0.90, -0.27, 0.36, 0.90]) { k.use(MAT.timber, vary(R, tone, 0.2), 0.04); k.hewn([s * 0.515, 0.13, z], [s * 0.592, 0.66 + R.range(-0.03, 0.05), z + R.bell() * 0.015], 0.040, 0.044, OUT, { wane: 0.009, rough: 0.8 }); }
    for (const h of [0.32, 0.49]) { k.use(MAT.board, vary(R, tone, 0.2), 0.06); k.plank([-0.51, h, 1.00], [0.51, h, 1.00], 0.15, 0.024, OUT, { seg: 0.5 }); }
    if (down) { // 짚을 실었다
      const seed = R.range(0, 100); straw(k, (a, t) => { const c = Math.cos(a), s = Math.sin(a), sq = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.7, q = (1 - t ** 2.6) ** 0.62 * (0.94 + 0.12 * Math.sin(t * 3.1)), n = 1 + 0.10 * noise2(c * 1.3 + seed, s * 1.3 + t * 2) + 0.05 * noise2(c * 4 + seed, s * 4 + t * 6), x = c * 0.50 * sq * q * n, z = -s * 0.86 * Math.min(sq, 1.2) * q * n; return [x, 0.24 + 0.66 * t + 0.13 * t * noise2(x * 3.2 + seed, z * 2.6), z]; }, 5200, { nu: 56, nv: 26, len: [0.12, 0.34], low: 0.7, wild: 0.8 });
    } else { k.within([0.16, 0.24, 0.42], X, OUT, () => barrel(k, { h: 0.58, r: 0.215 })); k.within([-0.22, 0.24, 0.62], X, OUT, () => sack(k, 0.60, 0.21, { lean: [-0.03, 0.05] })); k.within([-0.24, 0.24, 0.16], X, OUT, () => sack(k, 0.56, 0.205, { lean: [0.05, -0.02] })); k.within([0.02, 0.24, -0.52], norm([1, 0, 0.12]), norm([-0.12, 0, 1]), () => crate(k, 0.70, 0.34, 0.48)); }
    k.within([0, 0.115, reach + 0.02], X, OUT, () => yoke(k, !down)); k.use(MAT.rope, ROPE); for (let i = 0; i < 4; i++) pole(k, ringAt(0, 0.075, 14, 1.3).map((p) => [p[0] * 0.75 + (i - 1.5) * 0.004, 0.090 + p[2], reach - 0.02 + (i - 1.5) * 0.021]), 0.0095, { sides: 5 });
  });
  if (!down) { const z = 1.95, g = spot.ground(0.02, z), y = axle + 0.05 - sn * z; for (const s of [-1, 1]) { k.use(MAT.barkOak, [0.46, 0.38, 0.30]); pole(k, bow([s * 0.24, spot.ground(s * 0.24, z) - 0.09, z + s * 0.03], [-s * 0.06, y + 0.17, z - s * 0.03], 5, 0.012, OUT), (t) => 0.029 - 0.006 * t, { rough: 0.12, ends: 2 }); } k.use(MAT.rope, ROPE); for (let i = 0; i < 3; i++) pole(k, ringAt(y + 0.035 + i * 0.019, 0.052, 12).map(([a, b, c]) => [a, b, z + c]), 0.009, { sides: 5 }); spot.post(0, z, 0.2, y - g); }
  else litter(k, spot, 160, (q) => [q.bell() * 1.3, -0.6 + q.bell() * 1.2]);
  for (const s of [-1, 1]) { const x = s * (half + 0.02), z = 0.30 * (s > 0 ? 1 : -1), g = spot.ground(x, z) + 0.035; k.use(MAT.slab, stoneTint(R, STONE, 0.62), 0.3); k.block([x, g, z], [0.085, 0.07, 0.09], FACE.ALL, { round: 0.035, irregular: 0.3 }); } spot.solid(0, 0, 0.78, 1.10, 1.25); spot.solid(0, 1.95, 0.10, 0.90, 0.8); spot.solid(0, reach, 0.70, 0.08, 0.75);
}

function woodpile(k, spot) {
  const { R } = k, W = 2.3, H = R.range(1.02, 1.2), len = 0.46, seed = R.range(0, 100), limit = (x) => 0.13 + H * (0.93 - 0.10 * (x / W) ** 2 + 0.08 * noise2(x * 1.7 + seed, 2)); const low = Math.min(...[-1, 0, 1].map((s) => spot.ground((s * W) / 2, 0)));
  for (const z of [-0.14, 0.14]) { k.use(MAT.barkOak, [0.42, 0.36, 0.30], 0.35); pole(k, bow([-W / 2 - 0.12, low + 0.045, z], [W / 2 + 0.12, low + 0.045, z], 6, R.bell() * 0.02, OUT), 0.055, { rough: 0.10, ends: 3 }); }
  for (const s of [-1, 1]) for (const z of [-0.13, 0.13]) { const x = s * (W / 2 + 0.055), g = spot.ground(x, z); k.use(MAT.timber, vary(R, GREY), 0.2); pole(k, bow([x, g - 0.15, z], [x + s * R.range(0.04, 0.12), low + H + R.range(0.08, 0.26), z * 1.1], 5, R.bell() * 0.03, X), (t) => 0.042 - 0.009 * t, { rough: 0.12, ends: 2 }); }
  for (const c of stack(R, W, limit, 0.050, 0.092)) { const a = R.bell() * 0.018; k.within([c.x, low + 0.095 + c.y, R.bell() * 0.030], norm([1, 0, a]), norm([-a, R.bell() * 0.012, 1]), () => billet(k, len * R.range(0.9, 1.08), c.shape)); }
  // 모탕과 도끼, 막 쪼갠 토막
  const x = R.range(-0.5, 0.5), z = 1.30, g = spot.ground(x, z), h = 0.40; k.use(MAT.barkOak, [0.46, 0.40, 0.34], 0.26); pole(k, [[x, g - 0.05, z], [x, g + 0.02, z], [x, g + 0.12, z], [x + 0.005, g + h, z]], (t) => 0.235 - 0.045 * Math.min(1, t * 2), { sides: 20, rough: 0.07, ends: 2, shade: 0.50 });
  k.within([x + 0.03, g + h - 0.018, z + 0.02], norm([0.9, 0.0, -0.44]), norm([0.44, 0, 0.9]), () => { k.use(MAT.timber, [0.50, 0.38, 0.25]); k.hewn([0.012, 0.115, 0.0], [0.52, 0.40, 0.03], 0.026, 0.038, UP, { wane: 0.011, seg: 0.10, lift: 0.018, rough: 0.6 }); iron(k, 1.6); for (const s of [1, -1]) k.within([0, 0, 0], [s, 0, 0], [0, 0, s], () => { const p = [[-0.050, -0.005], [0.075, -0.012], [0.052, 0.055], [0.030, 0.085], [0.034, 0.150], [-0.030, 0.150], [-0.026, 0.085], [-0.045, 0.05]].map(([u, v]) => [u * s, v]); k.prism(s > 0 ? p : p.reverse(), 0, 0.017, 0.005); }); });
  for (let i = 0; i < 7; i++) { const a = R.range(0, TAU), q = R.range(0.34, 0.72), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q * 0.8, t = R.range(0, TAU), form = R.int(1, 2), shape = split(R, R.range(0.05, 0.075), form, Math.PI * (form === 1 ? 1 : 0.75) + R.bell() * 0.06), rest = -Math.min(shape.heart[1], ...shape.pts.map((p) => p[1])); k.within([px, spot.ground(px, pz) + rest - 0.006, pz], [Math.cos(t), 0, -Math.sin(t)], [Math.sin(t), 0, Math.cos(t)], () => billet(k, len * R.range(0.85, 1), shape)); }
  for (let i = 0; i < 46; i++) { const a = R.range(0, TAU), q = 0.2 + Math.abs(R.bell()) * 0.7, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; k.use(MAT.timber, vary(R, FRESH, 0.25)); k.within([px, spot.ground(px, pz) + 0.007, pz], norm([Math.cos(a * 5), R.bell() * 0.3, Math.sin(a * 5)]), norm(cross([Math.cos(a * 5), 0, Math.sin(a * 5)], UP)), () => k.block([0, 0, 0], [R.range(0.012, 0.04), 0.004, R.range(0.006, 0.014)], FACE.ALL, { round: 0.002, irregular: 0.4 })); }
  spot.solid(0, 0, W / 2 + 0.1, len / 2 + 0.03, H + 0.1); spot.post(x, z, 0.27, h);
}

function haystack(k, spot) {
  const { R } = k, r = R.range(1.4, 1.65), h = r * R.range(1.50, 1.64), seed = R.range(0, 200), body = [[0, 1.02], [0.06, 1.0], [0.22, 0.985], [0.38, 0.93], [0.54, 0.81], [0.68, 0.645], [0.80, 0.46], [0.90, 0.275], [0.97, 0.125], [1, 0.04]], tilt = [R.bell() * 0.12, R.bell() * 0.12];
  const S = (a, t) => { const c = Math.cos(a), s = Math.sin(a), q = r * along(body, t) * (1 + 0.085 * noise2(c * 1.4 + seed, s * 1.4 + t * 2.2) + 0.034 * noise2(c * 4 + seed, s * 4 + t * 7) + 0.010 * Math.sin(t * 34 + 3 * noise2(c * 1.6 + seed, s * 1.6))), x = c * q + tilt[0] * t * t, z = -s * q + tilt[1] * t * t; return [x, spot.ground(x * 0.9, z * 0.9) * (1 - t) - 0.03 + t * h * (1 + 0.03 * noise2(c * 2 + seed, s * 2 + 30)), z]; };
  straw(k, S, 15000, { nu: 116, nv: 62, len: [0.12, 0.44], seed, height: h, wild: 0.18, loose: spot.loose }); litter(k, spot, 620, (q) => { const a = q.range(0, TAU), d = r * (0.94 + Math.abs(q.bell()) * 0.55); return [Math.cos(a) * d, Math.sin(a) * d]; });
  k.use(MAT.barkOak, [0.46, 0.40, 0.33]); pole(k, [[tilt[0] * 0.9, h * 0.8, tilt[1] * 0.9], [tilt[0], h, tilt[1]], [tilt[0] * 1.15, h + 0.34, tilt[1] * 1.15 + 0.02]], (t) => 0.040 - 0.008 * t, { rough: 0.12, ends: 2 }); k.use(MAT.thatch, STRAW); for (let i = 0; i < 90; i++) { const a = R.range(0, TAU), g = R.range(0.7, 1.2); k.paint(STRAW[0] * g, STRAW[1] * g, STRAW[2] * g); k.wisp([tilt[0] + Math.cos(a) * 0.035, h - 0.02 + R.range(-0.04, 0.10), tilt[1] + Math.sin(a) * 0.035], norm([Math.cos(a) * 0.5, -1, Math.sin(a) * 0.5]), R.range(0.18, 0.36), 0.007, norm([Math.cos(a), 0.5, Math.sin(a)])); }
  // 비바람에 날리지 않게 통나무 토막을 매단 줄 두 가닥
  for (const a0 of [0.35, 1.95]) { k.use(MAT.rope, ROPE); const pts = []; for (let i = 0; i <= 40; i++) { const u = (i / 40) * 2 - 1, t = 1 - Math.abs(u) * 0.70, p = S(u < 0 ? a0 : a0 + Math.PI, Math.min(0.985, t)), l = Math.hypot(p[0], p[2]) || 1; pts.push([p[0] + (p[0] / l) * 0.020, p[1] + 0.016, p[2] + (p[2] / l) * 0.020]); } pole(k, pts, 0.0115, { sides: 5 }); for (const p of [pts[0], pts[40]]) { const l = Math.hypot(p[0], p[2]), n = [p[0] / l, 0, p[2] / l], q = [p[0] + n[0] * 0.045, p[1] - 0.05, p[2] + n[2] * 0.045], half = R.range(0.15, 0.21), tip = R.bell() * 0.05; k.use(MAT.barkOak, vary(R, [0.44, 0.37, 0.30], 0.2), 0.2); pole(k, [-1, -0.4, 0.4, 1].map((s) => [q[0] - n[2] * half * s, q[1] + tip * s, q[2] + n[0] * half * s]), 0.046, { sides: 11, rough: 0.12, ends: 3 }); k.use(MAT.rope, ROPE); for (const e of [-0.018, 0, 0.018]) k.within([q[0] - n[2] * e, q[1], q[2] + n[0] * e], n, UP, () => pole(k, Array.from({ length: 13 }, (_, i) => { const w = (i / 12) * TAU; return [Math.cos(w) * 0.055, 0, Math.sin(w) * 0.055]; }), 0.0095, { sides: 5 })); } }
  // 기대 놓은 나무 갈퀴
  const a = 0.2, q = [Math.sin(a), Math.cos(a)], foot = r * 1.32, g = spot.ground(q[0] * foot, q[1] * foot), f = [q[0] * foot, g, q[1] * foot], e = [q[0] * r * 0.70, 1.62, q[1] * r * 0.70], d = norm(sub(e, f)), s = norm(cross(UP, [q[0], 0, q[1]])); k.use(MAT.timber, [0.48, 0.39, 0.28]); pole(k, bow(f, e, 7, 0.02, s), 0.0165, { sides: 8, rough: 0.05, ends: 1 }); for (const c of [-1, 0, 1]) { const tine = Array.from({ length: 7 }, (_, i) => { const t = i / 6, w = c * 0.085 * smoothstep(0, 0.45, t), lift = 0.05 * Math.sin(t * 2.2); return [0, 1, 2].map((m) => e[m] + d[m] * t * 0.36 + s[m] * w - (m === 1 ? 0 : q[m / 2] * lift)); }); pole(k, tine, (t) => 0.0105 - 0.005 * t, { sides: 6 }); }
  spot.post(0, 0, r * 1.02, h);
}

/** 새겨 태운 글자의 획. 칸은 너비 0.6, 높이 1이다. */
const RUNES = [[[0.1, 0, 0.1, 1], [0.1, 1, 0.55, 0.72], [0.1, 0.62, 0.55, 0.34]], [[0.1, 0, 0.1, 1], [0.1, 0.9, 0.5, 0.6], [0.5, 0.6, 0.1, 0.3]], [[0.3, 0, 0.3, 1], [0.05, 0.64, 0.55, 0.38]], [[0.05, 0, 0.3, 1], [0.3, 1, 0.55, 0]], [[0.1, 0, 0.1, 1], [0.5, 0, 0.5, 1], [0.1, 0.65, 0.5, 0.35]], [[0.05, 1, 0.55, 0], [0.55, 1, 0.05, 0]], [[0.3, 0, 0.3, 1], [0.3, 1, 0.05, 0.7], [0.3, 1, 0.55, 0.7]], [[0.5, 1, 0.12, 0.5], [0.12, 0.5, 0.5, 0]], [[0.1, 0, 0.1, 1], [0.1, 1, 0.5, 0.74], [0.5, 0.74, 0.5, 0]]];
function signpost(k, spot) {
  const { R } = k, H = 2.62, tone = [0.31, 0.275, 0.22], lean = [0.035, -0.02]; k.use(MAT.timber, tone, 0.2); k.hewn([0, -0.2, 0], [lean[0], H, lean[1]], 0.15, 0.145, OUT, { wane: 0.034, bend: 0.018, caps: 0, seg: 0.3 }); k.within([lean[0], H - 0.005, lean[1]], X, UP, () => { k.use(MAT.endgrain, [0.38, 0.35, 0.31], 0.3); k.prism([[-0.075, -0.05], [-0.05, -0.072], [0.05, -0.072], [0.075, -0.05], [0.075, 0.05], [0.05, 0.072], [-0.05, 0.072], [-0.075, 0.05]], -0.02, 0.028, 0.020); });
  // 갈래마다 길이 실제로 가는 쪽을 가리킨다
  const east = ROADS.find((r) => r.id === 'east').points, south = ROADS[0].points[1], ways = [[[SQUARE.center[0], SQUARE.center[1]], 2.32, 7], [east[east.length - 2], 2.04, 5], [south, 1.76, 6]];
  for (const [to, y, n] of ways) {
    const d = spot.toward(...to), a = Math.atan2(d[1], d[0]) + R.bell() * 0.04, c = Math.cos(a), s = Math.sin(a), L = R.range(0.84, 0.96), h = R.range(0.088, 0.104), slope = R.bell() * 0.035, face = (m) => k.within([lean[0] * (y / H), y, lean[1] * (y / H)], [c * m, slope * m, s * m], [-s * m, 0, c * m], () => {
      k.within([0, 0, m * 0.087], X, OUT, () => {
        const p = [[-0.24, -h], [L - 0.15, -h * 1.02], [L, 0.004], [L - 0.15, h * 1.02], [-0.24, h * 0.96], [-0.225, h * 0.3], [-0.245, -h * 0.4]].map(([u, v]) => [u * m, v]); k.use(MAT.board, tint, 0.12); k.prism(m > 0 ? p : p.reverse(), 0, 0.015, 0.004);
        k.use(MAT.board, [0.055, 0.042, 0.03], 0, 0.7); const size = h * 1.05; for (let i = 0; i < n; i++) for (const q of text[i]) { const x0 = m > 0 ? -0.08 + i * size * 0.78 : -(L - 0.24) + i * size * 0.78, u0 = x0 + q[0] * size, v0 = (q[1] - 0.5) * size, u1 = x0 + q[2] * size, v1 = (q[3] - 0.5) * size, e = norm([u1 - u0, v1 - v0, 0]), w = 0.0058; k.quad([u0 + e[1] * w, v0 - e[0] * w, 0.0156], [u1 + e[1] * w * 0.6, v1 - e[0] * w * 0.6, 0.0156], [u1 - e[1] * w * 0.6, v1 + e[0] * w * 0.6, 0.0156], [u0 - e[1] * w, v0 + e[0] * w, 0.0156]); }
        iron(k); for (const v of [-0.045, 0.045]) k.knob(0.01, v, 0.015, 0.009, 0.006);
      });
    }), tint = vary(R, [0.40, 0.365, 0.30], 0.14), text = Array.from({ length: n }, () => R.pick(RUNES)); face(1); face(-1);
  }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + R.bell() * 0.2, q = R.range(0.15, 0.27), x = Math.cos(a) * q, z = Math.sin(a) * q, w = R.range(0.07, 0.13); k.use(MAT.slab, stoneTint(R, STONE), 0.34); k.block([x, spot.ground(x, z) + 0.02, z], [w, R.range(0.05, 0.09), R.range(0.07, 0.11)], FACE.ALL, { round: 0.045, irregular: 0.2 }); } spot.post(0, 0, 0.2, H);
}

function trough(k, spot) {
  // 통나무를 파낸 구유. 단면은 바깥 둥근 등과 안쪽 홈이 이어진 고리다
  const { R } = k, L = 1.9, r = 0.29, y0 = 0.40, rim = 0.115, wall = 0.052, seed = R.range(0, 90), tone = [0.31, 0.265, 0.205], a0 = Math.asin(rim / r), inner = r * Math.cos(a0) - wall, sect = (i) => { if (i < 25 || i === 40) { const b = Math.PI - a0 + (Math.PI + 2 * a0) * ((i % 40) / 24); return [Math.cos(b) * r, Math.sin(b) * r, 0]; } const v = (i - 25) / 14; return [lerp(inner, -inner, v), rim, Math.min(1, Math.sin(Math.PI * v) * 2.4) * 0.27]; };
  const xs = [-L / 2, -L / 2 + 0.06, -L / 2 + 0.15, -L / 2 + 0.17, -0.4, 0, 0.4, L / 2 - 0.17, L / 2 - 0.15, L / 2 - 0.06, L / 2]; k.use(MAT.timber, tone, 0.2); k.within([0, y0 + spot.ground(0, 0), 0], [0, 0, -1], X, () => {
    loft(k, 40, xs.length, (a, j, o) => { const x = xs[j], solid = j < 3 || j > xs.length - 4, [u, top, deep] = sect(Math.round((a / TAU) * 40)), v = solid ? top : top - deep, n = 1 + 0.05 * noise2(u * 5 + seed, x * 1.5) + 0.025 * noise2(u * 14 + seed, x * 5 + v * 9); o[0] = u * n; o[1] = v * n; o[2] = x; o[3] = (a / TAU) * 1.7; o[4] = solid ? x + Math.sign(x) * deep : x; }, (_u, v, _z) => k.paint(tone[0], tone[1], tone[2], v < -0.1 ? 0.3 : 0.12, 1));
    k.use(MAT.endgrain, [0.38, 0.33, 0.27], 0.15); for (const s of [1, -1]) k.within([0, 0, s * (L / 2 - 0.001)], [s, 0, 0], [0, 0, s], () => { const p = []; for (let i = 0; i < 22; i++) { const b = Math.PI - a0 + ((Math.PI + 2 * a0) * i) / 21, n = 1 + 0.05 * noise2(Math.cos(b) * r * s * 5 + seed, (s * L) / 2 * 1.5); p.push([Math.cos(b) * r * n * s, Math.sin(b) * r * n]); } if (s < 0) p.reverse(); k.prism(p, 0, 0.004); });
  });
  for (const s of [-1, 1]) { const x = s * 0.62, g = spot.ground(x, 0); for (const q of [-1, 1]) { k.use(MAT.timber, vary(R, tone), 0.24); k.hewn([x, g - 0.04, q * 0.34], [x + 0.01, g + 0.36, -q * 0.17], 0.085, 0.085, X, { wane: 0.018, caps: 3 }); } }
  const g = spot.ground(0, 0), n0 = R.range(0, 50); straw(k, (a, t) => { const c = Math.cos(a), s = Math.sin(a), q = 1 - t ** 1.6; const x = c * 0.76 * q ** 0.5, z = -s * 0.205 * q ** 0.6; return [x, g + y0 + rim - 0.11 + 0.13 * Math.sqrt(t) + 0.055 * t * noise2(x * 4 + n0, z * 6), z]; }, 3400, { nu: 30, nv: 9, len: [0.08, 0.26], tone: [0.50, 0.46, 0.28], low: 0.6, wild: 1 }); litter(k, spot, 170, (q) => [q.bell() * 1.2, q.bell() * 0.7], [0.56, 0.51, 0.33]);
  const b = [-1.22, 0.24]; k.within([b[0], spot.ground(...b), b[1]], norm([0.7, 0, 0.7]), norm([-0.7, 0, 0.7]), () => bucket(k, { fill: 0.78 })); spot.solid(0, 0, L / 2, 0.30, 0.55); spot.post(...b, 0.16, 0.26);
}

// ── 등불 ───────────────────────────────────────────────────────────────
/** 쇠창살 등롱. (x, y, z)는 고리 자리다. 안에 초가 있고, 돌려주는 값은 불꽃 자리다. */
function lantern(k, x, y, z) {
  const w = 0.092, h = 0.27, top = y - 0.155, bot = top - h; iron(k); pole(k, ringAt(0, 0.022, 12).map((p) => [x + p[0], y - 0.018 + p[2], z]), 0.0045, { sides: 5 }); k.within([x, top, z], X, OUT, () => turned(k, [[w * 1.42, -0.004], [w * 1.50, 0.004], [w * 1.42, 0.012], [w * 0.80, 0.052], [w * 0.52, 0.060], [w * 0.50, 0.082], [w * 0.60, 0.086], [0.012, 0.112], [0.006, 0.120]], 16));
  k.lathe([x, top - 0.001, z], [[0.001, 0], [w * 1.42, -0.003]], 16); k.block([x, bot - 0.011, z], [w * 1.18, 0.011, w * 1.18], FACE.ALL, { round: 0.004, irregular: 0.02 }); k.block([x, bot - 0.028, z], [w * 0.7, 0.008, w * 0.7], FACE.ALL, { round: 0.004, irregular: 0.02 });
  const bar = (a, b, t) => k.plank(a, b, t, t, [0.02, 0.03, 1], { rough: 0.3, wane: 0.002, caps: 0, seg: 0.3 }); for (const a of [-1, 1]) for (const b of [-1, 1]) bar([x + a * w, bot, z + b * w], [x + a * w, top, z + b * w], 0.013); for (const a of [-1, 1]) { bar([x + a * w, bot, z], [x + a * w, top, z], 0.007); bar([x, bot, z + a * w], [x, top, z + a * w], 0.007); for (const v of [0.03, 0.66, 0.97]) { const q = bot + h * v; k.plank([x - w, q, z + a * w], [x + w, q, z + a * w], 0.009, 0.010, UP, { rough: 0, wane: 0.002, caps: 0 }); k.plank([x + a * w, q, z - w], [x + a * w, q, z + w], 0.009, 0.010, UP, { rough: 0, wane: 0.002, caps: 0 }); } }
  k.use(MAT.leaf, [0.62, 0.52, 0.36]); k.within([x, bot, z], X, OUT, () => { turned(k, [[0.030, 0], [0.027, 0.012], [0.0235, 0.02], [0.022, 0.075], [0.019, 0.080], [0.004, 0.076]], 12, null, 0); k.use(MAT.timber, [0.06, 0.05, 0.04]); pole(k, [[0, 0.074, 0], [0.001, 0.090, 0.001]], 0.0018, { sides: 4 }); }); return [x, bot + 0.118, z];
}
function lampPost(k, spot) {
  const { R } = k, H = 2.72, tone = vary(R, [0.31, 0.27, 0.205], 0.14), lean = [R.bell() * 0.05, R.bell() * 0.05], at = (y) => [lean[0] * (y / H), y, lean[1] * (y / H)]; k.use(MAT.timber, tone, 0.22); k.hewn([0, -0.2, 0], at(H), 0.145, 0.14, OUT, { wane: 0.030, bend: R.bell() * 0.02, caps: 0, seg: 0.34, taper: 0.88 });
  const [tx, , tz] = at(H); k.use(MAT.board, vary(R, GREY), 0.3); k.block([tx, H + 0.010, tz], [0.096, 0.013, 0.094], FACE.ALL, { round: 0.007, irregular: 0.04 }); k.block([tx + 0.004, H + 0.030, tz], [0.062, 0.010, 0.064], FACE.ALL, { round: 0.008, irregular: 0.06 });
  const y = H - 0.24, reach = 0.60, o = at(y); k.use(MAT.timber, vary(R, tone), 0.12); k.hewn([o[0], y, o[2] - 0.14], [o[0], y + 0.03, o[2] + reach], 0.078, 0.088, UP, { wane: 0.016, seg: 0.2 }); k.use(MAT.timber, vary(R, tone), 0.06); k.hewn([o[0], y - 0.44, o[2] + 0.05], [o[0], y - 0.03, o[2] + 0.40], 0.062, 0.068, X, { bend: 0, lift: 0, caps: 0, seg: 0.12, wane: 0.014 });
  const hz = o[2] + reach - 0.075, hy = y - 0.016; iron(k); pole(k, [[o[0], hy + 0.01, hz], [o[0], hy - 0.045, hz], [o[0] + 0.012, hy - 0.066, hz], [o[0], hy - 0.082, hz], [o[0] - 0.013, hy - 0.066, hz]], 0.0055, { sides: 6 }); const flame = lantern(k, o[0], hy - 0.062, hz);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + R.bell() * 0.25, q = R.range(0.13, 0.22), x = Math.cos(a) * q, z = Math.sin(a) * q; k.use(MAT.slab, stoneTint(R, STONE), 0.36); k.block([x, spot.ground(x, z) + 0.012, z], [R.range(0.06, 0.11), R.range(0.045, 0.08), R.range(0.06, 0.10)], FACE.ALL, { round: 0.04, irregular: 0.2 }); }
  spot.light({ pos: flame, radius: 10, color: [1, 0.50, 0.19], intensity: 4.2, size: 0.07, flame: 1 }); spot.post(0, 0, 0.16, H);
}

// ── 울타리 ─────────────────────────────────────────────────────────────
/** 한 줄의 말뚝 자리. 꺾이는 곳에는 반드시 말뚝이 선다. */
function stakes(R, line) {
  const out = []; line.forEach((b, i) => { if (!i) { out.push({ at: b, corner: true }); return; } const a = line[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.05)), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (let j = 1; j <= n; j++) { const t = (j + (j < n ? R.bell() * 0.12 : 0)) / n, w = j < n ? R.bell() * 0.05 : 0; out.push({ at: [lerp(a[0], b[0], t) + nx * w, lerp(a[1], b[1], t) + nz * w], corner: j === n }); } }); return out;
}
/** 말뚝과 가로대를 어긋나게 감아 맨 줄. at은 말뚝 가운데, n은 가로대가 붙은 쪽, u는 가로대가 뻗은 쪽이다. */
function lash(k, at, n, u, post, rail) {
  const { R } = k, g = rail + 0.007, c = post * 0.86 + rail, b = post * 1.04 + 0.008; k.use(MAT.rope, vary(R, [0.31, 0.265, 0.20], 0.2));
  const ways = R.next() < 0.5 ? [1, -1] : [R.sign()]; for (const m of ways) {
    const pts = [], put = (N, D, Y) => pts.push([at[0] + n[0] * N + u[0] * D, at[1] + Y, at[2] + n[1] * N + u[1] * D]);
    for (let t = -1; t < 3 - ways.length; t++) {
      const o = t * 0.0128; for (let i = 0; i <= 6; i++) { const f = (i / 6 - 0.5) * Math.PI; put(c + Math.cos(f) * g, b * 0.72 * Math.sin(f) + o, g * m * Math.sin(f)); }
      for (let i = 0; i <= 6; i++) { const f = (0.5 + i / 6) * Math.PI; put(Math.cos(f) * b, Math.sin(f) * b, g * m * (1 - i / 3) + o); }
    }
    pole(k, pts, 0.0064, { sides: 4 });
  }
}
/** 말뚝 i0에서 i1까지와 그 사이의 가로대. 세계 좌표로 바로 쌓는다. */
function fence(k, posts, i0, i1, heightAt) {
  const { R } = k, tone = GREY; const at = (p, y) => { const t = y / p.h; return [p.x + p.lean[0] * t, p.y + y, p.z + p.lean[1] * t]; };
  for (let i = i0; i <= i1; i++) {
    const p = posts[i]; if (i < i1 || i1 === posts.length - 1) { const bark = R.next() < 0.35; const c = vary(R, bark ? [0.50, 0.44, 0.38] : tone, 0.22); k.use(bark ? MAT.barkOak : MAT.timber, c, 0.2); const wet = (_x, y) => { const g = 0.66 + 0.34 * smoothstep(0, 0.35, y - p.y); k.paint(c[0] * g, c[1] * g, c[2] * g, 0.16 + 0.30 * (1 - smoothstep(0, 0.5, y - p.y))); }; const n = 7, b = R.bell() * 0.035, d = R.range(0, TAU), pts = Array.from({ length: n }, (_, j) => { const y = lerp(-0.22, p.h, j / (n - 1)), q = at(p, y), s = Math.sin((j / (n - 1)) * Math.PI) * b; return [q[0] + Math.cos(d) * s, q[1], q[2] + Math.sin(d) * s]; }); pole(k, pts, (t) => p.r * (1.08 - 0.20 * t), { sides: 11, rough: 0.16, ends: 2, shade: 0.40, brush: wet }); if (R.next() < 0.4) { const y = R.range(0.5, p.h - 0.1), q = at(p, y), a = R.range(0, TAU); k.use(bark ? MAT.barkOak : MAT.timber, c, 0.1); pole(k, [q, [q[0] + Math.cos(a) * (p.r + 0.02), q[1] + 0.03, q[2] + Math.sin(a) * (p.r + 0.02)], [q[0] + Math.cos(a) * (p.r + 0.06), q[1] + 0.07, q[2] + Math.sin(a) * (p.r + 0.06)]], (t) => 0.020 - 0.006 * t, { sides: 6, ends: 2 }); } }
    if (i === i1) break; const q = posts[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, nx = -uz, nz = ux, levels = R.next() < 0.35 ? [0.34, 0.68, 1.0] : [0.45, 0.93];
    for (const [j, y] of levels.entries()) {
      const fallen = R.next() < 0.028, r = R.range(0.031, 0.043), s = p.side * (j & 1 ? -1 : 1), ya = Math.min(p.h - 0.07, y + R.bell() * 0.05), yb = Math.min(q.h - 0.07, y + R.bell() * 0.05), a = at(p, ya), b = at(q, yb), off = (o) => s * (o.r * 0.86 + r), over = [R.range(0.08, 0.24), R.range(0.08, 0.24)]; let A = [a[0] + nx * off(p) - ux * over[0], a[1], a[2] + nz * off(p) - uz * over[0]], B = [b[0] + nx * off(q) + ux * over[1], b[1], b[2] + nz * off(q) + uz * over[1]]; if (fallen) { const x = q.x + nx * s * R.range(0.12, 0.3), z = q.z + nz * s * R.range(0.12, 0.3); B = [x, heightAt(x, z) + r * 0.8, z]; }
      const n = 9, sag = R.range(-0.075, 0.045), wave = R.bell() * 0.055, ph = R.range(0, 3), flip = R.next() < 0.5, pts = Array.from({ length: n }, (_, m) => { const t = m / (n - 1), e = Math.sin(t * Math.PI), w = wave * Math.sin(t * 7 + ph) * e; return [lerp(A[0], B[0], t) + nx * w, lerp(A[1], B[1], t) + sag * e, lerp(A[2], B[2], t) + nz * w]; }), bark = R.next() < 0.3; k.use(bark ? MAT.barkOak : MAT.timber, vary(R, bark ? [0.50, 0.44, 0.38] : tone, 0.24), 0.16); pole(k, flip ? pts.reverse() : pts, (t) => r * (1.12 - 0.34 * t), { sides: 9, rough: 0.15, ends: 3, shade: 0.42 });
      const span = l + over[0] + (fallen ? 0 : over[1]); for (const [o, along] of fallen ? [[p, over[0]]] : [[p, over[0]], [q, l + over[0]]]) { const t = flip ? 1 - along / span : along / span, m = Math.min(n - 2, Math.floor(t * (n - 1))); lash(k, at(o, lerp(pts[m][1], pts[m + 1][1], t * (n - 1) - m) - o.y), [nx * s, nz * s], [ux, uz], o.r, r * (1.12 - 0.34 * t)); }
    }
  }
}

/** 발길이 닿지 않는 밑동에 남은 풀. ring(t)는 둘레의 자리와 바깥쪽 [x, z, nx, nz], ground는 땅 높이다. */
function tufts(k, ground, n, ring) {
  const { R } = k; k.use(MAT.blade);
  for (let i = 0; i < n; i++) {
    const [x0, z0, nx, nz] = ring(R.next()), off = R.range(-0.01, 0.09), x = x0 + nx * off, z = z0 + nz * off, y = ground(x, z) - 0.015, dry = R.next() < 0.3, g = R.range(0.6, 1.25), side = R.bell() * 0.7, out = R.range(0.05, 0.75), tall = 0.06 + 0.17 * R.next() ** 2; const c = dry ? [0.34, 0.275, 0.145] : [0.18, 0.21, 0.085];
    k.paint(c[0] * g, c[1] * g, c[2] * g, 0, 0.75); k.wisp([x, y, z], norm([nx * out - nz * side, 1, nz * out + nx * side]), tall, R.range(0.006, 0.013), norm([nx, 1.1, nz]));
  }
}
/** 땅에서 튄 흙과 물기, 얼룩, 바닥의 그늘을 한꺼번에 입힌다. 땅은 ground를 기울어진 평면으로 본다. */
function weather(k, ground) {
  const g0 = ground(0, 0), gx = (ground(1, 0) - ground(-1, 0)) / 2, gz = (ground(0, 1) - ground(0, -1)) / 2, seed = k.R.range(0, 300), MUD = [0.42, 0.33, 0.25];
  for (let i = 0; i < k.count; i++) {
    const o = i * 9, b = i * 36 + 28, x = k.f[o], y = k.f[o + 1], z = k.f[o + 2], h = y - g0 - gx * x - gz * z, n = noise2(x * 3.1 + seed, z * 3.1 + y * 2.3), mud = 0.85 * smoothstep(0.36 + 0.24 * n, 0.01, h), stain = 1 + 0.24 * noise2(x * 1.4 + y * 0.9 + seed, z * 1.4 - y * 1.7) - 0.22 * Math.max(0, n);
    for (let c = 0; c < 3; c++) k.u8[b + c] = Math.min(255, k.u8[b + c] * stain * (1 + (MUD[c] - 1) * mud)); k.u8[b + 3] = Math.min(255, k.u8[b + 3] + 70 * Math.max(0, n + 0.25) * smoothstep(0.55, 0.05, h)); k.i16[o * 2 + 9] *= 0.62 + 0.38 * smoothstep(-0.02, 0.13, h);
  }
}

const GRASSY = new Set(['well', 'barrels', 'crates', 'woodpile', 'haystack', 'signpost', 'lamp']); // 밑동이 땅에 붙어 풀이 남는 것
const MAKE = { well, bench, table, barrels, crates, cart, woodpile, haystack, signpost, trough };
/** 여럿이 모인 물건은 벽을 파고들지 않도록 넷 가운데 트인 쪽으로 돌리고, 그래도 좁으면 벽에서 떼어 놓는다. 값은 곁에 놓인 것들의 자리다. */
const SPREAD = { barrels: [[0, 0], [0.72, 0.10], [0.30, 0.82], [-0.52, 0.46]], crates: [[0.95, 0.20], [-0.66, 0.38], [0.60, 0.68], [0, -0.05]] }, ROOM = 0.42;
function roomy({ kind, at, yaw }) {
  if (!SPREAD[kind]) return [at, yaw]; const gap = (b, x, z) => { const [u, v] = toBuilding(b, x, z); return Math.max(Math.abs(u) - b.w / 2, Math.abs(v) - b.d / 2); }, near = BUILDINGS.reduce((a, b) => (gap(b, ...at) < gap(a, ...at) ? b : a)); let best = yaw, room = -Infinity;
  for (let i = 0; i < 4 && room < ROOM; i++) { const w = yaw + (i * Math.PI) / 2, c = Math.cos(w), s = Math.sin(w), d = Math.min(...SPREAD[kind].map(([x, z]) => gap(near, at[0] + x * c + z * s, at[1] - x * s + z * c))); if (d > room) { room = d; best = w; } }
  const [u, v] = toBuilding(near, ...at), push = Math.max(0, ROOM - room), side = Math.abs(u) - near.w / 2 > Math.abs(v) - near.d / 2; return [fromBuilding(near, u + (side ? Math.sign(u) * push : 0), v + (side ? 0 : Math.sign(v) * push)), best];
}
const FENCE_CHUNK = 5; // 이만큼의 칸을 한 덩어리로 그린다

/**
 * layout.js의 물건, 울타리, 등불을 모두 만들어 scene에 올린다. heightAt(x, z)는 땅 높이다.
 * colliders 막힌 곳, shields 카메라만 막는 지붕, seats 앉을 자리(pos는 앉는 면의 엉덩이 자리, yaw는 앉은 사람이 보는 쪽), lights 등불, update(time) 등불을 일렁인다.
 */
export function buildProps(world, scene, heightAt) {
  const colliders = [], shields = [], seats = [], lights = [], wild = (x, z) => { const r = nearestRoad(x, z); return r.d > r.width / 2 + 0.2 && Math.hypot(x - SQUARE.center[0], z - SQUARE.center[1]) > SQUARE.radius; };
  const raise = (make, label, [ax, az], yaw, seed, nth) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), base = heightAt(ax, az), k = new Kit(new Random(seed)), loose = new Kit(k.R), to = (x, z) => [ax + x * c + z * s, az - x * s + z * c], first = colliders.length, at = ([x, y, z]) => { const p = to(x, z); return [p[0], base + y, p[1]]; };
    const ground = (x, z) => heightAt(...to(x, z)) - base;
    make(k, {
      ground, loose, // loose에 넣은 것은 그림자를 드리우지 않는다. 가는 올의 그림자는 그림자 지도에서 뭉툭한 얼룩이 된다
      toward: (x, z) => { const dx = x - ax, dz = z - az, l = Math.hypot(dx, dz); return [(dx * c - dz * s) / l, (dx * s + dz * c) / l]; },
      solid: (x, z, hx, hz, height, turn = 0) => colliders.push({ at: to(x, z), half: [hx, hz], yaw: yaw + turn, height }), post: (x, z, r, height) => colliders.push({ at: to(x, z), r, height }),
      seat: (x, y, z, turn) => seats.push({ pos: at([x, y, z]), yaw: yaw + turn }), light: (l) => lights.push({ ...l, pos: at(l.pos) }),
    }, nth); for (const q of k.shields) shields.push({ center: at(q.center), half: q.half, axes: q.axes.map(([x, y, z]) => [x * c + z * s, y, z * c - x * s]) });
    weather(k, ground); weather(loose, ground);
    if (GRASSY.has(label)) for (const q of colliders.slice(first)) {
      if (!wild(...q.at)) continue; const dx = q.at[0] - ax, dz = q.at[1] - az, x = dx * c - dz * s, z = dx * s + dz * c, a = (q.yaw ?? yaw) - yaw, ca = Math.cos(a), sa = Math.sin(a), [hx, hz] = q.half ?? [0, 0];
      tufts(k, ground, Math.round(q.half ? (hx + hz) * 210 : q.r * 480), q.half ? (t) => { const u = t * 4, e = (u % 1) * 2 - 1, [lx, lz, nx, nz] = u < 1 ? [hx, e * hz, 1, 0] : u < 2 ? [-hx, e * hz, -1, 0] : u < 3 ? [e * hx, hz, 0, 1] : [e * hx, -hz, 0, -1]; return [x + lx * ca + lz * sa, z - lx * sa + lz * ca, nx * ca + nz * sa, nz * ca - nx * sa]; } : (t) => { const w = t * TAU, nx = Math.cos(w), nz = Math.sin(w); return [x + nx * q.r * 0.96, z + nz * q.r * 0.96, nx, nz]; });
    }
    const place = new Instances().add([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, ax, base, az, 1]).upload(world.gpu, label), mid = k.min.map((v, i) => (v + k.max[i]) / 2);
    for (const [kit, castShadow] of [[k, true], [loose, false]]) if (kit.count) scene.drawables.add(kit.build(world, 'build', { label, instances: place, center: at(mid), radius: Math.hypot(...k.max.map((v, i) => v - mid[i])), draw: { maxDistance: 150, maxCascade: 2, castShadow } }));
  };
  PROPS.forEach((p, i) => raise(MAKE[p.kind], p.kind, ...roomy(p), i * 53 + 11, i));
  LANTERNS.forEach((l, i) => { const road = nearestRoad(...l.at).at; raise(lampPost, 'lamp', l.at, Math.atan2(road[0] - l.at[0], road[1] - l.at[1]), i * 71 + 5); });
  FENCES.forEach((line, f) => {
    const R = new Random(f * 97 + 31), posts = stakes(R, line).map(({ at: [x, z], corner }) => ({ x, z, y: heightAt(x, z), h: R.range(1.06, 1.30) + (corner ? 0.08 : 0), r: R.range(0.050, 0.066) + (corner ? 0.010 : 0), lean: [R.bell() * 0.13, R.bell() * 0.13], side: f & 1 ? 1 : -1 }));
    for (let i = 0; i < posts.length - 1; i += FENCE_CHUNK) { const k = new Kit(new Random(f * 311 + i)); fence(k, posts, i, Math.min(posts.length - 1, i + FENCE_CHUNK), heightAt); for (const p of posts.slice(i, i + FENCE_CHUNK)) if (wild(p.x, p.z)) tufts(k, heightAt, 64, (t) => { const w = t * TAU, nx = Math.cos(w), nz = Math.sin(w); return [p.x + nx * p.r, p.z + nz * p.r, nx, nz]; }); scene.drawables.add(k.build(world, 'build', { label: 'fence', draw: { maxDistance: 150, maxCascade: 2 } })); }
    for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], dx = b[0] - a[0], dz = b[1] - a[1]; colliders.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], half: [Math.hypot(dx, dz) / 2 + 0.08, 0.10], yaw: Math.atan2(-dz, dx), height: 1.15 }); }
  });
  scene.lights.push(...lights); const calm = lights.map((l) => l.intensity);
  return { colliders, shields, seats, lights, update(time) { lights.forEach((l, i) => { l.intensity = calm[i] * (0.94 + 0.07 * noise2(time * 1.9 + i * 13, i) + 0.05 * noise2(time * 7.3 + i * 29, i + 40)); }); } };
}
