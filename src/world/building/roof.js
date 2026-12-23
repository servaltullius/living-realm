// 박공지붕. 용마루는 지금 틀의 x축을 따라 눕고 앞(+z)과 뒤 두 면이 있다.
// 지붕 위의 모든 것(너와, 짚, 서까래, 박공널)은 Gable.at으로 자리를 물어 같이 처지고 같이 휜다.
import { MAT } from '../../gpu/materials.js';
import { noise2 } from '../../core/random.js';
import { norm } from '../../core/math.js';

export class Gable {
  /**
   * x0, x1은 벽의 양 끝, verge는 박공 쪽으로 내민 길이. half는 용마루에서 벽까지의 거리, over는 처마가 내민 거리다.
   * wallY는 벽 위에 지붕이 얹히는 높이, sag는 용마루가 처진 깊이, flare는 처마 끝이 들린 높이다.
   */
  constructor({ x0, x1, zc = 0, half, wallY, pitch, over, verge, sag = 0.08, flare = 0.10, rough = 1, seed }) {
    const tan = Math.tan(pitch);
    Object.assign(this, { x0: x0 - verge, x1: x1 + verge, wall0: x0, wall1: x1, zc, over, verge, sag, flare, rough, seed: seed * 37.7, c: Math.cos(pitch), s: Math.sin(pitch), run: half + over, yE: wallY - over * tan, tan });
    this.S = this.run / this.c; this.ridgeY = this.yE + this.run * tan; this.xm = (this.x0 + this.x1) / 2; this.hx = (this.x1 - this.x0) / 2; this.wallT = over / this.c;
  }
  sink(x, t) { const q = (x - this.xm) / this.hx, k = t < 0.9 ? 1 - t / 0.9 : 0; return this.flare * k * k - this.sag * (1 - q * q) * (0.2 + (0.8 * t) / this.S); }
  /** side 1은 앞면, -1은 뒷면. t는 처마에서 용마루로 오르는 길이, up은 지붕면에서 뜬 높이다. */
  at(side, x, t, up, p) {
    const n = this.rough * (0.026 * noise2(x * 0.55 + this.seed, t * 0.5 + side * 9) + 0.010 * noise2(x * 1.9 + this.seed, t * 1.7 + side * 9)), h = up + n;
    p[0] = x; p[1] = this.yE + t * this.s + this.sink(x, t) + h * this.c; p[2] = this.zc + side * (this.run - t * this.c + h * this.s); return p;
  }
  /** 그 자리 위의 지붕 높이. 지붕 바깥이면 -Infinity. */
  heightAt(x, z) { const t = (this.run - Math.abs(z - this.zc)) / this.c; return t < 0 || x < this.x0 || x > this.x1 ? -Infinity : this.yE + t * this.s + this.sink(x, t); }
}
/** side마다 면이 바깥을 보게 하는 patch의 i 순서. */
const across = (roof, side, i, n) => { const f = side > 0 ? i / (n - 1) : 1 - i / (n - 1); return roof.x0 + (roof.x1 - roof.x0) * f; };

/** 지붕 한 면을 카메라가 뚫지 못하는 판으로 알린다. lo와 hi는 지붕면에서 잰 판의 아래와 위다. */
function shield(k, roof, side, lo, hi) {
  const low = lo - roof.sag * 0.7, m = (low + hi) / 2, t = roof.S / 2; k.shield([roof.xm, roof.yE + t * roof.s + m * roof.c, roof.zc + side * (roof.run - t * roof.c + m * roof.s)], [roof.hx, (hi - low) / 2, t], [[1, 0, 0], [0, roof.c, side * roof.s], [0, roof.s, -side * roof.c]]);
}

/** 지붕널 밑판. 아래에서 보이는 널과, 너와 사이로 비치는 어두운 바닥이다. */
export function deck(k, roof, side, st, keep = null, lift = -0.03) {
  const cell = keep ? 0.22 : 0.85, t0 = 0, t1 = roof.S, nx = Math.max(3, Math.round((roof.x1 - roof.x0) / cell)), nt = Math.max(2, Math.round((t1 - t0) / cell));
  shield(k, roof, side, -0.18, 0.08); k.use(MAT.planks, st.under, 0, 0.72 * (st.shade ?? 1));
  k.patch(nx, nt, (i, j, p) => { const t = t1 + (t0 - t1) * (j / (nt - 1)); roof.at(side, across(roof, side, i, nx), t, lift - 0.012, p); p[3] = t; p[4] = p[0]; }, null, keep);
  k.use(MAT.shingle, [0.12, 0.11, 0.10], 0, 0.35);
  k.patch(nx, nt, (i, j, p) => { const t = t0 + (t1 - t0) * (j / (nt - 1)); roof.at(side, across(roof, side, i, nx), t, lift + 0.002, p); p[3] = p[0]; p[4] = t; }, null, keep);
}

const p3 = [0, 0, 0];
/** 한 장씩 겹친 너와. keep(x, y, z)가 거짓인 자리(골, 굴뚝)는 비운다. */
export function shingles(k, roof, side, st, o = {}) {
  const { R } = k, { expose = 0.175, keep = null, mossy = 0.3 } = o, long = expose * 2.15, a = [0, 0, 0], b = [0, 0, 0], e = [0, 0, 0]; const nz = roof.s * side, ny = roof.c; let row = 0; k.use(MAT.shingle);
  for (let t = -0.045; t < roof.S - 0.03; t += t < 0 ? 0.05 : expose, row++) {
    for (let x = roof.x0 - R.range(0, 0.08); x < roof.x1 - 0.03;) {
      let w = R.range(0.085, 0.205); if (x + w > roof.x1 + 0.03) w = roof.x1 + 0.03 - x; const xc = x + w / 2; x += w + R.range(0.002, 0.009); if (w < 0.04) continue;
      const slip = R.next() < 0.012 ? R.range(0.03, 0.09) : 0, t0 = t + R.range(-0.017, 0.017) - slip; roof.at(side, xc, t0, 0, a); if (keep && !keep(a[0], a[1], a[2])) continue; if (R.next() < 0.004) continue;
      roof.at(side, xc, Math.min(roof.S, t0 + long), 0, b); roof.at(side, xc + 0.2, t0, 0, e);
      let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]; let l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l; l = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]); let sx = (e[0] - a[0]) / l, sy = (e[1] - a[1]) / l, sz = (e[2] - a[2]) / l; const yaw = R.bell() * 0.045; sx += ux * yaw; sy += uy * yaw; sz += uz * yaw;
      const th = R.range(0.013, 0.024), curl = R.next() < 0.12 ? R.range(0.006, 0.022) : 0, top = 0.043 + R.range(-0.006, 0.008) + curl, tilt = R.bell() * 0.010, hw = (w / 2) * side, bow = R.bell() * 0.006;
      const shade = R.range(0.33, 0.60) * (0.86 + 0.28 * (0.5 + 0.5 * noise2(xc * 0.8 + 7, t * 0.8 + side * 5))), warm = R.range(-0.035, 0.045), moss = Math.max(0, mossy * (0.62 + 0.75 * noise2(xc * 0.55 + side * 40, t * 0.6)) + 0.16 * (1 - t / roof.S) + R.range(-0.12, 0.08)), c0 = st.roof[0] * shade * 2 + warm, c1 = st.roof[1] * shade * 2 + warm * 0.4, c2 = st.roof[2] * shade * 2 - warm * 0.4;
      const uo = R.range(0, 0.83), vo = R.range(0, 0.83), P = (q, s, h) => { p3[0] = q[0] + sx * hw * s; p3[1] = q[1] + ny * h + sy * hw * s; p3[2] = q[2] + nz * h + sz * hw * s; return p3; };
      // 윗면: 가운데가 조금 불룩하거나 오목하다
      const f = (th + 0.02) / long, tx = ux * f, ty = ny + uy * f, tz = nz + uz * f; const lh = top + tilt, rh = top - tilt, mh = top + bow, base = k.count;
      k.paint(c0, c1, c2, moss, 1); let q = P(a, -1, lh); k.v(q[0], q[1], q[2], tx - sx * side * 0.10, ty - sy * 0.10, tz - sz * 0.10, uo, vo); q = P(a, 0, mh); k.v(q[0], q[1], q[2], tx, ty, tz, uo + w / 2, vo); q = P(a, 1, rh); k.v(q[0], q[1], q[2], tx + sx * side * 0.10, ty + sy * 0.10, tz + sz * 0.10, uo + w, vo);
      k.paint(c0 * 0.8, c1 * 0.8, c2 * 0.8, moss, 0.5); q = P(b, -1, 0.009); k.v(q[0], q[1], q[2], tx, ty, tz, uo, vo + long); q = P(b, 0, 0.012); k.v(q[0], q[1], q[2], tx, ty, tz, uo + w / 2, vo + long); q = P(b, 1, 0.009); k.v(q[0], q[1], q[2], tx, ty, tz, uo + w, vo + long);
      k.idx.push(base, base + 1, base + 4, base, base + 4, base + 3, base + 1, base + 2, base + 5, base + 1, base + 5, base + 4);
      // 처마 쪽으로 드러난 끝동과 두 옆
      const cut = k.count; k.paint(c0 * 0.62, c1 * 0.60, c2 * 0.56, 0, 0.8); for (const [s, h] of [[-1, lh - th], [1, rh - th], [1, rh], [-1, lh]]) { q = P(a, s, h); k.v(q[0], q[1], q[2], -ux, -uy, -uz, uo + (s + 1) * w * 0.5, vo + h); } k.idx.push(cut, cut + 1, cut + 2, cut, cut + 2, cut + 3);
      // 밑판 끝을 넘어 올려다보이는 가장자리만 밑면을 쌓는다
      if (t < 0.45 || xc - roof.x0 < 0.25 || roof.x1 - xc < 0.25) { const d = k.count; k.paint(c0 * 0.5, c1 * 0.48, c2 * 0.44, 0, 0.45); for (const [e0, s, h, v0] of [[a, -1, lh - th, 0], [b, -1, -0.006, long], [b, 1, -0.006, long], [a, 1, rh - th, 0]]) { q = P(e0, s, h); k.v(q[0], q[1], q[2], -tx, -ty, -tz, uo + (s + 1) * w * 0.5, vo + v0); } k.idx.push(d, d + 1, d + 2, d, d + 2, d + 3); }
      k.paint(c0 * 0.6, c1 * 0.6, c2 * 0.58, 0, 0.6); for (const s of [-1, 1]) { const g = k.count, h = s < 0 ? lh : rh; q = P(a, s, h - th); k.v(q[0], q[1], q[2], sx * s * side, sy * s * side, sz * s * side, uo, vo); q = P(a, s, h); k.v(q[0], q[1], q[2], sx * s * side, sy * s * side, sz * s * side, uo + th, vo); q = P(b, s, 0.009); k.v(q[0], q[1], q[2], sx * s * side, sy * s * side, sz * s * side, uo + th, vo + long); if (s > 0) k.idx.push(g, g + 2, g + 1); else k.idx.push(g, g + 1, g + 2); }
    }
  }
}

/** 너와 지붕의 용마루를 덮는 널 두 줄. */
export function ridgeBoards(k, roof, st, keep = null) {
  const { R } = k; k.use(MAT.board, st.wood, 0.25);
  for (const side of [1, -1]) for (let x = roof.x0 - 0.02; x < roof.x1;) {
    const x2 = Math.min(roof.x1 + 0.02, x + R.range(1.4, 2.4)), a = [], b = [], up = [0, roof.c, roof.s * side]; const t = roof.S - 0.085, lift = side > 0 ? 0.072 : 0.060; roof.at(side, x, t, lift, a); roof.at(side, x2 - 0.012, t, lift, b);
    if (!keep || keep((a[0] + b[0]) / 2, a[1], a[2])) k.plank(a, b, 0.2, 0.032, up, { back: true, seg: 0.6 }); x = x2;
  }
}

/** 처마 밑으로 나온 서까래. full이면 용마루까지 간다(천장이 없는 곳). */
export function rafters(k, roof, side, st, o = {}) {
  const { R } = k, { full = false, gap = 0.62, keep = null } = o, n = Math.round((roof.wall1 - roof.wall0) / gap), up = [0, roof.c, roof.s * side], a = [], b = [];
  for (let i = 0; i <= n; i++) {
    const x = roof.wall0 + 0.06 + ((roof.wall1 - roof.wall0 - 0.12) * i) / n + R.range(-0.03, 0.03), t = full ? roof.S - 0.02 : roof.wallT + 0.22; roof.at(side, x, 0.03 + R.range(-0.02, 0.03), -0.095, a); if (keep && !keep(a[0], a[1], a[2])) continue; roof.at(side, x, t, -0.095, b);
    k.use(MAT.timber, st.wood, 0, 0.85 * (st.shade ?? 1)); k.hewn(a, b, 0.10, 0.15, up, { caps: 1, seg: 0.8, bend: 0, wane: 0.014 });
  }
}

/** 박공 끝의 널과 벽 밖으로 나온 도리 끝. ends는 1 왼쪽(x0), 2 오른쪽(x1)의 합이다. */
export function verges(k, roof, st, ends = 3, o = {}) {
  const { R } = k, a = [], b = [];
  for (const [bit, x, w, sgn] of [[1, roof.x0, roof.wall0, -1], [2, roof.x1, roof.wall1, 1]]) {
    if (!(ends & bit)) continue;
    if (!o.thatch) for (const side of [1, -1]) for (const [t0, t1] of [[-0.05, 0.86], [0.84, roof.S - 0.03]]) { k.use(MAT.board, st.trim, 0.12); roof.at(side, x - sgn * 0.022, t0, -0.085, a); roof.at(side, x - sgn * 0.022, t1, -0.085, b); if (t0 > 0) b[2] -= side * 0.02; k.plank(a, b, 0.036, 0.215, [0, roof.c, roof.s * side], { seg: 0.7, caps: t0 < 0 ? 1 : 0 }); }
    for (const [side, t] of [[1, roof.wallT], [-1, roof.wallT], [1, roof.wallT + (roof.S - roof.wallT) * 0.52], [-1, roof.wallT + (roof.S - roof.wallT) * 0.52], [1, roof.S - 0.10]]) {
      roof.at(side, w, t, -0.27, a); const ridge = t > roof.S - 0.2, z = ridge ? roof.zc : a[2]; k.use(MAT.timber, st.wood, 0, 0.9); k.hewn([w - sgn * 0.1, a[1], z], [x - sgn * R.range(0.05, 0.075), a[1] + 0.01, z], 0.17, 0.19, [0, 1, 0], { caps: 2, shade: 0.5 });
    }
  }
}

// ── 짚 ────────────────────────────────────────────────────────────────
/** 두껍게 이은 짚 지붕. */
export function thatch(k, roof, st, o = {}) {
  const { R } = k, th = o.thick ?? 0.42, seed = roof.seed, W = roof.x1 - roof.x0, nx = Math.ceil(W / 0.115), nt = Math.ceil(roof.S / 0.125), rows = nt * 2 + 1, q = [0, 0, 0], q2 = [0, 0, 0];
  const swell = (x, t, side) => 0.045 * noise2(x * 1.15 + seed, t * 0.9 + side * 7) + 0.018 * noise2(x * 4.3 + seed, t * 2.1 + side * 7) + 0.009 * noise2(x * 13 + seed, t * 4.5 + side * 7);
  const round = (x) => { const d = Math.min(x - roof.x0, roof.x1 - x) / 0.22; return d >= 1 ? 1 : 0.70 + 0.30 * Math.sqrt(Math.max(0, 1 - (1 - d) * (1 - d))); };
  const courses = (x, t) => { const f = t / 0.46 + 0.35 * noise2(x * 0.8 + seed, 77); return 0.020 * (1 - (f - Math.floor(f))); };
  const skin = (side, x, t, p) => { const e = Math.max(0, 1 - Math.max(t, 0) / 0.22); return roof.at(side, x, t, (th * (1 - 0.22 * e * e) + swell(x, t, side) + courses(x, t)) * round(x), p); };
  const straw = (x, t, side, shade) => { const n = noise2(x * 0.7 + seed, t * 0.6 + side * 3), m = Math.max(0, (o.mossy ?? 0.3) * (0.7 + 0.9 * noise2(x * 0.5 + side * 21 + seed, t * 0.45)) + 0.10 * (1 - t / roof.S)); const s = shade * (0.94 + 0.16 * n); k.paint(st.roof[0] * s, st.roof[1] * s, st.roof[2] * s, m, 1); };
  for (const side of [1, -1]) shield(k, roof, side, 0, th);
  // 겉: 앞 처마에서 용마루를 넘어 뒤 처마까지
  const shell = (side, h, x, p) => {
    if (h === nt) { skin(1, x, roof.S, q); skin(-1, x, roof.S, q2); p[0] = x; p[1] = (q[1] + q2[1]) / 2 + th * 0.30; p[2] = roof.zc; return p; }
    const t = (h / nt) * roof.S; skin(side, x, t, p); if (roof.S - t < 0.3) p[1] += 0.05 * (1 - (roof.S - t) / 0.3); return p;
  }, at = (j) => (j <= nt ? [1, j] : [-1, rows - 1 - j]);
  k.use(MAT.thatch).patch(nx + 1, rows, (i, j, p) => { const x = roof.x0 + (W * i) / nx, [side, h] = at(j), t = (h / nt) * roof.S; shell(side, h, x, p); p[3] = x; p[4] = side > 0 ? t : 2 * roof.S - t; }, (i, j, x) => { const [side, h] = at(j); straw(x, (h / nt) * roof.S, side, 1); });
  // 처마의 자른 면과 밑면
  const lip = [[0.62, -0.02], [0.05, -0.015], [-0.075, 0.045], [-0.095, 0.13], [-0.06, 0.22], [0, null]];
  const brow = (side, x, j, p) => { const [t, up] = lip[j]; if (up === null) skin(side, x, 0, p); else roof.at(side, x, t + 0.03 * noise2(x * 2.3 + seed, j * 0.6 + side * 5) * (j > 1 ? 1 : 0), up + (j > 1 ? 0.5 * swell(x, 0, side) : 0), p); p[3] = x; p[4] = j * 0.09 + (j ? 0.5 : 0); return p; };
  for (const side of [1, -1]) for (const [x, sgn] of [[roof.x1, 1], [roof.x0, -1]]) k.use(MAT.thatchEnd, st.roof, 0.05).patch(lip.length, 2, (i, j, p) => { const n = side * sgn > 0 ? i : lip.length - 1 - i; brow(side, x, n, p); if (!j) { roof.at(side, x, 0.10, 0.12, q); for (let c = 0; c < 3; c++) p[c] = q[c] + (p[c] - q[c]) * 0.04; p[0] += sgn * 0.012; } p[3] = n * 0.08; p[4] = j * 0.15; });
  for (const side of [1, -1]) k.use(MAT.thatchEnd).patch(nx + 1, lip.length, (i, j, p) => brow(side, across(roof, side, i, nx + 1), j, p), (i, j) => k.paint(st.roof[0], st.roof[1], st.roof[2], 0.05, [0.4, 0.55, 0.8, 1, 1, 1][j]));
  // 박공 쪽 자른 면. 위 모서리는 겉면의 점을 그대로 쓰고, 아래 끝은 밑판 안으로 말아 넣어 틈이 없게 한다
  const rim = [0, 0, 0];
  for (const side of [1, -1]) for (const [x, sgn] of [[roof.x1, 1], [roof.x0, -1]]) k.use(MAT.thatchEnd, st.roof, 0.06).patch(nt + 2, 6, (i, j, p) => {
    const h = (side * sgn > 0 ? i : nt + 1 - i) - 1, t = h < 0 ? -0.05 : (h / nt) * roof.S, b = Math.max(0, j - 1) / 4, belly = Math.sin(Math.PI * b); shell(side, Math.max(0, h), x, rim); roof.at(side, x, t, j ? -0.070 : -0.030, q2); if (h === nt) q2[2] = roof.zc;
    p[0] = j ? x + sgn * belly * (0.05 + 0.016 * noise2(t * 3 + seed, b * 2)) : x - sgn * 0.10; p[1] = q2[1] + (rim[1] - q2[1]) * b; p[2] = q2[2] + (rim[2] - q2[2]) * b; p[3] = t; p[4] = b * th;
  });
  // 용마루를 덮은 두 번째 켜. 아랫단을 물결로 자르고 개암나무 가지로 눌렀다
  const drop = (x) => 0.60 + 0.085 * Math.abs(Math.sin((x - roof.x0) * 3.6)) + 0.02 * noise2(x * 5, seed), cap = 0.075, nr = 13;
  const crest = (x, j, thick, p) => {
    const side = j <= 6 ? 1 : -1, h = j <= 6 ? j : nr - 1 - j, t = h === 0 ? roof.S - drop(x) : roof.S - drop(x) * (1 - (h - 1) / 5), lift = thick * (h === 0 ? 0 : h === 1 ? cap * 0.8 : cap); const xs = Math.min(roof.x1 - 0.001, Math.max(roof.x0 + 0.001, x));
    if (h === 6) { skin(1, xs, roof.S, q); skin(-1, xs, roof.S, q2); p[1] = (q[1] + q2[1]) / 2 + th * 0.30 + thick * cap * 1.25; p[2] = roof.zc; } else { skin(side, xs, t, p); p[1] += lift * roof.c + (roof.S - t < 0.3 ? 0.05 * (1 - (roof.S - t) / 0.3) : 0); p[2] += lift * roof.s * side; } p[0] = x; p[3] = x + 0.4; p[4] = side > 0 ? t : 2 * roof.S - t;
  };
  k.use(MAT.thatch).patch(nx * 2 + 1, nr, (i, j, p) => crest(roof.x0 - 0.015 + ((W + 0.03) * i) / (nx * 2), j, 1, p), (i, j, x) => { const h = j <= 6 ? j : nr - 1 - j; straw(x, roof.S - 0.3, j <= 6 ? 1 : -1, h === 0 ? 0.62 : 1.10); });
  for (const [x, sgn] of [[roof.x1 + 0.015, 1], [roof.x0 - 0.015, -1]]) k.use(MAT.thatchEnd, st.roof, 0.06).patch(nr, 2, (i, j, p) => { crest(x, sgn > 0 ? i : nr - 1 - i, j ? 1 : -1.2, p); p[3] = i * 0.1; p[4] = j * 0.12; });
  const pin = (side, x, t, h, p = []) => { const xs = Math.min(roof.x1 - 0.02, Math.max(roof.x0 + 0.02, x)); skin(side, xs, t, p); p[1] += h * roof.c; p[2] += h * roof.s * side; return p; };
  k.use(MAT.timber, [0.62, 0.50, 0.36], 0, 0.9);
  for (const side of [1, -1]) {
    for (const d of [0.20, 0.47]) { const line = []; for (let x = roof.x0 + 0.03; x < roof.x1 - 0.02; x += Math.min(x - roof.x0, roof.x1 - x) < 0.3 ? 0.06 : 0.28) line.push(pin(side, x, roof.S - d, cap + 0.014)); k.rod(line, 0.011, 4); }
    const step = 0.27; for (let x = roof.x0 + 0.20, z = 0; x + step < roof.x1 - 0.18; x += step, z++) for (const f of [z & 1, 1 - (z & 1)]) k.rod([pin(side, x, roof.S - (f ? 0.47 : 0.20), cap + 0.022), pin(side, x + step, roof.S - (f ? 0.20 : 0.47), cap + 0.022)], 0.009, 4);
  }
  // 삐져나온 올
  k.use(MAT.thatch); const n = [0, 0, 0], d = [0, 0, 0]; const tint = () => { const s = R.range(0.55, 1.25); k.paint(st.roof[0] * s * 1.05, st.roof[1] * s, st.roof[2] * s * 0.95, 0, 0.9); };
  for (const side of [1, -1]) {
    for (let i = W * 75; i > 0; i--) { const x = R.range(roof.x0 + 0.02, roof.x1 - 0.02), b = R.next(); roof.at(side, x, -0.075 + 0.04 * b * b, 0.03 + 0.24 * b, q); tint(); d[0] = R.bell() * 0.45; d[1] = -roof.s - 0.25 + R.bell() * 0.35; d[2] = side * roof.c; k.wisp(q, norm(d), R.range(0.03, 0.12), R.range(0.004, 0.008), [0, 0.35, side * 0.93]); }
    for (let i = W * roof.S * 26; i > 0; i--) { const x = R.range(roof.x0, roof.x1), t = R.range(0.05, roof.S - 0.7); skin(side, x, t, q); tint(); n[0] = 0; n[1] = roof.c; n[2] = roof.s * side; d[0] = R.bell() * 0.5; d[1] = -roof.s + 0.16; d[2] = roof.c * side + 0.12 * side; q[1] += 0.002; k.wisp(q, norm(d), R.range(0.05, 0.16), R.range(0.004, 0.008), n); }
    for (const [x, sgn] of [[roof.x1, 1], [roof.x0, -1]]) for (let i = roof.S * 60; i > 0; i--) { const t = R.range(0, roof.S), b = R.next(); roof.at(side, x + sgn * 0.03, t, 0.02 + b * 0.27, q); tint(); d[0] = sgn; d[1] = -0.5 + R.bell() * 0.5; d[2] = R.bell() * 0.6; k.wisp(q, norm(d), R.range(0.03, 0.09), R.range(0.004, 0.008), [sgn * 0.93, 0.35, 0]); }
    for (let i = W * 34; i > 0; i--) { const x = R.range(roof.x0, roof.x1); pin(side, x, roof.S - drop(x) + 0.01, cap * 0.7, q); tint(); d[0] = R.bell() * 0.35; d[1] = -roof.s; d[2] = roof.c * side; k.wisp(q, norm(d), R.range(0.03, 0.09), R.range(0.004, 0.008), [0, roof.c, roof.s * side]); }
  }
}
