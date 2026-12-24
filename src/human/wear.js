// 몸에 걸친 천(망토와 치마). 몸의 뼈에서 캡슐과 꿰인 줄을 구해 천 계산(sim/cloth.js)에 넘긴다.
import { Drawable } from '../gpu/renderer.js';
import { Cloth, Body, Shell } from '../sim/cloth.js';
import { LAYER } from '../gpu/materials.js';
import { BONE, REST } from './skeleton.js';
import { riders } from './belt.js';
import { add, mul, sub, norm, lerp, wrapAngle } from '../core/math.js';

const WAKE = 0.62; // 몸이 지나가며 함께 끌고 가는 공기의 비율. 등 뒤의 천은 그만큼 바람을 덜 받는다. 끌려온 공기는 그 자리에 불던 바람도 밀어낸다
const WHIRL = 1; // 한 장에 이보다(라디안) 돌면 세워 놓은 것으로 보고 옷을 새로 늘어뜨린다. 가장 급히 돌 때도 초당 20장에서 0.3라디안을 넘지 않는다
const SMOOTH = 5; // 알갱이 한 칸을 화면에서 몇 조각으로 나누나
const J = (n) => REST[BONE[n]];
const catmull = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const along = (a, b, l) => add(b, mul(norm(sub(b, a)), l));

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ellipsoid = (p, c, r) => { const q = p.map((v, i) => v - c[i]), a = Math.hypot(...q.map((v, i) => v / r[i])), b = Math.hypot(...q.map((v, i) => v / (r[i] * r[i]))); return a < 1e-4 ? -Math.min(...r) : a * (a - 1) / b; };
/** 허리띠 높이의 몸통까지 거리(cm). human_body.wgsl의 torsoSDF에서 허리와 엉덩이만 옮겼다. 그쪽 치수를 바꾸면 여기도 바꾼다. */
function waistSDF(p, { feminine: g = 0, weight: f = 0, muscle: m = 0.5 }) {
  const d = smin(ellipsoid(p, [0, 107.5, 0.4 + f * 1.8], [13.8 - 2.4 * g + f * 3.2, 14, 10 - 1.4 * g + f * 4.6]), ellipsoid(p, [0, 95.5, -0.4], [16 + g + f * 1.6, 10.5, 11 + f * 1.5]), 6); return smin(d, ellipsoid([Math.abs(p[0]), p[1], p[2]], [7.2, 92, -5.5], [8.2, 8.6, 7.2]), 4) - m * 0.4;
}
/** 허리띠 아랫단 바로 안쪽, 몸통에서 gap(cm)만큼 떨어진 자리(m). a는 앞에서 왼쪽으로 돈 각이다. */
function waistline(shape, a, gap) {
  const at = (r) => { const z = -0.8 + r * Math.cos(a); return [r * Math.sin(a), 99.6 + 0.08 * z, z]; }; let lo = 0, hi = 45; for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; if (waistSDF(at(r), shape) < gap) lo = r; else hi = r; } return at(lo).map((v) => v / 100);
}

/** 옷을 입은 몸의 캡슐. [뼈, 끝점, 끝점, 반지름, 반지름] 쉬는 자세의 m. over는 치마 위에 걸치는 망토가 더 비켜야 하는 두께다. 무릎부터 장화 목까지는 바지와 장화가 뒤로 불룩해 따로 굵게 둔다(human_body.wgsl의 trouserSDF와 bootSDF). */
function capsules(shape, over, hands = true) {
  const g = shape.feminine ?? 0, f = shape.weight ?? 0, L = []; const both = (bone, a, b, ra, rb) => { for (const s of [1, -1]) L.push([BONE[bone + (s > 0 ? 'L' : 'R')], [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], ra, rb]); }; const mid = (bone, w, y, z, r) => L.push([BONE[bone], [-w, y, z], [w, y, z], r, r]); const front = (p) => [p[0], p[1], p[2] + 0.012]; const back = (p, d) => [p[0], p[1], p[2] - d], calf = along(J('footL'), J('shinL'), -0.205);
  if (over && (shape.knife ?? 1)) L.push([BONE.sheath, [0.232, 0.80, -0.075], [0.222, 1.085, 0.020], 0.036, 0.030]); // 허리의 칼
  if (over) { mid('chest', 0.052 - 0.012 * g, 1.305, -0.010, 0.140 - 0.012 * g); mid('chest', 0.070, 1.385, -0.026, 0.112); both('clav', [0.030, 1.466, -0.034], [0.172, 1.420, -0.018], 0.060, 0.068); both('arm', J('armL'), J('foreL'), 0.074, 0.076); both('arm', along(J('armL'), J('foreL'), -0.05), along(J('armL'), J('foreL'), 0.012), 0.066, 0.070); both('fore', J('foreL'), J('handL'), 0.076, 0.058); both('hand', J('handL'), along(J('foreL'), J('handL'), 0.17), 0.060, 0.052); }
  mid('spine', 0.040, 1.115, 0.002 + f * 0.02, 0.128 - 0.016 * g + f * 0.04 + over); mid('hips', 0.050 + 0.008 * g, 0.985, -0.008, (over ? 0.138 : 0.124) + f * 0.02 + over * 1.4); mid('hips', 0.066, 0.915, -0.040, 0.110 + over);
  both('thigh', front(J('thighL')), front(J('shinL')), 0.112 + over, 0.088 + over); both('shin', back(J('shinL'), 0.010), back(calf, 0.012), 0.093, 0.088); both('shin', calf, J('footL'), 0.076, 0.062); both('foot', J('footL'), J('toeL'), 0.058, 0.044); const solid = L.length;
  if (!over && hands) { both('fore', J('foreL'), J('handL'), 0.050, 0.036); both('hand', J('handL'), along(J('foreL'), J('handL'), 0.12), 0.040, 0.036); } // 치마가 스치는 손에 밀린다. 뒷짐 진 손은 자락을 물고 늘어지므로 뺀다
  return { caps: L, solid };
}

/** 망토: 양어깨에 걸려 등으로 늘어진다. */
function cloakPlan(o, shape) {
  const cols = o.cols ?? 41, rows = o.rows ?? 25, wide = 0.166 - 0.016 * (shape.feminine ?? 0); const LINE = [[0, 1.490, -0.134], [0.40, 1.491, -0.112], [0.74, 1.487, -0.066], [1, 1.464, -0.036]]; // 등 한가운데에서 어깨 끝까지. [너비 비율, 높이, 앞뒤]
  const side = (i) => 1 - (2 * i) / (cols - 1); const pin = (i) => { const t = side(i), k = Math.abs(t) * (LINE.length - 1), n = Math.min(LINE.length - 2, Math.floor(k)), f = k - n; const at = (q) => { const P = (m) => (m < 0 ? (q ? LINE[-m][q] : -LINE[-m][0]) : LINE[Math.min(m, LINE.length - 1)][q]); return catmull(P(n - 1), P(n), P(n + 1), P(n + 2), f); }; return { bone: BONE.chest, p: [at(0) * wide * Math.sign(t), at(1), at(2)] }; };
  return { cols, rows, length: o.length, width: (t) => lerp(0.40, o.width ?? 1.42, Math.pow(t, 0.9)), stiff: 5, weight: o.weight ?? 0.8, folds: true, facing: true, spread: (t) => lerp(0.34, o.spread ?? 0.62, t), thick: 0.0022, trimWidth: 0.030, fuzz: 0.9, ledge: 0.10, pin, out: (i) => { const t = side(i); return [t * 0.9, 0, -1.1 + 0.5 * t * t]; } };
}
/** 치마: 허리띠 밑에서 허리를 한 바퀴 두른다. pleats는 허리에 잡은 주름의 수이고, 주름마다 안팎으로 접혀 아래로 이어진다. */
function skirtPlan(o, shape) {
  const cols = o.cols ?? 40, rows = o.rows ?? 10; const f = shape.weight ?? 0, at = (i) => (-i / cols) * Math.PI * 2, n = o.pleats ?? Math.round(cols / 5), fold = (i) => Math.cos((i / cols) * n * Math.PI * 2 + 0.7 * Math.sin((i / cols) * Math.PI * 6));
  return { cols, rows, wrap: true, length: o.length, width: (t) => lerp(1.10 + f * 0.17, (o.flare ?? 1.55) + f * 0.17, t), stiff: o.stiff ?? 0.35, weight: o.weight ?? 0.62, thick: 0.0016, trimWidth: 0.020, fuzz: 0.8, ledge: 0.04, pin: (i) => ({ bone: BONE.hips, p: waistline(shape, at(i), 2.3 + 0.25 * fold(i)) }), out: (i) => { const w = 0.35 + 0.30 * fold(i); return [Math.sin(at(i)) * w, 0, Math.cos(at(i)) * w]; } };
}

export class Wear {
  constructor(person, plan, slots) {
    this.person = person; this.sheets = []; this.fresh = true; this.drag = [0, 0, 0];
    if (plan.skirt) this.sheets.push(this.make(skirtPlan(plan.skirt, person.look.shape), plan.skirt.slot ?? 0, plan.skirt, slots, 0)); if (plan.cloak) this.sheets.push(this.make(cloakPlan(plan.cloak, person.look.shape), plan.cloak.slot ?? 6, plan.cloak, slots, plan.skirt ? 0.026 : 0.008));
    this.shell = this.sheets.length > 1 ? new Shell() : null; this.drawables = this.sheets.map((s) => s.drawable); this.riders = plan.skirt ? riders(person.look.shape, BONE) : [];
  }
  make(p, slot, o, slots, over) {
    const { caps, solid } = capsules(this.person.look.shape, over, this.person.look.habit !== 'back'), body = new Body(caps.length, solid);
    const { gpu, renderer } = this.person.world; const cloth = new Cloth(p); const n = cloth.count, m = slots[slot]; const color = o.color ?? m.slice(0, 3), trim = o.trim ?? color.map((x) => x * 0.72);
    const dots = gpu.storage(n * 32, 'clothDots'); const info = new ArrayBuffer(112), f = new Float32Array(info), u = new Uint32Array(info); f.set([...color, m[3], m[4], m[5], m[6], p.fuzz, ...trim, p.trimWidth]); u.set([p.cols, p.rows, SMOOTH, p.wrap ? 1 : 0], 12); f.set([p.width(0), p.width(1), p.length, p.thick, o.mud ?? 0.35, 0.26, LAYER[o.apron?.cloth ?? 'linen'].id, 0, ...(o.apron?.color ?? [0, 0, 0]), o.apron?.half ?? 0], 16);
    const W = (p.wrap ? p.cols : p.cols - 1) * SMOOTH + 1, H = (p.rows - 1) * SMOOTH + 1, one = W * H; const idx = []; const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = y * W + x; quad(a, a + W, a + W + 1, a + 1); quad(one + a, one + a + 1, one + a + W + 1, one + a + W); }
    for (let x = 0; x < W - 1; x++) { const a = (H - 1) * W + x; quad(a, one + a, one + a + 1, a + 1); } if (!p.wrap) for (let y = 0; y < H - 1; y++) for (const x of [0, W - 1]) { const a = y * W + x; quad(a, a + W, one + a + W, one + a); }
    const drawable = new Drawable({ family: 'cloth', vertex: [], index: gpu.index(new Uint32Array(idx), 'cloth'), indexCount: idx.length, group: renderer.group('cloth', { 0: dots, 1: gpu.uniform(new Uint8Array(info), 'weave') }), radius: 1.6, label: 'cloth' });
    return { cloth, caps, body, dots, drawable, ledge: p.ledge, wrap: p.wrap, pins: Array.from({ length: p.cols }, (_, i) => p.pin(i)), out: p.out, data: new Float32Array(n * 8) };
  }
  /** 뼈 bone에 붙은 쉬는 자세의 점이 지금 있는 자리. */
  at(bone, q) { const m = this.person.pose.matrices, o = bone * 12; return [m[o] * q[0] + m[o + 1] * q[1] + m[o + 2] * q[2] + m[o + 3], m[o + 4] * q[0] + m[o + 5] * q[1] + m[o + 6] * q[2] + m[o + 7], m[o + 8] * q[0] + m[o + 9] * q[1] + m[o + 10] * q[2] + m[o + 11]]; }
  update(dt, air) {
    this.hang(); const { person } = this, k = person.scale; const place = () => { for (const s of this.sheets) { s.body.turn(); s.caps.forEach(([b, p, q, ra, rb], i) => s.body.set(i, this.at(b, p), this.at(b, q), ra * k, rb * k)); s.cloth.turn(); s.pins.forEach((p, i) => s.cloth.setPin(i, this.at(p.bone, p.p))); } };
    const here = person.position, m = person.pose.matrices, o = BONE.hips * 12, facing = Math.atan2(m[o + 2], m[o + 10]); let was = this.last ?? here; const far = Math.hypot(here[0] - was[0], here[2] - was[2]) > Math.max(0.3, dt * 9) || Math.abs(wrapAngle(facing - (this.facing ?? facing))) > WHIRL; this.last = [...here]; this.facing = facing; if (far) { this.drag = [0, 0, 0]; was = here; }
    if (this.fresh || far) { // 처음이거나, 달려서는 갈 수 없는 거리를 한 번에 옮겼거나 몸이 한 장 만에 돌아섰으면 새로 늘어뜨리고 가라앉힌다
      place(); place(); for (const s of this.sheets) s.cloth.drape((i) => { const d = s.out(i); return [m[o] * d[0] + m[o + 2] * d[2], 0, m[o + 8] * d[0] + m[o + 10] * d[2]]; }, s.ledge * k, s.wrap ? s.body : null); this.fresh = false; const still = { wind: (x, y, z, w) => { w[0] = w[1] = w[2] = 0; }, floor: air?.floor ?? (() => here[1]) }; for (let i = 0; i < 45; i++) this.step(1 / 60, still); for (const s of this.sheets) this.send(s, true); this.hang(1);
    }
    if (!(dt > 0) || !air) return; place();
    const drag = this.drag, ease = Math.min(1, dt * 6); drag[0] += ((here[0] - was[0]) / dt * WAKE - drag[0]) * ease; drag[2] += ((here[2] - was[2]) / dt * WAKE - drag[2]) * ease; const open = 1 / (1 + Math.hypot(drag[0], drag[2])); // 끌려온 공기가 빠를수록 옆바람이 등 뒤에 덜 닿는다. 그대로 두면 달리는 내내 망토가 한쪽으로 쏠려 굳어 보인다
    const wind = (x, y, z, w) => { air.wind(x, y, z, w); w[0] = w[0] * open + drag[0]; w[1] *= open; w[2] = w[2] * open + drag[2]; };
    this.step(dt, { wind, floor: air.floor }); for (const s of this.sheets) this.send(s); this.hang(dt);
  }
  /** 허리에 찬 것을 치마 위에 얹는다. dt가 없으면 지난번 자리를 그대로 쓴다. */
  hang(dt = 0) { const M = this.person.pose.matrices, h = BONE.hips * 12; for (const r of this.riders) { if (dt > 0) r.fit(dt, this.sheets[0].cloth, M.subarray(h, h + 12)); r.place(M); } }
  rest() { for (const { data, cloth, dots } of this.sheets) { const half = cloth.count * 4; data.copyWithin(half, 0, half); this.person.world.gpu.queue.writeBuffer(dots, 0, data); } }
  /** 치마를 먼저 움직이고, 망토는 그 치마 바깥에 머물게 한다. */
  step(dt, { wind, floor }) { const [inner, outer] = this.sheets; inner.cloth.step(dt, inner.body, wind, floor); if (outer) { this.shell.fit(inner.cloth); outer.cloth.step(dt, outer.body, wind, floor, this.shell); } }
  send(s, twice = false) {
    const { data, cloth } = s, half = cloth.count * 4; data.copyWithin(half, 0, half); for (let i = 0, a = 0, b = 0; i < cloth.count; i++, a += 4, b += 3) { data[a] = cloth.x[b]; data[a + 1] = cloth.x[b + 1]; data[a + 2] = cloth.x[b + 2]; } if (twice) data.copyWithin(half, 0, half); this.person.world.gpu.queue.writeBuffer(s.dots, 0, data); s.drawable.center = [this.person.position[0], this.person.position[1] + 0.9 * this.person.scale, this.person.position[2]];
  }
}
