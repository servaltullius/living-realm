// 갑옷, 띠, 장식의 그물을 빚는 도구. 길이는 cm이고 자리는 쉬는 자세의 몸 좌표(원점은 두 발 사이 땅)다.
// 꼭짓점 구성은 옷과 같다(gpu/families.js의 SKINNED_VERTEX). 표식 a와 b에 담는 것은 plate.wgsl의 머리말에 적었다.
import { BONE } from '../skeleton.js';
import { add, sub, mul, mad, cross, dot, norm } from '../../core/math.js';

/** 재질 번호. plate.wgsl이 받는 재질표의 차례와 같다. */
export const STUFF = Object.fromEntries(['steel', 'gold', 'leather', 'strap', 'mail', 'wine', 'navy', 'gem', 'cord'].map((k, i) => [k, i]));
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const NONE = [-1, -1]; // 무늬 그림을 쓰지 않는 꼭짓점의 무늬 자리
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const swapSide = Object.fromEntries(Object.keys(BONE).map((k) => [BONE[k], BONE[/[LR]$/.test(k) && BONE[k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L')] !== undefined ? k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L') : k]]));

/** [뼈 이름이나 번호, 비중] 목록을 큰 것 넷만 남겨 합이 1이 되게 한다. */
function settleWeights(list) { const w = list.map(([b, x]) => [typeof b === 'string' ? BONE[b] : b, x]).filter(([, x]) => x > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((t, [, x]) => t + x, 0); return w.map(([b, x]) => [b, x / sum]); }

export class Forge {
  constructor() { this.verts = []; this.idx = []; this.mat = 0; this.follow = [['chest', 1]]; }
  /** 이어서 만들 것의 재질과, 어느 뼈를 따르는지([뼈, 비중] 목록이나 자리에서 그 목록을 구하는 함수). */
  use(mat, follow = this.follow) { this.mat = STUFF[mat]; this.follow = follow; return this; }
  /** edge는 가장자리까지의 거리(cm), trim은 가장자리에 두른 금띠의 폭(cm), worn은 닳은 정도, ao는 틈의 어둠. */
  point(p, n, { uv = NONE, edge = 2.5, trim = 0, worn = 0.5, ao = 1, mat = this.mat, follow = this.follow } = {}) {
    this.verts.push({ p, n, uv, edge, trim, worn, ao, mat, w: settleWeights(typeof follow === 'function' ? follow(p) : follow) }); return this.verts.length - 1;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  get mark() { return [this.verts.length, this.idx.length]; }
  /** mark 뒤에 만든 것을 몸의 오른쪽에도 만든다. */
  mirror([v0, i0]) {
    const shift = this.verts.length - v0, end = this.idx.length; for (const v of this.verts.slice(v0)) this.verts.push({ ...v, p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], w: v.w.map(([b, x]) => [swapSide[b], x]) });
    for (let i = i0; i < end; i += 3) this.idx.push(this.idx[i] + shift, this.idx[i + 2] + shift, this.idx[i + 1] + shift);
  }

  /**
   * 판 하나. at(u, v)는 겉면의 자리이며 u와 v는 0..1이다. u가 커지는 쪽과 v가 커지는 쪽의 외적이 바깥을 본다.
   * loop: u가 한 바퀴 이어지는 통, thick: 두께(0이면 속면이 없다), rim: 가장자리를 두르는 둥근 테의 반지름과 재질, uv(u, v): 무늬 그림의 자리,
   * shade(u, v): 틈의 어둠, ends: 테를 두를 변(아래, 오른쪽, 위, 왼쪽)
   */
  sheet({ nu, nv, at, loop = false, thick = 0, rim = null, rimMat = 'gold', trim = 0, uv = null, shade = null, ends = [1, 1, 1, 1], tile = false }) {
    const P = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(at(i / nu, j / nv)); const W = nu + 1, id = (i, j) => j * W + i, N = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = i ? i - 1 : loop ? nu - 1 : 0, r = i < nu ? i + 1 : loop ? 1 : nu, d = Math.max(0, j - 1), t = Math.min(nv, j + 1); N.push(norm(cross(sub(P[id(r, j)], P[id(l, j)]), sub(P[id(i, t)], P[id(i, d)]))));
    }
    // 네 변까지 겉면을 따라 잰 거리
    const across = [], along = []; for (let j = 0; j <= nv; j++) { let s = 0; for (let i = 0; i <= nu; i++) { if (i) s += gap(P[id(i, j)], P[id(i - 1, j)]); across[id(i, j)] = s; } } for (let i = 0; i <= nu; i++) { let s = 0; for (let j = 0; j <= nv; j++) { if (j) s += gap(P[id(i, j)], P[id(i, j - 1)]); along[id(i, j)] = s; } }
    const mean = Array.from({ length: W }, (_, i) => { let s = 0; for (let j = 0; j <= nv; j++) s += across[id(i, j)]; return s / (nv + 1); }); // 줄마다 길이가 달라도 무늬가 옆으로 밀리지 않게 가로 자리는 평균으로 준다
    const edge = (i, j) => { const k = id(i, j), v = Math.min(along[k], along[id(i, nv)] - along[k]); return loop ? v : Math.min(v, across[k], across[id(nu, j)] - across[k]); };
    const base = this.verts.length, info = (i, j) => ({ edge: edge(i, j), trim, uv: uv ? uv(i / nu, j / nv) : tile ? [mean[i], along[id(i, j)]] : NONE, ao: shade ? shade(i / nu, j / nv) : 1, worn: 0.5 + 0.5 * Math.exp(-edge(i, j) / 0.5) });
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) this.point(P[id(i, j)], N[id(i, j)], info(i, j));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) this.quad(base + id(i, j), base + id(i + 1, j), base + id(i + 1, j + 1), base + id(i, j + 1));
    if (thick) { const b = this.verts.length; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) this.point(mad(P[id(i, j)], N[id(i, j)], -thick), mul(N[id(i, j)], -1), { ao: 0.45, uv: NONE }); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) this.quad(b + id(i, j), b + id(i, j + 1), b + id(i + 1, j + 1), b + id(i + 1, j)); }
    if (rim) {
      const [bottom, right, top, left] = ends, keep = this.mat, line = (list, closed) => { const n = list.map((k) => N[k]); this.use(rimMat); this.tube(list.map((k, q) => mad(P[k], n[q], -thick / 2)), rim, { closed, normals: n }); this.mat = keep; };
      const B = Array.from({ length: W }, (_, i) => id(i, 0)), T = Array.from({ length: W }, (_, i) => id(nu - i, nv)), R = Array.from({ length: nv + 1 }, (_, j) => id(nu, j)), L = Array.from({ length: nv + 1 }, (_, j) => id(0, nv - j));
      if (loop) { if (bottom) line(B.slice(0, -1), true); if (top) line(T.slice(0, -1), true); } else if (bottom && right && top && left) line([...B.slice(0, -1), ...R.slice(0, -1), ...T.slice(0, -1), ...L.slice(0, -1)], true); else { let run = []; const flush = () => { if (run.length) line(run, false); run = []; }; for (const [on, side] of [[bottom, B], [right, R], [top, T], [left, L]]) { if (on) run.push(...(run.length ? side.slice(1) : side)); else flush(); } flush(); }
    }
    return { P, N, id, nu, nv };
  }

  /** 선을 따라 만든 둥근 관. radius는 수나 (차례, 0..1)의 함수, normals를 주면 단면이 그쪽을 기준으로 선다. flat은 단면을 그쪽으로 누르는 정도다. */
  tube(path, radius, { closed = false, normals = null, sides = 8, flat = 1, caps = !closed, twist = 0 } = {}) {
    const n = path.length, rows = [], R = typeof radius === 'function' ? radius : () => radius; let ref = null, far = 0;
    for (let k = 0; k <= n - (closed ? 0 : 1); k++) {
      const i = k % n, a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = norm(sub(b, a)); let up = normals ? normals[i] : ref ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]); up = norm(mad(up, t, -dot(up, t))); ref = up; const side = cross(t, up);
      if (k) far += gap(path[i], path[(k - 1) % n]); const r = R(i, i / Math.max(1, n - 1)); rows.push(this.verts.length);
      for (let s = 0; s <= sides; s++) { const q = (s / sides) * Math.PI * 2 + twist * far, c = Math.cos(q), d = Math.sin(q); this.point(add(path[i], add(mul(side, c * r), mul(up, d * r * flat))), norm(add(mul(side, c * flat), mul(up, d))), { uv: [(s / sides) * Math.PI * 2 * r, far], worn: 0.75 }); }
    }
    for (let k = 0; k + 1 < rows.length; k++) for (let s = 0; s < sides; s++) this.quad(rows[k] + s + 1, rows[k] + s, rows[k + 1] + s, rows[k + 1] + s + 1);
    if (caps) for (const [k, dir] of [[0, -1], [rows.length - 1, 1]]) { const i = k % n, t = mul(norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])), dir), c = this.point(path[i], t), ring = Array.from({ length: sides + 1 }, (_, s) => this.point(this.verts[rows[k] + s].p, t)); for (let s = 0; s < sides; s++) this.idx.push(c, ring[dir > 0 ? s + 1 : s], ring[dir > 0 ? s : s + 1]); }
  }

  /** 가죽 띠. path는 띠 밑면의 가운데 선, normals는 그 자리의 바깥쪽이다. width는 수나 (0..1)의 함수다. 무늬 자리는 [가로, 길이](cm)로 준다. */
  strap(path, normals, width, thick = 0.32, { closed = false, trim = 0 } = {}) {
    const n = path.length, rows = [], wide = typeof width === 'function' ? width : () => width; let far = 0; const count = closed ? n + 1 : n;
    for (let k = 0; k < count; k++) {
      const i = k % n, a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = norm(sub(b, a)), up = norm(mad(normals[i], t, -dot(normals[i], t))), side = cross(up, t), h = wide(k / (count - 1)) / 2; if (k) far += gap(path[i], path[(k - 1) % n]);
      const e = Math.min(thick * 0.45, h * 0.5); rows.push(this.verts.length);
      for (const [x, y, nx, ny] of [[-h, -0.05, -1, 0], [-h, thick - e, -0.95, 0.3], [-h + e, thick, -0.25, 0.97], [0, thick + 0.02, 0, 1], [h - e, thick, 0.25, 0.97], [h, thick - e, 0.95, 0.3], [h, -0.05, 1, 0]]) this.point(add(path[i], add(mul(side, x), mul(up, y))), norm(add(mul(side, nx), mul(up, ny))), { uv: [x, far], edge: h - Math.abs(x), trim, worn: 0.5 + 0.4 * Math.exp(-(h - Math.abs(x)) / 0.25) });
    }
    for (let k = 0; k + 1 < count; k++) for (let s = 0; s < 6; s++) this.quad(rows[k] + s + 1, rows[k] + s, rows[k + 1] + s, rows[k + 1] + s + 1);
    if (!closed) for (const [k, dir] of [[0, -1], [count - 1, 1]]) { const t = mul(norm(sub(path[Math.min(n - 1, k + 1)], path[Math.max(0, k - 1)])), dir), ring = Array.from({ length: 7 }, (_, s) => this.point(this.verts[rows[k] + s].p, t, { uv: [0, 0], edge: 0 })); for (let s = 1; s < 6; s++) this.idx.push(ring[0], ring[dir > 0 ? s + 1 : s], ring[dir > 0 ? s : s + 1]); }
  }

  /** 버클. along은 띠가 가는 쪽, across는 띠의 폭 쪽, up은 바깥쪽이다. */
  buckle(at, along, across, w, h, r = 0.24) {
    const up = norm(cross(along, across)), path = [], round = Math.min(w, h) * 0.28; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 4; k++) { const a = (a0 + k / 4) * Math.PI / 2; path.push(add(at, add(mul(along, sx * (w / 2 - round) + Math.cos(a) * round), mul(across, sy * (h / 2 - round) + Math.sin(a) * round)))); }
    this.tube(path, r, { closed: true, normals: path.map(() => up), flat: 0.8 }); const tip = mad(mad(at, along, w * 0.52), up, r * 0.9), root = mad(mad(at, along, -w * 0.44), up, r * 0.4); this.tube([root, mad(mad(at, along, 0), up, r * 1.1), tip], (i) => [r * 0.75, r * 0.7, r * 0.45][i], { sides: 6 });
  }
  /** 못 머리. */
  stud(at, up, r, high = 0.55) { const [x, z] = across(up); this.lathe(at, [x, up, z], [[r, -0.05], [r * 0.97, r * high * 0.35], [r * 0.72, r * high * 0.78], [r * 0.38, r * high * 0.97], [0.001, r * high]], 10); }
  /** 축 axes[1] 둘레로 돌려 만든 모양. profile은 [반지름, 높이] 목록(아래에서 위로)이다. */
  lathe(at, axes, profile, sides = 18, squash = 1) {
    const rows = []; let far = 0; profile.forEach(([r, y], i) => {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], nr = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nr, ny) || 1; if (i) far += Math.hypot(r - a[0], y - a[1]); rows.push(this.verts.length); const w = (x, h, z) => add(add(mul(axes[0], x), mul(axes[1], h)), mul(axes[2], z * squash));
      for (let s = 0; s <= sides; s++) { const q = (s / sides) * Math.PI * 2, c = Math.cos(q), d = Math.sin(q); this.point(add(at, w(c * r, y, d * r)), norm(w((c * nr) / l, ny / l, (d * nr) / l)), { uv: [q * Math.max(r, 0.2), far], worn: 0.7 }); }
    });
    const turn = dot(cross(axes[0], axes[1]), axes[2]) > 0; for (let i = 0; i + 1 < profile.length; i++) for (let s = 0; s < sides; s++) { const a = rows[i] + s, b = rows[i + 1] + s; if (turn) this.quad(a, b, b + 1, a + 1); else this.quad(a, a + 1, b + 1, b); }
  }
  /** 모서리가 둥근 상자. shape(x, y, z)로 -1..1의 자리를 한 번 더 다듬을 수 있다. */
  pillow(at, axes, half, { power = 0.32, n = 20, shape = null } = {}) {
    const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), power), place = (u, v) => { const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, k = Math.max(Math.cos(b), 0); let q = [f(Math.cos(a)) * Math.pow(k, power), f(Math.sin(b)), f(Math.sin(a)) * Math.pow(k, power)]; if (shape) q = shape(...q); return add(at, add(add(mul(axes[0], q[0] * half[0]), mul(axes[1], q[1] * half[1])), mul(axes[2], q[2] * half[2]))); };
    const turn = dot(cross(axes[0], axes[1]), axes[2]) > 0; const ease = (v) => 0.004 + 0.992 * v; return this.sheet({ nu: n * 2, nv: n, loop: true, at: (u, v) => place(turn ? 1 - u : u, ease(v)), tile: true });
  }

  /** 꼭짓점과 삼각형을 그래픽 카드에 올릴 배열로 바꾼다. */
  pack() {
    const { verts } = this, buf = new ArrayBuffer(verts.length * 44), f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf);
    verts.forEach((v, i) => {
      const o = i * 44; f.set(v.p.map((x) => x / 100), o / 4); for (let k = 0; k < 3; k++) i16[o / 2 + 6 + k] = v.n[k] * 32767; i16[o / 2 + 9] = v.ao * 32767; let left = 255; v.w.forEach(([b, x], k) => { const q = k === v.w.length - 1 ? left : Math.min(left, byte(x)); u8[o + 20 + k] = b; u8[o + 24 + k] = q; left -= q; });
      u8[o + 28] = v.mat; u8[o + 29] = byte(v.worn); u8[o + 32] = byte(v.edge / 2.55); u8[o + 33] = byte(v.trim / 2.55); f[o / 4 + 9] = v.uv[0]; f[o / 4 + 10] = v.uv[1];
    });
    return { vertex: new Uint8Array(buf), index: new Uint32Array(this.idx) };
  }
}

/** up과 직각인 두 방향. */
export function across(up) { const x = norm(cross(Math.abs(up[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], up)); return [x, cross(x, up)]; }
