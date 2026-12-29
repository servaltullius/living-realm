// 몸에 걸친 천(망토와 치마). 몸의 뼈에서 캡슐과 꿰인 줄을 구해 천 계산(sim/cloth.js)에 넘긴다.
import { Drawable } from '../gpu/renderer.js';
import { Cloth, Body, Shell } from '../sim/cloth.js';
import { LAYER } from '../gpu/materials.js';
import { BONE, REST } from './skeleton.js';
import { riders } from './belt.js';
import { bodyOf } from './body.js';
import { engraving, sewn } from './armor/suit.js';
import { tuckedAt } from './armor/knight.js';
import { add, mul, sub, norm, lerp, smoothstep, wrapAngle } from '../core/math.js';

const WAKE = 0.62; // 몸이 지나가며 함께 끌고 가는 공기의 비율. 등 뒤의 천은 그만큼 바람을 덜 받는다. 끌려온 공기는 그 자리에 불던 바람도 밀어낸다
const WHIRL = 1; // 한 장에 이보다(라디안) 돌면 세워 놓은 것으로 보고 옷을 새로 늘어뜨린다. 가장 급히 돌 때도 초당 20장에서 0.3라디안을 넘지 않는다
const PARTED = 5; // 앉으면 앞뒤 트임이 이만큼(배) 벌어져 자락이 두 허벅지 위로 나뉘어 놓인다. 천은 한 장의 고리로 셈하므로 풀어 주지 않으면 앞자락이 배 앞에 접혀 쌓인다
const LAID = 0.65; // 무릎에 얹은 팔과 손은 이만큼 가늘게 본다. 선 자세의 굵기로 두면 허벅지와 겹쳐, 그 사이의 천이 갈 곳을 잃고 접히거나 걸린다
const SMOOTH = 5; // 알갱이 한 칸을 화면에서 몇 조각으로 나누나
const J = (n) => REST[BONE[n]];
const catmull = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const along = (a, b, l) => add(b, mul(norm(sub(b, a)), l));

/** 높이 high(cm, 허리띠 아랫단 바로 안쪽)에서 몸통에서 gap(cm)만큼 떨어진 자리(m). a는 앞에서 왼쪽으로 돈 각이다. */
function waistline(shape, a, gap, high = 99.6) {
  const at = (r) => { const z = -0.8 + r * Math.cos(a); return [r * Math.sin(a), high + 0.08 * z, z]; }; const { torso } = bodyOf(shape); let lo = 0, hi = 45; for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; if (torso(at(r)) < gap) lo = r; else hi = r; } return at(lo).map((v) => v / 100);
}

/** 옷을 입은 몸의 캡슐. [뼈, 끝점, 끝점, 반지름, 반지름] 쉬는 자세의 m. over는 치마 위에 걸치는 망토가 더 비켜야 하는 두께다. 무릎부터 장화 목까지는 바지와 장화가 뒤로 불룩해 따로 굵게 둔다(human_body.wgsl의 trouserSDF와 bootSDF). */
export function capsules(shape, over, hands = true) {
  const g = shape.feminine ?? 0, f = shape.weight ?? 0, { seat = 0, seatLow = 0 } = shape.form ?? {}, thin = 0.008 * (shape.snug ?? 0), L = []; const both = (bone, a, b, ra, rb) => { for (const s of [1, -1]) L.push([BONE[bone + (s > 0 ? 'L' : 'R')], [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], ra, rb]); }; const mid = (bone, w, y, z, r) => L.push([BONE[bone], [-w, y, z], [w, y, z], r, r]); const front = (p) => [p[0], p[1], p[2] + 0.012 - 1.5 * thin]; const back = (p, d) => [p[0], p[1], p[2] - d], calf = along(J('footL'), J('shinL'), -0.205);
  if (over && (shape.knife ?? 1)) L.push([BONE.sheath, [0.232, 0.80, -0.075], [0.222, 1.085, 0.020], 0.036, 0.030]); // 허리의 칼
  if (over) { mid('chest', 0.052 - 0.012 * g, 1.305, -0.010, 0.140 - 0.012 * g); mid('chest', 0.070, 1.385, -0.026, 0.112); both('clav', [0.030, 1.466, -0.034], [0.172, 1.420, -0.018], 0.060, 0.068); both('arm', J('armL'), J('foreL'), 0.074, 0.076); both('arm', along(J('armL'), J('foreL'), -0.05), along(J('armL'), J('foreL'), 0.012), 0.066, 0.070); both('fore', J('foreL'), J('handL'), 0.076, 0.058); both('hand', J('handL'), along(J('foreL'), J('handL'), 0.17), 0.060, 0.052); }
  mid('spine', 0.040, 1.115, 0.002 + f * 0.02, 0.128 - 0.016 * g + f * 0.04 + over); mid('hips', 0.050 + 0.008 * g, 0.985 - 2 * thin, -0.008 + 0.3 * thin, (over ? 0.138 : 0.124 - 2 * thin) + f * 0.02 + over * 1.4); mid('hips', 0.066, 0.915 - seatLow / 100, -0.040, 0.110 + seat / 100 - 0.9 * thin + over);
  both('thigh', front(J('thighL')), add(front(J('shinL')), [1.6 * thin, 0, 2.2 * thin]), 0.112 - 2.6 * thin + over, 0.088 - thin + over); both('shin', back(J('shinL'), 0.010), back(calf, 0.012), 0.093 - thin, 0.088 - thin); both('shin', calf, J('footL'), 0.076, 0.062); both('foot', J('footL'), J('toeL'), 0.058, 0.044); const solid = L.length;
  if (!over && hands) { both('fore', J('foreL'), J('handL'), 0.050, 0.036); both('hand', J('handL'), along(J('foreL'), J('handL'), 0.12), 0.040, 0.036); } // 치마가 스치는 손에 밀린다. 뒷짐 진 손은 자락을 물고 늘어지므로 뺀다
  return { caps: L, solid };
}

/** 망토: 양어깨에 걸려 등으로 늘어진다. */
function cloakPlan(o, shape) {
  const cols = o.cols ?? 41, rows = o.rows ?? 25, wide = 0.166 - 0.016 * (shape.feminine ?? 0); const LINE = [[0, 1.490, -0.134], [0.40, 1.491, -0.112], [0.74, 1.487, -0.066], [1, 1.464, -0.036]]; // 등 한가운데에서 어깨 끝까지. [너비 비율, 높이, 앞뒤]
  const side = (i) => 1 - (2 * i) / (cols - 1); const pin = (i) => { const t = side(i), k = Math.abs(t) * (LINE.length - 1), n = Math.min(LINE.length - 2, Math.floor(k)), f = k - n; const at = (q) => { const P = (m) => (m < 0 ? (q ? LINE[-m][q] : -LINE[-m][0]) : LINE[Math.min(m, LINE.length - 1)][q]); return catmull(P(n - 1), P(n), P(n + 1), P(n + 2), f); }; return { bone: BONE.chest, p: [at(0) * wide * Math.sign(t), at(1), at(2)] }; };
  return { cols, rows, length: o.length, width: (t) => lerp(0.40, o.width ?? 1.42, Math.pow(t, 0.9)), stiff: 5, weight: o.weight ?? 0.8, folds: true, facing: true, spread: (t) => lerp(0.34, o.spread ?? 0.62, t), thick: 0.0022, trimWidth: 0.030, fuzz: 0.9, ledge: 0.10, pin, out: (i) => { const t = side(i); return [t * 0.9, 0, -1.1 + 0.5 * t * t]; } };
}
/** 치마: 허리띠 밑에서 허리를 한 바퀴 두른다. pleats는 허리에 잡은 주름의 수이고, 주름마다 안팎으로 접혀 아래로 이어진다. deep은 주름의 깊이, gap은 허리에서 뜬 거리(cm), full은 자락의 가운데가 엉덩이를 감싸려고 더 넓어지는 폭(m)이다. high(a)는 꿰는 높이(cm)로, 비스듬히 두른 띠 밑에서 나오는 치마만 준다. */
function skirtPlan(o, shape, high) {
  const cols = o.cols ?? 40, rows = o.rows ?? 10, deep = o.deep ?? 1; const f = shape.weight ?? 0, at = (i) => (-i / cols) * Math.PI * 2, n = o.pleats ?? Math.round(cols / 5), fold = (i) => Math.cos((i / cols) * n * Math.PI * 2 + 0.7 * Math.sin((i / cols) * Math.PI * 6));
  const top = high && Math.max(...Array.from({ length: cols }, (_, i) => high(at(i)))), drop = high && ((i) => (top - high(at(i))) / 100);
  return { cols, rows, wrap: true, length: o.length, drop, width: (t) => lerp((o.waist ?? 1.10) + f * 0.17, (o.flare ?? 1.55) + f * 0.17, t) + 4 * (o.full ?? 0) * t * (1 - t), stiff: o.stiff ?? 0.35, weight: o.weight ?? 0.62, thick: 0.0016, trimWidth: o.trimWidth ?? 0.020, fuzz: 0.8, ledge: 0.04, slits: o.cut ? [[0, 2], [cols / 2, 1]] : [], pin: (i) => ({ bone: BONE.hips, p: waistline(shape, at(i), (o.gap ?? 2.3) + 0.25 * deep * fold(i), high?.(at(i))) }), out: (i) => { const w = 0.35 + 0.30 * deep * fold(i); return [Math.sin(at(i)) * w, 0, Math.cos(at(i)) * w]; } };
}

export class Wear {
  constructor(person, plan, slots) {
    this.person = person; this.sheets = []; this.fresh = true; this.drag = [0, 0, 0];
    if (plan.skirt) this.sheets.push(this.make(skirtPlan(plan.skirt, person.look.shape, person.look.armor ? tuckedAt : undefined), plan.skirt.slot ?? 0, plan.skirt, slots, 0)); if (plan.cloak) this.sheets.push(this.make(cloakPlan(plan.cloak, person.look.shape), plan.cloak.slot ?? 6, plan.cloak, slots, plan.skirt ? 0.026 : 0.008));
    this.shell = this.sheets.length > 1 ? new Shell() : null; this.drawables = this.sheets.map((s) => s.drawable); this.riders = plan.skirt ? riders(person, BONE) : [];
  }
  make(p, slot, o, slots, over) {
    const { caps, solid } = capsules(this.person.look.shape, over, this.person.look.habit !== 'back'), body = new Body(caps.length, solid);
    const { gpu, renderer } = this.person.world; const cloth = new Cloth(p); const n = cloth.count, m = slots[slot]; const color = o.color ?? m.slice(0, 3), trim = o.trim ?? color.map((x) => x * 0.72);
    const dots = gpu.storage(n * 32, 'clothDots'); const info = new ArrayBuffer(112), f = new Float32Array(info), u = new Uint32Array(info); f.set([...color, m[3], m[4], m[5], m[6], p.fuzz, ...trim, p.trimWidth]); u.set([p.cols, p.rows, SMOOTH, p.wrap ? 1 : 0], 12); f.set([p.width(0), p.width(1), p.length, p.thick, o.mud ?? 0.35, 0.26, LAYER[o.apron?.cloth ?? 'linen'].id, 0, ...(o.apron?.color ?? [0, 0, 0]), o.apron?.half ?? 0], 16);
    const W = (p.wrap ? p.cols : p.cols - 1) * SMOOTH + 1, H = (p.rows - 1) * SMOOTH + 1, one = W * H; const idx = []; const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = y * W + x; quad(a, a + W, a + W + 1, a + 1); quad(one + a, one + a + 1, one + a + W + 1, one + a + W); }
    for (let x = 0; x < W - 1; x++) { const a = (H - 1) * W + x; quad(a, one + a, one + a + 1, a + 1); } if (!p.wrap) for (let y = 0; y < H - 1; y++) for (const x of [0, W - 1]) { const a = y * W + x; quad(a, a + W, one + a + W, one + a); }
    const family = o.cut ? 'tabard' : 'cloth', entries = { 0: dots, 1: gpu.uniform(new Uint8Array(info), 'weave') }; if (o.cut) { // 트인 자락 안에 받쳐 입은 사슬 한 겹을 더한다
      const { side, front, back, rise, mail, thread } = o.cut; entries[2] = gpu.uniform(new Float32Array([...side, m[3], ...front, ...back, rise, mail, 0.011, 100 / 9, ...thread, 0, ...sewn(), 0, 0, 0, 0]), 'cut'); entries[3] = engraving(this.person.world, this.person.down).createView(); for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = 2 * one + y * W + x; quad(a, a + W, a + W + 1, a + 1); }
    }
    const drawable = new Drawable({ family, vertex: [], index: gpu.index(new Uint32Array(idx), 'cloth'), indexCount: idx.length, group: renderer.group(family, entries), radius: 1.6, label: 'cloth' });
    return { cloth, caps, body, dots, drawable, ledge: p.ledge, wrap: p.wrap, pins: Array.from({ length: p.cols }, (_, i) => p.pin(i)), out: p.out, data: new Float32Array(n * 8) };
  }
  /** 뼈 bone에 붙은 쉬는 자세의 점이 지금 있는 자리. */
  at(bone, q) { const m = this.person.pose.matrices, o = bone * 12; return [m[o] * q[0] + m[o + 1] * q[1] + m[o + 2] * q[2] + m[o + 3], m[o + 4] * q[0] + m[o + 5] * q[1] + m[o + 6] * q[2] + m[o + 7], m[o + 8] * q[0] + m[o + 9] * q[1] + m[o + 10] * q[2] + m[o + 11]]; }
  /** load는 손에 들어 옷자락에 스치는 물건(gear.js의 Gear)이다. */
  update(dt, air, load = null) {
    this.hang(); const { person } = this, k = person.scale; const rest = 1 - LAID * this.lap(), place = () => { for (const s of this.sheets) { s.body.turn(); s.caps.forEach(([b, p, q, ra, rb], i) => { const g = k * person.pose.girth(b) * (i < s.body.solid ? 1 : rest); s.body.set(i, this.at(b, p), this.at(b, q), ra * g, rb * g); }); s.body.bear(load); s.cloth.turn(); s.pins.forEach((p, i) => s.cloth.setPin(i, this.at(p.bone, p.p))); } };
    const here = person.position, m = person.pose.matrices, o = BONE.hips * 12, facing = Math.atan2(m[o + 2], m[o + 10]); let was = this.last ?? here; const far = Math.hypot(here[0] - was[0], here[2] - was[2]) > Math.max(0.3, dt * 9) || Math.abs(wrapAngle(facing - (this.facing ?? facing))) > WHIRL; this.last = [...here]; this.facing = facing; if (far) { this.drag = [0, 0, 0]; was = here; }
    if (this.fresh || far) { // 처음이거나, 달려서는 갈 수 없는 거리를 한 번에 옮겼거나 몸이 한 장 만에 돌아섰으면 새로 늘어뜨리고 가라앉힌다
      place(); place(); for (const s of this.sheets) s.cloth.drape((i) => { const d = s.out(i); return [m[o] * d[0] + m[o + 2] * d[2], 0, m[o + 8] * d[0] + m[o + 10] * d[2]]; }, s.ledge * k, s.wrap ? s.body : null); this.fresh = false; const still = { wind: (x, y, z, w) => { w[0] = w[1] = w[2] = 0; }, floor: air?.floor ?? (() => here[1]) }; for (let i = 0; i < 45; i++) this.step(1 / 60, still); for (const s of this.sheets) this.send(s, true); this.hang(1);
    }
    if (!(dt > 0) || !air) return; place();
    const drag = this.drag, ease = Math.min(1, dt * 6); drag[0] += ((here[0] - was[0]) / dt * WAKE - drag[0]) * ease; drag[2] += ((here[2] - was[2]) / dt * WAKE - drag[2]) * ease; const open = 1 / (1 + Math.hypot(drag[0], drag[2])); // 끌려온 공기가 빠를수록 옆바람이 등 뒤에 덜 닿는다. 그대로 두면 달리는 내내 망토가 한쪽으로 쏠려 굳어 보인다
    const wind = (x, y, z, w) => { air.wind(x, y, z, w); w[0] = w[0] * open + drag[0]; w[1] *= open; w[2] = w[2] * open + drag[2]; };
    this.seat(); this.step(dt, { wind, floor: air.floor }); for (const s of this.sheets) this.send(s); this.hang(dt);
  }
  /** 허리에 찬 것을 치마 위에 얹는다. dt가 없으면 지난번 자리를 그대로 쓴다. */
  hang(dt = 0) { if (!this.riders.length) return; const { pose } = this.person, m = pose.rigid(BONE.hips); for (const r of this.riders) { if (dt > 0) { r.sway(dt, m); r.fit(dt, this.sheets[0].cloth, m); } r.place(pose.matrices, m); } }
  /** 앉은 정도(0..1). 허벅지가 얼마나 누웠는지로 잰다. */
  lap() { const { worldP: P } = this.person.pose, down = Math.min(...['L', 'R'].map((s) => norm(sub(P[BONE[`shin${s}`]], P[BONE[`thigh${s}`]]))[1])); return smoothstep(-0.75, -0.25, down); }
  /** 두 허벅지가 함께 들린 만큼 치마의 트임을 벌린다. 걸을 때는 한쪽만 들려 벌어지지 않는다. */
  seat() { const lap = this.lap(); for (const s of this.sheets) if (s.wrap) s.cloth.part(PARTED * lap); }
  rest() { for (const { data, cloth, dots } of this.sheets) { const half = cloth.count * 4; data.copyWithin(half, 0, half); this.person.world.gpu.queue.writeBuffer(dots, 0, data); } }
  /** 치마를 먼저 움직이고, 망토는 그 치마 바깥에 머물게 한다. */
  step(dt, { wind, floor }) { const [inner, outer] = this.sheets; inner.cloth.step(dt, inner.body, wind, floor); if (outer) { this.shell.fit(inner.cloth); outer.cloth.step(dt, outer.body, wind, floor, this.shell); } }
  send(s, twice = false) {
    const { data, cloth } = s, half = cloth.count * 4; data.copyWithin(half, 0, half); for (let i = 0, a = 0, b = 0; i < cloth.count; i++, a += 4, b += 3) { data[a] = cloth.x[b]; data[a + 1] = cloth.x[b + 1]; data[a + 2] = cloth.x[b + 2]; } if (twice) data.copyWithin(half, 0, half); this.person.world.gpu.queue.writeBuffer(s.dots, 0, data); s.drawable.center = [this.person.position[0], this.person.position[1] + 0.9 * this.person.scale, this.person.position[2]];
  }
}
