// 쇠붙이와 불. 등롱, 간판, 벽걸이.
import { MAT } from '../../gpu/materials.js';
import { FACE } from './kit.js';

/** 매단 등롱. (x, y, z)는 고리 자리이고 몸통은 그 아래로 늘어진다. 돌려주는 값은 불꽃 자리다. */
export function lantern(k, x, y, z, s = 1) {
  const iron = () => k.use(MAT.iron, [0.24, 0.22, 0.21]), w = 0.082 * s, h = 0.25 * s, top = y - 0.13 * s, bot = top - h; iron();
  k.rod([[x, y, z], [x, y - 0.05 * s, z]], 0.006 * s, 6); const ring = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([x + Math.sin(a) * 0.022 * s, y - 0.066 * s + Math.cos(a) * 0.022 * s, z]); } k.rod(ring, 0.004 * s, 5);
  k.lathe([x, top, z], [[w * 1.62, 0], [w * 1.62, 0.010 * s], [w * 0.80, 0.045 * s], [w * 0.62, 0.050 * s], [w * 0.55, 0.066 * s], [w * 0.62, 0.070 * s], [0.004, 0.092 * s]], 4 * 3); k.block([x, bot - 0.010 * s, z], [w * 1.22, 0.012 * s, w * 1.22], FACE.ALL, { round: 0.004, irregular: 0 });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.plank([x + a * w, bot, z + b * w], [x + a * w, top, z + b * w], 0.014 * s, 0.014 * s, [0, 0, 1], { rough: 0, wane: 0.002, caps: 0 });
  for (const v of [0.02, 0.98]) for (const a of [-1, 1]) { k.plank([x - w, bot + h * v, z + a * w], [x + w, bot + h * v, z + a * w], 0.012 * s, 0.014 * s, [0, 0, 1], { rough: 0, wane: 0.002, caps: 0 }); k.plank([x + a * w, bot + h * v, z - w], [x + a * w, bot + h * v, z + w], 0.012 * s, 0.014 * s, [1, 0, 0], { rough: 0, wane: 0.002, caps: 0 }); }
  k.use(MAT.windowLit); for (const [ox, oz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) k.within([x + ox * w, bot, z + oz * w], [oz, 0, -ox], [ox, 0, oz], () => k.patch(5, 6, (i, j, p) => { p[0] = (i / 4 - 0.5) * 2 * w; p[1] = (j / 5) * h; p[2] = 0; p[3] = p[0]; p[4] = p[1]; }, (i, j) => { const u = (i / 4 - 0.5) * 2, v = j / 5 - 0.36, g = 0.055 + 0.62 * Math.exp(-(u * u * 3.2 + v * v * 15)); k.paint(g * 0.86, g * 0.70, g * 0.52); }));
  return [x, bot + h * 0.38, z];
}

/** 점을 이은 띠. 끝으로 갈수록 가늘어지는 뿔이나 소용돌이의 둘레를 만든다. */
function ribbon(pts, w0, w1) {
  const l = [], r = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy), w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2; l.push([p[0] - (dy / n) * w, p[1] + (dx / n) * w]); r.push([p[0] + (dy / n) * w, p[1] - (dx / n) * w]); }); return [...r, ...l.reverse()];
}
/** 뿔 달린 사슴 머리를 얕게 새긴 나무 간판. 틀의 원점이 판 가운데이고 앞은 +z다. */
export function stagSign(k, st) {
  const W = 0.50, H = 0.41, edge = []; const arc = (cx, cy, r, a0, a1, n = 5) => { for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; edge.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  edge.push([-0.16, -H + 0.02], [0, -H - 0.055], [0.16, -H + 0.02]); arc(W - 0.07, -H + 0.09, 0.07, -Math.PI / 2, 0); arc(W, H - 0.02, 0.09, -Math.PI / 2, -Math.PI, 4); edge.push([0.2, H + 0.015], [0, H + 0.05], [-0.2, H + 0.015]); arc(-W, H - 0.02, 0.09, 0, -Math.PI / 2, 4); arc(-W + 0.07, -H + 0.09, 0.07, Math.PI, Math.PI * 1.5);
  const face = () => {
    k.use(MAT.board, [0.17, 0.24, 0.19], 0.05); k.prism(edge, 0, 0.022, 0.006); const rim = edge.map(([x, y]) => [x * 0.90, y * 0.88]); k.use(MAT.board, [0.62, 0.45, 0.20]); for (let i = 0; i < edge.length; i++) { const j = (i + 1) % edge.length, a = edge[i], b = edge[j], c = rim[j], d = rim[i], q = [a, b, c, d].map(([x, y]) => [x * 0.985, y * 0.985]); k.prism(q, 0.020, 0.034, 0.004); }
    k.use(MAT.board, [0.78, 0.62, 0.36]); const half = [[0, 0.055], [0.040, 0.062], [0.058, 0.046], [0.140, 0.078], [0.166, 0.050], [0.120, 0.012], [0.070, 0.008], [0.062, -0.040], [0.046, -0.120], [0.050, -0.158], [0.030, -0.192], [0, -0.200]], head = [...half.map(([x, y]) => [x, y]).reverse(), ...half.slice(1, -1).map(([x, y]) => [-x, y])]; k.prism(head.map(([x, y]) => [x * 1.12, y * 1.12 - 0.06]), 0.020, 0.052, 0.010);
    const horn = [[[0.028, 0.00], [0.060, 0.075], [0.130, 0.130], [0.205, 0.170], [0.250, 0.235], [0.245, 0.315]], [[0.075, 0.090], [0.085, 0.150], [0.075, 0.215]], [[0.150, 0.140], [0.160, 0.205], [0.150, 0.280]], [[0.215, 0.185], [0.285, 0.205], [0.325, 0.255]], [[0.045, 0.045], [0.105, 0.055], [0.150, 0.095]]];
    for (const m of [1, -1]) horn.forEach((h, i) => { const p = ribbon(h.map(([x, y]) => [x * m * 1.06, y * 1.02 - 0.01]), i ? 0.026 : 0.036, 0.010); k.prism(p, 0.020, 0.044, 0.005); }); k.use(MAT.board, [0.10, 0.08, 0.06]); for (const m of [1, -1]) k.knob(0.044 * m, -0.075, 0.048, 0.013, 0.008); k.prism([[-0.024, -0.272], [0, -0.284], [0.024, -0.272], [0.030, -0.250], [-0.030, -0.250]], 0.045, 0.058, 0.003);
  };
  face(); k.within([0, 0, 0], [-1, 0, 0], [0, 0, -1], face);
}
/** 벽에서 바깥으로 뻗은 쇠막대와 거기에 매단 간판. 벽의 틀에서 (x, y)가 막대 뿌리다. */
export function hangingSign(k, x, y, reach, st) {
  const iron = () => k.use(MAT.iron, [0.22, 0.20, 0.19]); iron(); k.rod([[x, y, 0.02], [x, y + 0.01, reach]], 0.017, 8); k.knob(x, y, 0.05, 0.05, 0.02); k.within([x, y, reach], [1, 0, 0], [0, 0, 1], () => k.knob(0, 0, -0.005, 0.03, 0.05)); k.rod([[x, y - 0.62, 0.03], [x, y - 0.44, 0.16], [x, y - 0.20, 0.44], [x, y - 0.04, 0.80], [x, y, 1.0]], 0.012, 7);
  const curl = []; for (let i = 0; i <= 26; i++) { const a = -0.4 + i * 0.36, r = 0.155 - i * 0.0050; curl.push([x, y - 0.20 + Math.sin(a) * r, 0.215 + Math.cos(a) * r]); } k.rod(curl, 0.009, 6); const top = []; for (let i = 0; i <= 18; i++) { const a = Math.PI + i * 0.34, r = 0.110 - i * 0.0042; top.push([x, y + 0.012 + r * 0.98 + Math.sin(a + Math.PI / 2) * r, reach - 0.28 + Math.cos(a + Math.PI / 2) * r]); } k.rod(top, 0.008, 6);
  const c = reach - 0.60; for (const q of [-0.33, 0.33]) { iron(); for (let i = 0; i < 3; i++) { const o = []; for (let j = 0; j <= 10; j++) { const a = (j / 10) * Math.PI * 2, u = Math.sin(a) * 0.014; o.push([x + (i & 1 ? u : 0), y - 0.030 - i * 0.042 + Math.cos(a) * 0.027, c + q + (i & 1 ? 0 : u)]); } k.rod(o, 0.0045, 5); } }
  k.within([x, y - 0.135 - 0.43, c], [0, 0, -1], [1, 0, 0], () => stagSign(k, st));
}
