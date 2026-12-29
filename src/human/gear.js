// 손에 든 물건. 그물은 쥔 곳을 원점으로 만들고, 프레임마다 손에 맞춰 놓는다.
//   매달리는 것(바구니, 물통, 물고기): +y가 위, 쥔 손의 축이 z다. 손이 흔들려도 제 무게로 늘어진다.
//   자루가 있는 것(도끼, 괭이, 망치, 집게): +y가 머리 쪽, +z가 날 쪽이다. 주먹의 방향을 그대로 따른다.
//   use의 셋째 값은 달궈진 정도(0..1)다. 그만큼 스스로 빛난다.
import { Drawable } from '../gpu/renderer.js';
import { MeshBuilder } from '../gpu/mesh.js';
import { LAYER } from '../gpu/materials.js';
import { BONE, HAND_AXES } from './skeleton.js';
import { Random } from '../core/random.js';
import { add, mul, sub, cross, norm, clamp, lerp, mad, quatRotate, TAU } from '../core/math.js';

const WOOD = 0, IRON = 1, WICKER = 2, CLOTH = 3, SCALE = 4, BREAD = 5, GRIP = 6, DARK = 7; // 재질 자리
const slot = (layer, color, scale, bump = 1, rough = 1) => [...color, LAYER[layer].id, scale, bump, rough, 0];
const PAINT = new Float32Array([
  ...slot('board', [0.200, 0.128, 0.072], 3.2, 0.8), ...slot('iron', [0.30, 0.29, 0.28], 9, 0.8), ...slot('linen', [0.235, 0.150, 0.075], 22, 1.6, 1.05), ...slot('linen', [0.46, 0.42, 0.34], 12),
  ...slot('leather', [0.200, 0.225, 0.235], 26, 0.7, 0.42), ...slot('leather', [0.270, 0.142, 0.060], 9, 1.3, 1.15), ...slot('board', [0.150, 0.092, 0.052], 5, 0.5, 0.8), ...slot('linen', [0.018, 0.017, 0.016], 8),
  0.45, 0, 0.6, 0,
]);

const ring = (m, r, y, thick, wave = 0, turns = 0, n = 36) => { const p = []; for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, q = r + wave * Math.cos(a * turns); p.push([Math.sin(a) * q, y, Math.cos(a) * q]); } m.tube(p, p.map(() => thick), 6, false, false); };
/** 두께 있는 쐐기. outline은 x=0 면의 [y, z, 반두께] 목록이다. 날 쪽은 반두께를 0에 가깝게 준다. */
const wedge = (m, outline) => {
  const at = ([y, z, h], s) => [h * s, y, z], n = outline.length;
  for (const s of [1, -1]) for (let i = 1; i < n - 1; i++) { const t = [outline[0], outline[i], outline[i + 1]].map((p) => at(p, s)); let nn = norm(cross(sub(t[1], t[0]), sub(t[2], t[0]))); if (nn[0] * s < 0) { nn = mul(nn, -1); t.reverse(); } const v = t.map((p) => m.vertex(p, nn, [p[2], p[1]])); m.tri(...v); }
  for (let i = 0; i < n; i++) { const p = outline[i], q = outline[(i + 1) % n], a = at(p, 1), b = at(q, 1), c = at(q, -1), d = at(p, -1); const mid = outline.reduce((t, o) => [t[0] + o[0] / n, t[1] + o[1] / n], [0, 0]); let nn = norm([0, q[1] - p[1], p[0] - q[0]]); if (nn[1] * (p[0] - mid[0]) + nn[2] * (p[1] - mid[1]) < 0) nn = mul(nn, -1); const v = [a, b, c, d].map((o) => m.vertex(o, nn, [o[0], o[1]])); const f = cross(sub(b, a), sub(d, a)); if (f[0] * nn[0] + f[1] * nn[1] + f[2] * nn[2] > 0) { m.tri(v[0], v[1], v[2]); m.tri(v[0], v[2], v[3]); } else { m.tri(v[0], v[2], v[1]); m.tri(v[0], v[3], v[2]); } }
};

const MAKE = {
  /** 팔에 거는 버들 바구니. 빵과 천이 들어 있다. */
  basket(m, rng) {
    const top = -0.215, deep = 0.150, R = (t) => lerp(0.108, 0.150, Math.pow(t, 0.7)); m.use(WICKER);
    for (let i = 0; i < 13; i++) { const t = i / 12; ring(m, R(t), top - deep * (1 - t), 0.0062, 0.0042 * (i % 2 ? 1 : -1), 12, 72); }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, p = []; for (let k = 0; k <= 5; k++) { const t = k / 5, r = R(t); p.push([Math.sin(a) * r, top - deep * (1 - t), Math.cos(a) * r]); } m.tube(p, p.map(() => 0.0042), 5); }
    ring(m, R(1) + 0.002, top + 0.008, 0.0095, 0.002, 24, 72); m.lathe([0, top - deep, 0], [[0.001, -0.004], [0.106, -0.003], [0.106, 0.004], [0.001, 0.005]], 24);
    for (const x of [-0.006, 0.006]) { const p = []; for (let k = 0; k <= 18; k++) { const a = (k / 18) * Math.PI; p.push([Math.cos(a) * 0.150, top + Math.sin(a) * 0.205, x + 0.003 * Math.sin(a * 9 + x * 400)]); } m.tube(p, p.map(() => 0.0072), 7); }
    m.use(DARK).lathe([0, top - 0.055, 0], [[0.128, 0], [0.001, 0.004]], 20); m.use(CLOTH); for (let i = 0; i < 9; i++) { const a = rng.next() * TAU, r = 0.055 + rng.next() * 0.055; m.lathe([Math.sin(a) * r, top - 0.050, Math.cos(a) * r], [[0.045, 0], [0.040, 0.026], [0.020, 0.042], [0.001, 0.046]], 10); }
    m.use(BREAD); for (const [x, z, yaw, l] of [[0.030, 0.015, 0.4, 0.088], [-0.042, -0.012, 1.3, 0.078]]) { const c = Math.cos(yaw), s = Math.sin(yaw), p = [], r = []; for (let k = 0; k <= 10; k++) { const t = k / 5 - 1; p.push([x + c * l * t, top - 0.012 + 0.010 * (1 - t * t), z + s * l * t]); r.push(0.040 * Math.sqrt(Math.max(0.01, 1 - t * t * 0.98)) * (1 + 0.05 * Math.sin(k * 2.4))); } m.tube(p, r, 12); }
  },
  /** 나무 물통 */
  bucket(m) {
    const top = -0.205, deep = 0.235, r1 = 0.132, r0 = 0.108; m.use(WOOD);
    const N = 15; for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * TAU, d = [Math.sin(a), 0, Math.cos(a)], side = [Math.cos(a), 0, -Math.sin(a)], w = Math.tan(Math.PI / N) * 0.985; const lo = add(mul(d, r0), [0, top - deep, 0]), hi = add(mul(d, r1), [0, top + 0.004 * Math.sin(i * 2.3), 0]); const up = norm(sub(hi, lo)); m.box(mul(add(lo, hi), 0.5), [w * (r0 + r1) * 0.5, Math.hypot(...sub(hi, lo)) / 2, 0.0075], [side, up, cross(side, up)], 0.002, 1, [i * 0.31, i * 0.17]); }
    m.lathe([0, top - deep + 0.02, 0], [[0.001, -0.006], [0.106, -0.006], [0.106, 0.006], [0.001, 0.006]], 20); m.use(DARK).lathe([0, top - 0.050, 0], [[0.120, 0], [0.001, 0.001]], 24);
    m.use(IRON); for (const t of [0.16, 0.80]) { const r = lerp(r0, r1, t) + 0.0095, y = top - deep * (1 - t); m.lathe([0, y, 0], [[r - 0.004, -0.013], [r, -0.012], [r + 0.0012, 0.012], [r - 0.004, 0.013]], 40); }
    const p = []; for (let k = 0; k <= 20; k++) { const a = (k / 20) * Math.PI; p.push([0, top - 0.012 + Math.pow(Math.sin(a), 0.8) * 0.217, Math.cos(a) * (r1 + 0.012)]); } m.tube(p, p.map(() => 0.0036), 7); for (const s of [1, -1]) m.box([0, top - 0.012, s * (r1 + 0.009)], [0.014, 0.026, 0.004], undefined, 0.002); m.use(GRIP).tube([[0, 0.004, -0.050], [0, 0.006, 0], [0, 0.004, 0.050]], [0.0125, 0.0140, 0.0125], 12);
  },
  /** 끈에 꿴 물고기 세 마리 */
  fish(m, rng) {
    m.use(WICKER).tube([[0, 0.012, -0.012], [0, 0, 0], [0.002, -0.05, 0.004], [0, -0.115, 0]], [0.0028, 0.0028, 0.0028, 0.0028], 6);
    for (let f = 0; f < 3; f++) {
      const a = (f / 3) * TAU + 0.4, L = 0.27 + rng.next() * 0.07, at = [Math.sin(a) * 0.020, -0.095 - f * 0.012, Math.cos(a) * 0.030], c = Math.cos(a), s = Math.sin(a); m.use(SCALE);
      const body = [[0, 0.001], [0.05, 0.016], [0.16, 0.028], [0.34, 0.036], [0.55, 0.031], [0.75, 0.018], [0.88, 0.0095], [0.93, 0.010]].map(([t, r]) => [r, -t * L]).reverse(); m.lathe(at, body, 16, [[c * 0.5, 0, -s * 0.5], [0, 1, 0], [s, 0, c]]);
      const w = (y, z) => [at[0] + s * z, at[1] - y * L, at[2] + c * z]; const fin = (...q) => { const n = [c, 0, -s]; for (const k of [1, -1]) { const v = q.map((p) => m.vertex(add(w(...p), mul(n, 0.0006 * k)), mul(n, k), [p[1], p[0]])); if (k > 0 === (cross(sub(w(...q[1]), w(...q[0])), sub(w(...q[2]), w(...q[0])))[0] * c > 0)) m.tri(v[0], v[1], v[2]); else m.tri(v[0], v[2], v[1]); } };
      fin([0.90, 0], [1.08, 0.042], [1.02, 0]); fin([0.90, 0], [1.08, -0.042], [1.02, 0]); fin([0.32, 0.030], [0.60, 0.024], [0.44, 0.056]); fin([0.60, -0.024], [0.74, -0.016], [0.72, -0.038]);
    }
  },
  /** 나무꾼의 도끼. 쥔 곳은 자루 아래쪽이다. */
  axe(m) {
    m.use(GRIP); const p = [], r = []; for (let k = 0; k <= 14; k++) { const t = k / 14; p.push([0, -0.12 + t * 0.80, 0.012 * Math.sin(t * 5.2 - 0.6)]); r.push(lerp(0.0165, 0.0150, t) + 0.006 * Math.exp(-(((t - 0.0) / 0.05) ** 2))); } m.tube(p, r, 12);
    const y = 0.635; m.use(IRON); m.box([0, y, -0.010], [0.0165, 0.036, 0.036], undefined, 0.005); wedge(m, [[y + 0.034, 0.022, 0.0125], [y + 0.040, 0.070, 0.007], [y + 0.066, 0.128, 0.0008], [y + 0.030, 0.146, 0.0008], [y - 0.020, 0.148, 0.0008], [y - 0.072, 0.132, 0.0008], [y - 0.044, 0.070, 0.007], [y - 0.034, 0.022, 0.0125]]);
  },
  /** 괭이 */
  hoe(m) {
    m.use(GRIP); const p = [], r = []; for (let k = 0; k <= 16; k++) { const t = k / 16; p.push([0.004 * Math.sin(t * 7), -0.34 + t * 1.42, 0.005 * Math.sin(t * 4)]); r.push(0.0155 + 0.0012 * Math.sin(k * 1.7)); } m.tube(p, r, 11);
    const y = 1.065; m.use(IRON); m.tube([[0, y - 0.05, 0], [0, y + 0.02, 0]], [0.021, 0.022], 12); m.box([0, y - 0.004, 0.034], [0.013, 0.011, 0.024], undefined, 0.003); m.box([0, y - 0.030, 0.128], [0.072, 0.0035, 0.092], [[1, 0, 0], norm([0, 1, 0.28]), norm([0, -0.28, 1])], 0.002);
  },
  /** 대장간 망치 */
  hammer(m) { m.use(GRIP).tube([[0, -0.07, 0], [0, 0.06, 0], [0, 0.245, 0]], [0.0165, 0.0140, 0.0125], 12); m.use(IRON).box([0, 0.232, 0.008], [0.021, 0.022, 0.056], undefined, 0.006); },
  /** 왼손의 집게. 끝에 달군 쇠막대를 물고 있다. */
  tongs(m) {
    m.use(IRON); for (const s of [1, -1]) m.tube([[0.012 * s, -0.20, 0], [0.010 * s, -0.05, 0], [0.011 * s, 0.10, 0], [0, 0.20, 0.004 * s], [-0.014 * s, 0.25, 0], [-0.012 * s, 0.315, 0]], [0.0055, 0.0062, 0.0062, 0.0085, 0.0075, 0.0060], 8); m.box([0, 0.205, 0], [0.013, 0.013, 0.010], undefined, 0.004);
    const bar = [0.27, 0.33, 0.38, 0.43, 0.48, 0.53]; for (let i = 0; i + 1 < bar.length; i++) m.use(IRON, [0.5, 0.5, 0.5], [0.05, 0.25, 0.6, 1, 0.95][i]).tube([[0, bar[i], 0], [0, bar[i + 1], 0]], [0.0095, 0.0095], 8);
  },
  /** 싸리비. 쥔 곳은 자루 위쪽이다. */
  broom(m, rng) {
    m.use(GRIP).tube([[0, 0.13, 0], [0.004, -0.42, 0], [0, -1.04, 0]], [0.0125, 0.0135, 0.0140], 10); m.use(WICKER); for (let i = 0; i < 90; i++) { const a = rng.next() * TAU, r = Math.sqrt(rng.next()), q = 0.020 * r, e = 0.085 * r + 0.012 * rng.next(), l = 0.36 + rng.next() * 0.06; m.tube([[Math.sin(a) * q, -0.97, Math.cos(a) * q], [Math.sin(a) * (q + e * 0.35), -0.97 - l * 0.5, Math.cos(a) * (q + e * 0.35)], [Math.sin(a) * (q + e), -0.97 - l, Math.cos(a) * (q + e)]], [0.0030, 0.0026, 0.0014], 4); }
    for (const y of [-1.005, -1.045]) ring(m, 0.026, y, 0.0042);
  },
};
const HANGS = new Set(['basket', 'bucket', 'fish']);
/** 매달린 것이 옷자락을 미는 모양. 쥔 곳에서 아래로 [위 끝, 아래 끝, 위 반지름, 아래 반지름](m) */
const BULK = { basket: [0.240, 0.320, 0.165, 0.135], bucket: [0.193, 0.422, 0.160, 0.137], fish: [0.055, 0.280, 0.062, 0.080] };
const CLEAR = 0.02; // 매달린 것은 몸 쪽으로 이보다(라디안) 기울지 않는다. 그쪽에는 다리와 옷자락이 받치고 있다
export const GEAR = Object.keys(MAKE);

/** MeshBuilder의 그물을 뼈 하나에 붙은 옷감 그물로 옮긴다. */
function rigid(gpu, m) {
  const buf = new ArrayBuffer(m.count * 44), f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf);
  for (let i = 0; i < m.count; i++) { const o = i * 44, q = i * 36; for (let k = 0; k < 3; k++) f[o / 4 + k] = m.f[q / 4 + k]; for (let k = 0; k < 4; k++) i16[o / 2 + 6 + k] = m.i16[q / 2 + 6 + k]; u8[o + 24] = 255; u8[o + 28] = m.u32[q / 4 + 8]; u8[o + 29] = 122; u8[o + 30] = 110; u8[o + 31] = m.u8[q + 31]; }
  return { vertex: gpu.vertex(new Uint8Array(buf), 'gear'), index: gpu.index(new Uint32Array(m.idx), 'gear'), count: m.idx.length };
}

/** 한 사람이 든 물건 하나. */
export class Gear {
  constructor(world, kind, seed = 1) {
    const { gpu, renderer } = world; this.world = world; this.kind = kind; this.hangs = HANGS.has(kind); const m = new MeshBuilder(); MAKE[kind](m, new Random(seed * 31 + 5)); const mesh = rigid(gpu, m);
    this.data = new Float32Array(24); this.bones = gpu.storage(96, 'gearBone'); this.tilt = [0, 0]; this.speed = [0, 0]; this.fresh = true; this.bulk = null;
    this.drawable = new Drawable({ family: 'garment', vertex: [mesh.vertex], index: mesh.index, indexCount: mesh.count, group: renderer.group('garment', { 0: this.bones, 1: (world.gearPaint ??= gpu.uniform(PAINT, 'gear')) }), radius: 1.4, maxCascade: 2, label: kind });
  }
  /** 쥔 손의 자리와 축. side는 1(왼쪽) 또는 -1, onArm이면 아래팔에 건다. */
  static grip(person, side, onArm = false) {
    const { pose, scale: k, position: P } = person, S = side > 0 ? 'L' : 'R', q = pose.worldQ[BONE[`hand${S}`]], m = (v) => (side > 0 ? v : [-v[0], v[1], v[2]]); const [X, Y, Z] = HAND_AXES.map((v) => quatRotate(q, m(v))); let at = mad(mad(pose.worldP[BONE[`hand${S}`]], Y, 0.078), Z, 0.026);
    if (onArm) { const e = pose.worldP[BONE[`fore${S}`]], w = pose.worldP[BONE[`hand${S}`]]; at = add([0, 1, 2].map((i) => lerp(e[i], w[i], 0.60)), [0, 0.048, 0]); } return { at: [at[0] * k + P[0], at[1] * k + P[1], at[2] * k + P[2]], thumb: X, fingers: Y, palm: Z };
  }
  /** 손에 맞춰 놓는다. blade는 자루 둘레로 날을 돌린 각이다. 매달린 것이면 bulk에 옷자락을 미는 캡슐도 적는다. */
  update(dt, person, side, yaw, blade = 0) {
    const g = Gear.grip(person, side, this.kind === 'basket'); let x, y, z;
    if (this.hangs) { // 손이 빨라지거나 느려지면 뒤처졌다가 돌아온다
      if (this.fresh) { this.last = this.vel = null; this.tilt.fill(0); this.speed.fill(0); }
      const v = this.last && dt > 0 ? [(g.at[0] - this.last[0]) / dt, (g.at[2] - this.last[2]) / dt] : null, a = v && this.vel ? v.map((q, i) => clamp((q - this.vel[i]) / dt, -9, 9)) : [0, 0]; this.vel = v; const n = Math.max(1, Math.ceil(dt / 0.008)), d = dt / n;
      for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { this.speed[k] += (-34 * this.tilt[k] - 3.2 * a[k] - 3.4 * this.speed[k]) * d; this.tilt[k] = clamp(this.tilt[k] + this.speed[k] * d, -0.3, 0.3); }
      const out = [side * Math.cos(yaw), -side * Math.sin(yaw)], back = Math.max(0, -CLEAR - this.tilt[0] * out[0] - this.tilt[1] * out[1]), lean = this.tilt.map((v, i) => v + back * out[i]);
      y = norm([-lean[0], 1, -lean[1]]); z = norm(mad([Math.sin(yaw), 0, Math.cos(yaw)], y, -(Math.sin(yaw) * y[0] + Math.cos(yaw) * y[2]))); x = cross(y, z);
    } else { y = g.thumb; const c = Math.cos(blade), s = Math.sin(blade); z = add(mul(g.fingers, -c), mul(g.palm, s)); x = norm(cross(y, z)); z = cross(x, y); }
    this.last = g.at; const k = person.scale, d = this.data; if (this.hangs) { const [a, b, ra, rb] = BULK[this.kind]; this.bulk = [mad(g.at, y, -a * k), mad(g.at, y, -b * k), ra * k, rb * k]; } d.copyWithin(12, 0, 12); d.set([x[0] * k, y[0] * k, z[0] * k, g.at[0], x[1] * k, y[1] * k, z[1] * k, g.at[1], x[2] * k, y[2] * k, z[2] * k, g.at[2]]); if (this.fresh) { d.copyWithin(12, 0, 12); this.fresh = false; }
    this.world.gpu.queue.writeBuffer(this.bones, 0, d); this.drawable.center = g.at;
  }
}

/** 한 사람이 두 손에 든 것들. 바꿔 들면 보이는 것도 함께 바뀐다. 만든 물건은 간직했다가 다시 쓴다. */
export class Hands {
  constructor(world, scene, seed) { Object.assign(this, { world, scene, seed }); this.made = new Map(); this.held = []; this.names = ''; this.shown = false; }
  /** kinds는 [앞손에 든 것, 다른 손에 든 것]이다. 빈손이면 빈 목록이다. */
  hold(kinds) {
    const names = kinds.join(); if (names === this.names) return; const was = this.shown; this.show(false); this.names = names;
    this.held = kinds.map((k) => { if (!this.made.has(k)) this.made.set(k, new Gear(this.world, k, this.seed)); const g = this.made.get(k); g.fresh = true; return g; }); this.show(was);
  }
  show(on) { if (on === this.shown) return; this.shown = on; const { drawables } = this.scene; for (const g of this.held) if (on) drawables.add(g.drawable); else drawables.delete(g.drawable); }
  /** 자리가 갑자기 바뀌었다. 흔들림을 처음부터 다시 센다. */
  settle() { for (const g of this.held) g.fresh = true; }
  /** side는 앞손이 어느 쪽인지(1 왼쪽, -1 오른쪽), blade는 자루 둘레로 날을 돌린 각이다. 매달린 짐이 있으면 돌려준다. */
  update(dt, person, side, yaw, blade = 0) { this.held.forEach((g, i) => g.update(dt, person, i ? -side : side, yaw, blade)); return this.held.find((g) => g.hangs) ?? null; }
}
