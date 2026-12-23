// 풀밭에서 낱낱이 눈에 띄는 풀: 고사리, 마른 꽃대, 소리쟁이, 엉겅퀴, 키 큰 풀 무더기, 길섶의 넓은 잎.
import { add, cross, lerp, mat4FromQuatPos, mul, norm, quatAxis, quatMul, quatY, smoothstep, sub } from '../../core/math.js';
import { Random, fbm2 } from '../../core/random.js';
import { Drawable } from '../../gpu/renderer.js';
import { MAT } from '../../gpu/materials.js';
import { Instances, MeshBuilder } from '../../gpu/mesh.js';

const SHADE = 2.5; // 꼭짓점 색은 여덟 비트라 어두운 색이 뭉개진다. 이만큼 밝게 담고 자리마다 되돌린다.
const UP = [0, 1, 0], mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
/** 이어서 쌓을 면의 색과 바람과 틈 어둠. */
const paint = (m, c, flex, ao) => m.use(MAT.blade, c.map((v) => v * SHADE), flex, ao);

/** 가운데 선을 따라 폭이 변하는 잎. at(t)는 자리, width(t)는 반 너비, side는 옆 방향이다. */
function ribbon(m, steps, at, width, side, color, flex, ao, fold = 0.25) {
  let last = -1; for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = at(t), d = norm(sub(at(Math.min(1, t + 0.05)), at(Math.max(0, t - 0.05)))), n = norm(cross(side, d)), up = n[1] < 0 ? mul(n, -1) : n, w = width(t); paint(m, color(t), flex(t), ao(t));
    const a = m.vertex(add(add(p, mul(side, -w)), mul(up, w * fold)), norm(add(up, mul(side, 0.35))), [0, t]), b = m.vertex(p, up, [0.5, t]), c = m.vertex(add(add(p, mul(side, w)), mul(up, w * fold)), norm(add(up, mul(side, -0.35))), [1, t]);
    if (last >= 0) { m.idx.push(last, last + 1, b, last, b, a, last + 1, last + 2, c, last + 1, c, b); } last = a;
  }
}
/** 세모난 가는 줄기. */
function stem(m, at, steps, r0, r1, color, flex) { const pts = [], radii = []; for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push(at(t)); radii.push(lerp(r0, r1, t)); } const from = m.count; m.tube(pts, radii, 3, false, false); for (let v = from; v < m.count; v++) { const t = Math.floor((v - from) / 4) / steps, c = color(t), o = v * 36 + 28; for (let k = 0; k < 3; k++) m.u8[o + k] = Math.min(255, c[k] * SHADE * 255); m.u8[o + 3] = flex(t) * 255; m.i16[(v * 36 + 18) / 2] = 32767 * lerp(0.45, 1, Math.min(1, t * 2)); } }
/** 작은 꽃받침이나 씨 한 톨. wide가 작을수록 dir 쪽으로 길쭉하다. */
function fleck(m, p, size, dir, rnd, wide = 1) { const a = mul(norm(cross(dir, [rnd.bell() + 0.01, rnd.bell(), rnd.bell()])), wide), b = mul(norm(cross(a, dir)), wide); const i = m.vertex(add(p, mul(a, -size * 0.5)), dir, [0, 0]); m.vertex(add(add(p, mul(dir, size * 0.8)), mul(b, size * 0.35)), dir, [1, 0]); m.vertex(add(p, mul(a, size * 0.5)), dir, [1, 1]); m.vertex(add(add(p, mul(dir, -size * 0.3)), mul(b, -size * 0.35)), dir, [0, 1]); m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }

/** 고사리. 마를수록(dry) 갈색으로 처진다. 가까이서는 깃조각마다 톱니가 있고, 멀리서는 세모꼴 하나로 줄인다. form 0은 고르게 벌어진 포기, 1은 몇 줄기만 한쪽으로 쏠린 포기, 2는 절반이 꺾여 누운 포기다. */
function fern(m, seeds, dry, near, form) {
  const fronds = seeds.int(...[[8, 11], [4, 6], [6, 9]][form]), arc = form === 1 ? 3.4 : 6.283, green = [0.044, 0.070, 0.016], gold = [0.168, 0.112, 0.028], rust = [0.118, 0.054, 0.022];
  for (let k = 0; k < fronds; k++) {
    const rnd = seeds.fork(k), fallen = form === 2 && k % 2 === 1, bare = rnd.next() ** 2 * 0.22, a = (k / fronds) * arc + rnd.bell() * 0.45, out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]], L = rnd.range(0.42, 0.90), rise = fallen ? 0.10 : rnd.range(0.62, 1.22) * (1 - 0.55 * dry), turned = Math.min(1, Math.max(0, dry + rnd.bell() * 0.35 + (fallen ? 0.6 : 0))), twist = rnd.bell() * 0.35, tint = rnd.range(0.8, 1.15);
    const at = (t) => add(add(mul(out, L * (0.10 + 0.90 * t) * (0.50 + 0.50 * t)), mul(UP, Math.max(0.045 * Math.min(1, t * 4), L * (1.45 * rise * t - (0.28 + 0.72 * rise) * t * t)))), mul(side, 0.06 * L * Math.sin(t * 2 + k))); const tone = (t) => mul(mix(mix(green, gold, Math.min(1, turned * 1.5 + 0.35 * t * turned)), rust, Math.max(0, turned * 1.4 - 0.70 + 0.3 * t)), tint);
    stem(m, at, near ? 6 : 3, 0.0040, 0.0010, (t) => mix([0.10, 0.075, 0.028], tone(t), t), (t) => 0.8 * t);
    const pairs = near ? 28 : 16; for (let i = 2; i < pairs; i++) for (const s of [-1, 1]) {
      if (rnd.next() < bare + 0.08 * dry) continue; const t = (i + 0.25 * s) / pairs, p = at(t), len = L * 0.27 * Math.sin(Math.PI * Math.pow(t, 0.58)) ** 0.85 * rnd.range(0.62, 1.15) + 0.006, d = norm(sub(at(Math.min(1, t + 0.05)), at(t - 0.05))), dir = norm(add(add(mul(side, s), mul(d, 0.30 + 0.25 * t)), mul(UP, twist * s - 0.10 - 0.45 * dry * rnd.next()))), n = norm(cross(mul(side, s), d)), up = n[1] < 0 ? mul(n, -1) : n, along = norm(cross(up, dir)), w = Math.min(near ? 0.015 : 0.021, len * (near ? 0.22 : 0.34)), c = tone(t), flex = 0.8 * t + 0.1, ao = lerp(0.40, 1, Math.min(1, t * 1.5));
      const steps = near ? 6 : 1, put = (q, v) => m.vertex(add(add(p, mul(dir, len * q)), add(mul(along, v), mul(UP, -0.22 * len * q * q))), norm(add(up, mul(along, v * 14))), [0, q]); paint(m, c, flex, ao); let b = put(0, -w * 0.8); put(0, w * 0.8);
      for (let q = 1; q <= steps; q++) { const x = q / steps, saw = q === steps ? 0.02 : (1 - x) ** 0.85 * (q % 2 ? 1.12 : 0.74); paint(m, mix(c, gold, 0.4 * x * turned), flex, ao); const e = put(x, -w * saw); put(x, w * saw); m.idx.push(b, b + 1, e + 1, b, e + 1, e); b = e; }
    }
  }
}
/** 마른 산형꽃대: 우산살 끝마다 씨가 남았다. */
function umbel(m, rnd) {
  const H = rnd.range(0.75, 1.25), bend = [rnd.bell() * 0.14, 0, rnd.bell() * 0.14], brown = [0.130, 0.082, 0.042], pale = [0.215, 0.150, 0.085], main = (t) => add(mul(UP, H * t), mul(bend, t * t)); stem(m, main, 5, 0.0052, 0.0024, (t) => mix(brown, pale, t), (t) => t * t);
  const crown = (root, dir, len, r) => { const tip = add(root, mul(dir, len)); stem(m, (t) => add(root, add(mul(dir, len * t), mul(UP, 0.12 * len * t * t))), 2, 0.0024, 0.0014, () => pale, () => 1); const top = add(tip, mul(UP, 0.12 * len)), n = rnd.int(11, 15), e = norm(cross(dir, [0.3, 0.1, 0.9])), f = cross(e, dir); for (let i = 0; i < n; i++) { const a = i * 2.4, q = Math.sqrt((i + 0.6) / n), way = norm(add(mul(dir, 1.1 - 0.45 * q), add(mul(e, Math.cos(a) * q), mul(f, Math.sin(a) * q)))), end = add(top, mul(way, r * rnd.range(0.85, 1.1))); stem(m, (t) => add(top, mul(sub(end, top), t)), 1, 0.0010, 0.0007, () => pale, () => 1); for (let j = 0; j < 5; j++) { paint(m, mix(brown, pale, rnd.next()), 1, 1); fleck(m, add(end, [rnd.bell() * 0.011, rnd.bell() * 0.005, rnd.bell() * 0.011]), rnd.range(0.006, 0.011), way, rnd); } } };
  crown(main(1), norm(add(UP, mul(bend, 1.2))), 0.02, H * 0.085); for (let k = 0, n = rnd.int(2, 4); k < n; k++) { const t = rnd.range(0.48, 0.86), a = k * 2.4 + rnd.next(), dir = norm([Math.sin(a) * 0.62, 1, Math.cos(a) * 0.62]); crown(main(t), dir, H * rnd.range(0.16, 0.30), H * rnd.range(0.05, 0.075)); }
}
/** 소리쟁이: 붉은 갈색 씨가 다닥다닥 붙은 줄기와 뿌리의 긴 잎. */
function dock(m, rnd) {
  const H = rnd.range(0.60, 0.95), bend = [rnd.bell() * 0.10, 0, rnd.bell() * 0.10], rust = [0.135, 0.050, 0.024], dark = [0.070, 0.030, 0.018], main = (t) => add(mul(UP, H * t), mul(bend, t * t)); stem(m, main, 4, 0.0055, 0.0025, (t) => mix([0.13, 0.075, 0.03], rust, t), (t) => t * t);
  const spike = (at, from, n, r) => { for (let i = 0; i < n; i++) { const t = lerp(from, 1, i / n) + rnd.bell() * 0.02, a = i * 2.4, way = norm([Math.sin(a), 0.5, Math.cos(a)]), q = r * (1 - 0.7 * (i / n)) * rnd.range(0.6, 1.1); paint(m, mix(dark, rust, rnd.next()), Math.min(1, t), 0.9); fleck(m, add(at(Math.min(1, t)), mul(way, q)), rnd.range(0.009, 0.016), way, rnd); } }; spike(main, 0.42, 82, 0.018);
  for (let k = 0; k < 3; k++) { const t0 = rnd.range(0.42, 0.68), a = k * 2.2 + rnd.next(), root = main(t0), dir = norm([Math.sin(a) * 0.4, 1, Math.cos(a) * 0.4]), len = H * rnd.range(0.18, 0.30), at = (t) => add(root, mul(dir, len * t)); stem(m, at, 1, 0.0026, 0.0014, () => rust, () => 0.7); spike(at, 0.15, 24, 0.014); }
  rosette(m, rnd, rnd.int(3, 5), [0.20, 0.32], [0.026, 0.036], 0.75);
}
/** 바닥에 퍼진 잎. */
function rosette(m, rnd, n, long, wide, rise) {
  const green = [0.070, 0.098, 0.024], worn = [0.215, 0.135, 0.045];
  for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + rnd.bell() * 0.5, out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]], L = rnd.range(...long), w = rnd.range(...wide), up = rise * rnd.range(0.6, 1.2), old = rnd.next() ** 2; ribbon(m, 4, (t) => add(mul(out, L * t), mul(UP, L * up * (t * 1.1 - t * t * 0.95) + 0.012)), (t) => w * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94) ** 0.8) ** 0.8, side, (t) => mix(green, worn, Math.min(1, old + 0.4 * t * old)), (t) => 0.35 * t, (t) => lerp(0.45, 1, t), 0.22); }
}
/** 엉겅퀴: 가시 돋친 줄기 끝에 솜털 뭉치. */
function thistle(m, rnd) {
  const H = rnd.range(0.65, 1.05), bend = [rnd.bell() * 0.12, 0, rnd.bell() * 0.12], brown = [0.120, 0.086, 0.046], down = [0.330, 0.270, 0.190], main = (t) => add(mul(UP, H * t), mul(bend, t * t)); stem(m, main, 4, 0.0060, 0.0030, () => brown, (t) => t * t);
  const head = (p, dir, r) => { const n = 26; for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.4, q = Math.sqrt(1 - y * y), e = norm(cross(dir, [0.31, 0.2, 0.93])), f = cross(e, dir), way = norm(add(mul(dir, y), add(mul(e, Math.cos(a) * q), mul(f, Math.sin(a) * q)))); paint(m, y > 0.1 ? mix(down, brown, rnd.next() * 0.35) : mix(brown, [0.06, 0.04, 0.025], rnd.next()), 1, 1); fleck(m, add(p, mul(way, r * (y > 0.1 ? 0.95 : 0.7))), r * (y > 0.1 ? 0.95 : 0.6), way, rnd); } };
  head(add(main(1), [0, 0.01, 0]), norm(add(UP, bend)), 0.019); for (let k = 0, n = rnd.int(3, 5); k < n; k++) { const t = rnd.range(0.50, 0.90), a = k * 2.4 + rnd.next(), dir = norm([Math.sin(a) * 0.7, 1, Math.cos(a) * 0.7]), len = H * rnd.range(0.12, 0.26), root = main(t), at = (q) => add(root, add(mul(dir, len * q), mul(UP, 0.1 * len * q * q))); stem(m, at, 2, 0.0032, 0.0020, () => brown, () => 0.9); head(add(at(1), mul(dir, 0.012)), dir, rnd.range(0.013, 0.018)); }
  for (let k = 0; k < 11; k++) { const t = 0.08 + 0.07 * k, a = k * 2.4, out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]], L = 0.17 * (1 - 0.6 * t) * rnd.range(0.7, 1.1), root = main(t); ribbon(m, 5, (q) => add(root, add(mul(out, L * q), mul(UP, L * (0.55 * q - 1.05 * q * q)))), (q) => L * 0.13 * (1 - q) ** 0.6 * (Math.round(q * 5) % 2 ? 1.25 : 0.55), side, () => mix(brown, [0.10, 0.10, 0.04], rnd.next()), () => t, () => 0.8, 0.3); }
}
/** 이삭이 팬 키 큰 풀 무더기. */
function tussock(m, rnd) {
  const straw = [0.290, 0.205, 0.090], olive = [0.105, 0.112, 0.030], pale = [0.360, 0.285, 0.165];
  for (let k = 0; k < 46; k++) { const a = k * 2.4, r = 0.075 * Math.sqrt(k / 46), out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]], L = rnd.range(0.34, 0.72), lean = rnd.range(0.10, 0.62), c = rnd.next(); ribbon(m, 3, (t) => add(mul(out, r + L * lean * t * t), mul(UP, L * (t - 0.42 * lean * t * t) - 0.01)), (t) => 0.0032 * (1 - t) ** 0.6, side, (t) => mix(mix(olive, straw, Math.min(1, c * 0.6 + t * 0.7)), pale, 0.4 * t), (t) => t, (t) => lerp(0.25, 1, Math.min(1, t * 1.6)), 0.3); }
  for (let k = 0; k < 9; k++) { const a = k * 2.4 + 1, out = [Math.sin(a), 0, Math.cos(a)], L = rnd.range(0.70, 1.02), lean = rnd.range(0.08, 0.30), at = (t) => add(mul(out, 0.02 + L * lean * t * t), mul(UP, L * (t - 0.2 * lean * t * t))); stem(m, at, 3, 0.0016, 0.0008, () => straw, (t) => t); for (let i = 0; i < 34; i++) { const t = lerp(0.70, 1, i / 34), b = i * 2.4, open = 1 - i / 42, way = norm([Math.sin(b) * 0.42 * open + out[0] * 0.25, 1, Math.cos(b) * 0.42 * open + out[2] * 0.25]); paint(m, mix(straw, pale, rnd.next()), t, 1); fleck(m, add(at(t), mul(way, 0.014 * open)), rnd.range(0.013, 0.020), way, rnd, 0.22); } }
}

/** 심는 풀: 모양을 만드는 함수, 가짓수, 묶는 칸(m), 그리는 거리(near가 있으면 그 안에서는 촘촘한 모양), 그리고 그 자리에 날 확률. s는 땅의 성질, k는 넓게 뭉치는 잡음(-1..1), l은 잘게 뭉치는 잡음이다. */
const HERBS = {
  fern: { make: (m, r, near, form) => fern(m, r, r.range(0.0, 0.45), near, form), forms: 3, cell: 14, near: 24, far: 50, size: [0.50, 1.35], chance: (s, k, l) => smoothstep(0.12, 0.45, s.forest) * smoothstep(-0.05, 0.25, k) * (0.03 + 0.75 * smoothstep(0.02, 0.40, l + 0.2 * k)) + (s.wall > 0.4 && s.wall < 1.1 ? 0.05 : 0) },
  bracken: { make: (m, r, near, form) => fern(m, r, r.range(0.6, 1.0), near, form), forms: 3, cell: 14, near: 24, far: 50, size: [0.60, 1.45], chance: (s, k, l) => smoothstep(0.05, 0.35, s.forest) * smoothstep(-0.05, 0.25, -k) * (0.02 + 0.60 * smoothstep(0.05, 0.42, l - 0.2 * k)) },
  umbel: { make: umbel, forms: 3, cell: 32, far: 46, size: [0.8, 1.2], chance: (s, k, l) => (1 - s.forest) * s.grass * smoothstep(0.8, 2.2, s.edge) * smoothstep(0.02, 0.42, k * 0.6 + l * 0.7) * 0.34 },
  dock: { make: dock, forms: 2, cell: 32, far: 42, size: [0.8, 1.15], chance: (s, k, l) => (1 - s.forest) * s.grass * smoothstep(0.5, 1.4, s.edge) * smoothstep(0.05, 0.45, -k * 0.5 - l * 0.7) * 0.20 },
  thistle: { make: thistle, forms: 2, cell: 32, far: 42, size: [0.8, 1.15], chance: (s, k, l) => (1 - s.forest) * s.grass * smoothstep(1.2, 2.5, s.edge) * smoothstep(0.10, 0.45, l * 0.8 - k * 0.4) * 0.14 },
  tussock: { make: tussock, forms: 3, cell: 26, far: 52, size: [0.75, 1.25], chance: (s, k, l) => s.grass * (1 - 0.8 * s.forest) * smoothstep(0.9, 2.8, s.edge) * (0.05 + 0.40 * smoothstep(-0.05, 0.40, k + 0.35 * l)) },
  broad: { make: (m, r) => rosette(m, r, r.int(7, 10), [0.09, 0.19], [0.018, 0.034], 0.55), forms: 3, cell: 26, far: 26, size: [0.7, 1.3], chance: (s, k, l) => (1 - 0.7 * s.forest) * smoothstep(-0.15, 0.3, s.edge) * (1 - smoothstep(1.5, 4.5, s.edge)) * smoothstep(-0.25, 0.4, l) * 0.42 },
};
const GAP = 1.05, REACH = 84; // 심는 간격(m), 심는 곳의 길에서의 거리(m)

/** ground(x, z)가 알려 주는 땅의 성질을 보고 풀을 심는다. */
export function plantHerbs(world, scene, ground, heightAt, rnd) {
  const kinds = Object.entries(HERBS), cells = new Map(), shade = 1 / SHADE;
  for (let j = 0; j < 250; j++) for (let i = 0; i < 300; i++) {
    const x = -152 + (i + rnd.next()) * GAP, z = -159 + (j + rnd.next()) * GAP, s = ground(x, z); if (!s || s.edge < -0.2 || s.edge > REACH || s.shore < 2.5 || s.wall < 0.35 || s.grass < 0.06) continue;
    const k = fbm2(x / 19, z / 19, 2, 21), l = fbm2(x / 4.3, z / 4.3, 2, 33); let r = rnd.next(), found = null; for (const [name, h] of kinds) { r -= h.chance(s, k, l); if (r < 0) { found = [name, h]; break; } } if (!found) continue;
    const [name, h] = found, key = `${name}${rnd.int(0, h.forms - 1)}:${Math.floor(x / h.cell)}:${Math.floor(z / h.cell)}`; let c = cells.get(key); if (!c) cells.set(key, (c = { h, form: key.split(':')[0], inst: new Instances(), lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    const size = rnd.range(...h.size) * (s.edge < 1.5 ? 0.85 : 1), y = heightAt(x, z) - 0.012, q = quatMul(quatAxis([1, 0, 0], rnd.bell() * 0.14), quatY(rnd.range(0, 6.283))), v = rnd.range(0.78, 1.18) * shade, warm = rnd.bell() * 0.08; c.inst.add(mat4FromQuatPos(q, [x, y, z], size), [v * (1 + warm), v, v * (1 - warm)], rnd.next());
    [x, y, z].forEach((p, a) => { c.lo[a] = Math.min(c.lo[a], p); c.hi[a] = Math.max(c.hi[a], p); });
  }
  const meshes = new Map(); for (const [name, h] of kinds) for (let i = 0; i < h.forms; i++) meshes.set(`${name}${i}`, (h.near ? [true, false] : [true]).map((near) => { const m = new MeshBuilder(); h.make(m, new Random(i * 31 + name.length * 7 + 5), near, i); return m.build(world, 'foliage', { label: name }); }));
  for (const c of cells.values()) {
    const center = c.lo.map((v, a) => (v + c.hi[a]) / 2), radius = Math.hypot(...c.hi.map((v, a) => v - center[a])) + 1.4, inst = c.inst.upload(world.gpu, '풀 자리'), group = world.renderer.group('foliage', { 0: inst.buffer, 1: world.materials.table });
    // 가까운 모양과 먼 모양은 칸의 가운데까지의 거리 하나로 갈라 겹치지 않게 한다.
    meshes.get(c.form).forEach((shape, far) => scene.drawables.add(new Drawable({ family: 'foliage', vertex: shape.vertex, index: shape.index, indexCount: shape.indexCount, group, instances: inst.count, center, radius, minDistance: far ? c.h.near : 0, maxDistance: far || !c.h.near ? c.h.far : c.h.near - radius, maxCascade: 1, label: '굵은 풀' })));
  }
}
