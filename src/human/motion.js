// 사람의 움직임. 걷기, 달리기, 서기, 돌기를 그때그때 계산한다. 저장해 둔 동작 자료는 없다.
//
// 다리는 실제 사람의 걸음에서 알려진 관절각 곡선을 따르되, 디딘 발은 땅의 한 자리에 고정하고
// 골반에서 그 발까지 다리를 맞춘다. 그래서 속도와 방향이 바뀌어도 발이 미끄러지지 않는다.
// 계산은 캐릭터 단위 공간(세계 축과 나란하고 원점이 캐릭터 발밑, 키 1.8m 기준)에서 한다.
import { add, sub, mul, mad, dot, cross, norm, lerp, clamp, saturate, smoothstep, damp, wrapAngle, quat, quatMul, quatRotate, quatX, quatY, quatZ, quatAxis, quatConj, quatSlerp, DEG, TAU } from '../core/math.js';
import { BONE, REST, HAND_AXES, FINGERS, ARM_OUT, EYE, HEAD_AT } from './skeleton.js';
import { Random } from '../core/random.js';
import { Mood } from './mood.js';

// ── 걸음 곡선 ───────────────────────────────────────────────────────────
/** [자리, 값] 목록을 가속도까지 끊기지 않게 잇는다(3차 스플라인). m0, m1은 양 끝의 기울기다. */
function curve(points, m0 = 0, m1 = 0) {
  const n = points.length, x = points.map((p) => p[0]), y = points.map((p) => p[1]); const a = new Array(n).fill(0), b = new Array(n).fill(0), c = new Array(n).fill(0), d = new Array(n).fill(0); // 삼중 대각 연립식
  b[0] = 1; d[0] = m0; b[n - 1] = 1; d[n - 1] = m1; for (let i = 1; i < n - 1; i++) { const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i]; a[i] = 1 / h0; c[i] = 1 / h1; b[i] = 2 * (a[i] + c[i]); d[i] = 3 * ((y[i] - y[i - 1]) / h0 ** 2 + (y[i + 1] - y[i]) / h1 ** 2); }
  for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; } const m = new Array(n); m[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) m[i] = (d[i] - c[i] * m[i + 1]) / b[i];
  const N = 256, out = new Float32Array(N + 1); let i = 0; for (let k = 0; k <= N; k++) { const q = k / N; while (i < n - 2 && x[i + 1] <= q) i++; const h = x[i + 1] - x[i], t = saturate((q - x[i]) / h); out[k] = (2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i] + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1]; }
  return (q) => { const z = clamp(q, 0, 1) * N, j = Math.min(N - 1, Math.floor(z)); return out[j] + (out[j + 1] - out[j]) * (z - j); };
}
// 발이 공중에 있는 동안(0 발끝이 떨어짐 … 1 뒤꿈치가 닿음)의 발목 길과, 딛는 동안의 발바닥 각.
//   go: 뗀 자리에서 짚을 자리까지 얼마나 갔나  up: 두 자리를 이은 선보다 얼마나 높나(m)
//   swing, stance: 발바닥이 땅과 이루는 각(도). +는 발끝이 들린 것, -는 뒤꿈치가 들린 것
const WALK = {
  go: curve([[0, 0], [0.10, 0.042], [0.25, 0.165], [0.40, 0.342], [0.55, 0.556], [0.70, 0.772], [0.85, 0.940], [0.94, 0.991], [1, 1]], 0.32, 0.04),
  up: curve([[0, 0], [0.10, 0.050], [0.22, 0.088], [0.36, 0.070], [0.50, 0.024], [0.62, -0.006], [0.73, -0.012], [0.84, 0.002], [0.93, 0.006], [1, 0]], 0.25, -0.11),
  swing: curve([[0, -67], [0.10, -70], [0.22, -54], [0.36, -26], [0.50, -8], [0.62, 0], [0.74, 6], [0.86, 15], [1, 21]], -120, 10),
  stance: curve([[0, 21], [0.07, 10], [0.15, 1.2], [0.22, 0], [0.45, 0], [0.60, -3], [0.74, -14], [0.87, -37], [1, -67]], -150, -215),
};
// 달리기의 공중 곡선은 초속 4.2m로 달리는 사람의 허벅지와 무릎 각에서 발목이 지나는 길을 거꾸로 풀어 얻었다(docs/engine.md의 '달리기').
const RUN = {
  go: curve([[0, 0], [0.05, 0.025], [0.10, 0.060], [0.20, 0.145], [0.30, 0.250], [0.40, 0.365], [0.50, 0.477], [0.60, 0.590], [0.70, 0.725], [0.80, 0.857], [0.90, 0.960], [0.95, 0.981], [1, 1]], 0.41, 0.12),
  up: curve([[0, 0], [0.10, 0.076], [0.20, 0.139], [0.30, 0.199], [0.40, 0.260], [0.50, 0.285], [0.60, 0.240], [0.70, 0.146], [0.80, 0.072], [0.90, 0.036], [0.95, 0.017], [1, 0]], 0.88, -0.52),
  swing: curve([[0, -62], [0.10, -72], [0.20, -82], [0.30, -90], [0.40, -92], [0.50, -85], [0.60, -64], [0.70, -33], [0.80, -3], [0.90, 14], [0.95, 13], [1, 6]], -110, -180),
  stance: curve([[0, 6], [0.12, 1], [0.22, 0], [0.42, -1], [0.58, -10], [0.78, -33], [1, -62]], -70, -150),
};
/** 달릴 때 곧게 선 골반 높이에 더하는 값(m). 음수면 낮다. 0은 한 발이 닿는 때, 1은 다른 발이 닿는 때다. 초속 4.2m에서 앞 절반은 디딘 다리가 눌렸다 펴지는 길이고 뒤 절반은 몸이 떠서 떨어지는 길이라, 두 곳의 빠르기가 이어진다. */
const RIDE = curve([[0, -0.041], [0.10, -0.057], [0.20, -0.0675], [0.28, -0.0695], [0.40, -0.060], [0.50, -0.043], [0.58, -0.0245], [0.67, -0.0105], [0.76, -0.0055], [0.86, -0.012], [0.93, -0.024], [1, -0.041]], -0.27, -0.27);
// 달리는 팔(도). 0은 팔이 가장 뒤에 있는 때(같은 쪽 발이 닿기 직전), 0.39는 가장 앞에 있는 때(그 발이 떨어진 조금 뒤)다. 앞으로는 빠르게, 뒤로는 천천히 간다.
//   flex: 가슴에 견줘 앞뒤로 든 각  elbow: 팔꿈치를 더 굽히는 각(쉬는 자세의 팔이 이미 10도쯤 굽어 있다)  out: 옆으로 벌린 각에 더하는 몫  turn: 손이 몸 앞으로 모이게 위팔을 안으로 돌린 각. 뒤에서는 바깥으로 돌려 손이 허리에 찬 것을 비켜 간다
const REAR = 0.03, PUMP = {
  flex: curve([[0, -54], [0.10, -43], [0.20, -16], [0.30, 14], [0.39, 29], [0.50, 22], [0.62, 1], [0.75, -25], [0.88, -48], [1, -54]]),
  elbow: curve([[0, 86], [0.12, 84], [0.25, 94], [0.39, 108], [0.52, 103], [0.68, 87], [0.84, 82], [1, 86]]),
  out: curve([[0, 15], [0.20, 9], [0.39, 4], [0.60, 7], [0.80, 13], [1, 15]]),
  turn: curve([[0, -8], [0.20, -1], [0.39, 12], [0.60, 4], [0.80, -7], [1, -8]]),
};

const THIGH0 = sub(REST[BONE.shinL], REST[BONE.thighL]), SHIN0 = sub(REST[BONE.footL], REST[BONE.shinL]);
const L1 = Math.hypot(...THIGH0), L2 = Math.hypot(...SHIN0), LEG = L1 + L2;
const HIP_H = REST[BONE.hips][1];
const ANKLE_H = REST[BONE.footL][1];
const HEEL = [0, 0.012 - ANKLE_H, -0.052];                         // 발목에서 뒤꿈치 닿는 곳
const BALL = sub(REST[BONE.toeL], REST[BONE.footL]);               // 발목에서 발가락 뿌리
const TIP = [0.004, -ANKLE_H + 0.012, BALL[2] + 0.078], TOE = TIP[2] + 0.02; // TOE는 발목에서 신발 끝까지
const TOE_BEND = 0.72;                                             // 발가락이 굽는 한계. 뒤꿈치를 더 들면 발끝으로 선다
const mirrorQ = (q) => [q[0], -q[1], -q[2], q[3]];
const mirrorV = (v) => [-v[0], v[1], v[2]];
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const nlerp = (a, b, t) => quatSlerp(a, b, t);
/** l이 most를 넘지 않게, 꺾임 없이 누른다. */
const softCap = (l, most, soft) => (l > most - soft ? most - soft * Math.exp(-(l - most + soft) / soft) : l);
const softPlus = (x, s) => s * Math.log(1 + Math.exp(clamp(x / s, -40, 40)));

/** 방향 u0을 u1로, 옆축 x0을 x1 쪽으로 보내는 회전. */
export function basisQuat(u0, x0, u1, x1) {
  const frame = (u, x) => { const U = norm(u); const X = norm(mad(x, U, -dot(x, U))); return [X, U, cross(X, U)]; };
  const A = frame(u0, x0), B = frame(u1, x1); const m = (r, c) => B[0][r] * A[0][c] + B[1][r] * A[1][c] + B[2][r] * A[2][c];
  const t = m(0, 0) + m(1, 1) + m(2, 2); let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]; }
  else if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) { const s = Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2)) * 2; q = [s / 4, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s]; }
  else if (m(1, 1) > m(2, 2)) { const s = Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2)) * 2; q = [(m(0, 1) + m(1, 0)) / s, s / 4, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s]; }
  else { const s = Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1)) * 2; q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, s / 4, (m(1, 0) - m(0, 1)) / s]; }
  return q;
}

const SEAT_FEET = 0.52; // 앉았을 때 엉덩이에서 두 발까지의 앞뒤 거리(m)

/** 두 마디 뼈를 root에서 end로 잇는다. pole은 가운데 관절이 튀어나올 쪽. 두 뼈의 회전을 돌려준다. */
export function twoBone(root, end, pole, u0, v0, x0) {
  const a = Math.hypot(...u0), b = Math.hypot(...v0); const d = sub(end, root); const l = clamp(Math.hypot(...d), Math.abs(a - b) + 0.01, (a + b) * 0.9995); const D = norm(d);
  const X = norm(cross(pole, D)); const F = cross(D, X); // F: 굽는 쪽
  const ca = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1), sa = Math.sqrt(1 - ca * ca); const U = add(mul(D, ca), mul(F, sa)); const V = sub(mul(D, l), mul(U, a));
  return [basisQuat(u0, x0, U, X), basisQuat(v0, x0, V, X), mad(root, U, a)];
}

/** 흰 잡음을 걸러 만든, 되풀이되지 않는 느린 흔들림. 크기는 대략 -1..1이다. */
class Drift {
  constructor(rng, period) { this.rng = rng; this.period = period; this.t = rng.next() * period; this.a = rng.bell(); this.b = rng.bell(); this.c = rng.bell(); this.d = rng.bell(); }
  step(dt) {
    this.t += dt / this.period; if (this.t >= 1) { this.t %= 1; this.a = this.b; this.b = this.c; this.c = this.d; this.d = this.rng.bell(); }
    const t = this.t, u = 1 - t; return (u * u * u * this.a + (3 * t * t * t - 6 * t * t + 4) * this.b + (-3 * t * t * t + 3 * t * t + 3 * t + 1) * this.c + t * t * t * this.d) / 6 * 1.6;
  }
}
/** 목표를 부드럽게 쫓는 값(임계 감쇠 용수철). */
class Spring {
  constructor(x = 0, w = 10) { this.x = x; this.v = 0; this.w = w; }
  step(goal, dt, w = this.w) { const e = Math.exp(-w * dt), d = this.x - goal, k = (this.v + w * d) * dt; this.v = (this.v - w * k) * e; this.x = goal + (d + k) * e; return this.x; }
}

const strideRate = (v) => lerp(0.95 * Math.pow(Math.max(v, 0.25) / 1.35, 0.52), 1.36 + 0.05 * (v - 3.5), smoothstep(1.9, 2.7, v)); // 초당 두 걸음 주기 수
const runWeight = (v) => smoothstep(1.95, 2.65, v);

/** 음수에서 0, 양수에서 그대로인 값을 매끄럽게 잇는다. */
const above = (x, soft = 0.04) => (x + Math.sqrt(x * x + soft * soft) - soft) / 2;
/** 윗몸이 골반에 견줘 팔 쪽으로 기운 각과 팔 뒤로 비틀린 각 가운데 팔이 바깥으로 되돌리는 몫. 더 키우면 팔을 뻗치고 걷는다 */
const HANG = { tilt: 1.0, wrung: 0.4 };
/** 칼집을 비켜 갈 때 손과 칼집 사이에 두는 틈(cm). 장갑의 두께를 넣은 값이다 */
const SPARE = 1.0;
/** 팔꿈치(0)에서 손목(1)까지 소매를 입은 팔의 굵기(cm) */
const SLEEVE = (t) => 5 - 1.4 * t;

const KAPPA = 0.045; // 사람의 눈동자는 보는 곳보다 조금 바깥을 향해 있다. 이것이 없으면 두 눈이 몰려 보인다
/** style: 사람마다의 버릇. 모두 1 또는 0이 보통이다. loose: 윗몸이 걸음을 따라 움직이는 정도, left: 걸을 때 왼팔을 흔드는 비율(칼을 찬 팔은 덜 흔든다), pump: 달릴 때 두 팔을 흔드는 비율(갑옷을 입은 어깨는 덜 돌아간다), warm: 눈가의 웃음, tuck: 턱을 당겨 고개를 숙이는 각(도), rest: 가만히 섰을 때 한쪽 다리에 기대어 쉬는 정도(0이면 두 발을 나란히 둔다), tilt와 lift: 골반을 앞으로 기울이고 가슴을 펴 세우는 각(도). 허리가 오목해지고 머리가 어깨 위에 놓여 자세가 곧아 보인다. 0이면 등이 둥글고 머리가 앞으로 나온다 */
const STYLE = { swing: 1, width: 1, toeOut: 7, stoop: 0, bob: 1, sway: 1, energy: 1, armOut: 9, left: 1, pump: 1, curl: 1, loose: 1, warm: 0, tuck: 0, rest: 0, tilt: 0, lift: 0 };
/** 기대어 쉬는 사람이 뒤에 둔 발과 앞에 내놓은 발의 자리(단위 길이), 발끝이 벌어진 각(도). 편히 선 사람의 두 뒤꿈치는 평균 17cm 떨어져 있고 두 발은 14도 벌어진다(McIlroy와 Maki, 1997). 갑옷을 입은 만큼 조금 넓게 잡는다 */
const BACK = { x: 0.068, z: -0.028, toe: 4 }, AHEAD = { x: 0.118, z: 0.072, toe: 14 };

export class Motion {
  constructor(person, { seed = 1, ...style } = {}) {
    this.person = person; this.pose = person.pose; this.style = { ...STYLE, ...style }; const rng = (this.rng = new Random(seed * 7919 + 13));
    this.phase = 0.25; this.moving = false; this.gait = 0; this.run = 0; this.time = rng.next() * 40; this.breath = rng.next() * TAU; this.effort = 0;
    this.feet = [1, -1].map((side) => ({ side, plant: null, yaw: 0, swing: null, pitch: 0, roll: 0, slope: [0, 1, 0], ankle: null }));
    this.drift = Object.fromEntries(['x', 'z', 'yaw', 'pitch', 'roll', 'armL', 'armR', 'head', 'nod'].map((k, i) => [k, new Drift(rng, 1.7 + (i % 4) * 0.55)]));
    this.s = Object.fromEntries(Object.entries({ height: 16, leanX: 7, leanZ: 7, yaw: 9, shift: 2.6, hx: 9, hy: 9, ex: 34, ey: 34, chest: 5, act: 7, sit: 4, gait: 15, tall: 8 }).map(([k, w]) => [k, new Spring(0, w)]));
    this.weightSide = rng.next() < 0.5 ? 1 : -1; this.ahead = -this.weightSide; this.settled = true; this.trail = 0; this.still = 0; this.lax = 0; this.weightT = rng.range(3, 8); this.blinkT = rng.range(1, 4); this.blink = 0; this.cross = 0; this.glance = { t: 0, x: 0, y: 0 }; this.lastVel = [0, 0]; this.onStep = null; this.cycle = 0; this.aside = quat();
    const g = person.pose.girth(BONE.footL), sized = (p) => [p[0] * g, p[1], p[2] * g]; this.sole = { heel: sized(HEEL), ball: sized(BALL), tip: sized(TIP), toe: TOE * g, short: TIP[2] * (1 - g) }; // 체형에 따라 발의 길이가 다르다. 짧아진 만큼(short) 달릴 때 땅에 덜 머물고 조금 앞을 짚는다. 긴 발에 맞춘 때에 떼면 다리가 다 펴졌다가 튀듯 접힌다
  }

  /** 골반에서 왼쪽 고관절까지. 체형에 따라 두 고관절 사이가 다르다. */
  get hipOff() { return this.pose.offset[BONE.thighL]; }
  /** 골반에서 두 눈까지의 높이. */
  get eyesUp() { const { offset: o, headSize } = this.pose; return o[BONE.spine][1] + o[BONE.chest][1] + o[BONE.neck][1] + o[BONE.head][1] + (HEAD_AT[1] - REST[BONE.head][1]) * headSize; }

  /** 순간 이동했을 때 두 발을 새 자리에 놓는다. */
  place(pos, yaw, ground) { this.heading = yaw; this.chair = null; this.aside = quat(); this.s.sit.x = this.s.sit.v = 0; for (const f of this.feet) { f.swing = null; [f.plant, f.yaw] = this.home(f, pos, yaw, ground); f.pitch = 0; f.ankleW = add(f.plant, [0, ANKLE_H * this.person.scale, 0]); } this.moving = false; this.gait = 0; this.s.gait.x = this.s.gait.v = 0; this.lastVel = [0, 0]; }

  home(f, pos, yaw, ground) {
    const k = this.person.scale, { style } = this, back = f.side !== this.ahead, at = back ? BACK : AHEAD, rest = this.chair ? 0 : style.rest; const x = f.side * lerp(0.108 * style.width, at.x, rest), z = lerp(back ? -0.02 : 0.045, at.z, rest); const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = pos[0] + (x * c + z * s) * k, wz = pos[2] + (-x * s + z * c) * k; return [[wx, ground(wx, wz), wz], yaw + f.side * lerp(style.toeOut + (back ? 0 : 7), at.toe, rest) * DEG];
  }

  /** 가만히 선 동안 체중을 옮긴다. 기대어 쉬는 사람은 이따금 두 발에 고루 섰다가 다시 기댄다. 발은 옮기지 않는다. 쉬지 않는 사람은 체중을 옮긴 쪽 반대 발이 다음에 디딜 때 앞에 놓인다. 떠 있는 발의 디딜 자리가 바뀌면 다리가 튀므로 두 발이 땅에 있을 때만 바꾼다. */
  settle(dt) {
    this.weightT -= dt; if (this.weightT > 0) return; const { rng } = this;
    if (!this.style.rest) { if (this.feet.some((f) => f.swing)) return; this.weightT = rng.range(5, 13); this.weightSide *= -1; this.ahead = -this.weightSide; } else if (this.settled) { this.settled = false; this.weightT = rng.range(1.4, 2.6); if (rng.next() < 0.7) this.weightSide *= -1; } else { this.settled = true; this.weightT = rng.range(7, 16); }
  }

  /**
   * 한 프레임. c: { pos, vel:[x,z], yaw, ground(x,z), lookAt?, act? }
   * act는 상체에 덧씌울 동작 함수(act.js)와 앉기 정보다.
   */
  update(dt, c) {
    if (dt <= 0) return; this.dt = dt; const { person, pose, style, s } = this; const k = person.scale; const ground = c.ground; this.time += dt;
    if (!this.feet[0].plant) this.place(c.pos, c.yaw, ground);
    const v = Math.hypot(c.vel[0], c.vel[1]) / k; const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw); const local = [(c.vel[0] * cy - c.vel[1] * sy) / k, (c.vel[0] * sy + c.vel[1] * cy) / k]; // 옆, 앞
    const acc = [(c.vel[0] - this.lastVel[0]) / dt / k, (c.vel[1] - this.lastVel[1]) / dt / k]; this.lastVel = [...c.vel]; const accF = clamp(acc[0] * sy + acc[1] * cy, -8, 8), accS = clamp(acc[0] * cy - acc[1] * sy, -8, 8);
    const turn = wrapAngle(c.yaw - (this.lastYaw ?? c.yaw)) / dt; this.lastYaw = c.yaw; this.turn = lerp(this.turn ?? 0, clamp(turn, -6, 6), damp(0.08, dt));
    const run = (this.run = lerp(this.run, runWeight(v), damp(0.09, dt)));
    const duty = lerp(lerp(0.66, 0.61, smoothstep(0.6, 1.6, v)), clamp(0.338 - 0.045 * (v - 2.8), 0.25, 0.38) - 0.4 * this.sole.short, run); const sit = c.sit ? 1 : 0;

    // ── 걸음 계획 ──
    const wasMoving = this.moving; this.moving = !sit && (this.moving ? v > 0.10 : v > 0.16);
    if (this.moving && !wasMoving) { // 먼저 뗄 발: 뒤에 있거나 가는 쪽의 발
      const back = this.feet.map((f) => { const d = [(f.plant[0] - c.pos[0]), (f.plant[2] - c.pos[2])]; return (d[0] * c.vel[0] + d[1] * c.vel[1]) - (f.swing ? 1 : 0) * 9; }); const first = back[0] <= back[1] ? 0 : 1; this.phase = first === 0 ? duty - 0.13 : (duty - 0.63 + 1) % 1; this.startT = 0;
      this.feet.forEach((f, i) => { if (f.swing) { const p = duty + (1 - duty) * f.swing.s; this.phase = i === 0 ? p : (p + 0.5) % 1; f.swing.timed = false; f.swing.p0 = duty; } });
    }
    if (!this.moving && wasMoving && style.rest) { // 멈추면 앞에 나간 발을 그대로 내놓고 뒷발에 기댄다
      const [l, r] = this.feet.map((f) => { const at = f.swing ? f.swing.to : f.plant; return at[0] * sy + at[2] * cy; }); this.ahead = l > r ? 1 : -1; this.weightSide = -this.ahead; this.settled = false; this.weightT = 0.5;
    }
    const rate = strideRate(v) * (0.94 + 0.06 * style.energy); if (this.moving) { this.phase = (this.phase + rate * dt) % 1; this.startT += dt; }
    this.gait = saturate(s.gait.step(this.moving ? 1 : 0, dt, this.moving ? 15 : 11)); const g = this.gait; const stride = v / rate; const amp = clamp(stride / 1.42, 0.42, 1.12);
    const W = lerp(1, clamp(amp, 0.6, 1.05), 1 - run);
    const stand = c.sit ? [c.sit.pos[0] + Math.sin(c.yaw) * SEAT_FEET * k, 0, c.sit.pos[2] + Math.cos(c.yaw) * SEAT_FEET * k] : c.pos; // 앉으면 두 발을 의자 앞으로 옮겨 딛는다. 멀찍이 멈췄다 앉아도 다리가 들리지 않는다
    this.feet.forEach((f, i) => {
      const p = (this.phase + i * 0.5) % 1;
      if (this.moving) {
        if (!f.swing && p < 0.98 && (p >= duty || (f.over && p > duty * 0.6))) { this.lift(f, false); f.swing.p0 = p - rate * dt; }
        if (f.swing && !f.swing.timed) { if (p < f.swing.p0 - 0.02) this.land(f, c); else { const p0 = f.swing.p0; f.swing.s = saturate((p - p0) / (1 - p0)); } }
      } else if (f.swing) { if (!f.swing.timed) this.lift(f, true, Math.max(0.24, 0.42 * (1 - f.swing.s))); f.swing.s += dt / f.swing.dur; if (f.swing.s >= 1) this.land(f, c); }
      else if (!this.feet[1 - i].swing) { // 멈춰 있는데 발이 몸에서 벗어났으면 한 발씩 고쳐 딛는다
        const [h, hy] = this.home(f, stand, c.yaw, ground); const off = Math.hypot(h[0] - f.plant[0], h[2] - f.plant[2]) / k, tw = Math.abs(wrapAngle(hy - f.yaw)); const o = this.feet[1 - i]; const [h2] = this.home(o, stand, c.yaw, ground); const off2 = Math.hypot(h2[0] - o.plant[0], h2[2] - o.plant[2]) / k;
        if ((off > 0.07 || tw > 0.42) && off + tw * 0.2 >= off2 - 0.02) this.lift(f, true, lerp(0.34, 0.46, saturate(off * 2)) / style.energy ** 0.5);
      }
      if (f.swing) {
        const w = f.swing; if (w.timed) [w.to, w.toYaw] = this.home(f, stand, c.yaw, ground);
        else { // 발이 닿을 때의 몸 자리를 내다보고 그 앞을 짚는다. 달리며 돌 때는 몸이 호를 그리므로 짚는 곳도 그 호 위로 옮긴다
          const T = ((1 - w.p0) * (1 - w.s)) / rate, half = lerp(0.070, 0.034, run) * style.width * lerp(1.5, 1, saturate(v / 0.8)); const yaw2 = c.yaw + this.turn * T; const c2 = Math.cos(yaw2), s2 = Math.sin(yaw2); const reach = (stride * duty * lerp(0.370, 0.278, run) + 0.3 * this.sole.short * run) * k; const dir = v > 1e-3 ? [c.vel[0] / v / k, c.vel[1] / v / k] : [s2, c2]; w.move = [c.vel[0] * T, 0, c.vel[1] * T]; w.spin = this.turn * T; w.half = half; const tr = w.spin + run * reach * this.turn / Math.max(v * k, 0.5) / 2; const d2 = [dir[0] * Math.cos(tr) + dir[1] * Math.sin(tr), -dir[0] * Math.sin(tr) + dir[1] * Math.cos(tr)];
          const x = c.pos[0] + c.vel[0] * T + d2[0] * reach + c2 * f.side * half * k, z = c.pos[2] + c.vel[1] * T + d2[1] * reach - s2 * f.side * half * k; if (w.s < 0.9) { const past = this.clear(x, z, s2 * k, c2 * k, ground); w.past = lerp(w.past ?? past, past, damp(0.02, dt)); } // 짚기 직전에는 턱 앞과 턱 위 가운데 고른 것을 바꾸지 않는다
          const tx = x + s2 * k * (w.past ?? 0), tz = z + c2 * k * (w.past ?? 0); w.to = [tx, ground(tx, tz), tz]; w.level = lerp(w.level ?? w.to[1], w.to[1], damp(0.03, dt)); w.toYaw = yaw2 + f.side * style.toeOut * DEG;
        }
      }
    });

    // ── 골반 ──
    const ph = this.phase * TAU, R = c.yaw; const idle = 1 - g; const walkBob = Math.cos(2 * (ph - 0.028 * TAU));
    let bob = lerp(-(0.5 + 0.5 * walkBob) * 0.054 * amp * amp * style.bob, RIDE((this.phase * 2) % 1), run) * g; this.settle(dt * idle); const rest = style.rest * idle * (1 - sit), calm = this.settled && Math.abs(this.turn) < 0.15 && !this.feet.some((f) => f.swing), shift = s.shift.step(this.weightSide * (this.settled ? 1 : 0.2) * idle * (1 - sit), dt);
    const tall = rest * saturate(s.tall.step(calm ? smoothstep(0.45, 0.95, Math.abs(shift)) : 0, dt)); // 기댄 만큼 체중을 받는 다리를 편다. 돌거나 발을 고쳐 디딜 때까지 펴 두면 발이 닿는 순간 골반이 내려앉는다
    const lowBase = lerp(lerp(0.016, -0.004, tall), lerp(0.007, 0, run), g) + style.stoop * 0.02; const dr = this.drift; const n = {}; for (const q in dr) n[q] = dr[q].step(dt * lerp(1, 0.6, g));
    const swayX = lerp(0, Math.sin(ph + 0.10) * lerp(0.022, 0.010, run) * style.sway, g) + shift * lerp(0.034, 0.046, rest) + n.x * 0.009 * idle, swayZ = Math.sin(2 * ph - 0.6) * lerp(-0.012, -0.014, run) * g + n.z * 0.010 * idle + rest * lerp(BACK.z, AHEAD.z, 0.5 + 0.3 * shift * this.ahead);
    const feetY = this.feet.map((f) => (f.swing ? lerp(f.swing.from[1], f.swing.to[1], ease(saturate(f.swing.s))) : f.plant[1])); const base = (Math.min(...feetY) * 0.65 + Math.max(...feetY) * 0.35 - c.pos[1]) / k; const by = this.hasBase ? s.height.step(base, dt) : ((s.height.x = base), base); this.hasBase = true;
    const leanF = s.leanX.step(clamp(accF * 0.036, -0.17, 0.18), dt) + lerp(lerp(0.012, 0.085, g), 0.19, run) + style.stoop * 0.12, leanS = s.leanZ.step(clamp(-this.turn * v * 0.055 - accS * 0.01, -0.22, 0.22), dt);
    // 걸을 때는 내딛는 다리 쪽 골반이 앞으로 나가 보폭을 늘린다. 달릴 때는 거꾸로, 발이 닿을 때 그쪽 골반이 이미 뒤로 돌아가 있고 가슴과 거의 함께 돈다
    const pelYaw = lerp(-Math.cos(ph) * 5.5 * amp, Math.cos(ph - 0.55) * 5.5, run) * DEG * g * style.sway + lerp(shift * 0.05, shift * 0.04 - this.ahead * 0.11, rest) + n.yaw * 0.012 * idle, pelRoll = lerp(Math.sin(ph + 0.35) * 4.2 * amp, Math.sin(ph + 0.75) * 2.2 + Math.sin(3 * ph - 0.3) * 1.3, run) * DEG * g * style.sway + shift * lerp(0.075, 0.095, rest), pelPitch = leanF * lerp(0.45, 0.75, run) + lerp(Math.cos(2 * ph + 0.4) * 1.2, Math.cos(2 * ph - 4.5) * 1.5, run) * DEG * g;
    const Qy = quatY(R); let pelvis = quatMul(Qy, quatMul(quatY(pelYaw), quatMul(quatZ(pelRoll + leanS * 0.7), quatX(pelPitch))));
    const side = [Math.cos(R), 0, -Math.sin(R)], fwd = [Math.sin(R), 0, Math.cos(R)]; let hip = add(add(mul(side, swayX), mul(fwd, swayZ - 0.004 - style.stoop * 0.03)), [0, by + HIP_H - lowBase + bob - Math.abs(shift) * 0.010 * (1 - tall) - HIP_H * (1 - Math.cos(leanS)) * run, 0]); // 달리며 돌 때는 몸이 기운 만큼 골반이 낮아진다. 그대로 두면 바깥쪽 다리가 모자라 막대처럼 펴진다
    const sitW = s.sit.step(sit, dt); if (c.sit) this.chair = c.sit.pos; if (sitW > 1e-3 && this.chair) { const q = mul(sub(this.chair, c.pos), 1 / k); // 일어설 때도 앉았던 자리에서 천천히 떠난다
      const bend = Math.sin(saturate(sitW) * Math.PI) * 0.45; hip = [lerp(hip[0], q[0], sitW), lerp(hip[1], q[1] + 0.105, sitW), lerp(hip[2], q[2], sitW)]; pelvis = quatMul(Qy, quatX(-0.10 * sitW + bend)); this.sitLean = bend; } else { this.sitLean = 0; this.chair = null; }
    const upright = style.lift * DEG * lerp(1, 0.5, run * g); if (style.tilt) pelvis = quatMul(pelvis, quatX(style.tilt * DEG * (1 - saturate(sitW)))); // 앉으면 골반은 의자에 맞춰 놓인다

    // ── 다리 ──
    const targets = this.feet.map((f) => this.foot(f, c, k, duty, run, W, g, hip, pelvis, R));
    let need = 0; const soft = 0.006; let sum = 1; // 다리가 닿지 않으면 골반을 부드럽게 낮춘다
    targets.forEach((t, i) => { const h = add(hip, quatRotate(pelvis, this.feet[i].side > 0 ? this.hipOff : mirrorV(this.hipOff))); const lim = LEG * lerp(0.9965, 0.9985, run), over = (a) => h[1] - a[1] - Math.sqrt(Math.max(0.05, lim * lim - (a[0] - h[0]) ** 2 - (a[2] - h[2]) ** 2)), w = t.weight; let m = over(t.ankle) - (1 - w) * 0.2;
      if (t.land) { const w = smoothstep(0.30, 1, t.x); m = Math.max(m, over(t.land) * w - (1 - w) * 0.04); } // 제자리에서 고쳐 딛는 발은 디딜 자리를 보고 골반을 미리 낮춘다. 닿을 때 낮추면 한 장에 내려앉아 무릎이 튄다
      sum += Math.exp(clamp(m / soft, -30, 30)); });
    need = soft * Math.log(sum) * (1 - sitW); if (need < (this.drop ?? 0)) need = lerp(this.drop, need, damp(lerp(0.045, 0.14, idle), dt)); this.drop = need; hip[1] -= need;
    pose.rootPos = hip; const Q = {}; Q.hips = pelvis; 
    targets.forEach((t, i) => {
      const f = this.feet[i], L = f.side > 0, m = L ? (x) => x : mirrorV; const h = add(hip, quatRotate(pelvis, m(this.hipOff))); const kneeYaw = f.side * lerp(5, 2, run) * DEG + wrapAngle(t.yaw - R) * 0.45; const pole = [Math.sin(R + kneeYaw), 0.0 + sitW * 0.6, Math.cos(R + kneeYaw)];
      const [q1, q2] = twoBone(h, t.ankle, pole, m(THIGH0), m(SHIN0), [1, 0, 0]); const S = L ? 'L' : 'R'; Q[`thigh${S}`] = q1; Q[`shin${S}`] = q2; Q[`foot${S}`] = t.q; Q[`toe${S}`] = quatMul(t.q, quatX(t.toe)); f.ankle = t.ankle;
    });

    // ── 몸통과 머리 ──
    this.effort = lerp(this.effort, saturate((v - 1.2) / 2.6), damp(this.effort < v ? 5 : 9, dt)); this.breath += dt * TAU * lerp(0.24, 0.62, this.effort); const br = Math.sin(this.breath) + 0.25 * Math.sin(2 * this.breath + 0.6); const brA = lerp(0.9, 2.0, this.effort) * DEG;
    const chestYaw = lerp(Math.cos(ph - 0.12) * 6.5 * amp * style.loose, Math.cos(ph - 0.30) * 13, run) * DEG * g + lerp(shift * -0.02, shift * 0.02 - this.ahead * 0.06, rest) + n.yaw * 0.030 * idle, chestRoll = -lerp(Math.sin(ph + 0.2) * 1.9 * style.loose ** 2, Math.sin(ph + 0.8) * 2.6, run) * DEG * g + leanS - shift * lerp(0.045, 0.060, rest) + n.roll * 0.030 * idle, chestPitch = leanF + style.stoop * 0.20 + n.pitch * 0.040 * idle + lerp(Math.cos(2 * ph - 0.8) * 0.7 * style.loose ** 2, Math.cos(2 * ph - 1.9) * 2.2, run) * DEG * g + (this.sitLean ?? 0) * 1.3 - upright;
    const lookYaw = this.look(dt, c, k, R, hip, g, n); // 고개가 도는 만큼 가슴도 조금 따라 돈다
    const cYaw = s.chest.step(lookYaw * 0.16, dt); const chest = quatMul(Qy, quatMul(quatY(chestYaw + cYaw), quatMul(quatZ(chestRoll), quatX(chestPitch - br * brA * 0.35)))); Q.chest = chest; Q.spine = nlerp(pelvis, chest, 0.5);
    const headQ = quatMul(Qy, quatMul(quatY(s.hy.x), quatMul(quatZ(leanS * 0.3 + chestRoll * 0.3 * style.loose + Math.sin(ph - 0.5) * 0.9 * (style.loose - 1) * DEG * g + n.head * 0.012), quatX(s.hx.x + leanF * 0.10 + Math.cos(2 * ph - 1.5) * 1.6 * (style.loose - 1) * DEG * g)))); Q.head = headQ; Q.neck = nlerp(quatMul(chest, quatX(0.10)), headQ, 0.45);

    // ── 팔. 다리와 엇갈려 흔들리고, 팔꿈치는 앞으로 나올 때 더 굽는다. 딛는 쪽 어깨는 내려앉는다 ──
    // 팔은 어깨에 매달려 아래로 늘어진다. 윗몸이 팔 쪽으로 기울거나 팔을 뒤로 빼며 비틀리면 몸통에 묶인 팔은 골반 속으로 들어가므로 그만큼 바깥으로 되돌린다.
    const inHips = quatMul(quatConj(pelvis), chest), upIn = quatRotate(inHips, [0, 1, 0]), foreIn = quatRotate(inHips, [0, 0, 1]), tilt = Math.atan2(upIn[0], upIn[1]), wrung = Math.atan2(foreIn[0], foreIn[2]);
    const late = shift - this.trail; this.trail += late * damp(0.30, dt); // 체중을 옮길 때 늘어뜨린 팔은 몸보다 늦게 따라온다
    this.still = rest > 0.9 ? this.still + dt : 0; const lax = this.lax = lerp(this.lax, this.still > 0.6 ? rest : 0, damp(rest > 0.9 ? 0.35 : 0.06, dt)); // 멈춘 뒤 치마가 가라앉기를 기다렸다가 팔을 늘어뜨린다. 바로 내리면 손이 흔들리는 치맛단 속으로 들어가 단을 걸어 올린다
    this.arms = [1, -1].map((sd, i) => {
      const p = ph + i * Math.PI, sw = style.swing * lerp(amp * (sd > 0 ? style.left : 1), style.pump, run), a = -Math.cos(p - 0.10), u = (this.phase + i * 0.5 + REAR) % 1, pump = (k) => PUMP[k](u); const nn = i ? n.armR : n.armL, over = shift * sd; // 기댄 쪽 팔은 굽혀 뒤로 물리고, 반대쪽 팔은 펴서 늘어뜨린다. 쉴 때는 위팔을 안으로 돌려 팔뚝이 곧게 떨어지고 손바닥이 허벅지를 보게 한다
      const flex = lerp(1.5 + nn * 2.2 + lax * (-1.5 - 5 * over), lerp(1 + 19 * a * sw, -10 + (pump('flex') + 10) * sw, run), g) * DEG - upright, elbow = lerp(15 + nn * 3 + lax * (8 * over - 1), lerp(17 + 13 * (0.5 + 0.5 * Math.sin(p - 1.9)) * sw + 5 * a, pump('elbow'), run), g) * DEG;
      const out = lerp(lerp(style.armOut + 1.5, 15.5 + 3 * over - 9 * late * sd, lax), style.armOut + pump('out') * style.pump * run, g) * DEG + HANG.tilt * above(sd * tilt) + HANG.wrung * above(sd * wrung), twist = lerp(4 + (sd > 0 ? 4 : 14) * lax, lerp(6, pump('turn'), run), g) * DEG; const lift = (br * brA * 0.5 + lerp(0, -2.5 * DEG, run) * g);
      const drop = Math.sin(ph + 0.35) * sd * 2.4 * (style.loose - 1) * DEG * g * (1 - run); return { side: sd, flex, elbow, out, twist, lift: lift - drop, wrist: lerp(4, lerp(6 - 5 * a, 2, run), g) * DEG, curl: lerp(20 * style.curl + 12 * lax, lerp(23 * style.curl, 52, run), g) * DEG, hand: null };
    });
    c.act?.(this, Q, c, dt);
    for (const a of this.arms) this.arm(a, Q, hip);

    // 세계 회전을 부모 기준으로 바꿔 담는다.
    const L = pose.local; const set = (name, q, parent) => { L[BONE[name]] = parent ? quatMul(quatConj(parent), q) : q; };
    set('hips', Q.hips); set('spine', Q.spine, Q.hips); set('chest', Q.chest, Q.spine); set('neck', Q.neck, Q.chest); set('head', Q.head, Q.neck);
    for (const S of ['L', 'R']) { set(`thigh${S}`, Q[`thigh${S}`], Q.hips); set(`shin${S}`, Q[`shin${S}`], Q[`thigh${S}`]); set(`foot${S}`, Q[`foot${S}`], Q[`shin${S}`]); set(`toe${S}`, Q[`toe${S}`], Q[`foot${S}`]); }
    this.spare(Q, hip, dt); this.face(dt, c); person.position = c.pos;
  }

  /**
   * 턱에서 짚는 자리를 앞뒤로 얼마나 옮길지(단위 길이). 가까운 쪽을 고른다.
   * 오를 때 발끝이 턱에 걸리면 턱 위를 디디거나 턱 앞에서 멈추고, 내려올 때 뒤꿈치가 윗단에 묻히거나 앞꿈치가 단 밖으로 나가면 아랫단으로 더 나가거나 윗단으로 물러선다.
   */
  clear(x, z, dx, dz, ground) {
    const y = ground(x, z), step = (q) => ground(x + dx * q, z + dz * q) - y, over = (h, q) => h > 0.03 + q * 0.4; const { toe } = this.sole; let q = 0.02; while (q < toe && !over(step(q), q)) q += 0.02; if (q < toe || over(step(toe), toe)) return q < 0.08 ? q + 0.05 : q - toe - 0.02;
    for (let b = 0.02; b <= 0.08; b += 0.02) if (over(step(-b), b)) return 0.09 - b;
    for (let b = 0.02; b < 0.17; b += 0.02) if (over(-step(b), b)) return b < 0.05 ? b + 0.08 : b - 0.18;
    return 0;
  }

  lift(f, timed, dur = 0.42) { f.swing = { s: 0, t: 0, vel: f.velW ?? [0, 0, 0], timed, dur, from: [...f.plant], yaw: f.yaw, pitch: f.pitch, ankle: [...f.ankleW], to: [...f.plant], toYaw: f.yaw }; }
  land(f, c) { const w = f.swing; f.plant = w.to; f.yaw = w.toYaw; f.swing = null; this.onStep?.({ side: f.side, pos: f.plant, speed: Math.hypot(...c.vel), run: this.run }); }

  track(f, c, ankle, k) { const w = mad(c.pos, ankle, k); f.velW = f.ankleW ? mul(sub(w, f.ankleW), 1 / this.dt) : [0, 0, 0]; f.ankleW = w; }

  /** 발 하나의 발목 자리와 회전(단위 공간). */
  foot(f, c, k, duty, run, W, g, hip, pelvis, R) {
    const { heel, ball: root, tip: end } = this.sole;
    const i = f.side > 0 ? 0 : 1, p = (this.phase + i * 0.5) % 1; const unit = (w) => mul(sub(w, c.pos), 1 / k); const rot = (q, x) => quatRotate(q, x); const m = f.side > 0 ? (x) => x : mirrorV; const mix2 = (name, x) => lerp(WALK[name](x), RUN[name](x), run);
    // 땅의 기울기를 따라 발바닥을 눕힌다. 앞뒤 어느 한쪽만 꺾여 있으면 비탈이 아니라 턱이므로 평평한 쪽을 따른다
    const slope = (P) => { const e = 0.09, fall = (x, z) => { const back = c.ground(P[0] - x, P[2] - z) - P[1], ahead = P[1] - c.ground(P[0] + x, P[2] + z); return Math.abs(back - ahead) < 0.04 ? back + ahead : 2 * (Math.abs(back) < Math.abs(ahead) ? back : ahead); }; return norm([fall(e, 0), 2 * e, fall(0, e)]); };
    const tilt = (nrm, yaw) => { const ax = cross([0, 1, 0], nrm), l = Math.hypot(...ax); return quatMul(l > 1e-4 ? quatAxis(mul(ax, 1 / l), Math.asin(clamp(l, -0.6, 0.6))) : quat(), quatY(yaw)); };
    /** 디딘 자리 P와 발바닥 각으로 발목 자리를 구한다. 들린 쪽의 반대편을 축으로 돈다. */
    const ankleAt = (P, B, pitch) => { const over = -pitch - TOE_BEND; if (over > 0) { const tip = add(add(P, rot(B, [0, ANKLE_H, 0])), rot(B, m(end))), ball = add(tip, rot(quatMul(B, quatX(over)), m(sub(root, end)))); return add(ball, rot(quatMul(B, quatX(-pitch)), mul(m(root), -1))); } const flat = add(P, rot(B, [0, ANKLE_H, 0])); const piv = m(pitch >= 0 ? heel : root); return add(add(flat, rot(B, piv)), rot(quatMul(B, quatX(-pitch)), mul(piv, -1))); };
    const toeUp = (a) => (a > 0 ? a * (f.flat ?? 1) : a);
    if (!f.swing) {
      f.slope = slope(f.plant); const u = saturate(p / duty); const goal = (this.moving ? toeUp(mix2('stance', u)) * lerp(W, 1, run) : 0) * DEG; f.pitch = lerp(f.pitch, goal, this.moving ? smoothstep(0, 0.22, this.startT) : damp(0.045, this.dt)); const B = tilt(f.slope, f.yaw), P = unit(f.plant); let ankle = ankleAt(P, B, f.pitch);
      // 뒤에 남은 발은 다리가 다 펴지면 뒤꿈치를 더 들어 따라간다
      const h = add(hip, rot(pelvis, m(this.hipOff))), behind = (h[0] - P[0]) * Math.sin(R) + (h[2] - P[2]) * Math.cos(R), most = LEG * lerp(1.03, lerp(0.9955, 0.985, run), smoothstep(-0.05, 0.16, behind)); const len = (a) => Math.hypot(...sub(a, h)), l = len(ankle), cap = softCap(l, most, LEG * 0.012);
      if (l > cap + 1e-6) { let lo = 0, hi = 1.35 + Math.min(0, f.pitch); for (let q = 0; q < 11; q++) { const mid = (lo + hi) / 2; if (len(ankleAt(P, B, f.pitch - mid)) > cap) lo = mid; else hi = mid; } f.pitch -= hi; ankle = ankleAt(P, B, f.pitch); } f.over = f.pitch < -1.20; this.track(f, c, ankle, k);
      return { ankle, q: quatMul(B, quatX(-f.pitch)), toe: f.pitch < 0 ? Math.min(-f.pitch, TOE_BEND) * -1 : 0, yaw: f.yaw, weight: 1 };
    }
    const w = f.swing, x = saturate(w.s), e = ease(x); w.at ??= [...c.pos]; w.R ??= R; const turned = wrapAngle(R - w.R), spin = w.spin ?? 0;
    // 달릴 때 떨어진 발은 땅이 아니라 도는 몸에 매달려 간다. 땅에 매어 두면 돌 때 발이 다른 다리를 가로지른다
    const free = w.yaw + wrapAngle(w.toYaw - w.yaw) * smoothstep(0.1, 0.85, x), held = w.yaw + turned + wrapAngle(w.toYaw - spin - w.yaw - turned) * smoothstep(0, 0.45, x), yaw = free + wrapAngle(held - free) * run;
    const nl = slope(w.to), Bl = tilt(nl, w.toYaw); f.flat = 1 - clamp(-(nl[0] * Math.sin(R) + nl[2] * Math.cos(R)) / nl[1] * 2.6, -0.15, 0.7); const land = (w.timed ? 0 : toeUp(mix2('swing', 1)) * W) * DEG; const at = unit(w.at), move = mul(w.move ?? [0, 0, 0], 1 / k), from = add(rot(quatY(turned * run), sub(unit(w.ankle), at)), rot(quatY(turned * run / 2), at)), to = add(move, rot(quatY(-spin * run), sub(ankleAt(unit([w.to[0], w.level ?? w.to[1], w.to[2]]), Bl, land), move))); const go = w.timed ? lerp(x, e, 0.8) : mix2('go', x);
    const climb = (n) => -(n[0] * (to[0] - from[0]) + n[2] * (to[2] - from[2])) / n[1], curb = w.timed ? 0 : Math.max(0, to[1] - from[1] - (climb(nl) + climb(f.slope)) / 2) * run; // 비탈로는 설명되지 않는 높이가 턱이다. 달리다 턱을 만나면 앞으로 보내기 전에 먼저 든다. 여러 단을 한꺼번에 넘을 때는 그만큼 천천히 든다
    const hop = Math.max(0, to[1] - from[1] - curb) * Math.sin(Math.PI * x) * 0.5; // 오르막에서는 더 높이 든다. 턱으로 이미 든 높이를 또 더하면 발목이 고관절까지 올라가 무릎이 옆으로 벌어진다
    let ankle = [lerp(from[0], to[0], go), lerp(from[1], to[1], w.timed ? e : x) + curb * (smoothstep(0, Math.max(0.10, curb * 0.9), x) - x) + Math.min(curb, 0.10) * Math.sin(Math.PI * Math.min(1, x * 2.5)) + (w.timed ? 0.045 * Math.sin(Math.PI * x) ** 1.5 : mix2('up', x) * lerp(0.45 + 0.55 * W, 1, run)) + hop, lerp(from[2], to[2], go)];
    if (!w.timed) { const across = [Math.cos(R), 0, -Math.sin(R)], lane = f.side * (w.half + 0.03 + 0.07 * saturate(Math.abs(this.turn) / 3)) + ANKLE_H * (nl[0] * across[0] + nl[2] * across[2]), now = ankle[0] * across[0] + ankle[2] * across[2]; ankle = mad(ankle, across, (lane - now) * run * Math.sin(Math.PI * x) ** 1.3); } // 디딘 다리를 스치지 않게 바깥으로 비켜 간다. 돌 때는 디딘 다리가 기울어 더 비켜야 한다
    let pitch = (w.timed ? -20 * Math.sin(Math.PI * Math.min(1, x * 1.25)) : toeUp(mix2('swing', x)) * W) * DEG; const p0 = (w.timed ? 0 : mix2('swing', 0) * W) * DEG; pitch += (w.pitch - p0) * (1 - smoothstep(0, 0.6, x)); f.pitch = pitch;
    const B = nlerp(tilt(f.slope, yaw), tilt(nl, yaw), e); const q = quatMul(B, quatX(-pitch)); const toe = -Math.max(0, Math.min(-pitch, TOE_BEND)) * (1 - smoothstep(0, 0.4, x)) - 0.10 * Math.sin(x * Math.PI);
    // 발끝과 뒤꿈치가 땅에 스치지 않게 든다
    const tip = add(root, quatRotate(quatX(toe), sub(end, root))); const lowest = [heel, root, tip].map((o) => { const pt = add(ankle, rot(q, m(o))); const wx = pt[0] * k + c.pos[0], wz = pt[2] * k + c.pos[2]; return pt[1] - (c.ground(wx, wz) - c.pos[1]) / k; }); const clear = Math.min(...lowest) - 0.012 * Math.sin(Math.PI * smoothstep(0, 0.9, x)); ankle = [ankle[0], ankle[1] + softPlus(-clear, 0.005) * smoothstep(0, 0.25, x) * (1 - smoothstep(0.85, 1, x)), ankle[2]];
    // 다리보다 멀면 고관절 쪽으로 부드럽게 당긴다. 짚기 직전에는 골반이 대신 내려가고, 곧게 서 있다 떼는 발은 펴진 채로 시작한다.
    const h = add(hip, rot(pelvis, m(this.hipOff))), d = sub(ankle, h), l = Math.hypot(...d), most = LEG * 0.985, soft = LEG * 0.022; ankle = mad(h, d, lerp(softCap(l, most, soft) / l, 1, Math.max(smoothstep(0.80, 1, x), w.timed ? 1 - smoothstep(0, 0.35, x) : 0)));
    // 디디던 때의 속도에서 이어 받는다
    w.t += this.dt; if (!w.gap) { const v0 = mul(sub(mad(c.pos, ankle, k), w.ankle), 1 / this.dt); w.gap = mul(sub(w.vel, v0), 1 / k); } ankle = mad(ankle, w.gap, w.t * Math.exp(-w.t / 0.055) * (1 - smoothstep(0.6, 1, x)));
    if (!w.timed && run > 0) { const b = sub(ankle, h), n = Math.hypot(...b); ankle = mad(h, b, lerp(1, softCap(n, LEG * 0.992, LEG * 0.008) / n, run * (1 - smoothstep(0.3, 0.6, x)))); } // 이어 받은 속도가 뒤에 남은 다리를 끝까지 펴지 않게 한다
    this.track(f, c, ankle, k); return { ankle, q, toe, yaw, weight: smoothstep(lerp(0.80, 0.60, run), lerp(1, 0.90, run), x), x, land: w.timed ? to : null };
  }

  /** 시선. 눈이 먼저 가고 고개가 따라간다. 볼 곳이 없으면 가는 쪽을 보며 이따금 둘러본다. */
  look(dt, c, k, R, hip, g, n) {
    const { s, glance } = this; let yaw, pitch, far = 8; const head = [c.pos[0] + hip[0] * k, c.pos[1] + (hip[1] + this.eyesUp) * k, c.pos[2] + hip[2] * k];
    if (c.lookAt) { const d = sub(c.lookAt, head); yaw = wrapAngle(Math.atan2(d[0], d[2]) - R); pitch = -Math.atan2(d[1], Math.hypot(d[0], d[2])); if (Math.abs(yaw) > 1.75) { yaw = 0; pitch = 0; } far = Math.max(0.4, Math.hypot(...d)); }
    else { glance.t -= dt; if (glance.t < 0) { const big = this.rng.next() < lerp(0.55, 0.22, g); glance.t = this.rng.range(big ? 1.4 : 2.2, big ? 3.4 : 6); glance.x = big ? this.rng.range(-0.75, 0.75) : this.rng.bell() * 0.12; glance.y = big ? this.rng.range(-0.10, 0.14) : 0.05 + this.rng.bell() * 0.05; } yaw = glance.x + clamp(this.turn * 0.22, -0.55, 0.55); pitch = glance.y + g * 0.03; }
    yaw = clamp(yaw, -1.2, 1.2); pitch = clamp(pitch, -0.5, 0.55); s.hy.step(yaw * 0.82 + n.yaw * 0.03, dt, 6.5); s.hx.step(pitch * 0.75 + this.style.tuck * DEG + n.nod * 0.014, dt, 6.5); s.ey.step(clamp(yaw - s.hy.x, -0.55, 0.55), dt); s.ex.step(clamp(pitch - s.hx.x, -0.3, 0.3), dt); this.far = far; this.cross = lerp(this.cross, Math.atan((EYE[0] * 0.01 * k) / far), damp(0.06, dt)); return s.hy.x; // 가까운 것을 볼 때는 두 눈이 모인다
  }

  /** 늘어뜨린 왼손과 팔뚝이 허리에 찬 칼집을 뚫지 않도록, 팔을 어깨에서 통째로 조금 돌려 칼집의 겉을 따라 비켜 가게 한다. 지난 장의 답에서 이어 풀어야 칼집의 앞과 바깥 사이를 건너뛰지 않는다. */
  spare(Q, hip, dt) {
    const { pose, person } = this, sheath = person.wear?.riders.find((r) => r.bone === BONE.sheath), free = 1 - (this.arms[0].hand ? this.arms[0].weight ?? 1 : 0); if (!sheath || free <= 0) return;
    pose.solve(); const home = quatConj(Q.hips), local = (p) => add(quatRotate(home, sub(p, hip)), REST[BONE.hips]).map((v) => v * 100), root = local(pose.worldP[BONE.armL]), axes = [[0, 0, 1], [-1, 0, 0]].map((v) => quatRotate(home, quatRotate(Q.chest, v))), pts = [];
    FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) { const b = BONE[`f${i}${j}L`], from = pose.worldP[b], way = [0, 1, 2].map((k) => (f.pts[j + 1][0] - f.pts[j][0]) * HAND_AXES[0][k] + (f.pts[j + 1][1] - f.pts[j][1]) * HAND_AXES[1][k] + (f.pts[j + 1][2] - f.pts[j][2]) * HAND_AXES[2][k]); for (const t of [0, 0.5, 1]) pts.push([sub(local(add(from, quatRotate(pose.worldQ[b], mul(way, t / 100)))), root), f.r + SPARE]); } });
    const elbow = pose.worldP[BONE.foreL], wrist = pose.worldP[BONE.handL]; for (const t of [0.4, 0.6, 0.8, 1]) pts.push([sub(local(mad(elbow, sub(wrist, elbow), t)), root), SLEEVE(t)]);
    let turn = quatSlerp(this.aside, quat(), 1 - Math.exp(-dt / 0.10)); const short = (q, [p, r]) => r - sheath.gap(add(root, quatRotate(q, p))), near = pts.filter((p) => short(turn, p) > -2), need = (q) => near.reduce((most, p) => Math.max(most, short(q, p)), -2); // 가까운 점 가운데 가장 깊이 든 것이 모자란 길이
    for (let n = 0; n < 4; n++) { const deep = need(turn), now = above(deep, 0.6); if (now < 0.05) break; const slope = axes.map((v) => (need(quatMul(quatAxis(v, 0.01), turn)) - deep) / 0.01), steep = slope[0] ** 2 + slope[1] ** 2; if (steep < 25) break; for (let k = 0; k < 2; k++) turn = quatMul(quatAxis(axes[k], (-slope[k] * now * 0.7) / steep), turn); }
    this.aside = turn; const at = quatMul(Q.hips, quatSlerp(quat(), turn, free)), clav = pose.worldQ[BONE.clavL], world = quatMul(at, quatConj(Q.hips)); pose.local[BONE.armL] = quatMul(quatConj(clav), quatMul(world, quatMul(clav, pose.local[BONE.armL])));
  }
  /** 팔 하나. hand가 있으면 손을 그 자리(단위 공간)로 보내고, 없으면 각도로 늘어뜨린다. */
  arm(a, Q, hip) {
    const L = a.side > 0, S = L ? 'L' : 'R', mq = L ? (q) => q : mirrorQ, m = L ? (x) => x : mirrorV; const { local: pose, offset: at } = this.pose; const chest = Q.chest;
    const clav = quatMul(quatZ(a.lift + (a.shrug ?? 0)), quatY(-0.20 * Math.sin(a.flex))); pose[BONE[`clav${S}`]] = mq(clav); const cw = quatMul(chest, mq(clav)); const up0 = at[BONE.foreL], fo0 = at[BONE.handL]; const ex = norm(cross(norm(up0), [0, 0, 1]));
    if (a.hand) { // 손 자리를 정해 두고 어깨와 팔꿈치를 맞춘다
      const p = this.chestPoint(hip, Q); const sh = add(p, quatRotate(chest, m(at[BONE.clavL]))); const root = add(sh, quatRotate(cw, m(at[BONE.armL]))); const w = a.weight ?? 1; const pole = quatRotate(chest, m(a.pole ?? [0.45, -0.75, -0.55])); const [q1, q2] = twoBone(root, a.hand, pole, m(up0), m(fo0), L ? ex : [ex[0], -ex[1], -ex[2]]); // 팔꿈치는 hang과 같은 축으로 접힌다. 부호가 뒤집히면 위팔이 반 바퀴 비틀려 어깨가 조여 든다
      const f1 = quatMul(quatConj(cw), q1), f2 = quatMul(quatConj(q1), q2); const [r1, r2, r3] = this.hang(a, ex); pose[BONE[`arm${S}`]] = nlerp(mq(r1), f1, w); pose[BONE[`fore${S}`]] = nlerp(mq(r2), f2, w); const fw = quatMul(cw, quatMul(pose[BONE[`arm${S}`]], pose[BONE[`fore${S}`]])); pose[BONE[`hand${S}`]] = a.handQ ? nlerp(mq(r3), quatMul(quatConj(fw), a.handQ), w) : mq(r3);
    } else { const [r1, r2, r3] = this.hang(a, ex); pose[BONE[`arm${S}`]] = mq(r1); pose[BONE[`fore${S}`]] = mq(r2); pose[BONE[`hand${S}`]] = mq(r3); }
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const cu = i === 0 ? (a.thumb ?? a.curl * 0.35) * (j ? 0.7 : 0.4) : a.curl * [0.85, 1.05, 0.65][j] * (1 + (i - 2) * 0.10 * (a.even ? 0 : 1)); pose[BONE[`f${i}${j}${S}`]] = mq(quatAxis(HAND_AXES[0], -cu)); }
  }
  hang(a, ex) { // 쉬는 자세의 벌어진 팔을 a.out까지 내린다
    const up = quatMul(quatX(-a.flex), quatMul(quatZ(-(ARM_OUT - a.out)), quatAxis(norm(sub(REST[BONE.foreL], REST[BONE.armL])), a.twist))); return [up, quatAxis(ex, a.elbow), quatAxis(HAND_AXES[2], 0.02 + a.wrist * 0.3)];
  }
  chestPoint(hip, Q) { const { offset: at } = this.pose, sp = add(hip, quatRotate(Q.hips, at[BONE.spine])); return add(sp, quatRotate(Q.spine, at[BONE.chest])); }

  /** 눈동자, 눈꺼풀, 턱. */
  face(dt, c) {
    if (this.person.likeness) { this.portrait(dt, c); return; }
    const L = this.pose.local, { s } = this, { warm } = this.style; this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = this.rng.next() < 0.15 ? 0.25 : this.rng.range(2.2, 6.2); this.blink = 1; } if (this.blink > 0) this.blink = Math.max(0, this.blink - dt / 0.17); const b = this.blink > 0 ? Math.sin(Math.PI * Math.pow(this.blink, 0.7)) : 0;
    for (const [S, side] of [['L', 1], ['R', -1]]) { L[BONE[`eye${S}`]] = quatMul(quatY(s.ey.x - side * (this.cross - KAPPA)), quatX(s.ex.x)); L[BONE[`lidUp${S}`]] = quatX(lerp(clamp(s.ex.x * 0.75, -0.12, 0.3) + 0.040 * warm, 0.50, b)); L[BONE[`lidLo${S}`]] = quatX(lerp(clamp(s.ex.x * 0.25, -0.05, 0.1) - 0.035 * warm, -0.14, b)); }
    L[BONE.jaw] = quatX(this.talk ?? 0);
  }
  /** 구워 둔 얼굴은 눈동자만 뼈로 돌리고 나머지는 표정으로 움직인다. */
  portrait(dt, c) {
    const { likeness } = this.person, { s, pose: { local: L } } = this, near = !!c.lookAt && this.far < 3.2, mood = (this.mood ??= new Mood(this.rng.fork(5), likeness.meta.gaze, { warm: this.style.warm })), [dx, dy] = mood.saccade(dt, near), yaw = s.ey.x + dx, pitch = s.ex.x + dy, dip = 0.07 * Math.max(mood.out.blinkL ?? 0, mood.out.blinkR ?? 0); // 깜빡일 때는 눈알도 조금 아래로 돈다. 가만히 두면 반쯤 감긴 틈으로 흰자만 보여 눈이 뒤집힌 듯하다
    for (const [S, side] of [['L', 1], ['R', -1]]) L[BONE[`eye${S}`]] = quatMul(quatY(yaw - side * (this.cross - KAPPA)), quatX(pitch + dip));
    const out = mood.step(dt, { yaw, pitch, effort: this.effort, breath: this.breath, talk: this.talk ?? 0, near }); likeness.express(likeness.names.map((n) => out[n]));
  }
}
