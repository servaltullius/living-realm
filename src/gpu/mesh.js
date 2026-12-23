// 고정물과 잎을 쌓는 도구. 모든 좌표는 미터, 바깥에서 볼 때 반시계 방향이 앞면이다.
import { cross, sub, norm, add, mul, dot, lerp } from '../core/math.js';
import { Drawable } from './renderer.js';

const VERTEX_BYTES = 36;

export class MeshBuilder {
  constructor() {
    this.count = 0;
    this.cap = 4096;
    this.buf = new ArrayBuffer(this.cap * VERTEX_BYTES);
    this.f = new Float32Array(this.buf); this.i16 = new Int16Array(this.buf); this.u8 = new Uint8Array(this.buf); this.u32 = new Uint32Array(this.buf);
    this.idx = [];
    this.min = [1e9, 1e9, 1e9]; this.max = [-1e9, -1e9, -1e9];
    this.mat = 0; this.color = [0.5, 0.5, 0.5, 0]; this.ao = 1;
  }
  /** 이어서 쌓을 면의 재질, 색(0.5가 그대로), 바람을 타는 정도, 틈 어둠. */
  use(mat, color = [0.5, 0.5, 0.5], flex = 0, ao = 1) { this.mat = mat; this.color = [color[0], color[1], color[2], flex]; this.ao = ao; return this; }
  vertex(p, n, uv, color = this.color, ao = this.ao) {
    if (this.count === this.cap) {
      this.cap *= 2;
      const nb = new ArrayBuffer(this.cap * VERTEX_BYTES);
      new Uint8Array(nb).set(new Uint8Array(this.buf));
      this.buf = nb; this.f = new Float32Array(nb); this.i16 = new Int16Array(nb); this.u8 = new Uint8Array(nb); this.u32 = new Uint32Array(nb);
    }
    const o = this.count * VERTEX_BYTES, o4 = o / 4, o2 = o / 2;
    this.f[o4] = p[0]; this.f[o4 + 1] = p[1]; this.f[o4 + 2] = p[2];
    this.i16[o2 + 6] = n[0] * 32767; this.i16[o2 + 7] = n[1] * 32767; this.i16[o2 + 8] = n[2] * 32767; this.i16[o2 + 9] = ao * 32767;
    this.f[o4 + 5] = uv[0]; this.f[o4 + 6] = uv[1];
    for (let k = 0; k < 4; k++) this.u8[o + 28 + k] = Math.max(0, Math.min(255, Math.round((color[k] ?? 0) * 255)));
    this.u32[o4 + 8] = this.mat;
    for (let k = 0; k < 3; k++) { if (p[k] < this.min[k]) this.min[k] = p[k]; if (p[k] > this.max[k]) this.max[k] = p[k]; }
    return this.count++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  /** 네 꼭짓점 면. 무늬 좌표는 a→b를 u, a→d를 v로 미터 단위로 준다. */
  quad(a, b, c, d, uv0 = [0, 0], n = null) {
    const nn = n ?? norm(cross(sub(b, a), sub(d, a)));
    const u = Math.hypot(...sub(b, a)), v = Math.hypot(...sub(d, a));
    const i = this.vertex(a, nn, uv0);
    this.vertex(b, nn, [uv0[0] + u, uv0[1]]); this.vertex(c, nn, [uv0[0] + u, uv0[1] + v]); this.vertex(d, nn, [uv0[0], uv0[1] + v]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** 모서리를 깎은 상자. 축 x, y, z는 단위 벡터이고 half는 반 크기다. 무늬의 결(v)은 long 축을 따른다. */
  box(center, half, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], bevel = 0.008, long = -1, uvOff = [0, 0]) {
    const b = Math.min(bevel, half[0] * 0.45, half[1] * 0.45, half[2] * 0.45);
    const P = (x, y, z) => add(center, add(add(mul(axes[0], x), mul(axes[1], y)), mul(axes[2], z)));
    const L = long >= 0 ? long : half[0] >= half[1] && half[0] >= half[2] ? 0 : half[1] >= half[2] ? 1 : 2;
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (const s of [1, -1]) {
        const mk = (su, sv) => { const q = [0, 0, 0]; q[ax] = s * half[ax]; q[u] = su * (half[u] - b); q[v] = sv * (half[v] - b); return q; };
        const pts = s > 0 ? [mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)] : [mk(-1, 1), mk(1, 1), mk(1, -1), mk(-1, -1)];
        const n = mul(axes[ax], s);
        const base = this.count;
        for (const q of pts) this.vertex(P(...q), n, (v === L ? [q[u] + uvOff[0], q[v] + uvOff[1]] : u === L ? [q[v] + uvOff[0], q[u] + uvOff[1]] : [q[u] + uvOff[0], q[v] + uvOff[1]]));
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    if (b <= 0.0005) return;
    for (let ax = 0; ax < 3; ax++) { // ax 방향으로 뻗은 모서리 네 개
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (const su of [1, -1]) for (const sv of [1, -1]) {
        const mk = (sa, onU) => { const q = [0, 0, 0]; q[ax] = sa * (half[ax] - b); q[u] = su * (half[u] - (onU ? 0 : b)); q[v] = sv * (half[v] - (onU ? b : 0)); return P(...q); };
        const n = norm(add(mul(axes[u], su), mul(axes[v], sv)));
        const a = mk(-1, true), c = mk(1, true), d = mk(1, false), e = mk(-1, false);
        const f = dot(cross(sub(c, a), sub(e, a)), n) > 0;
        if (f) this.quad(a, c, d, e, uvOff, n); else this.quad(e, d, c, a, uvOff, n);
      }
    }
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
      const n = norm(add(add(mul(axes[0], sx), mul(axes[1], sy)), mul(axes[2], sz)));
      const p = [P(sx * half[0], sy * (half[1] - b), sz * (half[2] - b)), P(sx * (half[0] - b), sy * half[1], sz * (half[2] - b)), P(sx * (half[0] - b), sy * (half[1] - b), sz * half[2])];
      const i = this.count; p.forEach((q) => this.vertex(q, n, uvOff));
      if (sx * sy * sz > 0) this.tri(i, i + 1, i + 2); else this.tri(i, i + 2, i + 1);
    }
  }
  /** 두 점 사이를 잇는 네모난 기둥(들보). */
  beam(a, b, w, h, up = [0, 1, 0], bevel = 0.01, uvOff = [0, 0]) {
    const z = norm(sub(b, a)); let x = cross(up, z); if (Math.hypot(...x) < 1e-3) x = cross([1, 0, 0], z); x = norm(x); const y = cross(z, x);
    this.box(mul(add(a, b), 0.5), [w / 2, h / 2, Math.hypot(...sub(b, a)) / 2], [x, y, z], bevel, 2, uvOff);
  }
  /** 가운데 선(points)을 따라 굵기(radii)가 변하는 둥근 관. 무늬 u는 둘레, v는 길이(미터). */
  tube(points, radii, sides = 10, capEnd = true, capStart = true, wobble = null) {
    const n = points.length; let ref = null; const rows = []; let v = 0; const base = this.count;
    for (let i = 0; i < n; i++) {
      const t = norm(sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]));
      ref = ref ? norm(sub(ref, mul(t, dot(ref, t)))) : norm(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t));
      const bi = cross(t, ref); if (i) v += Math.hypot(...sub(points[i], points[i - 1])); rows.push(this.count);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2; const d = add(mul(ref, Math.cos(a)), mul(bi, Math.sin(a))); const r = radii[i] * (wobble ? wobble(a, v, i) : 1);
        const slope = i < n - 1 ? (radii[i] - radii[i + 1]) / (Math.hypot(...sub(points[i + 1], points[i])) || 1) : 0;
        this.vertex(add(points[i], mul(d, r)), norm(add(d, mul(t, slope))), [(s / sides) * Math.PI * 2 * radii[0], v]);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) { const a = rows[i] + s, b = rows[i + 1] + s; this.idx.push(a, a + 1, b + 1, a, b + 1, b); }
    const cap = (i, dir) => { const t = mul(norm(sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)])), dir); const c = this.vertex(points[i], t, [0, 0]); const ring = []; for (let s = 0; s <= sides; s++) { const o = (rows[i] + s) * (VERTEX_BYTES / 4); const p = [this.f[o], this.f[o + 1], this.f[o + 2]]; const q = sub(p, points[i]); ring.push(this.vertex(p, t, [q[0], q[2] + q[1]])); } for (let s = 0; s < sides; s++) if (dir > 0) this.tri(c, ring[s], ring[s + 1]); else this.tri(c, ring[s + 1], ring[s]); };
    if (capEnd && radii[n - 1] > 1e-4) cap(n - 1, 1); if (capStart && radii[0] > 1e-4) cap(0, -1); return base;
  }
  /** 세로축으로 돌려 만든 모양. profile은 [반지름, 높이] 목록(아래에서 위로). */
  lathe(center, profile, sides = 20, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    let v = 0; const rows = [];
    profile.forEach(([r, y], i) => {
      const p = profile[Math.max(0, i - 1)], q = profile[Math.min(profile.length - 1, i + 1)]; const nr = q[1] - p[1], ny = p[0] - q[0]; const l = Math.hypot(nr, ny) || 1; if (i) v += Math.hypot(r - p[0], y - p[1]); rows.push(this.count);
      for (let s = 0; s <= sides; s++) { const a = (s / sides) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); const w = (x, yy, z) => add(add(mul(axes[0], x), mul(axes[1], yy)), mul(axes[2], z)); this.vertex(add(center, w(c * r, y, d * r)), norm(w((c * nr) / l, ny / l, (d * nr) / l)), [(s / sides) * Math.PI * 2 * Math.max(r, 0.05), v]); }
    });
    for (let i = 0; i < profile.length - 1; i++) for (let s = 0; s < sides; s++) { const a = rows[i] + s, b = rows[i + 1] + s; this.idx.push(a, b + 1, a + 1, a, b, b + 1); }
  }
  /** 쌓은 것을 그릴 수 있는 물건으로 바꾼다. instances는 Instances, 없으면 제자리에 하나. */
  build(world, family = 'static', o = {}) {
    if (!this.idx.length) return null;
    const { gpu, renderer, materials } = world;
    const inst = o.instances ?? world.identity;
    const c = [0, 1, 2].map((k) => lerp(this.min[k], this.max[k], 0.5));
    const radius = Math.hypot(...sub(this.max, c));
    const d = new Drawable({
      family, vertex: [gpu.vertex(new Uint8Array(this.buf, 0, this.count * VERTEX_BYTES), o.label)], index: gpu.index(new Uint32Array(this.idx), o.label), indexCount: this.idx.length,
      group: renderer.group(family, { 0: inst.buffer, 1: materials.table }), instances: inst.count, center: o.center ?? c, radius: o.radius ?? radius, ...o.draw, label: o.label,
    });
    return d;
  }
}

/** 같은 모양을 여러 자리에 놓을 때의 자리 목록. */
export class Instances {
  constructor() { this.data = []; this.count = 0; }
  /** m은 열 우선 4x4 행렬, tint는 색 배율, phase는 바람 위상, glow는 불빛 배율, flex는 바람 배율. */
  add(m, tint = [1, 1, 1], phase = 0, glow = 1, flex = 1) {
    this.data.push(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], tint[0], tint[1], tint[2], 1, phase, glow, flex, 0);
    this.count++;
    return this;
  }
  upload(gpu, label) { this.array = new Float32Array(this.data); this.buffer = gpu.storage(this.array, label); this.gpu = gpu; return this; }
  /** i번째의 불빛 배율을 바꾼다. */
  setGlow(i, v) { this.gpu.queue.writeBuffer(this.buffer, (i * 20 + 17) * 4, new Float32Array([v])); }
}
