// 사람의 뼈대. 쉬는 자세는 팔을 20도 벌리고 선 모습이며 모든 뼈의 쉬는 회전은 0이다.
// 그래서 뼈의 회전은 언제나 "캐릭터 축에서 얼마나 돌았나"로 읽는다. 앞 +z, 왼쪽 +x, 단위는 미터.
import { add, mul, sub, norm, cross, quat, quatMul, quatConj, quatRotate } from '../core/math.js';
import { toHung } from './belt.js';

/** 쉬는 자세에서 위팔이 몸 바깥으로 벌어진 각(라디안). */
export const ARM_OUT = (20 * Math.PI) / 180;
const upperDir = norm([Math.sin(ARM_OUT), -Math.cos(ARM_OUT), -0.03]);
const lowerDir = norm([Math.sin(ARM_OUT) * 0.72, -Math.cos(ARM_OUT), 0.15]);
const SHOULDER = [0.184, 1.420, -0.015];
const ELBOW = add(SHOULDER, mul(upperDir, 0.295));
const WRIST = add(ELBOW, mul(lowerDir, 0.262));
// 손 좌표: y 손끝 쪽, z 손바닥 쪽(몸을 향한다), x 엄지 쪽(앞)
const HAND_Y = lowerDir;
const HAND_X = norm(sub([0, 0, 1], mul(HAND_Y, HAND_Y[2])));
const HAND_Z = cross(HAND_Y, HAND_X);
export const HAND_AXES = [HAND_X, HAND_Y, HAND_Z];

/** 손가락 마디. 손 좌표(cm)의 네 점(뿌리, 둘째 마디, 끝마디, 끝)과 굵기. */
function fingers() {
  const mk = (base, spread, lens, curl, r) => {
    const pts = [base]; let a = curl[0]; let p = base;
    for (let i = 0; i < 3; i++) {
      const dir = [Math.sin(spread) * Math.cos(a), Math.cos(spread) * Math.cos(a), Math.sin(a)];
      p = add(p, mul(dir, lens[i])); pts.push(p); a += curl[i + 1] ?? 0;
    }
    return { pts, r };
  };
  return [
    { pts: [[2.0, 2.0, 0.5], [3.95, 5.35, 1.55], [5.0, 8.15, 2.05], [5.5, 10.55, 2.55]], r: 1.02 },
    mk([2.75, 9.35, -0.05], 0.09, [4.35, 2.55, 2.05], [0.16, 0.20, 0.14], 0.83),
    mk([0.85, 9.85, -0.15], 0.02, [4.85, 2.95, 2.15], [0.19, 0.22, 0.15], 0.85),
    mk([-1.05, 9.45, -0.05], -0.05, [4.45, 2.80, 2.10], [0.22, 0.24, 0.16], 0.80),
    mk([-2.75, 8.55, 0.10], -0.14, [3.45, 2.05, 1.85], [0.25, 0.26, 0.17], 0.70),
  ];
}
export const FINGERS = fingers();
const handPoint = (h) => add(WRIST, add(add(mul(HAND_X, h[0] / 100), mul(HAND_Y, h[1] / 100)), mul(HAND_Z, h[2] / 100)));

/** 왼쪽 눈알의 한가운데. HEAD_AT에서 잰 cm이며 human_head.wgsl의 EYE와 같다. */
export const EYE = [3.15, 0, 7.0];
export const HEAD_AT = [0, 1.668, 0.014];

const bones = [];
const B = {};
function bone(name, parent, pos) { B[name] = bones.length; bones.push({ name, parent: parent === null ? -1 : B[parent], pos }); }
const mirror = (p) => [-p[0], p[1], p[2]];

bone('hips', null, [0, 0.965, -0.005]);
bone('spine', 'hips', [0, 1.065, -0.012]);
bone('chest', 'spine', [0, 1.205, -0.018]);
bone('neck', 'chest', [0, 1.475, -0.040]);
bone('head', 'neck', [0, 1.583, -0.010]);
bone('jaw', 'head', [0, 1.648, 0.024]);
for (const [k, m] of [['L', (p) => p], ['R', mirror]]) {
  const eye = m(add(HEAD_AT, mul(EYE, 0.01)));
  bone(`eye${k}`, 'head', eye); bone(`lidUp${k}`, 'head', eye); bone(`lidLo${k}`, 'head', eye);
}
for (const [k, m] of [['L', (p) => p], ['R', mirror]]) {
  bone(`clav${k}`, 'chest', m([0.025, 1.445, 0.012]));
  bone(`arm${k}`, `clav${k}`, m(SHOULDER));
  bone(`fore${k}`, `arm${k}`, m(ELBOW));
  bone(`hand${k}`, `fore${k}`, m(WRIST));
  // 비틀림을 나누어 받는 뼈. 어깨 쪽 살은 팔이 비틀려도 따라 돌지 않고(roll), 손목 쪽 살은 손을 따라 돈다(turn)
  bone(`roll${k}`, `clav${k}`, m(SHOULDER)); bone(`turn${k}`, `fore${k}`, m(WRIST));
  FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) bone(`f${i}${j}${k}`, j ? `f${i}${j - 1}${k}` : `hand${k}`, m(handPoint(f.pts[j]))); });
}
for (const [k, m] of [['L', (p) => p], ['R', mirror]]) {
  bone(`thigh${k}`, 'hips', m([0.092, 0.930, 0.0]));
  bone(`shin${k}`, `thigh${k}`, m([0.101, 0.505, 0.010]));
  bone(`foot${k}`, `shin${k}`, m([0.105, 0.085, -0.025]));
  bone(`toe${k}`, `foot${k}`, m([0.112, 0.022, 0.108]));
}
bone('sheath', 'hips', [0.205, 1.06, 0.05]); bone('pouch', 'hips', [-0.19, 1.03, 0.07]); bone('flask', 'hips', [-0.15, 1.0, 0.12]); // 허리에 찬 칼집과 주머니와 병. 치마 위에 얹힌 만큼 belt.js가 골반에서 밀어낸다
// 무릎과 팔꿈치와 어깨에서 위아래 뼈의 가운데 각으로 도는 뼈. 어깨의 것(cap)은 어깨판만 따른다. 두 뼈의 행렬만 반씩 섞으면 깊이 굽힐 때 살과 갑옷판이 관절 쪽으로 쪼그라든다
for (const [k, m] of [['L', (p) => p], ['R', mirror]]) { bone(`knee${k}`, `thigh${k}`, bones[B[`shin${k}`]].pos); bone(`elbow${k}`, `arm${k}`, m(ELBOW)); bone(`cap${k}`, `clav${k}`, m(SHOULDER)); }
/** 회전 q의 절반. */
const halfOf = ([x, y, z, w]) => { const s = w < 0 ? -1 : 1, l = Math.hypot(x, y, z, w * s + 1); return [(x * s) / l, (y * s) / l, (z * s) / l, (w * s + 1) / l]; };
/** 회전 q에서 축 a를 도는 성분만 뽑는다. */
const twistOf = (q, a) => { const t = q[0] * a[0] + q[1] * a[1] + q[2] * a[2], l = Math.hypot(t, q[3]) || 1; return [a[0] * t / l, a[1] * t / l, a[2] * t / l, q[3] / l]; };
const TWIST = [['L', (p) => p], ['R', mirror]].map(([k, m]) => ({ arm: B[`arm${k}`], hand: B[`hand${k}`], roll: B[`roll${k}`], turn: B[`turn${k}`], upper: m(upperDir), lower: m(lowerDir) }));
const HALF = ['L', 'R'].flatMap((k) => [[B[`knee${k}`], B[`shin${k}`]], [B[`elbow${k}`], B[`fore${k}`]], [B[`cap${k}`], B[`roll${k}`]]]);
const SHOULDERS = new Set(['arm', 'roll', 'cap'].flatMap((n) => [B[`${n}L`], B[`${n}R`]])); // 어깨 관절에 놓인 뼈
export const BONES = bones;
export const BONE = B;
export const BONE_COUNT = bones.length;
export const REST = bones.map((b) => b.pos);
const REST_LOCAL = bones.map((b) => (b.parent < 0 ? b.pos : sub(b.pos, bones[b.parent].pos)));
const SKULL = bones.map(() => false); bones.forEach((b, i) => { SKULL[i] = i === B.head || (b.parent >= 0 && SKULL[b.parent]); }); // 머리와 거기에 달린 뼈

/**
 * 체형. 옷과 갑옷을 쉬는 자세의 몸에 맞춰 빚은 다음, 뼈의 행렬에서 뼈마다 굵기와 길이를 바꾼다. 살과 옷과 갑옷이 같은 뼈를 따르므로 함께 가늘어지고 서로 뚫지 않는다.
 * 값은 모두 쉬는 자세에 견준 배율이고 적지 않으면 1이다. torso는 골반에서 목까지의, reach는 어깨에서 손목까지의 길이고, 나머지는 그 부위의 굵기다. throat는 목의 길이, gullet은 목의 앞뒤 굵기다(적지 않으면 neck과 같다). shoulder(어깨판과 겹판)와 hand는 길이까지 함께 바뀐다. stance는 두 고관절 사이의 너비다.
 * 다리의 길이는 걸음 셈이 쉬는 자세의 값을 쓰므로 바꾸지 않는다. 다리를 길게 하려면 키(look.scale)를 늘리고 torso와 reach와 headSize를 줄인다.
 */
function buildOf(b) {
  const of = (n) => b[n] ?? 1, mean = (x, y) => (of(x) + of(y)) / 2, list = bones.map(() => null), put = (names, make) => { for (const n of names) for (const k of B[n] === undefined ? ['L', 'R'] : ['']) list[B[n + k]] = make(k); };
  const around = (g, tall = 1, deep = g) => () => ({ girth: g, m: [g, 0, 0, 0, tall, 0, 0, 0, deep] }), whole = (g) => () => ({ girth: g, m: [g, 0, 0, 0, g, 0, 0, 0, g], all: true });
  const along = (g, axis) => (k) => { const a = k === 'L' ? axis : mirror(axis); return { girth: g, m: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (r === c ? g : 0) + (of('reach') - g) * a[r] * a[c])), all: true }; };
  put(['hips'], around(of('hips'))); put(['spine'], around(of('waist'), of('torso'))); put(['chest', 'clav'], around(of('chest'), of('torso'))); put(['neck'], around(of('neck'), of('throat'), b.gullet ?? of('neck'))); put(['cap'], whole(of('shoulder')));
  put(['arm'], along(of('arm'), upperDir)); put(['roll'], along(of('shoulder'), upperDir)); put(['elbow'], along(mean('arm', 'fore'), norm(add(upperDir, lowerDir)))); put(['fore', 'turn'], along(of('fore'), lowerDir)); put(['hand', ...FINGERS.flatMap((_, i) => [0, 1, 2].map((j) => `f${i}${j}`))], whole(of('hand')));
  put(['thigh'], around(of('thigh'))); put(['knee'], around(mean('thigh', 'shin'))); put(['shin'], around(of('shin'))); put(['foot', 'toe'], around(of('foot')));
  return list;
}

/** 쉬는 자세의 점 R을 자리 P에 두고 q만큼 돌린 뒤 scale배 하는 행렬을 out에 적는다. */
function bare(q, P, R, scale, origin, out) { for (let c = 0; c < 3; c++) { const v = quatRotate(q, [0, 1, 2].map((k) => (k === c ? scale : 0))); for (let r = 0; r < 3; r++) out[r * 4 + c] = v[r]; } for (let r = 0; r < 3; r++) out[r * 4 + 3] = P[r] * scale + origin[r] - out[r * 4] * R[0] - out[r * 4 + 1] * R[1] - out[r * 4 + 2] * R[2]; }

/** 거리 함수 셰이더에 넘길 관절 자리(cm). 순서는 human_body.wgsl의 J와 같다. */
export function jointTable() {
  const cm = (p) => [p[0] * 100, p[1] * 100, p[2] * 100, 0];
  const J = [SHOULDER, ELBOW, WRIST, REST[B.thighL], REST[B.shinL], REST[B.footL]].map(cm);
  J.push([...HAND_X, 0], [...HAND_Y, 0], [...HAND_Z, 0]);
  for (const f of FINGERS) f.pts.forEach((p) => J.push([...p, f.r]));
  return new Float32Array(J.flat());
}

/** 한 사람의 자세. 뼈마다 부모 기준 회전을 두고, solve가 세계 자리와 회전을 구한다. */
export class Pose {
  constructor() {
    this.local = bones.map(() => quat());
    this.rootPos = [...REST[0]];
    this.worldQ = bones.map(() => quat());
    this.worldP = bones.map((b) => [...b.pos]);
    this.matrices = new Float32Array(BONE_COUNT * 12); this.headSize = 1; this.offset = REST_LOCAL; this.build = null;
  }
  /** 옷차림(look)에 적힌 대로 어깨 너비, 목의 길이, 머리의 크기, 체형을 정한다. */
  fit(look) {
    const g = look.shape.feminine ?? 0, narrow = 0.10 * g, lower = look.likeness ? 0 : 0.14 + 0.03 * g, size = (this.headSize = look.headSize ?? 1), list = (this.build = look.build ? buildOf(look.build) : null);
    this.offset = REST_LOCAL.map((r, i) => {
      const p = bones[i].parent; if (p < 0) return r; let at = narrow && SHOULDERS.has(i) ? [r[0] * (1 - narrow), r[1], r[2]] : lower && i === B.head ? [r[0], r[1] * (1 - lower), r[2]] : size !== 1 && SKULL[p] ? mul(r, size) : r; // 어깨가 좁거나 목이 짧거나 머리가 큰 사람
      if (!list) return at; if (p === B.chest || p === B.spine || i === B.spine || SHOULDERS.has(i)) { const g = list[p]?.girth ?? 1; at = [at[0] * g, at[1] * (look.build.torso ?? 1), at[2] * g]; } else if (i === B.head) at = mul(at, look.build.throat ?? 1); else if (list[p] && (list[p].all || i === B.toeL || i === B.toeR)) { const { m } = list[p]; at = [0, 1, 2].map((k) => m[k * 3] * at[0] + m[k * 3 + 1] * at[1] + m[k * 3 + 2] * at[2]); }
      return i === B.thighL || i === B.thighR ? [at[0] * (look.build.stance ?? 1), at[1], at[2]] : at;
    });
    return this;
  }
  /** 뼈 i를 따르는 부위의 굵기 배율. */
  girth(i) { return this.build?.[i]?.girth ?? 1; }
  /** 쉬는 자세의 점 p(m)가 체형 때문에 옮겨간 길이. */
  shifted(i, p) { const b = this.build?.[i]?.m; if (!b) return [0, 0, 0]; const d = sub(p, REST[i]); return d.map((v, r) => b[r * 3] * d[0] + b[r * 3 + 1] * d[1] + b[r * 3 + 2] * d[2] - v); }
  /** 뼈 i의 행렬에서 체형을 뺀 것. 허리에 찬 칼처럼 몸을 따라가되 제 모양을 지키는 물건에 쓴다. */
  rigid(i) { const M = this.matrices, o = i * 12, b = this.build?.[i]?.m; if (!b) return M.subarray(o, o + 12); const out = new Float32Array(12); bare(this.worldQ[i], this.worldP[i], REST[i], this.size, this.origin, out); return out; }
  reset() { for (let i = 0; i < BONE_COUNT; i++) { const q = this.local[i]; q[0] = q[1] = q[2] = 0; q[3] = 1; } }
  solve(from = 0) {
    for (const t of TWIST) { this.local[t.roll] = quatMul(this.local[t.arm], quatConj(twistOf(this.local[t.arm], t.upper))); this.local[t.turn] = twistOf(this.local[t.hand], t.lower); }
    for (const [mid, low] of HALF) this.local[mid] = halfOf(this.local[low]);
    for (let i = from; i < BONE_COUNT; i++) {
      const p = bones[i].parent;
      if (p < 0) { this.worldQ[i] = this.local[i]; this.worldP[i] = this.rootPos; continue; }
      this.worldQ[i] = quatMul(this.worldQ[p], this.local[i]);
      this.worldP[i] = add(this.worldP[p], quatRotate(this.worldQ[p], this.offset[i]));
    }
  }
  /** 쉬는 자세의 점을 지금 자세로 옮기는 3x4 행렬(행 우선)들. */
  pack(scale = 1, origin = [0, 0, 0]) {
    const m = this.matrices; this.size = scale; this.origin = origin;
    for (let i = 0; i < BONE_COUNT; i++) {
      const [x, y, z, w] = this.worldQ[i], P = this.worldP[i], R = REST[i], o = i * 12, size = SKULL[i] ? scale * this.headSize : scale, k = size / scale;
      let r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w);
      let r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w);
      let r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
      const b = this.build?.[i]?.m; if (b) { // 돌리기 전에 쉬는 자세에서 굵기와 길이를 바꾼다
        [r00, r01, r02] = [r00 * b[0] + r01 * b[3] + r02 * b[6], r00 * b[1] + r01 * b[4] + r02 * b[7], r00 * b[2] + r01 * b[5] + r02 * b[8]];
        [r10, r11, r12] = [r10 * b[0] + r11 * b[3] + r12 * b[6], r10 * b[1] + r11 * b[4] + r12 * b[7], r10 * b[2] + r11 * b[5] + r12 * b[8]];
        [r20, r21, r22] = [r20 * b[0] + r21 * b[3] + r22 * b[6], r20 * b[1] + r21 * b[4] + r22 * b[7], r20 * b[2] + r21 * b[5] + r22 * b[8]];
      }
      m[o] = r00 * size; m[o + 1] = r01 * size; m[o + 2] = r02 * size; m[o + 3] = (P[0] - (r00 * R[0] + r01 * R[1] + r02 * R[2]) * k) * scale + origin[0];
      m[o + 4] = r10 * size; m[o + 5] = r11 * size; m[o + 6] = r12 * size; m[o + 7] = (P[1] - (r10 * R[0] + r11 * R[1] + r12 * R[2]) * k) * scale + origin[1];
      m[o + 8] = r20 * size; m[o + 9] = r21 * size; m[o + 10] = r22 * size; m[o + 11] = (P[2] - (r20 * R[0] + r21 * R[1] + r22 * R[2]) * k) * scale + origin[2];
    }
    return m;
  }
}

// ── 살과 옷이 어느 뼈를 따르는가 ─────────────────────────────────────────
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SPINE_Y = [[B.hips, 0.965], [B.spine, 1.065], [B.chest, 1.205]];

/** 점 p(쉬는 자세, 미터)의 뼈 비중. part는 extract.js의 PART 번호다. 비중이 큰 넷만 남긴다. hung이 거짓이면 허리에 찬 것이 없어 허리띠가 몸통만 따른다. */
export function skinWeights(p, part, attr, hung = true) {
  const w = new Map();
  const put = (b, v) => { if (v > 1e-4) w.set(b, (w.get(b) ?? 0) + v); };
  const L = p[0] >= 0, k = L ? 'L' : 'R';
  const s = [Math.abs(p[0]), p[1], p[2]];
  if (part === 4 && hung && s[1] < 1.10 && s[1] > 0.74) { const name = L ? 'sheath' : 'pouch', on = ss(0.9, 0.3, toHung(name, p.map((v) => v * 100))); if (on > 0) { put(B[name], on); if (on < 1) put(B.hips, 1 - on); return [...w.entries()]; } }
  if (part === 0) headWeights(p, s, k, put, attr);
  else if (part === 1 || part === 8) handWeights(s, k, put);
  else if (part === 7 || part === 12) put(B.head, 1);
  else if (part === 3 || part === 5 || (part >= 9 && s[1] < 1.02 && s[0] < 0.25)) legWeights(p, s, k, put); // 맨몸과 속옷(9~11)은 허리 밑의 다리만 다리뼈를 따른다
  else upperWeights(p, s, k, put, part);
  let list = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = list.reduce((t, e) => t + e[1], 0) || 1;
  return list.map(([b, v]) => [b, v / sum]);
}

function headWeights(p, s, k, put, attr) {
  // 목은 가슴에서 머리까지 천천히 넘어간다. 뒷목이 앞목보다 먼저 목뼈를 따른다.
  const y = p[1] + p[2] * 0.25;
  const neck = ss(1.43, 1.495, y), head = ss(1.528, 1.618, y - Math.max(0, p[2]) * 0.12);
  put(B.chest, 1 - neck); put(B.neck, neck * (1 - head));
  let rest = neck * head;
  const c = [(p[0] - HEAD_AT[0]) * 100, (p[1] - HEAD_AT[1]) * 100, (p[2] - HEAD_AT[2]) * 100];
  const ax = Math.abs(c[0]);
  const e = [ax - EYE[0], c[1], c[2] - EYE[2]], r = Math.hypot(...e);
  if (e[2] > -0.2 && r < 2.6) { // 눈꺼풀. 눈알 가까이의 살만 눈알을 축으로 돈다
    const near = 1 - ss(1.55, 2.2, r), wide = 1 - ss(1.15, 1.75, Math.abs(e[0]));
    const mid = -0.02 + 0.06 * e[0];
    if (e[1] > mid) { const v = near * wide * (1 - ss(0.62, 1.25, e[1])); put(B[`lidUp${k}`], rest * v); rest *= 1 - v; } else { const v = near * wide * (1 - ss(0.55, 1.1, -e[1])); put(B[`lidLo${k}`], rest * v); rest *= 1 - v; }
  }
  const jaw = ss(-7.0, -7.9, c[1] + Math.max(0, ax - 3.2) * 0.55) * ss(-0.5, 3.5, c[2]) * ss(-14.5, -11.5, c[1]);
  put(B.jaw, rest * jaw); put(B.head, rest * (1 - jaw));
}
const toHand = (s) => { const q = sub(s, WRIST); return [q[0] * HAND_X[0] + q[1] * HAND_X[1] + q[2] * HAND_X[2], q[0] * HAND_Y[0] + q[1] * HAND_Y[1] + q[2] * HAND_Y[2], q[0] * HAND_Z[0] + q[1] * HAND_Z[1] + q[2] * HAND_Z[2]].map((v) => v * 100); };
function segDist(p, a, b) { const pa = sub(p, a), ba = sub(b, a); const h = Math.min(1, Math.max(0, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2))); return [Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h), h]; }
function handWeights(s, k, put) {
  const h = toHand(s);
  const fore = ss(1.2, -1.6, h[1]), turn = ss(-23.5, -1.5, h[1]); put(B[`turn${k}`], fore * turn); put(B[`fore${k}`], fore * (1 - turn)); // 팔뚝은 upperWeights와 같은 비중이라야 맨팔과 어긋나지 않는다
  let best = null;
  FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) { const [d, t] = segDist(h, f.pts[j], f.pts[j + 1]); if (!best || d < best.d) best = { d, t, i, j }; } });
  const { i, j, t } = best; const f = FINGERS[i];
  const along = (h[0] - f.pts[0][0]) * (f.pts[1][0] - f.pts[0][0]) + (h[1] - f.pts[0][1]) * (f.pts[1][1] - f.pts[0][1]) + (h[2] - f.pts[0][2]) * (f.pts[1][2] - f.pts[0][2]);
  const len0 = Math.hypot(...sub(f.pts[1], f.pts[0])); const x = along / len0; // 뿌리 마디에서 손끝 쪽으로 간 길이(cm)
  const root = i === 0 ? ss(-0.4, 2.2, x) * ss(1.9, 1.0, best.d) : ss(-0.9, 0.9, x);
  const palm = (1 - fore) * (1 - root); put(B[`hand${k}`], palm); const r = (1 - fore) * root;
  const segLen = Math.hypot(...sub(f.pts[j + 1], f.pts[j])); const d0 = t * segLen, d1 = (1 - t) * segLen; const W = 0.55;
  if (j > 0 && d0 < W) { const v = 0.5 + 0.5 * (d0 / W); put(B[`f${i}${j}${k}`], r * v); put(B[`f${i}${j - 1}${k}`], r * (1 - v)); } else if (j < 2 && d1 < W) { const v = 0.5 + 0.5 * (d1 / W); put(B[`f${i}${j}${k}`], r * v); put(B[`f${i}${j + 1}${k}`], r * (1 - v)); } else put(B[`f${i}${j}${k}`], r);
}
function torsoWeights(y, put, scale) {
  const a = ss(0.985, 1.095, y), b = ss(1.11, 1.26, y); put(B.hips, scale * (1 - a)); put(B.spine, scale * a * (1 - b)); put(B.chest, scale * a * b);
}
function upperWeights(p, s, k, put, part) {
  const q = sub(s, SHOULDER); const t = q[0] * upperDir[0] + q[1] * upperDir[1] + q[2] * upperDir[2]; const du = Math.hypot(q[0] - upperDir[0] * t, q[1] - upperDir[1] * t, q[2] - upperDir[2] * t);
  const near = Math.min(segDist(s, SHOULDER, ELBOW)[0], segDist(s, ELBOW, WRIST)[0]) - 0.052, torso = (Math.hypot(s[0] / 0.152, (p[2] + 0.010) / 0.112) - 1) * 0.12; // 팔과 몸통 가운데 어느 쪽 살갗에 가까운가
  const top = ss(1.33, 1.42, s[1]); const worn = part === 4 && (s[1] > 1.03 || s[0] < 0.262); // 조끼의 옆구리와 허리에 찬 칼과 주머니는 팔을 움직여도 몸통에 남는다. 팔을 따르는 것은 손목의 팔토시뿐이다
  let arm = ((worn ? 0 : (1 - top) * ss(-0.024, 0.024, torso - near)) + top * ss(-0.040, 0.078, q[0] - 0.004)) * ss(0.20, 0.13, du); if (part === 6 || s[0] < 0.11) arm = 0;
  const clav = (1 - arm) * ss(0.06, 0.15, s[0]) * ss(1.34, 1.43, s[1]) * 0.75; put(B[`clav${k}`], clav); torsoWeights(p[1], put, 1 - arm - clav);
  if (arm <= 0) return;
  const e = sub(s, ELBOW); const te = e[0] * upperDir[0] + e[1] * upperDir[1] + e[2] * upperDir[2]; const fore = ss(-0.045, 0.045, te); const roll = ss(0.95, 0.10, t / 0.295); const up = arm * (1 - fore) ** 2, low = arm * fore ** 2; put(B[`arm${k}`], up * (1 - roll)); put(B[`roll${k}`], up * roll); put(B[`elbow${k}`], arm - up - low);
  const w = sub(s, WRIST); const tw = w[0] * lowerDir[0] + w[1] * lowerDir[1] + w[2] * lowerDir[2]; const hand = ss(-0.012, 0.03, tw) * 0.8; const turn = ss(-0.235, -0.015, tw); put(B[`fore${k}`], low * (1 - hand) * (1 - turn)); put(B[`turn${k}`], low * (1 - hand) * turn); put(B[`hand${k}`], low * hand);
}
function legWeights(p, s, k, put) {
  const hipBlend = ss(0.985, 0.845, s[1] + (0.09 - s[0]) * 0.35); const other = p[0] >= 0 ? 'R' : 'L'; const cross0 = 0.5 * ss(0.03, 0.0, s[0]) * ss(0.80, 0.88, s[1]);
  torsoWeights(p[1], put, 1 - hipBlend); if (hipBlend <= 0) return;
  const bend = ss(0.565, 0.445, s[1]), up = hipBlend * (1 - bend) ** 2, low = hipBlend * bend ** 2; put(B[`thigh${k}`], up * (1 - cross0)); put(B[`thigh${other}`], up * cross0); put(B[`knee${k}`], hipBlend - up - low);
  const foot = ss(0.155, 0.075, s[1] + Math.max(0, -p[2] - 0.02) * 0.2); const toe = foot * ss(0.085, 0.135, p[2]) * ss(0.12, 0.07, s[1]); put(B[`shin${k}`], low * (1 - foot)); put(B[`foot${k}`], low * (foot - toe)); put(B[`toe${k}`], low * toe);
}
