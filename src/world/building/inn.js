// 여관. 마을에서 가장 크고 따뜻한 집. 앞에 툇마루가 있고 위층 한쪽이 박공을 앞으로 내민다.
import { MAT } from '../../gpu/materials.js';
import { norm } from '../../core/math.js';
import { FACE } from './kit.js';
import { Gable, deck, shingles, rafters } from './roof.js';
import { around, foundation, rubble, chimney, steps, stoneTint } from './stone.js';
import { story, gable, windowIn } from './walls.js';
import { makeStyle, cover, jetty, flash, spill } from './house.js';
import { lantern, hangingSign } from './iron.js';

const UP = [0, 1, 0], OUT = [0, 0, 1];

/** 아래층 벽의 허리까지 쌓은 돌. doors는 [u0, u1] 비울 자리다. */
function dado(k, L, y0, y1, gaps, st) {
  let from = 0; for (const [a, b] of [...gaps, [L, L]]) {
    if (a - from > 0.2) {
      k.use(MAT.plaster, [0.34, 0.32, 0.295], 0, 0.6); k.quad([from, y0, 0.012], [a, y0, 0.012], [a, y1, 0.012], [from, y1, 0.012]); rubble(k, from + 0.02, a - 0.02, y0, y1 - 0.03, 0.05, st, { mossy: 0.12, size: 1.08 });
      for (let u = from; u < a - 0.05;) { const w = Math.min(k.R.range(0.5, 0.9), a - u); k.use(MAT.slab, stoneTint(k.R, st, 1.08), 0.10); k.block([u + w / 2, y1 - 0.005, 0.005], [w / 2 - 0.004, 0.035, 0.085], FACE.T | FACE.F | FACE.B, { round: 0.016, irregular: 0.05 }); u += w; }
    } from = b;
  }
}

/** 골에서 밑판을 끊는 자리. 밑판은 너와보다 낮으므로 그만큼 더 들어가야 너와 밑이 비지 않는다. */
const under = (keep) => (x, y, z) => keep(x, y + 0.14, z);

/** 지붕 위의 작은 창집. 제 틀의 x가 앞(+z)을 본다. */
function dormer(k, main, x, z, w, h, st, out, lit) {
  const base = main.heightAt(x, z), y1 = base + h, half = w / 2, roof = new Gable({ x0: z - 2.6, x1: z, half, wallY: y1 + 0.06, pitch: 0.86, over: 0.20, verge: 0.22, sag: 0.02, flare: 0.03, seed: x + 20 }), back = z - (y1 + 0.1 - base) / main.tan;
  for (const s of [-1, 1]) { const X = x + s * half; k.use(MAT.planks, st.under.map((c) => c * 1.3), 0.2, 0.9); const i = k.count; for (const [a, b] of [[base - 0.1, z], [y1 + 0.1, z], [y1 + 0.1, back]]) k.v(X, a, b, s, 0, 0, a, b); if (s > 0) k.idx.push(i, i + 2, i + 1); else k.idx.push(i, i + 1, i + 2); }
  k.within([x - half, 0, z], [1, 0, 0], OUT, () => {
    k.use(MAT.plaster, st.plaster, 0.25); k.quad([0, base - 0.15, 0], [w, base - 0.15, 0], [w, y1 + 0.05, 0], [0, y1 + 0.05, 0]); gable(k, w, y1, (u) => { const p = roof.yE + (roof.run - Math.abs(u - half)) * roof.tan; return p - 0.02; }, { ...st, gable: 'boards' }, out);
    k.use(MAT.timber, st.wood); for (const u of [0.07, w - 0.07]) k.hewn([u, base - 0.1, 0], [u, y1 + 0.04, 0], 0.14, 0.14, OUT, { caps: 0 }); k.hewn([-0.02, y1, 0.012], [w + 0.02, y1, 0.012], 0.13, 0.13, OUT, {}); windowIn(k, { c: half, y: base + 0.17, w: w - 0.34, h: h - 0.26, lit, z: 0.085 }, st, out);
  });
  const keep = (px, y, pz) => { const p = k.point([px, y, pz]); return p[1] > main.heightAt(p[0], p[2]) - 0.05; }; k.within([x, 0, 0], OUT, [-1, 0, 0], () => cover(k, roof, st, 'shingle', { keep, valley: under(keep), ends: 2, mossy: 0.3 })); return (px, y, pz) => y > roof.heightAt(pz, x - px) + 0.03 || pz > z;
}

/** 열린 문틈으로 보이는 방. 빛은 화덕과 촛불의 자리에서 미리 구해 면에 입힌다. */
function hall(k, { x0, x1, z0, z1 }, F, H, door, st) {
  const fires = [[-2.3, F + 0.5, z0 + 0.5, 2.6], [1.7, F + 1.05, 0.9, 0.55], [-1.3, F + 1.05, -0.8, 0.55], [0.2, F + 2.05, -0.2, 0.9]], glow = (tone) => (_i, _j, x, y, z) => { const p = k.point([x, y, z]); let e = 0.02; for (const [a, b, c, s] of fires) e += (0.30 * s) / ((p[0] - a) ** 2 + (p[1] - b) ** 2 + (p[2] - c) ** 2 + 0.25); e = Math.min(1, e); k.paint(e * tone[0], e * tone[1], e * tone[2]); }; const W = x1 - x0, D = z1 - z0, grid = (o, x, z, w, h, tone, holes = []) => k.within(o, x, z, () => { k.use(MAT.room); const b = glow(tone), n = Math.round(w / 0.4) + 1, m = Math.round(h / 0.4) + 1; const us = [...new Set([...Array.from({ length: n }, (_, i) => (w * i) / (n - 1)), ...holes.flatMap((q) => [q[0], q[1]])])].sort((a, c) => a - c), ys = [...new Set([...Array.from({ length: m }, (_, i) => (h * i) / (m - 1)), ...holes.flatMap((q) => [q[2], q[3]])])].sort((a, c) => a - c); k.sheet(us, ys, holes, (u, y) => b(0, 0, u, y, 0)); });
  const wallTone = [1.0, 0.92, 0.80], dark = [0.50, 0.42, 0.34]; grid([x0, F, z1], [1, 0, 0], UP, W, D, dark); grid([x0, F + H, z0], [1, 0, 0], [0, -1, 0], W, D, dark); grid([x0, F, z0], [1, 0, 0], OUT, W, H, wallTone); grid([x0, F, z1], [0, 0, -1], [1, 0, 0], D, H, wallTone); grid([x1, F, z0], OUT, [-1, 0, 0], D, H, wallTone); grid([x1, F, z1], [-1, 0, 0], [0, 0, -1], W, H, wallTone, [[x1 - door.c - door.w / 2, x1 - door.c + door.w / 2, -0.1, door.h]]);
  const lit = (a, b, w, h, up, tone = 0.6) => { const p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; k.use(MAT.room); glow([tone, tone * 0.85, tone * 0.7])(0, 0, ...p); k.plank(a, b, w, h, up); };
  const shine = (tone) => { const g = glow([tone, tone * 0.85, tone * 0.7]); k.use(MAT.room); return (_i, _j, x, y, z) => g(0, 0, x, y, z); }, hearth = [[-3.3, 1.25, 0.55], [-1.3, 1.25, 0.55]];
  for (const [x, h, d] of hearth) for (let y = 0; y < h; y += 0.25) { const p = [x, F + y + 0.125, z0 + d / 2]; shine(0.75 + 0.2 * k.R.next())(0, 0, p[0], p[1], p[2] + 0.5); k.block(p, [0.24, 0.12, d / 2], FACE.ALL & ~FACE.K, { round: 0.03 }); } lit([-3.7, F + 1.36, z0 + 0.36], [-0.9, F + 1.36, z0 + 0.36], 0.6, 0.18, UP, 0.7); k.use(MAT.room, [0.02, 0.018, 0.015]); k.quad([-3.1, F, z0 + 0.04], [-1.5, F, z0 + 0.04], [-1.5, F + 1.3, z0 + 0.04], [-3.1, F + 1.3, z0 + 0.04]);
  for (const [x, h, r] of [[-2.5, 0.50, 0.10], [-2.28, 0.66, 0.12], [-2.06, 0.44, 0.09]]) { k.use(MAT.flame, [0.16, 0.13, 0.10]); k.lathe([x, F + 0.16, z0 + 0.34], [[r * 0.5, 0], [r, h * 0.25], [r * 0.6, h * 0.6], [0.004, h]], 8); } for (const z of [0.24, 0.42]) lit([-2.8, F + 0.12, z0 + z], [-1.8, F + 0.14, z0 + z], 0.13, 0.13, UP, 0.25);
  for (const [x, y, z] of [[1.0, 0, 0.5], [1.75, 0, 0.5], [2.5, 0, 0.5], [1.38, 0.62, 0.5], [2.12, 0.62, 0.5]]) { const front = shine(0.75); k.within([x, F + y + 0.36, z0 + z - 0.35], [1, 0, 0], OUT, () => { const c = (r) => (i, j, p) => { const a = (i / 18) * Math.PI * 2; p[0] = Math.cos(a) * r[j][0]; p[1] = Math.sin(a) * r[j][0]; p[2] = r[j][1]; p[3] = p[0]; p[4] = p[1]; }; k.patch(19, 5, c([[0.30, 0], [0.36, 0.4], [0.30, 0.8], [0.27, 0.8], [0.27, 0.76]]), front); k.patch(19, 2, c([[0.27, 0.76], [0.001, 0.76]]), front); }); }
  for (const x of [-2.4, -0.8, 0.8, 2.4]) lit([x, F + H - 0.1, z0], [x, F + H - 0.1, z1], 0.16, 0.2, UP, 0.35); for (const [x, z] of [[1.7, 0.9], [-1.3, -0.8]]) { lit([x - 0.8, F + 0.76, z], [x + 0.8, F + 0.76, z], 0.8, 0.06, UP, 1); for (const a of [-0.65, 0.65]) lit([x + a, F, z], [x + a, F + 0.74, z], 0.09, 0.6, OUT, 0.4); for (const a of [-0.65, 0.65]) lit([x - 0.8, F + 0.45, z + a], [x + 0.8, F + 0.45, z + a], 0.26, 0.05, UP, 0.8); k.use(MAT.plaster, [0.7, 0.62, 0.5]); k.lathe([x, F + 0.79, z], [[0.03, 0], [0.028, 0.16]], 8); k.use(MAT.flame, [0.5, 0.5, 0.5]); k.lathe([x, F + 0.95, z], [[0.004, 0], [0.012, 0.018], [0.008, 0.04], [0.001, 0.065]], 8); }
}

/** 툇마루: 널마루, 기둥과 까치발, 난간, 기댄 너와 지붕. */
function porch(k, x0, x1, z0, z1, F, ground, st, gate) {
  const { R } = k, beamY = F + 2.16; for (let x = x0; x < x1 - 0.02;) { const w = Math.min(R.range(0.16, 0.24), x1 - x); const f = R.range(0.80, 1.16); k.use(MAT.board, [0.36 * f, 0.33 * f, 0.30 * f], 0.06, 0.95); k.plank([x + w / 2, F - 0.03 + R.range(-0.004, 0.004), z0], [x + w / 2, F - 0.03 + R.range(-0.004, 0.004), z1 + 0.05 + R.range(-0.012, 0.012)], w - 0.008, 0.045, UP, { caps: 2 }); x += w; }
  k.use(MAT.timber, st.wood, 0.1); k.hewn([x0 - 0.03, F - 0.15, z1 - 0.06], [x1 + 0.03, F - 0.15, z1 - 0.06], 0.16, 0.2, UP, {}); for (const x of [x0 + 0.06, x1 - 0.06]) k.hewn([x, F - 0.15, z0], [x, F - 0.15, z1], 0.14, 0.19, UP, {}); let low = 0; for (const x of [x0, (x0 + x1) / 2, x1]) low = Math.min(low, ground(x, z1));
  for (const [o, x, z, L] of [[[x0 + 0.02, 0, z1 - 0.12], [1, 0, 0], OUT, x1 - x0 - 0.04], [[x1 - 0.12, 0, z1 - 0.12], [0, 0, -1], [1, 0, 0], z1 - z0 - 0.2], [[x0 + 0.12, 0, z0 + 0.05], OUT, [-1, 0, 0], z1 - z0 - 0.2]]) k.within(o, x, z, () => { k.use(MAT.plaster, [0.30, 0.28, 0.26], 0, 0.45); k.quad([0, low - 0.8, -0.03], [L, low - 0.8, -0.03], [L, F - 0.2, -0.03], [0, F - 0.2, -0.03]); rubble(k, 0, L, low - 0.12, F - 0.23, 0, st, { mossy: 0.4, floor: (u) => { const p = k.point([u, 0, 0]); return ground(p[0], p[2]); } }); });
  const posts = [x0 + 0.12, gate[0] - 0.13, gate[1] + 0.13, x1 - 0.12], pz = z1 - 0.12; for (const x of posts) { k.use(MAT.timber, st.wood, 0.06); k.hewn([x, F, pz], [x, beamY - 0.08, pz], 0.19, 0.19, OUT, { caps: 0, wane: 0.026, bend: R.bell() * 0.012 }); for (const s of [-1, 1]) { if ((s < 0 && x === posts[0]) || (s > 0 && x === posts[3])) continue; k.use(MAT.timber, st.wood); k.hewn([x + s * 0.06, beamY - 0.66, pz], [x + s * 0.56, beamY - 0.05, pz], 0.10, 0.12, [0, 0, 1], { bend: s * -0.07, caps: 0, seg: 0.12, wane: 0.018 }); } k.use(MAT.timber, st.wood); k.hewn([x, beamY + 0.10, z0 - 0.02], [x, beamY + 0.10, pz + 0.16], 0.13, 0.16, UP, { caps: 2 }); }
  k.use(MAT.timber, st.wood); k.hewn([x0 - 0.16, beamY, pz], [x1 + 0.16, beamY, pz], 0.2, 0.2, UP, { wane: 0.026 }); k.shield([(x0 + x1) / 2, beamY + 0.1, pz], [(x1 - x0) / 2 + 0.16, 0.2, 0.1]);
  for (const [a, b] of [[posts[0], posts[1]], [posts[2], posts[3]]]) { const l = a + 0.09, r = b - 0.09; k.use(MAT.timber, st.wood); k.hewn([l, F + 0.90, pz], [r, F + 0.90, pz], 0.12, 0.075, UP, { caps: 0 }); k.hewn([l, F + 0.16, pz], [r, F + 0.16, pz], 0.09, 0.08, UP, { caps: 0 }); const n = Math.round((r - l) / 0.17); for (let i = 1; i < n; i++) { const x = l + ((r - l) * i) / n; k.use(MAT.timber, st.wood); k.lathe([x, F + 0.19, pz], [[0.022, 0], [0.022, 0.10], [0.014, 0.13], [0.026, 0.24], [0.028, 0.30], [0.015, 0.42], [0.013, 0.47], [0.024, 0.55], [0.022, 0.68]], 8); } }
  const roof = new Gable({ x0, x1, zc: z0, half: pz - z0, wallY: beamY + 0.22, pitch: 0.345, over: 0.46, verge: 0.26, sag: 0.045, flare: 0.02, seed: 5 }); rafters(k, roof, 1, st, { full: true, gap: 0.6 }); deck(k, roof, 1, st); shingles(k, roof, 1, st, { mossy: 0.42 });
  const a = [], b = []; for (const [x, s] of [[roof.x0, -1], [roof.x1, 1]]) { roof.at(1, x - s * 0.02, -0.04, -0.08, a); roof.at(1, x - s * 0.02, roof.S, -0.08, b); k.use(MAT.board, st.trim, 0.1); k.plank(a, b, 0.034, 0.19, [0, roof.c, roof.s], { caps: 1, seg: 0.8 }); } k.use(MAT.board, st.trim, 0.1); k.plank([roof.x0, roof.ridgeY + 0.05, z0 + 0.05], [roof.x1, roof.ridgeY + 0.05, z0 + 0.05], 0.03, 0.16, [0, 0.93, -0.35], { caps: 3 });
}

export function inn(k, b, ground, out) {
  const { R } = k, hw = b.w / 2, hd = b.d / 2, st = makeStyle(R, { set: { wood: [0.31, 0.265, 0.195], plaster: [0.53, 0.475, 0.385], stone: [0.53, 0.485, 0.42], roof: [0.50, 0.455, 0.41], paint: [0.24, 0.33, 0.27], door: [0.33, 0.235, 0.16], boards: [0.36, 0.30, 0.25], pattern: 'curve', gable: 'frame', wear: 0.36, pane: 0, sash: [0.42, 0.35, 0.29] } }); let high = -Infinity; for (const x of [-hw, 0, hw]) for (const z of [-hd, 0, hd]) high = Math.max(high, ground(x, z));
  const F = high + 0.46, H1 = 2.95, H2 = 2.5, jet = 0.45, box = { x0: -hw, x1: hw, z0: -hd, z1: hd }, belt = F + 0.92, lit = () => R.next() < b.lit; foundation(k, box, F, ground, st, { mossy: 0.3, size: 1.1 });
  // 아래층: 허리까지 돌, 그 위는 골조
  const door = { kind: 'door', c: hw, y: F, w: 1.76, h: 2.14, double: true, ajar: 0.92 }, win = (c, w, h = 1.16, o = {}) => ({ kind: 'window', c, y: belt + 0.14, w, h, lit: lit(), ...o }), front = [win(1.75, 1.46, 1.16, { lit: true, shutters: 'open' }), win(5.35, 1.02, 1.1, { lit: true }), door, win(10.7, 1.02, 1.1, { lit: true }), win(14.2, 1.46, 1.16, { lit: true, shutters: 'open' })], side = (n) => Array.from({ length: n }, (_, i) => win(((i + 0.5) * b.d) / n + R.range(-0.15, 0.15), 1.0, 1.1, { shutters: R.next() < 0.6 ? 'open' : null })), rear = [win(2.4, 1.0), win(5.6, 0.8), win(9.6, 1.0), win(13.4, 0.8)];
  const lower = { front, right: side(3), left: side(3), back: rear }; around(k, box, (face, L) => { dado(k, L, F, belt, face === 'front' ? [[door.c - door.w / 2 - 0.13, door.c + door.w / 2 + 0.13]] : [], st); }); story(k, box, belt, F + H1, lower, st, out, { foot: belt - 0.3, sill: 0.16, bay: 1.35 });
  for (const [x, z] of [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]]) { let y = belt; while (y > F + 0.02) { const h = Math.min(R.range(0.2, 0.3), y - F), s = R.range(0.17, 0.24); k.use(MAT.slab, stoneTint(R, st, 1.06), 0.1); k.block([x - Math.sign(x) * (s - 0.07), y - h / 2, z - Math.sign(z) * (0.35 - s)], [s, h / 2 - 0.005, 0.42 - s], FACE.ALL & ~FACE.B, { round: 0.03, irregular: 0.05 }); y -= h; } }
  hall(k, { x0: -3.7, x1: 3.7, z0: -3.6, z1: hd - 0.17 }, F, H1 - 0.2, { ...door, c: 0 }, st); porch(k, -4.4, 4.4, hd + 0.04, hd + 2.25, F, ground, st, [-1.32, 1.32]); out.floors.push(...steps(k, 0, hd + 2.32, F - 0.05, ground, 2.5, st), { at: [0, hd + 1.15], half: [4.42, 1.17], y: F - 0.005 });
  // 위층
  const top = F + H1 + 0.24, up = { ...box, z1: hd + jet }, wx = 4.45, ww = 4.5; jetty(k, box, jet, F + H1, st, 0.50); const upper = (c, w = 0.98) => ({ kind: 'window', c, y: top + 0.78, w, h: 1.06, lit: lit(), shutters: R.next() < 0.62 ? 'open' : null });
  const st2 = { ...st, pattern: 'cross', wear: 0.30 }; story(k, up, top, top + H2, { front: [upper(1.5), upper(3.9), upper(6.4), upper(8.7), upper(15.25, 0.6)].map((w) => ({ ...w, shutters: w.c > 15 ? null : w.shutters })), right: [upper(2.2), upper(5.0), upper(7.7)], back: [upper(2.6), upper(7.6), upper(13)], left: [upper(1.9), upper(4.7), upper(7.6)] }, st2, out, { bay: 1.4 });
  const zc = jet / 2, roof = new Gable({ x0: -hw, x1: hw, zc, half: hd + jet / 2, wallY: top + H2 + 0.17, pitch: 0.83, over: 0.52, verge: 0.48, sag: 0.17, flare: 0.14, seed: b.seed });
  // 앞으로 내민 박공채
  const wz = hd + jet + 0.52, wing = { x0: wx - ww / 2, x1: wx + ww / 2, z0: hd - 0.6, z1: wz }, wst = { ...st, pattern: 'cross', wear: 0.26, gable: 'frame' }; for (let i = 0; i <= 8; i++) { const x = wing.x0 + 0.12 + ((ww - 0.24) * i) / 8; k.use(MAT.timber, st.wood, 0, 0.85); k.hewn([x, top - 0.13, hd + jet - 0.1], [x, top - 0.13, wz + R.range(0.03, 0.07)], 0.13, 0.19, UP, { caps: 2, wane: 0.022, shade: 0.48 }); }
  k.use(MAT.planks, st.under, 0, 0.6); k.quad([wing.x0, top - 0.03, wz], [wing.x0, top - 0.03, hd], [wing.x1, top - 0.03, hd], [wing.x1, top - 0.03, wz]); for (const x of [wing.x0 + 0.13, wing.x1 - 0.13]) { k.use(MAT.timber, st.wood); k.hewn([x, top - 1.02, hd + 0.1], [x, top - 0.2, wz - 0.06], 0.16, 0.17, OUT, { lift: -0.14, seg: 0.16, caps: 0, wane: 0.024 }); }
  story(k, wing, top, top + H2, { front: [{ kind: 'window', c: ww / 2, y: top + 0.76, w: 1.94, h: 1.18, lit: true }, { kind: 'window', c: 0.72, y: top + 0.86, w: 0.56, h: 1.0, lit: true }, { kind: 'window', c: ww - 0.72, y: top + 0.86, w: 0.56, h: 1.0, lit: true }], left: [], right: [] }, wst, out, { bay: 1.2 }); for (const [x0, x1, z] of [[-hw, hw, hd + jet], [wing.x0, wing.x1, wz]]) k.shield([(x0 + x1) / 2, (F + H1 + top + H2) / 2, (hd + z) / 2], [(x1 - x0) / 2, (top + H2 - F - H1) / 2, (z - hd) / 2]);
  const wroof = new Gable({ x0: 0.6, x1: wz, half: ww / 2, wallY: top + H2 + 0.17, pitch: 0.90, over: 0.44, verge: 0.42, sag: 0.04, flare: 0.10, seed: 91 }); k.within([wing.x0, 0, wz], [1, 0, 0], OUT, () => gable(k, ww, top + H2, (u) => { const p = wroof.yE + (wroof.run - Math.abs(u - ww / 2)) * wroof.tan; return p - 0.03; }, wst, out, { window: { w: 0.72, h: 0.86, lit: true } }));
  const above = (x, y, z) => { const p = k.point([x, y, z]); return p[1] > roof.heightAt(p[0], p[2]) - 0.05; }; k.within([wx, 0, 0], OUT, [-1, 0, 0], () => cover(k, wroof, st, 'shingle', { keep: above, valley: under(above), ends: 2, mossy: 0.26 }));
  const cuts = [(x, y, z) => y > wroof.heightAt(z, wx - x) + 0.03]; for (const [x, on] of [[-5.3, true], [-1.7, R.next() < 0.7]]) cuts.push(dormer(k, roof, x, hd - 0.35, 1.36, 1.22, st, out, on));
  // 박공벽과 굴뚝 두 개
  around(k, up, (face, L) => { if (face !== 'left' && face !== 'right') return; gable(k, L, top + H2, (u) => { const p = k.point([u, 0, 0]); return roof.heightAt(p[0] * 0.999, p[2]) - 0.05; }, st, out, { window: { w: 0.78, h: 0.92, lit: face === 'right' } }); });
  const stacks = [[-2.6, zc - 0.9, 0.52, 0.42], [5.6, zc - 1.5, 0.46, 0.40]]; for (const [x, z, a, c] of stacks) { out.chimneys.push(chimney(k, x, z, roof.heightAt(x, z) - 0.9, roof.ridgeY + 0.85, () => [a, c], st)); flash(k, roof, x, z, [a, c], st); cuts.push((px, _y, pz) => Math.abs(px - x) > a + 0.03 || Math.abs(pz - z) > c + 0.03); }
  const keep = (x, y, z) => cuts.every((f) => f(x, y, z)); cover(k, roof, st, 'shingle', { keep, valley: under(cuts[0]), mossy: 0.30 });
  // 등롱, 간판, 새어 나오는 빛
  for (const x of [-1.45, 1.45]) { const z = hd + 2.62; k.use(MAT.iron, [0.22, 0.20, 0.19]); k.rod([[x, F + 2.10, hd + 2.2], [x, F + 2.09, z - 0.04], [x, F + 2.05, z]], 0.012, 6); const f = lantern(k, x, F + 2.05, z, 1.12); out.lights.push({ pos: [f[0], f[1], f[2] + 0.02], radius: 9, color: [1, 0.52, 0.20], intensity: 3.6, size: 0.07 }); }
  k.within([7.62, 0, hd + jet], [1, 0, 0], OUT, () => hangingSign(k, 0, top + 0.62, 1.52, st)); { const f = lantern(k, 6.98, F + 2.45, hd + 0.42, 1.05); k.use(MAT.iron, [0.22, 0.20, 0.19]); k.rod([[6.98, F + 2.46, hd + 0.02], [6.98, F + 2.52, hd + 0.24], [6.98, F + 2.45, hd + 0.42]], 0.011, 6); out.lights.push({ pos: f, radius: 8, color: [1, 0.52, 0.20], intensity: 3.0, size: 0.07 }); }
  out.lights.push({ pos: [0.75, F + 1.75, 0.9], dir: norm([-0.30, -0.24, 1]), cosInner: 0.90, cosOuter: 0.70, radius: 15, color: [1, 0.50, 0.19], intensity: 60, size: 0.12, shadow: true });
  const bright = out.windows.filter((w) => w.lit && w.out[2] > 0.9 && w.at[1] < top && Math.abs(w.at[0]) > 5); for (const w of bright.slice(0, 2)) spill(out, w, 6, 8);
  out.solids.push({ at: [0, 0], half: [hw + 0.1, hd + 0.1], height: roof.ridgeY }); for (const s of [-1, 1]) out.solids.push({ at: [s * 2.88, hd + 2.13], half: [1.56, 0.12], height: F + 1.0, seeThrough: true }, { at: [s * 4.34, hd + 1.15], half: [0.10, 1.15], height: F + 1.0, seeThrough: true });
}
