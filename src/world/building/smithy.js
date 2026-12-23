// 대장간. 왼쪽은 앞이 트인 작업장(화덕, 풀무, 모루, 담금통, 작업대), 오른쪽은 대장장이의 방이다.
import { MAT } from '../../gpu/materials.js';
import { noise2 } from '../../core/random.js';
import { FACE } from './kit.js';
import { Gable } from './roof.js';
import { around, foundation, rubble, chimney, steps, stoneTint } from './stone.js';
import { wall, gable, boards } from './walls.js';
import { makeStyle, cover, flash, spill } from './house.js';

const UP = [0, 1, 0], OUT = [0, 0, 1], TAU = Math.PI * 2;
const iron = (k, s = 1) => k.use(MAT.iron, [0.24 * s, 0.225 * s, 0.215 * s]);
/** 틀의 xy면에 그린 둥근 쇠고리. a0에서 a1까지만 그리면 편자가 된다. */
const loop = (k, x, y, z, r, t, a0 = 0, a1 = TAU, squash = 1) => { const p = []; for (let i = 0; i <= 18; i++) { const a = a0 + ((a1 - a0) * i) / 18; p.push([x + Math.sin(a) * r * squash, y + Math.cos(a) * r, z]); } k.rod(p, t, 6); };

export function smithy(k, b, ground, out) {
  const { R } = k, hw = b.w / 2, hd = b.d / 2, st = makeStyle(R, { set: { wood: [0.29, 0.255, 0.195], plaster: [0.46, 0.41, 0.34], boards: [0.33, 0.305, 0.245], stone: [0.49, 0.455, 0.405], roof: [0.46, 0.43, 0.40], pattern: 'brace', gable: 'boards', wear: 0.46 } }); let high = -Infinity; for (const x of [-hw, 0, hw]) for (const z of [-hd, 0, hd]) high = Math.max(high, ground(x, z));
  const F = high + 0.16, H = 2.75, top = F + H, mid = 0.7, box = { x0: -hw, x1: hw, z0: -hd, z1: hd }; foundation(k, box, F, ground, st, { mossy: 0.3 });
  const roof = new Gable({ x0: -hw, x1: hw, half: hd, wallY: top + 0.17, pitch: 0.80, over: 0.50, verge: 0.42, sag: 0.13, flare: 0.10, seed: b.seed }), under = (u) => { const p = k.point([u, 0, 0]); return roof.heightAt(p[0] * 0.999, p[2]) - 0.10; };

  // 오른쪽 방과, 작업장의 뒷벽과 왼쪽 벽. 널벽은 안팎으로 보인다
  // shade는 지붕 아래로 하늘빛이 덜 드는 정도다
  const sooty = { ...st, boards: [0.215, 0.20, 0.16], shade: 0.48 }, room = { x0: mid, x1: hw, z0: -hd, z1: hd }, L = hw - mid, open = mid + hw, win = (c, w) => ({ kind: 'window', c, y: F + 0.95, w, h: 0.98, lit: true, shutters: 'open' });
  around(k, room, (face, len) => { if (face !== 'left') wall(k, len, F, top, face === 'front' ? [{ kind: 'door', c: 1.05, y: F, w: 0.98, h: 1.94 }, win(2.75, 0.98)] : face === 'right' ? [win(3.5, 0.78)] : [], st, out, { foot: F }); });
  k.within([mid, 0, -hd], OUT, [-1, 0, 0], () => { wall(k, b.d, F, top, [], { ...st, shade: 0.58 }, out, { foot: F }); boards(k, b.d, top - 0.02, under, [], sooty); });
  k.within([mid, 0, -hd], [-1, 0, 0], [0, 0, -1], () => boards(k, open, F + 0.1, () => top, [], st, { foot: F })); k.within([-hw, 0, -hd + 0.10], [1, 0, 0], OUT, () => boards(k, open, F, () => top, [], sooty, { z: 0.02 }));
  const deep = 4.1; k.within([-hw, 0, -hd], OUT, [-1, 0, 0], () => boards(k, deep, F + 0.1, () => top, [], st, { foot: F })); k.within([-hw + 0.10, 0, -hd + deep], [0, 0, -1], [1, 0, 0], () => boards(k, deep, F, () => top, [], sooty, { z: 0.02 }));
  around(k, box, (face, len) => { if (face === 'right') gable(k, len, top, (u) => under(u) + 0.05, st, out, {}); if (face === 'left') boards(k, len, top - 0.02, under, [], st); }); k.within([-hw + 0.06, 0, hd], [0, 0, -1], [1, 0, 0], () => boards(k, b.d, top - 0.02, under, [], sooty, { z: 0.01 }));

  // 기둥, 도리, 까치발, 대들보
  const post = (x, z, w = 0.23) => { k.use(MAT.timber, st.wood, 0.1); k.hewn([x, F, z], [x, top, z], w, w, OUT, { caps: 0, wane: 0.03, bend: R.bell() * 0.02 }); }, fz = hd - 0.13, front = [-hw + 0.13, -1.95, mid - 0.02]; for (const x of front) { post(x, fz); k.use(MAT.slab, stoneTint(R, st)); k.block([x, F + 0.03, fz], [0.20, 0.07, 0.20], FACE.ALL & ~FACE.B, { round: 0.03, irregular: 0.08 }); }
  for (const [x, z] of [[-hw + 0.1, -hd + 0.1], [hw - 0.085, -hd + 0.085], [hw - 0.085, hd - 0.085], [-hw + 0.1, -hd + deep]]) post(x, z, 0.25);
  k.use(MAT.timber, st.wood); k.hewn([-hw - 0.2, top - 0.05, fz], [mid + 0.1, top - 0.05, fz], 0.21, 0.25, UP, { wane: 0.03 }); for (const [a, c] of [[[-hw + 0.1, top - 0.06, -hd - 0.1], [-hw + 0.1, top - 0.06, hd + 0.1]], [[-hw, top - 0.06, -hd + 0.08], [mid, top - 0.06, -hd + 0.08]], [[-3.25, top - 0.02, -hd - 0.12], [-3.25, top - 0.02, hd + 0.14]], [[-0.75, top - 0.02, -hd - 0.12], [-0.75, top - 0.02, hd + 0.14]]]) { k.use(MAT.timber, st.wood); k.hewn(a, c, 0.19, 0.22, UP, { wane: 0.028 }); }
  k.shield([(mid - hw) / 2, top + 0.02, 0], [open / 2 + 0.2, 0.16, hd + 0.14]); // 들보 사이로 카메라가 올라가면 들보가 주인공을 가린다
  front.forEach((x, i) => { for (const s of [-1, 1]) { if ((s < 0 && i === 0) || (s > 0 && i === 2)) continue; k.use(MAT.timber, st.wood); k.hewn([x + s * 0.07, top - 0.82, fz], [x + s * 0.68, top - 0.12, fz], 0.12, 0.14, OUT, { bend: s * -0.08, caps: 0, seg: 0.14, wane: 0.02 }); } });

  // 다진 흙바닥과 앞줄의 판석
  k.use(MAT.dirt, [0.34, 0.31, 0.29], 0, 0.8); const nx = 16, nz = 20; k.patch(nx, nz, (i, j, p) => { p[0] = -hw + 0.02 + ((open - 0.04) * i) / (nx - 1); p[2] = hd - 0.4 - ((b.d - 0.45) * j) / (nz - 1); p[1] = F + 0.034 + 0.014 * noise2(p[0] * 1.6 + 3, p[2] * 1.6); p[3] = p[0]; p[4] = p[2]; }, (i, j) => k.paint(0.34, 0.31, 0.29, 0, 0.95 - 0.5 * Math.min(1, j / 9)));
  for (let x = -hw; x < mid - 0.05;) { const w = Math.min(R.range(0.45, 0.85), mid - x); k.use(MAT.slab, stoneTint(R, st, 1.02), 0.08); k.block([x + w / 2, F - 0.03, hd - 0.2], [w / 2 - 0.006, 0.055 + R.range(0, 0.012), 0.27], FACE.T | FACE.F | FACE.K, { round: 0.025, irregular: 0.05 }); x += w; }

  // 화덕: 막돌 몸통, 두 볼과 좁아지는 굴뚝 갓, 잉걸불
  const f = { x: -2.05, z: -hd + 0.80, w: 0.88, d: 0.62 }, bed = F + 0.80, hood = F + 1.62, body = { x0: f.x - f.w, x1: f.x + f.w, z0: f.z - f.d, z1: f.z + f.d };
  around(k, body, (face, len) => { if (face === 'back') return; k.use(MAT.plaster, [0.28, 0.25, 0.22], 0, 0.5); k.quad([0, F, -0.03], [len, F, -0.03], [len, bed, -0.03], [0, bed, -0.03]); rubble(k, 0, len, F, bed - 0.06, 0, st, { mossy: 0 }); });
  for (const [x, z, a, c] of [[f.x, f.z + f.d - 0.08, f.w + 0.05, 0.13], [f.x - f.w + 0.12, f.z - 0.12, 0.17, f.d - 0.10], [f.x + f.w - 0.12, f.z - 0.12, 0.17, f.d - 0.10]]) { const n = a > c ? 3 : 2; for (let i = 0; i < n; i++) { k.use(MAT.slab, stoneTint(R, st, 0.78)); const s = (i + 0.5) / n * 2 - 1; k.block([x + (a > c ? s * a : 0), bed, z + (a > c ? 0 : s * c)], [a > c ? a / n - 0.006 : a, 0.075, a > c ? c : c / n - 0.006], FACE.ALL, { round: 0.03, irregular: 0.06 }); } }
  for (const s of [-1, 1]) for (let y = bed + 0.07; y < hood;) { const h = Math.min(R.range(0.16, 0.24), hood - y + 0.02), soot = 0.75 - 0.3 * (y - bed); k.use(MAT.slab, stoneTint(R, st, soot)); k.block([f.x + s * (f.w - 0.13), y + h / 2, f.z - 0.26], [0.14, h / 2 - 0.005, 0.36], FACE.ALL, { round: 0.03, irregular: 0.06 }); y += h; }
  k.use(MAT.slab, [0.055, 0.048, 0.042], 0, 0.6); k.quad([body.x0, bed, body.z0 + 0.05], [body.x1, bed, body.z0 + 0.05], [body.x1, hood + 0.1, body.z0 + 0.05], [body.x0, hood + 0.1, body.z0 + 0.05]); k.use(MAT.timber, [0.16, 0.13, 0.11]); k.hewn([body.x0 - 0.1, hood + 0.03, f.z + 0.14], [body.x1 + 0.1, hood + 0.03, f.z + 0.14], 0.2, 0.19, UP, { wane: 0.025 });
  const slim = [0.42, 0.37], cap = roof.ridgeY + 0.8, size = (y) => { const t = Math.min(1, Math.max(0, (y - hood - 0.12) / 1.75)); return [f.w + (slim[0] - f.w) * t, 0.44 + (slim[1] - 0.44) * t]; }, cz = f.z - 0.18; k.use(MAT.slab, [0.08, 0.07, 0.065], 0, 0.3); k.quad([body.x0, hood + 0.1, body.z0], [body.x1, hood + 0.1, body.z0], [body.x1, hood + 0.1, f.z + 0.24], [body.x0, hood + 0.1, f.z + 0.24]);
  const mouth = chimney(k, f.x, cz, hood + 0.10, cap, size, st); if (b.smoke) out.chimneys.push(mouth); flash(k, roof, f.x, cz, slim, st);
  k.use(MAT.ember); const ex = f.w - 0.26, z0 = f.z + f.d - 0.20, z1 = body.z0 + 0.06, heap = (x, z) => { const u = (x - f.x) / ex, v = (z - (f.z - 0.1)) / 0.5, r = u * u + v * v; return bed - 0.03 + 0.12 * Math.exp(-r * 1.6) + 0.022 * noise2(x * 17, z * 17) + 0.014 * noise2(x * 41, z * 41); }, heat = (x, z) => { const u = (x - f.x) / ex, v = (z - (f.z - 0.1)) / 0.5, n = 0.5 + 0.5 * noise2(x * 15 + 9, z * 15); return Math.max(0.012, Math.exp(-(u * u + v * v) * 2.6) * (0.10 + 0.9 * n * n)); };
  k.patch(34, 26, (i, j, p) => { p[0] = f.x - ex + (2 * ex * i) / 33; p[2] = z0 + ((z1 - z0) * j) / 25; p[1] = heap(p[0], p[2]); p[3] = p[0]; p[4] = p[2]; }, (i, j, x, y, z) => { const h = heat(x, z); k.paint(h * 0.16, h * 0.085, h * 0.06); });
  for (let i = 0; i < 170; i++) { const x = f.x + R.bell() * ex, z = f.z - 0.1 + R.bell() * 0.48, s = R.range(0.010, 0.027), h = heat(x, z) * R.range(0.1, 1.5); if (z > z0 || z < z1) continue; k.use(MAT.ember, [h * 0.16, h * 0.085, h * 0.06]); k.block([x, heap(x, z) + s * 0.4, z], [s, s * R.range(0.6, 0.9), s * R.range(0.7, 1.1)], FACE.ALL & ~FACE.B, { round: 0.012, irregular: 0.45 }); }
  iron(k); const bar = [[f.x + 0.10, bed + 0.12, f.z - 0.05], [f.x + 0.22, bed + 0.13, f.z + 0.28], [f.x + 0.42, bed + 0.10, f.z + 0.86]]; k.rod([bar[1], bar[2]], 0.011, 6); k.use(MAT.ember, [0.20, 0.11, 0.07]); k.rod([bar[0], bar[1]], 0.0112, 6);
  out.lights.push({ pos: [f.x, bed + 0.50, f.z + 0.42], radius: 11, color: [1, 0.34, 0.09], intensity: 6, size: 0.35 });

  // 풀무: 널 두 장 사이의 주름진 가죽
  const bx = f.x - f.w - 0.06, by = bed + 0.02, pear = (t) => 0.035 + 0.29 * Math.sin(Math.PI * Math.min(1, 0.10 + t * 0.78)) ** 0.8, nose = 0.30, len = 0.92; k.within([bx - nose, by, f.z + 0.05], [-1, 0, 0], [0, 0, -1], () => {
    const edge = []; for (let i = 0; i <= 10; i++) edge.push([(i / 10) * len, pear(i / 10)]); for (let i = 10; i >= 0; i--) edge.push([(i / 10) * len, -pear(i / 10)]); const ring = edge.slice().reverse();
    for (const [y, tip] of [[-0.02, 0], [0.05, 0.24]]) k.within([0, y, 0], [Math.cos(tip), Math.sin(tip), 0], [-Math.sin(tip), Math.cos(tip), 0], () => { k.use(MAT.board, [0.36, 0.27, 0.19]); k.prism(ring.map(([x, z]) => [x, z]), 0, 0.028, 0.004); k.within([0, 0, 0], [1, 0, 0], [0, 0, -1], () => k.prism(ring.map(([x, z]) => [x, z]), 0, 0.004)); });
    k.use(MAT.leather, [0.30, 0.20, 0.13], 0, 0.8); const n = ring.length; k.patch(n + 1, 9, (i, j, p) => { const [x, z] = ring[i % n], v = j / 8, y0 = 0.0, y1 = 0.05 + x * 0.24, fold = 0.90 + 0.09 * Math.cos(v * Math.PI * 6); p[0] = 0.02 + x * (0.96 + 0.03 * fold); p[1] = y0 + (y1 - y0) * v; p[2] = -z * fold; p[3] = i * 0.08; p[4] = v * 0.3; });
    iron(k); k.lathe([0, 0.02, 0], [[0.018, -nose], [0.022, -nose * 0.5], [0.045, 0.02]], 8, [OUT, [1, 0, 0], UP]); k.use(MAT.timber, [0.36, 0.29, 0.22]); k.rod([[len * 0.96, 0.29, 0], [len + 0.24, 0.36, 0]], 0.020, 7); for (const z of [-0.2, 0.2]) for (const x of [0.18, 0.80]) k.hewn([x, F - by, z], [x, -0.02, z], 0.08, 0.08, OUT, { caps: 0 }); for (const x of [0.18, 0.80]) k.hewn([x, -0.055, -0.3], [x, -0.055, 0.3], 0.08, 0.07, UP, {});
  });

  // 모루와 그루터기. 망치는 대장장이가 들고 다닌다
  const ax = -1.55, az = -0.55; k.use(MAT.timber, [0.27, 0.23, 0.195], 0.12); k.lathe([ax, F, az], [[0.30, 0], [0.275, 0.05], [0.262, 0.26], [0.258, 0.50]], 22); k.use(MAT.endgrain, [0.38, 0.34, 0.30]); k.patch(2, 2, (i, j, p) => { p[0] = ax + (i - 0.5) * 0.36; p[1] = F + 0.501; p[2] = az - (j - 0.5) * 0.36; p[3] = 0.25 + (i - 0.5) * 0.36; p[4] = 0.25 + (j - 0.5) * 0.36; }); k.lathe([ax, F + 0.495, az], [[0.258, 0], [0.240, 0.006], [0.10, 0.006], [0.001, 0.006]], 18);
  k.within([ax, F + 0.50, az], [Math.cos(0.35), 0, Math.sin(0.35)], [-Math.sin(0.35), 0, Math.cos(0.35)], () => {
    iron(k, 1.05); k.block([0, 0.03, 0], [0.155, 0.032, 0.115], FACE.ALL, { round: 0.012, irregular: 0.02 }); const waist = [[-0.115, 0.055], [0.115, 0.055], [0.070, 0.095], [0.062, 0.135], [0.110, 0.180], [0.175, 0.200], [0.175, 0.268], [-0.215, 0.268], [-0.215, 0.215], [-0.105, 0.180], [-0.062, 0.135], [-0.070, 0.095]]; k.prism(waist, 0, 0.058, 0.006); k.within([0, 0, 0], [-1, 0, 0], [0, 0, -1], () => k.prism(waist.map(([x, y]) => [-x, y]).reverse(), 0, 0.058, 0.006));
    k.lathe([0.172, 0.232, 0], [[0.052, 0], [0.048, 0.05], [0.036, 0.12], [0.018, 0.19], [0.003, 0.225]], 12, [OUT, [1, 0, 0], UP]); k.use(MAT.iron, [0.52, 0.50, 0.48]); k.block([-0.02, 0.268, 0], [0.192, 0.006, 0.055], FACE.ALL, { round: 0.003, irregular: 0 });
  });

  // 담금통
  const qx = -3.35, qz = -0.55, qr = 0.30, qh = 0.56; for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, u = Math.sin(a), v = Math.cos(a); const t = R.range(0.82, 1.14); k.use(MAT.board, [0.31 * t, 0.25 * t, 0.20 * t], 0.10); k.plank([qx + u * qr * 0.92, F, qz + v * qr * 0.92], [qx + u * qr, F + qh, qz + v * qr], (TAU * qr) / 16 + 0.002, 0.024, [u, 0, v], { caps: 2, seg: 0.6, rough: 0.2, wane: 0.004 }); } iron(k); for (const y of [0.10, 0.42]) k.within([qx, F + y, qz], [1, 0, 0], UP, () => loop(k, 0, 0, 0, qr * (0.94 + y * 0.12) + 0.012, 0.011)); k.use(MAT.windowDark, [0.5, 0.5, 0.5], 0, 0.12); k.lathe([qx, F + qh - 0.09, qz], [[qr * 0.97, 0], [0.001, 0]], 16);

  // 작업대와 연장
  const wx = -hw + 0.42, wz0 = -1.35, wz1 = 0.45, wy = F + 0.86; for (const x of [-0.17, 0.03, 0.22]) { k.use(MAT.board, [0.36, 0.30, 0.24], 0.05); k.plank([wx + x, wy, wz0], [wx + x, wy + R.range(-0.004, 0.004), wz1], 0.19, 0.06, UP, {}); } for (const z of [wz0 + 0.14, wz1 - 0.14]) for (const x of [-0.18, 0.24]) { k.use(MAT.timber, st.wood); k.hewn([wx + x, F, z], [wx + x, wy - 0.03, z], 0.10, 0.10, OUT, { caps: 0 }); } k.use(MAT.timber, st.wood); k.hewn([wx + 0.24, F + 0.24, wz0 + 0.1], [wx + 0.24, F + 0.24, wz1 - 0.1], 0.08, 0.08, UP, {});
  const flat = (x, z, yaw, fn) => k.within([x, wy + 0.034, z], [Math.cos(yaw), 0, -Math.sin(yaw)], UP, fn); iron(k, 1.2); for (let i = 0; i < 4; i++) flat(wx + 0.02 + R.range(-0.08, 0.14), wz1 - 0.35 - i * 0.13, R.range(0, 6), () => loop(k, 0, 0, 0.008 + i * 0.002, 0.058, 0.009, 0.5, TAU - 0.5, 0.86)); flat(wx + 0.05, wz0 + 0.45, 0.6, () => { for (const s of [-1, 1]) k.rod([[s * 0.012, -0.24, 0.012], [s * 0.020, 0.10, 0.012], [-s * 0.014, 0.16, 0.012], [-s * 0.030, 0.22, 0.012], [-s * 0.004, 0.27, 0.012]], 0.007, 6); }); k.block([wx + 0.12, wy + 0.075, wz0 + 0.22], [0.045, 0.045, 0.045], FACE.ALL, { round: 0.005, irregular: 0.02 });
  // 벽에 건 연장: 왼쪽 벽은 집게와 편자, 뒷벽은 망치
  k.within([-hw + 0.155, 0, 0.45], [0, 0, -1], [1, 0, 0], () => {
    k.use(MAT.timber, st.wood); k.hewn([0.05, F + 1.86, 0.03], [1.85, F + 1.86, 0.03], 0.09, 0.05, OUT, {}); for (let i = 0; i < 6; i++) { const u = 0.2 + i * 0.29, y = F + 1.84; iron(k); k.rod([[u, y, 0.05], [u, y - 0.005, 0.10], [u, y + 0.02, 0.115]], 0.006, 5); if (i % 3 === 2) { iron(k, 1.2); loop(k, u, y - 0.055, 0.085, 0.060, 0.009, 0.5 + Math.PI, TAU - 0.5 + Math.PI, 0.86); } else { const l = R.range(0.42, 0.58); iron(k, 1.1); for (const s of [-1, 1]) k.rod([[u + s * 0.016, y + 0.015, 0.09], [u + s * 0.030, y - l * 0.35, 0.09], [u + s * 0.012, y - l * 0.68, 0.09], [u - s * 0.022, y - l * 0.80, 0.09], [u - s * 0.034, y - l * 0.90, 0.09], [u - s * 0.006, y - l, 0.09]], 0.0065, 6); } }
  });
  k.within([-hw + 0.1, 0, -hd + 0.155], [1, 0, 0], OUT, () => { k.use(MAT.timber, st.wood); k.hewn([0.10, F + 1.80, 0.03], [1.25, F + 1.80, 0.03], 0.08, 0.05, OUT, {}); for (let i = 0; i < 4; i++) { const u = 0.22 + i * 0.29, y = F + 1.80, l = R.range(0.30, 0.42), s = R.range(0.8, 1.2); k.use(MAT.timber, [0.44, 0.35, 0.26]); k.hewn([u, y + 0.06, 0.085], [u + R.range(-0.02, 0.02), y - l, 0.085], 0.024, 0.030, OUT, { seg: 0.2, wane: 0.008 }); iron(k, 1.2); k.block([u, y + 0.075, 0.085], [0.062 * s, 0.026 * s, 0.024 * s], FACE.ALL, { round: 0.006, irregular: 0.03 }); } });
  // 구석에 기대 둔 쇠막대
  for (let i = 0; i < 7; i++) { iron(k, R.range(0.8, 1.4)); const x = -0.55 + i * 0.075 + R.range(-0.02, 0.02); k.rod([[x, F, -hd + 0.62 + R.range(-0.06, 0.06)], [x + R.range(-0.08, 0.08), F + R.range(1.5, 2.1), -hd + 0.17]], R.range(0.008, 0.013), 5); }

  const keep = (x, y, z) => { const [a, c] = size(y); return Math.abs(x - f.x) > a + 0.03 || Math.abs(z - cz) > c + 0.03; }; cover(k, roof, { ...st, shade: 0.6 }, 'shingle', { keep, full: true, mossy: 0.34 }); out.floors.push(...steps(k, mid + 1.05, hd + 0.05, F, ground, 1.35, st), { at: [(mid - hw) / 2, 0.04], half: [open / 2, hd + 0.04], y: F + 0.034 });
  const lit = out.windows.find((w) => w.lit && w.out[2] > 0.9); if (lit) spill(out, lit);
  const solid = (x0, x1, z0, z1, height) => out.solids.push({ at: [(x0 + x1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2, (z1 - z0) / 2], height }); solid(mid - 0.1, hw + 0.1, -hd - 0.1, hd + 0.1, roof.ridgeY); solid(-hw - 0.1, mid, -hd - 0.1, -hd + 0.15, top); solid(-hw - 0.1, -hw + 0.16, -hd, -hd + deep + 0.1, top); solid(body.x0 - 1.3, body.x1, body.z0, body.z1, bed + 0.8); solid(ax - 0.3, ax + 0.3, az - 0.3, az + 0.3, F + 0.8); solid(qx - 0.32, qx + 0.32, qz - 0.32, qz + 0.32, F + qh); solid(-hw, wx + 0.33, wz0, wz1, wy); for (const x of front.slice(0, 2)) solid(x - 0.13, x + 0.13, fz - 0.13, fz + 0.13, top);
}
