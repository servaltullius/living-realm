// 목골조 벽. 기둥과 가로대와 가새, 그 사이의 회벽, 창과 문.
// 벽의 틀에서 짓는다. x는 벽을 따라, y는 위, z는 바깥이고 z = 0이 회벽의 겉이다.
import { MAT } from '../../gpu/materials.js';
import { noise2 } from '../../core/random.js';
import { FACE } from './kit.js';
import { around } from './stone.js';

const OUT = [0, 0, 1];
const vary = (R, c, s) => { const k = 1 + R.range(-s, s), w = R.range(-0.012, 0.012); return [c[0] * k + w, c[1] * k, c[2] * k - w]; };
const wood = (k, st, wear = 0, ao = 1) => k.use(MAT.timber, vary(k.R, st.wood, 0.14), wear, ao * (st.shade ?? 1));
/** 벽에 붙은 들보. 뒷면은 회벽에 묻혀 쌓지 않는다. proud는 회벽에서 나온 길이다. */
function stud(k, a, b, w, proud, o = {}) { const h = o.deep ?? 0.13, z = proud - h / 2 + k.R.range(-0.004, 0.004); k.hewn([a[0], a[1], z], [b[0], b[1], z], w, h, OUT, { back: false, caps: 0, ...o }); }
const peg = (k, x, y, z) => { k.use(MAT.endgrain, [0.34, 0.30, 0.26], 0, 0.9); k.knob(x, y, z - 0.004, 0.0135, 0.014); };

/** 격자선. 끊을 자리(cuts)는 꼭 지나고 간격은 step을 넘지 않는다. */
function lines(a, b, step, cuts = []) {
  const keys = [a, ...cuts.filter((c) => c > a + 0.01 && c < b - 0.01), b].sort((x, y) => x - y), out = [a];
  for (let i = 1; i < keys.length; i++) { const d = keys[i] - keys[i - 1]; if (d < 1e-4) continue; const n = Math.ceil(d / step); for (let j = 1; j <= n; j++) out.push(keys[i - 1] + (d * j) / n); }
  return out;
}
/** 회벽 한 장. foot은 땅에서 튄 흙이 묻기 시작하는 높이다(위층은 -Infinity). */
function render(k, L, y0, y1, holes, st, o = {}) {
  const seed = k.R.range(0, 500), foot = o.foot ?? -Infinity, c = vary(k.R, st.plaster, 0.05); k.use(MAT.plaster);
  k.sheet(lines(0, L, 0.27, holes.flatMap((h) => [h[0], h[1]])), lines(y0, y1, 0.27, holes.flatMap((h) => [h[2], h[3]])), holes, (u, y) => {
    const n = noise2(u * 0.55 + seed, y * 0.55), m = noise2(u * 1.9 + seed, y * 1.3 + 50), splash = Math.max(0, 1 - (y - foot) / 0.75), eave = Math.max(0, 1 - (y1 - y) / 0.5); let near = 0; for (const h of holes) near = Math.max(near, 1 - Math.hypot(Math.max(h[0] - u, u - h[1], 0), Math.max(h[2] - y, y - h[3], 0) * (y < h[2] ? 0.7 : 1.6)) / 0.45);
    const s = 1 + 0.09 * n + 0.05 * m - 0.30 * splash * (0.7 + 0.3 * m) - 0.10 * eave - 0.10 * near; k.paint(c[0] * s, c[1] * s * (1 - 0.05 * splash), c[2] * s * (1 - 0.14 * splash - 0.04 * near), Math.min(1, Math.max(0, st.wear * (0.62 + 0.75 * n) + 0.42 * splash * (0.6 + 0.6 * m) + 0.16 * near)), (1 - 0.35 * eave - 0.15 * splash) * (st.shade ?? 1));
  }, o.top ?? null);
}

// ── 창 ────────────────────────────────────────────────────────────────
/** 창 하나. o는 { c 가운데, y 밑변, w, h, lit, shutters }. 유리는 windows 목록에 자리를 남기고 나중에 한꺼번에 그린다. */
export function windowIn(k, o, st, out) {
  const { R } = k, { c, y, w, h } = o, x0 = c - w / 2, x1 = c + w / 2, y1 = y + h, d = -0.055, z = o.z ?? 0, jam = 0.055;
  wood(k, st, 0.05); for (const x of [x0 + jam / 2, x1 - jam / 2]) k.hewn([x, y, z - 0.03], [x, y1, z - 0.03], jam, 0.12, OUT, { caps: 0, wane: 0.007, rough: 0.5 }); k.hewn([x0, y1 - jam / 2, z - 0.03], [x1, y1 - jam / 2, z - 0.03], jam, 0.12, OUT, { caps: 0, wane: 0.007, rough: 0.5 });
  wood(k, st, 0.16); k.hewn([x0 - 0.09, y + 0.012, z + 0.035], [x1 + 0.09, y + 0.012, z + 0.035], 0.075, 0.20, OUT, { wane: 0.014, lift: 0 });
  // 여닫이 틀과 살
  const n = Math.max(1, Math.round((w - 0.1) / 0.46)), a = x0 + jam, span = (w - jam * 2) / n, yb = y + 0.05, yt = y1 - jam; for (let i = 1; i < n; i++) { wood(k, st); const x = a + span * i; k.hewn([x, yb - 0.02, z - 0.028], [x, yt + 0.01, z - 0.028], 0.058, 0.10, OUT, { caps: 0, wane: 0.008, rough: 0.5 }); }
  const tall = h > 0.98, mid = yb + (yt - yb) * 0.66; if (tall) { wood(k, st); k.hewn([a, mid, z - 0.032], [x1 - jam, mid, z - 0.032], 0.05, 0.09, OUT, { caps: 0, wane: 0.007, rough: 0.5 }); }
  k.use(MAT.board, st.sash, 0); for (let i = 0; i < n; i++) for (const [ya, ybb] of tall ? [[yb, mid - 0.025], [mid + 0.025, yt]] : [[yb, yt]]) { const l = a + span * i + (i ? 0.029 : 0), r = a + span * (i + 1) - (i < n - 1 ? 0.029 : 0), f = 0.026, q = z + d + 0.013; k.plank([l + f / 2, ya, q], [l + f / 2, ybb, q], f, 0.034, OUT, { back: false, caps: 0 }); k.plank([r - f / 2, ya, q], [r - f / 2, ybb, q], f, 0.034, OUT, { back: false, caps: 0 }); k.plank([l, ya + f / 2, q], [r, ya + f / 2, q], f, 0.032, OUT, { back: false, caps: 0 }); k.plank([l, ybb - f / 2, q], [r, ybb - f / 2, q], f, 0.032, OUT, { back: false, caps: 0 }); }
  // 유리는 그림자를 드리우지 않는다. 뒤를 막지 않으면 들어온 해가 집을 뚫고 뒤뜰에 떨어진다
  k.use(MAT.iron, [0.02, 0.02, 0.02]); k.quad([x0, y, z + d - 0.03], [x1, y, z + d - 0.03], [x1, y1, z + d - 0.03], [x0, y1, z + d - 0.03]);
  out.windows.push({ at: k.point([c, (yb + yt) / 2, z + d]), x: k.turn([1, 0, 0]), out: k.turn(OUT), w: w - jam * 2, h: yt - yb, lit: o.lit, seed: R.next(), pane: st.pane });
  if (o.shutters) for (const s of [-1, 1]) shutter(k, s < 0 ? x0 - 0.02 : x1 + 0.02, y + 0.02, w / 2 - 0.005, h - 0.03, s, o.shutters === 'closed' && s < 0 ? Math.PI - 0.06 : R.range(0.05, 0.34), st, z);
}
/** 경첩으로 매단 덧창. open은 벽에서 뜬 각이다. */
function shutter(k, x, y, w, h, side, open, st, z) {
  const { R } = k, c = Math.cos(open), s = Math.sin(open), n = Math.max(2, Math.round(w / 0.14)), t = 0.026, sag = R.range(-0.008, 0.008);
  k.within([x, y, z + 0.055], [side * c, 0, s], [-s * side, 0, c].map((q) => q * side), () => {
    const f = side; // 왼짝은 틀의 z가 벽 쪽을 보므로 겉을 뒤집는다
    for (let i = 0; i < n; i++) { const a = (w * i) / n + 0.003, b = (w * (i + 1)) / n - 0.003; k.use(MAT.board, vary(R, st.paint, 0.12), 0.08); k.plank([(a + b) / 2, R.range(-0.006, 0.006), 0], [(a + b) / 2, h + R.range(-0.008, 0.008) + sag, 0], b - a, t, OUT, { seg: 0.6 }); }
    k.use(MAT.board, vary(R, st.paint, 0.1).map((q) => q * 0.92), 0.05); for (const v of [0.17, 0.83]) k.plank([0.02, h * v + sag, f * 0.024], [w - 0.02, h * v + sag, f * 0.024], 0.085, 0.022, OUT, { seg: 0.6 }); k.plank([0.05, h * 0.22, f * 0.023], [w - 0.05, h * 0.78, f * 0.023], 0.075, 0.018, OUT, { seg: 0.6, caps: 0 });
    k.use(MAT.iron, [0.13, 0.118, 0.11], 0); for (const v of [0.17, 0.83]) { k.plank([-0.03, h * v + sag, f * 0.038], [w * 0.62, h * v + sag, f * 0.038], 0.030, 0.006, OUT, { rough: 0, wane: 0.002 }); for (const q of [0.12, 0.36, 0.58]) k.block([w * q, h * v + sag, f * 0.043], [0.007, 0.007, 0.005], FACE.ALL, { irregular: 0 }); }
  });
}

// ── 문 ────────────────────────────────────────────────────────────────
const STRAP = (l, w) => [[0, -w], [l * 0.55, -w * 0.72], [l * 0.80, -w * 0.5], [l * 0.86, -w * 1.25], [l * 0.95, -w * 0.9], [l * 1.04, 0], [l * 0.95, w * 0.9], [l * 0.86, w * 1.25], [l * 0.80, w * 0.5], [l * 0.55, w * 0.72], [0, w]];
/** 널문 한 짝. 경첩은 틀의 x = 0, 겉은 +z다. mirror면 경첩이 오른쪽에 있다. */
export function doorLeaf(k, w, h, st, o = {}) {
  const { R } = k, n = Math.max(3, Math.round(w / 0.19)), t = 0.05, cuts = [0]; for (let i = 1; i < n; i++) cuts.push((w * (i + R.range(-0.18, 0.18))) / n); cuts.push(w); const m = o.mirror ? -1 : 1;
  for (let i = 0; i < n; i++) { const a = cuts[i] + 0.003, b = cuts[i + 1] - 0.003; k.use(MAT.board, vary(R, st.door, 0.16), 0.10); k.plank([m * (a + b) / 2, R.range(0.004, 0.012), R.range(-0.003, 0.003)], [m * (a + b) / 2, h - R.range(0, 0.008), R.range(-0.003, 0.003)], b - a, t, OUT, { seg: 0.7, wane: 0.007 }); }
  k.use(MAT.board, st.door.map((c) => c * 0.8)); for (const v of [0.16, 0.5, 0.84]) k.plank([m * 0.04, h * v, -0.045], [m * (w - 0.04), h * v, -0.045], 0.13, 0.036, [0, 0, -1], {});
  const iron = () => k.use(MAT.iron, [0.15, 0.135, 0.125]); for (const v of [0.16, 0.84]) { iron(); const s = STRAP(w * 0.72, 0.026); k.within([0, h * v, t / 2 - 0.001], [1, 0, 0], OUT, () => { k.prism(m > 0 ? s : s.map(([a, b]) => [-a, b]).reverse(), 0, 0.008, 0.003); for (const q of [0.06, 0.22, 0.38, 0.54, 0.68]) k.knob(m * w * q, 0, 0.008, 0.010, 0.006); }); k.rod([[-m * 0.008, h * v - 0.05, t / 2 + 0.006], [-m * 0.008, h * v + 0.05, t / 2 + 0.006]], 0.013, 7); }
  for (const v of [0.28, 0.5, 0.72]) for (let i = 0; i < n; i++) k.knob(m * (cuts[i] + cuts[i + 1]) / 2, h * v, t / 2 - 0.002, 0.008, 0.006);
  const hx = m * (w - 0.11), hy = 1.02; k.prism([[hx - 0.03, hy - 0.10], [hx + 0.03, hy - 0.10], [hx + 0.034, hy + 0.05], [hx, hy + 0.085], [hx - 0.034, hy + 0.05]], t / 2, t / 2 + 0.006, 0.002); const ring = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; ring.push([hx + Math.sin(a) * 0.048, hy - 0.03 + Math.cos(a) * 0.048, t / 2 + 0.018 + 0.010 * Math.cos(a)]); } k.rod(ring, 0.007, 6); k.knob(hx, hy + 0.018, t / 2 + 0.006, 0.014, 0.02);
}
/** 문틀과 문. o는 { c, y 문턱 높이, w, h, ajar 열린 각, double, inside }. */
export function doorIn(k, o, st, out) {
  const { c, y, w, h } = o, x0 = c - w / 2, x1 = c + w / 2; const jamb = o.jamb ?? 0.13;
  wood(k, st, 0.10); for (const [x, s] of [[x0 - jamb / 2 + 0.02, 1], [x1 + jamb / 2 - 0.02, -1]]) k.hewn([x, y - 0.03, -0.02], [x, y + h + 0.02, -0.02], jamb, 0.20, OUT, { caps: 0, bend: s * 0.006, wane: 0.016 });
  wood(k, st, 0.05); k.hewn([x0 - jamb - 0.05, y + h + 0.075, -0.012], [x1 + jamb + 0.05, y + h + 0.075, -0.012], 0.17, 0.22, OUT, { lift: 0, bend: 0.012, wane: 0.020 });
  k.use(MAT.slab, [0.46, 0.43, 0.39], 0.05); k.block([c, y - 0.06, 0.0], [w / 2 + 0.05, 0.075, 0.17], FACE.T | FACE.F, { round: 0.025, irregular: 0.03 });
  const zd = -0.055, leaf = (hinge, ww, ajar, mirror) => { const m = mirror ? -1 : 1, a = ajar * m; k.within([hinge, y + 0.012, zd], [Math.cos(a), 0, -Math.sin(a)], [Math.sin(a), 0, Math.cos(a)], () => doorLeaf(k, ww, h - 0.022, st, { mirror })); };
  if (o.double) { leaf(x0 + 0.008, w / 2 - 0.012, o.ajar ?? 0, false); leaf(x1 - 0.008, w / 2 - 0.012, 0, true); } else leaf(x0 + 0.008, w - 0.016, o.ajar ?? 0, false);
  if (!o.ajar) { k.use(MAT.board, [0.05, 0.045, 0.04], 0, 0.2); k.quad([x0 - 0.05, y - 0.02, zd - 0.05], [x1 + 0.05, y - 0.02, zd - 0.05], [x1 + 0.05, y + h + 0.08, zd - 0.05], [x0 - 0.05, y + h + 0.08, zd - 0.05]); }
  out.doors.push({ at: k.point([c, y, 0.05]), out: k.turn(OUT) });
}

// ── 벽 ────────────────────────────────────────────────────────────────
/** 빈 칸 하나의 짜임. (a, b)는 기둥 사이, (y0, y1)은 가로대 사이다. */
function infill(k, a, b, y0, y1, st, lean) {
  const { R } = k, W = b - a, H = y1 - y0, mid = y0 + H * R.range(0.44, 0.52), t = () => R.range(0.115, 0.155); if (W < 0.34) return; const rail = (y, w = t()) => { wood(k, st); stud(k, [a - 0.03, y + R.range(-0.012, 0.012)], [b + 0.03, y + R.range(-0.012, 0.012)], w, 0.026); peg(k, a - 0.05, y, 0.048); peg(k, b + 0.05, y, 0.048); };
  const brace = (p, q, bend = 0, w = t()) => { wood(k, st); stud(k, p, q, w, 0.017, { bend, wane: 0.02 }); }; const L = lean > 0 ? [a, b] : [b, a];
  switch (st.pattern) {
    case 'curve': rail(mid); brace([L[0], y0 - 0.02], [L[1], y1 + 0.02], (lean > 0 ? 1 : -1) * W * 0.16, 0.15); break;
    case 'cross': rail(mid); if (W > 0.6 && W / (mid - y0) < 1.9) { brace([a, y0], [b, mid], 0.02, 0.10); brace([a, mid], [b, y0], 0.02, 0.10); } if (W > 0.9) { wood(k, st); const x = (a + b) / 2 + R.range(-0.04, 0.04); stud(k, [x, mid], [x, y1], t(), 0.024); } break;
    case 'stud': { const n = Math.max(1, Math.round(W / 0.46)); for (let i = 1; i < n; i++) { const x = a + (W * i) / n + R.range(-0.03, 0.03); wood(k, st); stud(k, [x, y0 - 0.02], [x + R.range(-0.02, 0.02), y1 + 0.02], R.range(0.11, 0.16), 0.028); } if (lean) brace([L[0], y0], [L[1], y1], (lean > 0 ? 1 : -1) * 0.05, 0.12); break; }
    case 'grid': { rail(y0 + H * 0.36); rail(y0 + H * 0.70); const x = (a + b) / 2; if (W > 0.8) { wood(k, st); stud(k, [x, y0], [x + R.range(-0.02, 0.02), y1], t(), 0.022); } break; }
    default: rail(mid); if (W > 0.55) brace([L[0], y0 - 0.02], [L[0] + (L[1] - L[0]) * Math.min(1, 1.15 / W), y1 + 0.02], (lean > 0 ? 1 : -1) * 0.03);
  }
}
/**
 * 벽 한 면을 짓는다. ops는 { kind 'window' | 'door', c, w, h, y } 목록이고 y는 벽 틀에서 잰 밑변 높이다.
 * 모서리 기둥은 두 벽이 함께 쓰므로 story가 세운다.
 */
export function wall(k, L, y0, y1, ops, st, out, o = {}) {
  const { R } = k, holes = ops.filter((p) => p.kind !== 'blank').map((p) => [p.c - p.w / 2, p.c + p.w / 2, p.y, p.y + p.h]); render(k, L, y0, y1, holes, st, { foot: o.foot });
  const doors = ops.filter((p) => p.kind === 'door').sort((a, b) => a.c - b.c), sill = o.sill ?? 0.21, plate = 0.19; let from = -0.04;
  for (const d of [...doors, null]) { const to = d ? d.c - d.w / 2 - 0.02 : L + 0.04; if (to - from > 0.1) { wood(k, st, o.foot > -100 ? 0.22 : 0.02); stud(k, [from, y0 + sill / 2 - 0.02], [to, y0 + sill / 2 - 0.02], sill, 0.045, { deep: 0.17, seg: 0.5, wane: 0.024, caps: 3 }); } if (d) from = d.c + d.w / 2 + 0.02; }
  wood(k, st); stud(k, [-0.04, y1 - plate / 2 + 0.01], [L + 0.04, y1 - plate / 2 + 0.01], plate, 0.043, { deep: 0.17, seg: 0.5, wane: 0.022, caps: 3 });
  // 기둥 자리
  const pw = () => R.range(0.15, 0.20), posts = [{ u: 0.11, w: 0.24, corner: true }, { u: L - 0.11, w: 0.24, corner: true }], put = (u) => { const w = pw(); if (posts.every((p) => Math.abs(p.u - u) > (p.w + w) / 2 + 0.04)) posts.push({ u, w }); };
  for (const p of ops) { const j = p.kind === 'door' ? 0.13 : 0; put(p.c - p.w / 2 - j - 0.082); put(p.c + p.w / 2 + j + 0.082); } posts.sort((a, b) => a.u - b.u); const holds = (a, b) => ops.find((p) => p.c > a.u && p.c < b.u), limit = o.bay ?? 1.55;
  for (let i = 0; i < posts.length - 1; i++) { const a = posts[i], b = posts[i + 1]; if (holds(a, b)) continue; const d = b.u - a.u, n = Math.ceil(d / limit); for (let j = 1; j < n; j++) posts.splice(++i, 0, { u: a.u + (d * j) / n + R.range(-0.05, 0.05), w: pw() }); }
  for (const p of ops) if (p.kind === 'window') windowIn(k, p, st, out); else if (p.kind === 'door') doorIn(k, p, st, out);
  const lo = y0 + sill - 0.03, hi = y1 - plate + 0.02; for (const p of posts) if (!p.corner) { wood(k, st, 0.04); stud(k, [p.u, lo - 0.02], [p.u + R.range(-0.012, 0.012), hi + 0.02], p.w, 0.036, { bend: R.bell() * 0.018, deep: 0.15 }); peg(k, p.u + 0.025, hi + 0.09, 0.052); peg(k, p.u - 0.03, lo - 0.10, 0.054); }
  for (let i = 0; i < posts.length - 1; i++) {
    const p = posts[i], q = posts[i + 1], a = p.u + p.w / 2, b = q.u - q.w / 2, op = holds(p, q); if (!op) { const side = (a + b) / 2 < L / 2 ? 1 : -1, edge = p.corner || q.corner; infill(k, a, b, lo, hi, st, edge || st.pattern !== 'stud' ? side : 0); continue; }
    if (op.kind === 'door') continue; const w = R.range(0.11, 0.14); wood(k, st, 0.05); stud(k, [a - 0.03, op.y - w / 2 - 0.02], [b + 0.03, op.y - w / 2 - 0.02], w, 0.030); wood(k, st); stud(k, [a - 0.03, op.y + op.h + w / 2], [b + 0.03, op.y + op.h + w / 2], w, 0.030); const y = op.y - w - 0.02, W = b - a; if (y - lo < 0.3) continue;
    if (st.pattern === 'cross' || st.pattern === 'curve') { const s = st.pattern === 'curve' ? 0.07 : 0.015; wood(k, st); stud(k, [a, lo], [b, y], 0.10, 0.016, { bend: s }); wood(k, st); stud(k, [a, y], [b, lo], 0.10, 0.018, { bend: s }); } else { const n = Math.max(1, Math.round(W / 0.5)); for (let j = 1; j < n; j++) { wood(k, st); const x = a + (W * j) / n; stud(k, [x, lo], [x, y], 0.12, 0.022); } }
  }
}

/** 한 층. 네 벽과 모서리 기둥. faces는 { front, right, back, left } 각각의 창과 문 목록이다. */
export function story(k, box, y0, y1, faces, st, out, o = {}) {
  around(k, box, (face, L) => { if (faces[face]) wall(k, L, y0, y1, faces[face], st, out, o); });
  for (const [x, z, sx, sz] of [[box.x0, box.z1, 1, -1], [box.x1, box.z1, -1, -1], [box.x1, box.z0, -1, 1], [box.x0, box.z0, 1, 1]]) { wood(k, st, 0.06); k.hewn([x + sx * 0.085, y0 + 0.05, z + sz * 0.085], [x + sx * 0.085, y1 + 0.02, z + sz * 0.085], 0.265, 0.265, OUT, { wane: 0.026, caps: 0, bend: k.R.bell() * 0.012 }); }
}

/** 세로 널벽. 널마다 너비와 길이와 빛깔이 다르고 사이로 어둠이 비친다. top(u)는 윗선, holes는 뚫린 곳이다. */
export function boards(k, L, y0, top, holes, st, o = {}) {
  const { R } = k, high = Math.max(top(0), top(L / 2), top(L)), z = o.z ?? 0.048, edges = holes.flatMap((h) => [h[0], h[1]]); k.use(MAT.board, [0.05, 0.045, 0.04], 0, 0.3); k.sheet(lines(0, L, 0.5, [L / 2, ...holes.flatMap((h) => [h[0], h[1]])]), lines(y0, high, 0.5, holes.flatMap((h) => [h[2], h[3]])), holes, () => {}, top);
  for (let u = 0.02; u < L - 0.02;) {
    let w = Math.min(R.range(0.14, 0.25), L - u); for (const e of edges) if (e > u + 0.01 && e < u + w + 0.06) w = e - u; const x = u + w / 2, t = Math.min(top(u + 0.01), top(u + w - 0.01)) - R.range(0, 0.012), q = holes.find((h) => x > h[0] && x < h[1]), lean = R.bell() * 0.008; u += w;
    for (const [a, b] of q ? [[y0, q[2]], [q[3], t]] : [[y0, t]]) { if (b - a < 0.08) continue; const damp = o.foot !== undefined ? 0.30 : 0.10; k.use(MAT.board, vary(R, st.boards, 0.20), damp * R.next(), st.shade ?? 1); k.plank([x, a - (a === y0 ? 0.06 + R.range(-0.03, 0.03) : 0), z + R.range(-0.004, 0.006)], [x + lean, b, z + R.range(-0.004, 0.006)], w - R.range(0.004, 0.014), 0.027, OUT, { back: false, caps: 1, seg: 0.8 }); if (b - a > 0.6) for (const v of [a + 0.10, b - 0.12]) { k.use(MAT.iron, [0.16, 0.14, 0.13]); k.knob(x + R.range(-0.03, 0.03), v, z + 0.012, 0.007, 0.004); } }
  }
}

/** 박공벽. 벽의 틀에서 roofline(u)까지 채운다. */
export function gable(k, L, y0, roofline, st, out, o = {}) {
  const { R } = k, c = L / 2, H = roofline(c) - y0, rise = (u) => roofline(u) - 0.05, slopeEnd = (y) => { let a = 0, b = c; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (rise(m) > y) b = m; else a = m; } return (a + b) / 2; };
  if (st.gable === 'boards') {
    boards(k, L, y0 - 0.04, rise, [], st);
  } else {
    render(k, L, y0 - 0.05, y0 + H, [], { ...st, wear: st.wear * 0.8 }, { top: rise });
    const tie = y0 + H * 0.44, e = slopeEnd(tie); wood(k, st); stud(k, [e, tie], [L - e, tie], 0.17, 0.038, { bend: 0.02 }); wood(k, st); stud(k, [c, tie], [c, y0 + H - 0.2], 0.16, 0.03);
    for (const s of [-1, 1]) { const f = slopeEnd(y0 + H * 0.9), a = s < 0 ? 0.03 : L - 0.03, b = s < 0 ? f : L - f; wood(k, st); stud(k, [a, y0 - 0.02], [b + -s * 0.05, y0 + H * 0.9 - 0.02], 0.17, 0.034, { seg: 0.6 }); for (const q of o.window ? [0.44] : [0.18, 0.44]) { wood(k, st); stud(k, [c + s * L * q * 0.62, y0 - 0.02], [c + s * L * q * 0.62, Math.min(tie, rise(c + s * L * q * 0.62) - 0.1)], 0.14, 0.026); } wood(k, st); stud(k, [c + s * L * 0.30, y0], [c + s * 0.10, tie], 0.13, 0.016, { bend: s * 0.05 }); }
  }
  if (o.window) windowIn(k, { c, y: y0 + H * 0.12, w: o.window.w, h: o.window.h, lit: o.window.lit, z: 0.075 }, st, out);
}
