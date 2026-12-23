// 건물을 짓는 손. 들보, 막돌, 벽, 널처럼 조금씩 어긋난 모양을 쌓는다.
// 좌표는 그때그때의 틀(within)을 따른다. 벽의 틀은 x가 벽을 따라, y가 위, z가 바깥이다.
import { MeshBuilder } from '../../gpu/mesh.js';
import { MAT } from '../../gpu/materials.js';
import { noise2 } from '../../core/random.js';
import { cross, norm, sub } from '../../core/math.js';

const STRIDE = 9; // 꼭짓점 하나의 32비트 칸 수(mesh.js의 36바이트)
const byte = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
/** block의 여섯 면. 보이는 면만 쌓는다. */
export const FACE = { R: 1, L: 2, T: 4, B: 8, F: 16, K: 32, ALL: 63 };

export class Kit extends MeshBuilder {
  constructor(random) {
    super();
    this.R = random; this.xf = null; this.tmp = new Float64Array(5 * 4096); this.out = new Float64Array(5); this.shields = [];
    this.use(MAT.timber);
  }

  // ── 붓과 틀 ─────────────────────────────────────────────────────────
  /** 색은 0.5가 원래 색이고, wear는 낡은 정도(벗겨짐, 이끼)다. */
  use(mat, color = [0.5, 0.5, 0.5], wear = 0, ao = 1) { this.mat = mat; return this.paint(color[0], color[1], color[2], wear, ao); }
  paint(r, g, b, wear = 0, ao = 1) {
    this.rgba = (byte(r) | (byte(g) << 8) | (byte(b) << 16) | (byte(wear) << 24)) >>> 0; this.aoi = (ao < 0 ? 0 : ao) * 32767;
    return this;
  }
  /** 원점 o와 두 축으로 정한 틀 안에서 fn을 부른다. y축은 z와 x에서 나온다. */
  within(o, x, z, fn) {
    const y = cross(z, x), keep = this.xf, p = this.point(o), a = this.turn(x), b = this.turn(y), c = this.turn(z);
    this.xf = [...a, ...b, ...c, ...p];
    fn(); this.xf = keep;
  }
  /** 지금 틀의 자리와 방향을 건물 좌표로 바꾼다. */
  point(p) { const m = this.xf; return m ? [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]] : [...p]; }
  turn(d) { const m = this.xf; return m ? [m[0] * d[0] + m[3] * d[1] + m[6] * d[2], m[1] * d[0] + m[4] * d[1] + m[7] * d[2], m[2] * d[0] + m[5] * d[1] + m[8] * d[2]] : [...d]; }

  /** 머리 위나 벽 밖으로 내민 덩어리를 카메라가 뚫지 못하게 알린다. 사람의 걸음은 막지 않는다. axes는 half를 재는 세 방향이다. */
  shield(center, half, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { this.shields.push({ center: this.point(center), half, axes: axes.map((a) => this.turn(a)) }); }

  grow() {
    this.cap *= 2;
    const nb = new ArrayBuffer(this.cap * STRIDE * 4);
    new Uint8Array(nb).set(new Uint8Array(this.buf));
    this.buf = nb; this.f = new Float32Array(nb); this.i16 = new Int16Array(nb); this.u8 = new Uint8Array(nb); this.u32 = new Uint32Array(nb);
  }
  v(x, y, z, nx, ny, nz, u, w) {
    const m = this.xf;
    if (m) {
      const a = x, b = y, c = z, d = nx, e = ny, g = nz;
      x = m[0] * a + m[3] * b + m[6] * c + m[9]; y = m[1] * a + m[4] * b + m[7] * c + m[10]; z = m[2] * a + m[5] * b + m[8] * c + m[11];
      nx = m[0] * d + m[3] * e + m[6] * g; ny = m[1] * d + m[4] * e + m[7] * g; nz = m[2] * d + m[5] * e + m[8] * g;
    }
    if (this.count === this.cap) this.grow();
    const o = this.count * STRIDE, h = o * 2 + 6, f = this.f, s = this.i16, lo = this.min, hi = this.max;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; s[h] = nx * 32767; s[h + 1] = ny * 32767; s[h + 2] = nz * 32767; s[h + 3] = this.aoi;
    f[o + 5] = u; f[o + 6] = w; this.u32[o + 7] = this.rgba; this.u32[o + 8] = this.mat;
    if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
    return this.count++;
  }
  vertex(p, n, uv) { return this.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]); }

  // ── 굽은 면 ─────────────────────────────────────────────────────────
  /** nu x nv 점으로 이은 면. P(i, j, out)이 자리와 무늬 좌표 [x, y, z, u, v]를 쓴다. 바깥은 (i 방향) x (j 방향)이다. keep(x, y, z)가 거짓인 칸은 비운다. */
  patch(nu, nv, P, brush = null, keep = null) {
    const n = nu * nv; if (this.tmp.length < n * 5) this.tmp = new Float64Array(n * 5);
    const t = this.tmp, o = this.out, base = this.count;
    for (let j = 0, k = 0; j < nv; j++) for (let i = 0; i < nu; i++, k += 5) { P(i, j, o); t[k] = o[0]; t[k + 1] = o[1]; t[k + 2] = o[2]; t[k + 3] = o[3]; t[k + 4] = o[4]; }
    for (let j = 0, k = 0; j < nv; j++) for (let i = 0; i < nu; i++, k += 5) {
      let x = 0, y = 0, z = 0; for (let r = 0; r < 3 && !(x || y || z); r++) { // 이웃과 한자리에 모인 끝에서는 한 칸 안쪽의 방향을 쓴다
        const u = k + 5 * nu * Math.min(r, nv - 1) * (j < nv / 2 ? 1 : -1), v = k + 5 * Math.min(r, nu - 1) * (i < nu / 2 ? 1 : -1), a = i ? u - 5 : u, b = i < nu - 1 ? u + 5 : u, c = j ? v - nu * 5 : v, d = j < nv - 1 ? v + nu * 5 : v;
        const ax = t[b] - t[a], ay = t[b + 1] - t[a + 1], az = t[b + 2] - t[a + 2], bx = t[d] - t[c], by = t[d + 1] - t[c + 1], bz = t[d + 2] - t[c + 2]; x = ay * bz - az * by; y = az * bx - ax * bz; z = ax * by - ay * bx;
      }
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      if (brush) brush(i, j, t[k], t[k + 1], t[k + 2]);
      this.v(t[k], t[k + 1], t[k + 2], x * l, y * l, z * l, t[k + 3], t[k + 4]);
    }
    const q = this.idx;
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const a = base + j * nu + i, d = a + nu, e = (j * nu + i) * 5, g = e + nu * 5 + 5; if (keep && !keep((t[e] + t[g]) / 2, (t[e + 1] + t[g + 1]) / 2, (t[e + 2] + t[g + 2]) / 2)) continue; q.push(a, a + 1, d + 1, a, d + 1, d); }
  }

  /**
   * 벽 한 장. us와 ys는 격자선, holes는 [u0, u1, y0, y1] 뚫린 곳, top(u)는 박공처럼 기운 윗선이다.
   * brush(u, y)가 자리마다 색과 낡음을 정한다.
   */
  sheet(us, ys, holes, brush, top = null) {
    const { R } = this, s = R.range(0, 300), uo = R.range(0, 4), nu = us.length, base = this.count;
    const bump = (u, y) => 0.013 * noise2(u * 0.9 + s, y * 0.9) + 0.006 * noise2(u * 3.1 + s, y * 3.1 + 40);
    for (const y0 of ys) for (const u of us) {
      const y = top ? Math.min(y0, top(u)) : y0, z = bump(u, y), dx = (bump(u + 0.05, y) - z) / 0.05, dy = (bump(u, y + 0.05) - z) / 0.05, l = 1 / Math.sqrt(1 + dx * dx + dy * dy);
      brush(u, y); this.v(u, y, z, -dx * l, -dy * l, l, u + uo, y);
    }
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const u = (us[i] + us[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      if (holes.some((h) => u > h[0] && u < h[1] && y > h[2] && y < h[3])) continue;
      if (top && ys[j] >= top(us[i]) && ys[j] >= top(us[i + 1])) continue;
      const a = base + j * nu + i, d = a + nu; this.idx.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }

  // ── 나무 ────────────────────────────────────────────────────────────
  /**
   * 자귀로 깎은 들보. a에서 b까지, w는 옆 너비, h는 up 쪽 두께다. 모서리가 고르지 않게 깎이고 조금 휜다.
   * back이 false면 벽에 붙은 뒷면을 빼고, caps는 1 앞 끝, 2 뒤 끝의 합이다. shade는 끝동의 밝기다.
   */
  hewn(a, b, w, h, up, o = {}) {
    const { R } = this, { bend = 0, lift = 0, wane = 0.016, rough = 1, back = true, caps = 3, seg = 0.42, shade = 0.42, taper = 1 } = o;
    const zx = b[0] - a[0], zy = b[1] - a[1], zz = b[2] - a[2], len = Math.hypot(zx, zy, zz), dz = [zx / len, zy / len, zz / len]; const dx = norm(cross(up, dz)), dy = cross(dz, dx);
    const n = Math.max(1, Math.round(len / seg)), s = R.range(0, 400), uo = R.range(0, 1.25), vo = R.range(0, 1.25), strips = back ? 8 : 5, base = this.count, tw = rough * 0.012 * R.bell(); const px = new Float64Array(16), first = [], last = [];
    const C = Math.SQRT1_2, NX = [1, C, 0, -C, -1, -C, 0, C], NY = [0, C, 1, C, 0, -C, -1, -C];
    for (let i = 0; i <= n; i++) {
      const t = i / n, l = t * len, arc = Math.sin(Math.PI * t), k = 1 + (taper - 1) * t; const ox = bend * arc + rough * 0.006 * noise2(l * 0.9 + s, 3), oy = lift * arc + rough * 0.004 * noise2(l * 0.9 + s, 9); const cx = a[0] + zx * t + dx[0] * ox + dy[0] * oy, cy = a[1] + zy * t + dx[1] * ox + dy[1] * oy, cz = a[2] + zz * t + dx[2] * ox + dy[2] * oy;
      const hx = (w / 2) * k * (1 + rough * 0.07 * noise2(l * 1.7 + s, 21)), hy = (h / 2) * k * (1 + rough * 0.07 * noise2(l * 1.7 + s, 33)); const c = (q) => Math.min(Math.max(0.0025, wane * (0.85 + 0.55 * noise2(l * 1.15 + s, 50 + q * 7))), hx * 0.6, hy * 0.6); const c0 = c(0), c1 = c(1), c2 = c(2), c3 = c(3), sk = tw * (t - 0.5) * 2;
      const P = [hx, -hy + c3, hx, hy - c0, hx - c0, hy, -hx + c1, hy, -hx, hy - c1, -hx, -hy + c2, -hx + c2, -hy, hx - c3, -hy]; for (let q = 0; q < 8; q++) { px[q * 2] = P[q * 2] - P[q * 2 + 1] * sk; px[q * 2 + 1] = P[q * 2 + 1] + P[q * 2] * sk; }
      let run = uo;
      for (let q = 0; q < strips; q++) {
        const e = (q + 1) % 8, ex = px[e * 2] - px[q * 2], ey = px[e * 2 + 1] - px[q * 2 + 1], nx = dx[0] * NX[q] + dy[0] * NY[q], ny = dx[1] * NX[q] + dy[1] * NY[q], nz = dx[2] * NX[q] + dy[2] * NY[q];
        for (const r of [q, e]) this.v(cx + dx[0] * px[r * 2] + dy[0] * px[r * 2 + 1], cy + dx[1] * px[r * 2] + dy[1] * px[r * 2 + 1], cz + dx[2] * px[r * 2] + dy[2] * px[r * 2 + 1], nx, ny, nz, run + (r === q ? 0 : Math.hypot(ex, ey)), vo + l);
        run += Math.hypot(ex, ey);
      }
      if (i === 0 || i === n) for (let q = 0; q < 8; q++) (i ? last : first).push([cx + dx[0] * px[q * 2] + dy[0] * px[q * 2 + 1], cy + dx[1] * px[q * 2] + dy[1] * px[q * 2 + 1], cz + dx[2] * px[q * 2] + dy[2] * px[q * 2 + 1], px[q * 2], px[q * 2 + 1]]);
    }
    const row = strips * 2; for (let i = 0; i < n; i++) for (let q = 0; q < strips; q++) { const p = base + i * row + q * 2; this.idx.push(p, p + 1, p + row + 1, p, p + row + 1, p + row); }
    if (!caps) return;
    const mat = this.mat, rgba = this.rgba; this.mat = MAT.endgrain; this.rgba = (byte(shade) | (byte(shade * 0.95) << 8) | (byte(shade * 0.9) << 16)) >>> 0; const ou = 0.25 + R.range(-0.05, 0.05), ov = 0.25 + R.range(-0.05, 0.05);
    for (const [ring, sgn, bit] of [[first, -1, 1], [last, 1, 2]]) { if (!(caps & bit)) continue; const i0 = this.count; for (const p of ring) this.v(p[0], p[1], p[2], dz[0] * sgn, dz[1] * sgn, dz[2] * sgn, ou + p[3], ov + p[4]); for (let q = 1; q < 7; q++) if (sgn > 0) this.idx.push(i0, i0 + q, i0 + q + 1); else this.idx.push(i0, i0 + q + 1, i0 + q); }
    this.mat = mat; this.rgba = rgba;
  }
  /** 얇고 곧은 널. 들보보다 마디가 성기고 모서리가 얇다. */
  plank(a, b, w, h, up, o = {}) { this.hewn(a, b, w, h, up, { wane: 0.005, rough: 0.6, seg: 1.1, shade: 0.4, ...o }); }

  // ── 돌 ──────────────────────────────────────────────────────────────
  /** 벽면에 박힌 막돌 한 덩이. 틀의 z가 바깥이고 (cx, cy)가 가운데다. */
  faceStone(cx, cy, w, h, z, o = {}) {
    const { R } = this, hw = w / 2, hh = h / 2, r = Math.min(o.round ?? 0.05, hw * 0.55, hh * 0.55), s = R.range(0, 400), uo = R.range(0, 1.6), vo = R.range(0, 1.6), k = o.oval ?? 0.32; const sk = []; for (let i = 0; i < 8; i++) sk.push(R.range(-1, 1) * (i < 4 ? hw : hh) * 0.17); const lean = R.range(-0.05, 0.05), nod = R.range(-0.06, 0.04), hump = R.range(0.004, 0.022);
    const arm = (i) => (i < 3 ? -1 : 1), ang = [1.5708, 0.72, 0, 0, 0.72, 1.5708];
    this.patch(6, 6, (i, j, p) => {
      const x = arm(i) * (hw - r + r * Math.sin(ang[i])), y = arm(j) * (hh - r + r * Math.sin(ang[j])), X = x / hw, Y = y / hh, a = (X + 1) / 2, b = (Y + 1) / 2; const dip = r * (2 - Math.cos(ang[i]) - Math.cos(ang[j])) + (i % 5 && j % 5 ? 0 : 0.03);
      p[0] = cx + x * Math.sqrt(1 - k * Y * Y) + sk[0] * (1 - a) * (1 - b) + sk[1] * a * (1 - b) + sk[2] * a * b + sk[3] * (1 - a) * b; p[1] = cy + y * Math.sqrt(1 - k * X * X) + sk[4] * (1 - a) * (1 - b) + sk[5] * a * (1 - b) + sk[6] * a * b + sk[7] * (1 - a) * b;
      p[2] = z - dip + x * lean + y * nod + hump * (1 - X * X) * (1 - Y * Y) + 0.016 * noise2(x * 9 + s, y * 9) + 0.007 * noise2(x * 23 + s, y * 23); p[3] = uo + x; p[4] = vo + y;
    });
  }
  /** 모서리가 닳은 돌덩이. mask로 보이는 면만 쌓는다. */
  block(c, half, mask = FACE.ALL, o = {}) {
    const { R } = this, r = Math.min(o.round ?? 0.035, half[0] * 0.6, half[1] * 0.6, half[2] * 0.6), irr = o.irregular ?? 0.10, K = []; for (let i = 0; i < 8; i++) K.push([half[0] * irr * R.range(-1, 1), half[1] * irr * R.range(-1, 1), half[2] * irr * R.range(-1, 1)]);
    const uo = R.range(0, 1.6), vo = R.range(0, 1.6), warp = (p, q) => { const a = (p[0] / half[0] + 1) / 2, b = (p[1] / half[1] + 1) / 2, e = (p[2] / half[2] + 1) / 2; for (let k = 0; k < 3; k++) { let v = p[k]; for (let i = 0; i < 8; i++) v += K[i][k] * (i & 1 ? a : 1 - a) * (i & 2 ? b : 1 - b) * (i & 4 ? e : 1 - e); q[k] = v; } return q; };
    const corner = (x, y, z) => warp([x * half[0], y * half[1], z * half[2]], [0, 0, 0]), N = []; for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) { const u = (ax + 1) % 3, v = (ax + 2) % 3, e = (a, b) => { const q = [0, 0, 0]; q[ax] = s; q[u] = a; q[v] = b; return corner(...q); }; const n = norm(cross(sub(e(1, 1), e(-1, -1)), sub(e(-1, 1), e(1, -1)))); N.push(s > 0 ? n : [-n[0], -n[1], -n[2]]); }
    const p = [0, 0, 0], q = [0, 0, 0], w = [0, 0, 0];
    for (let ax = 0, bit = 1; ax < 3; ax++) for (const s of [1, -1]) {
      const on = mask & bit; bit <<= 1; if (!on) continue; const u = (ax + 1) % 3, v = (ax + 2) % 3, base = this.count, g = (k, i) => (i === 0 ? -half[k] : i === 1 ? -(half[k] - r) : i === 2 ? half[k] - r : half[k]);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        p[ax] = s * half[ax]; p[u] = g(u, i); p[v] = g(v, j); let l = 0; for (let k = 0; k < 3; k++) { const lim = half[k] - r; q[k] = p[k] < -lim ? -lim : p[k] > lim ? lim : p[k]; w[k] = p[k] - q[k]; l += w[k] * w[k]; } l = 1 / Math.sqrt(l); let nx = 0, ny = 0, nz = 0;
        for (let k = 0; k < 3; k++) { const d = w[k] * l, m = N[k * 2 + (d < 0 ? 1 : 0)], e = Math.abs(d); nx += m[0] * e; ny += m[1] * e; nz += m[2] * e; p[k] = q[k] + d * r; } const e = 1 / Math.hypot(nx, ny, nz), a = p[u], b = p[v]; warp(p, q);
        this.v(c[0] + q[0], c[1] + q[1], c[2] + q[2], nx * e, ny * e, nz * e, uo + a, vo + b);
      }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = base + j * 4 + i; if (s > 0) this.idx.push(a, a + 1, a + 5, a, a + 5, a + 4); else this.idx.push(a, a + 5, a + 1, a, a + 4, a + 5); }
    }
  }

  // ── 쇠붙이와 잔손질 ─────────────────────────────────────────────────
  /** 둘레(반시계)를 z0에서 z1까지 두껍게 한 판. 오목해도 된다. slope만큼 앞 모서리를 안으로 접는다. */
  prism(pts, z0, z1, slope = 0) {
    const n = pts.length, inner = slope ? pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...e) || 1; return [p[0] - (e[1] / l) * slope, p[1] + (e[0] / l) * slope]; }) : pts;
    const left = inner.map((_, i) => i), top = this.count; for (const p of inner) this.v(p[0], p[1], z1, 0, 0, 1, p[0], p[1]); const area = (a, b, c) => (inner[b][0] - inner[a][0]) * (inner[c][1] - inner[a][1]) - (inner[b][1] - inner[a][1]) * (inner[c][0] - inner[a][0]);
    for (let guard = n * n; left.length > 2 && guard > 0; guard--) for (let i = 0; i < left.length; i++) { const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length]; if (area(a, b, c) <= 0 || left.some((q) => q !== a && q !== b && q !== c && area(a, b, q) >= 0 && area(b, c, q) >= 0 && area(c, a, q) >= 0)) continue; this.idx.push(top + a, top + b, top + c); left.splice(i, 1); break; }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], c = inner[j], d = inner[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l, tilt = slope ? 0.6 : 0, k = 1 / Math.hypot(1, tilt); const q = this.v(a[0], a[1], z0, nx * k, ny * k, tilt * k, a[0], a[1]); this.v(b[0], b[1], z0, nx * k, ny * k, tilt * k, a[0] + l, a[1]); this.v(c[0], c[1], z1, nx * k, ny * k, tilt * k, a[0] + l, a[1] + z1 - z0); this.v(d[0], d[1], z1, nx * k, ny * k, tilt * k, a[0], a[1] + z1 - z0); this.idx.push(q, q + 1, q + 2, q, q + 2, q + 3); }
  }
  /** 못대가리. 틀의 +z로 튀어나온다. */
  knob(x, y, z, r, h) { const c = this.v(x, y, z + h, 0, 0, 1, x, y), n = 7; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); this.v(x + u * r, y + v * r, z, u * 0.8, v * 0.8, 0.6, x + u * r, y + v * r); } for (let i = 0; i < n; i++) this.idx.push(c, c + 1 + i, c + 1 + ((i + 1) % n)); }
  /** 휜 쇠막대나 나뭇가지. */
  rod(points, r, sides = 6) { this.tube(points, points.map(() => r), sides, false, false); }
  /** 삐져나온 짚 한 올. 앞뒤 모두 보인다. */
  wisp(p, d, l, w, n) { const s = norm(cross(d, n)), h = w / 2, u = p[0] * 3 + p[2], tip = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]; for (const k of [1, -1]) { const i = this.v(p[0] - s[0] * h * k, p[1] - s[1] * h * k, p[2] - s[2] * h * k, n[0], n[1], n[2], u, 0); this.v(p[0] + s[0] * h * k, p[1] + s[1] * h * k, p[2] + s[2] * h * k, n[0], n[1], n[2], u + 0.01, 0); this.v(tip[0], tip[1], tip[2], n[0], n[1], n[2], u, l); this.idx.push(i, i + 1, i + 2); } }
}
