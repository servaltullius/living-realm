// 상체의 몸짓. 물건 들기, 이야기하기, 기대어 서기, 앉기, 일하기를 걸음 위에 얹는다.
// 팔마다 손이 있을 자리와 방향을 정하면 motion.js가 어깨와 팔꿈치를 맞춘다. 자리는 왼쪽 팔 기준으로 적고 오른쪽은 뒤집는다.
import { add, sub, mad, cross, norm, lerp, saturate, smoothstep, damp, quatRotate, quatMul, quatConj, quatSlerp, quatX, quatY, quatZ, DEG, TAU } from '../core/math.js';
import { BONE, REST, HAND_AXES } from './skeleton.js';
import { basisQuat } from './motion.js';
import { Random, noise2 } from '../core/random.js';

const flip = (v) => [-v[0], v[1], v[2]];
/**
 * 가만히 선 버릇과 앉은 자세. p 손목 자리(쉬는 자세의 몸 좌표, m), y 손끝 방향, z 손바닥 방향, pole 팔꿈치가 나올 쪽, curl 손가락 굽힘(도), on 어디를 따라 움직이나
 */
const POSE = {
  belt: { on: 'hips', p: [0.222, 1.035, 0.050], y: [-0.62, -0.42, 0.62], z: [-0.72, 0.10, -0.66], pole: [0.76, -0.25, -0.72], curl: 42 },
  front: { on: 'hips', p: [0.062, 0.955, 0.205], y: [-0.90, -0.40, 0.06], z: [0.0, 0.25, -0.95], pole: [0.75, -0.55, -0.35], curl: 34 },
  back: { on: 'hips', p: [0.070, 0.985, -0.200], y: [-0.92, -0.34, -0.12], z: [0.10, 0.25, -0.95], pole: [0.80, -0.20, -0.70], curl: 38 },
  knees: { on: 'hips', p: [0.128, 1.072, 0.235], y: [-0.22, -0.16, 0.96], z: [0.05, -0.98, -0.16], pole: [0.75, -0.45, -0.50], curl: 20 },
  basket: { on: 'chest', p: [0.300, 1.100, 0.360], y: [-0.20, 0.05, 0.98], z: [-0.80, 0.55, -0.20], pole: [0.90, -0.80, -0.20], curl: 40 }, // 바구니가 배와 치마에 닿지 않게 옆구리 앞쪽에 건다
  speak: { on: 'chest', p: [0.205, 1.150, 0.255], y: [-0.28, 0.24, 0.92], z: [-0.62, 0.76, 0.06], pole: [0.60, -0.80, -0.25], curl: 22 },
};
const RESTING = new Set(['belt', 'front', 'back']);
/** 늘어뜨려 드는 짐. out 팔을 벌리는 각(도), turn 짐 쪽으로 돌 때 더 벌리는 각(도, 초당 1라디안에서 끝), twist 걸을 때 위팔을 비트는 각(도), heft 무게를 받치느라 윗몸이 반대쪽으로 기우는 각(도), flex 팔의 흔들림이 남는 비율, elbow 팔꿈치 각(도), drop 어깨가 처지는 각(도) */
const HUNG = { bucket: { out: 33, turn: 6, twist: -15, heft: 4, flex: 0.25, elbow: 7, drop: 3.5 }, fish: { out: 23, turn: 3, twist: 0, heft: 0, flex: 0.55, elbow: 14, drop: 0.5 } };
/** 일의 박자. every초마다 되풀이하고, 그 가운데 at에서 연장이 닿는다. 망치는 네 번 치고 두 번 쉬며 쇠를 살핀다. */
const BEATS = { hammer: { every: 1.12, at: 0.72, rests: (n) => n % 6 > 3 }, hoe: { every: 1.9, at: 0.60 }, broom: { every: 1.55 / 2, at: 0 } };

export const RISEN = 0.25; // 일어서는 몸의 앉은 몫(motion.js의 s.sit)이 이보다 작으면 다 일어선 것으로 친다
export class Act {
  /** habit: 'hang' | 'belt' | 'front' | 'back', side: 물건을 드는 손(1 왼쪽, -1 오른쪽) */
  constructor({ habit = 'hang', side = -1, seed = 1 } = {}) {
    this.habit = habit; this.side = side; this.seed = seed; this.rng = new Random(seed * 977 + 3); this.time = this.rng.next() * 50; this.beat = 0; this.still = 0; this.voice = 0; this.lean = 0; this.want = {}; this.onHit = null;
    this.halt = 0; this.hung = null; this.laden = 0; this.fresh = true; this.arms = [0, 1].map(() => ({ w: 0, p: [0, 0, 0], q: [0, 0, 0, 1], pole: [0.5, -0.7, -0.5], curl: 20 }));
  }
  /** 지금 하는 일. { carry, reach: carry를 건네받으려고 팔을 내미는 중이면 남은 몫(1..0), speak(0..1), listen, sit, work: 'hammer' | 'hoe' | 'broom' | null, pause: 연장을 쥔 채 손을 멈춘다 } */
  set(want) { this.want = want; }
  /** 자리가 갑자기 바뀌었다. 다음 장에는 팔이 하던 일의 자세로 바로 놓인다. 짐을 들고 나타나는 사람의 팔이 늘어진 데서 올라오면 짐이 옷자락을 지난다. */
  settle() { this.fresh = true; }
  /** 내리치는 중이라 일감에서 눈을 떼지 못한다. */
  get aiming() { return this.want.work === 'hammer' && !this.want.pause && !BEATS.hammer.rests(Math.floor(this.beat / BEATS.hammer.every)); }

  apply(m, Q, c, dt) {
    const { want } = this, hip = m.pose.rootPos, yaw = quatY(c.yaw); this.time += dt; this.still = m.gait < 0.15 ? this.still + dt : 0; this.halt = lerp(this.halt, want.pause ? 1 : 0, damp(0.16, dt)); if (want.work) { const { every, at, rests } = BEATS[want.work], n = Math.floor(this.beat / every - at); if (!want.pause) this.beat += dt; const m1 = Math.floor(this.beat / every - at); if (m1 > n && !rests?.(m1)) this.onHit?.(want.work); }
    const work = want.work ? this.work(want.work, yaw, hip) : null; this.lean = lerp(this.lean, work?.lean ?? 0, damp(0.05, dt)); if (this.lean > 0.002) { Q.chest = quatMul(Q.chest, quatX(this.lean)); Q.spine = quatSlerp(Q.hips, Q.chest, 0.5); Q.head = quatMul(Q.head, quatX(this.lean * 0.6)); Q.neck = quatSlerp(Q.chest, Q.head, 0.5); }
    const at = (time) => (this.fresh ? 1 : damp(time, dt)), hung = !work && HUNG[want.carry] ? want.carry : null; if (hung) this.hung = hung; this.laden = lerp(this.laden, hung ? 1 : 0, at(0.12));
    const heft = this.hung ? HUNG[this.hung].heft * DEG * this.laden : 0; if (heft > 0.002) { Q.chest = quatMul(Q.chest, quatZ(this.side * heft)); Q.spine = quatSlerp(Q.hips, Q.chest, 0.5); Q.neck = quatSlerp(Q.chest, Q.head, 0.5); }
    const chest = Q.chest, P = m.chestPoint(hip, Q), frame = { chest: [P, REST[BONE.chest], chest], hips: [hip, REST[BONE.hips], yaw] };
    const speech = want.speak ?? 0; this.voice = lerp(this.voice, speech, damp(0.15, dt)); const syllable = Math.max(0, noise2(this.time * 7.5, this.seed) + 0.15) * smoothstep(-0.35, 0.1, noise2(this.time * 0.9, this.seed + 4)); m.talk = this.voice * syllable * 0.20;
    const nod = this.voice * 0.05 * noise2(this.time * 1.7, this.seed + 9) + (want.listen ? 0.07 * Math.max(0, Math.sin(this.time * 7)) * smoothstep(0.35, 0.6, noise2(this.time * 0.35, this.seed + 12)) : 0); Q.head = quatMul(Q.head, quatX(nod));
    m.arms.forEach((a, i) => {
      const s = a.side, mir = s > 0 ? (v) => v : flip; let goal = null, quick = false; if (s === this.side && this.laden > 0.004) this.dangle(a, m);
      if (work) { goal = work.hands[i]; quick = true; }
      else if (want.carry && s === this.side) goal = this.carry(want.carry, frame, mir, s);
      else if (this.voice > 0.12 && !want.sit && (s === -1 || noise2(this.time * 0.23, this.seed + 20) > 0.05)) goal = this.speak(frame, mir, s);
      else if (want.sit) goal = this.fixed(POSE.knees, frame, mir, s);
      else if (RESTING.has(this.habit) && this.still > 0.7) goal = this.fixed(POSE[this.habit], frame, mir, s);
      const h = this.arms[i], k = at(quick ? 0.012 : 0.11), on = goal ? 1 : 0; if (!goal && s === this.side && want.reach !== undefined) h.w = Math.min(h.w, want.reach); else h.w += (on - h.w) * at(on ? 0.12 : 0.10); if (!goal && h.w < 0.004) { h.w = 0; return; }
      if (goal) { const p = quatRotate(quatConj(chest), sub(goal.p, P)), q = quatMul(quatConj(chest), goal.q); if (h.w < 0.05) { h.p = p; h.q = q; } else { h.p = h.p.map((v, n) => lerp(v, p[n], k)); h.q = quatSlerp(h.q, q, k); } h.pole = h.pole.map((v, n) => lerp(v, goal.pole[n], k)); h.curl = lerp(h.curl, goal.curl, k); }
      a.hand = add(P, quatRotate(chest, h.p)); a.handQ = quatMul(chest, h.q); a.weight = smoothstep(0, 1, h.w); a.pole = h.pole; a.curl = lerp(a.curl, h.curl * DEG, h.w); if (h.curl > 60) a.thumb = lerp(a.curl * 0.35, 0.75, h.w);
    });
    this.fresh = false;
  }

  /** 손끝 y와 손바닥 z로 손의 방향을 정한다. 몸 좌표의 왼쪽 손으로 적은 것을 세계로 옮긴다. */
  fixed(o, frame, mir, s, shift = [0, 0, 0]) {
    const [at, rest, q] = frame[o.on]; const Y = norm(o.y), Z = norm(mad(o.z, Y, -(o.z[0] * Y[0] + o.z[1] * Y[1] + o.z[2] * Y[2]))), X = cross(Z, Y); const turn = (v) => quatRotate(q, mir(v));
    return { p: add(at, quatRotate(q, sub(mir(add(o.p, shift)), rest))), q: basisQuat(mir(HAND_AXES[1]), mir(HAND_AXES[0]), turn(Y), turn(X)), pole: o.pole, curl: o.curl };
  }
  /** 주먹으로 자루를 쥔 손. at은 자루 위의 자리, axis는 엄지 쪽 방향, knuckle은 손끝이 대강 향할 쪽이다. */
  onShaft(at, axis, knuckle, mir, s, pole) {
    const X = norm(axis), Y = norm(mad(knuckle, X, -(knuckle[0] * X[0] + knuckle[1] * X[1] + knuckle[2] * X[2]))), Z = s > 0 ? cross(Y, X) : cross(X, Y);
    return { p: mad(mad(at, Y, -0.078), Z, -0.026), q: basisQuat(mir(HAND_AXES[1]), mir(HAND_AXES[0]), Y, X), pole, curl: 80 };
  }

  /** 팔을 늘어뜨려 짐을 든다. 짐이 옷자락과 다리에 닿지 않게 팔을 벌리고, 들고 놓을 때는 laden만큼 차차 바뀐다. */
  dangle(a, m) {
    const h = HUNG[this.hung], w = this.laden, to = (k, v) => { a[k] = lerp(a[k], v, w); }; to('flex', a.flex * h.flex + 2 * DEG); to('elbow', h.elbow * DEG); to('out', (h.out + h.turn * saturate(this.side * (m.turn ?? 0))) * DEG); a.twist += h.twist * DEG * m.gait * w; to('curl', 82 * DEG); to('wrist', 0); a.thumb = lerp(a.thumb ?? a.curl * 0.35, 0.8, w); a.lift -= h.drop * DEG * w;
  }

  /** 짐을 든 손이 있을 자리. 늘어뜨려 드는 것은 dangle이 팔을 놓으므로 없다. */
  carry(kind, frame, mir, s) {
    if (kind === 'basket') return this.fixed(POSE.basket, frame, mir, s);
    if (kind === 'axe' || kind === 'hoe') { // 어깨에 멘다
      const [at, rest, q] = frame.chest, C = (v) => add(at, quatRotate(q, sub(mir(v), rest))); const hold = C([0.158, 1.262, 0.262]), over = C([0.150, 1.528, -0.020]); return this.onShaft(hold, sub(over, hold), quatRotate(q, mir([-0.10, 0.45, 0.9])), mir, s, [0.55, -0.85, 0.10]);
    }
    return null;
  }

  /** 말하면서 손을 움직인다. 말의 마디마다 손이 조금 튄다. */
  speak(frame, mir, s) {
    const t = this.time, n = this.seed + (s > 0 ? 40 : 60), tap = Math.max(0, noise2(t * 2.1, n)) * this.voice; const shift = [0.05 * noise2(t * 0.8, n + 1), -0.05 + 0.13 * tap + 0.04 * noise2(t * 0.6, n + 2), 0.05 * noise2(t * 0.9, n + 3)]; const o = { ...POSE.speak, curl: 22 + 22 * noise2(t * 0.7, n + 5), z: [-0.62, 0.76 - 0.9 * saturate(noise2(t * 0.5, n + 6)), 0.06] }; return this.fixed(o, frame, mir, s, shift);
  }

  /** 두 손으로 하는 일. 두 손의 목표와 허리를 숙인 각을 돌려준다. */
  work(kind, yaw, hip) {
    const W = (v) => add(hip, quatRotate(yaw, sub(v, REST[BONE.hips]))), D = (v) => quatRotate(yaw, v), t = this.beat; const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)); const L = (v) => v, go = 1 - this.halt; // 멈추면 연장을 내린 자세로 옮겨 간다
    if (kind === 'hammer') { // 천천히 들어 빠르게 내리치고 잠깐 튕긴다. 높이 0.78, 앞 0.60이 모루의 윗면이다
      const n = t / BEATS.hammer.every, q = n % 1, rest = BEATS.hammer.rests(Math.floor(n)); const up = lerp(0.18, rest ? 0.18 : q < 0.58 ? smoothstep(0, 0.58, q) : q < 0.72 ? 1 - ((q - 0.58) / 0.14) ** 2 : 0.10 * Math.sin(((q - 0.72) / 0.28) * Math.PI), go);
      const at = mix(W([-0.070, 0.862, 0.370]), W([-0.265, 1.470, 0.215]), up); const right = this.onShaft(at, mix(D([0.25, -0.08, 0.96]), D([-0.05, 0.92, -0.30]), up), mix(D([0, -0.95, 0.25]), D([0.05, 0.30, 0.95]), up), flip, -1, [0.75, -0.55, -0.45]);
      return { lean: (0.36 - 0.22 * up) * lerp(0.35, 1, go), hands: [this.onShaft(W([0.205, 0.872, 0.195]), D([-0.44, -0.19, 0.84]), D([-0.30, -0.80, 0.35]), L, 1, [0.70, -0.65, -0.35]), right] };
    }
    if (kind === 'hoe') { // 들어 올려 앞땅을 찍고 당긴다
      const q = (t / BEATS.hoe.every) % 1, up = go * (q < 0.45 ? smoothstep(0, 0.45, q) : q < 0.60 ? 1 - ((q - 0.45) / 0.15) ** 2 : 0), pull = go * smoothstep(0.62, 0.85, q) * (1 - smoothstep(0.9, 1, q)); const low = W([-0.14, 0.965, 0.235 - 0.09 * pull]), dir = mix(D([0.17, -0.78, 0.60 - 0.12 * pull]), D([0.12, 0.42, 0.90]), up), at = mix(low, W([-0.17, 1.10, 0.240]), up); const U = norm(dir);
      return { lean: (0.42 - 0.30 * up) * lerp(0.3, 1, go), hands: [this.onShaft(mad(at, U, 0.42), U, D([-0.3, -0.7, 0.5]), L, 1, [0.80, -0.60, 0.05]), this.onShaft(at, U, D([0.3, -0.5, 0.6]), flip, -1, [0.80, -0.30, -0.60])] };
    }
    const turn = (t / (2 * BEATS.broom.every)) * TAU, a = Math.sin(turn) * go, lift = Math.max(0, Math.cos(turn)) * 0.03 * go; // 비질: 좌우로 쓴다
    const foot = W([0.16 + 0.26 * a, 0.02 + lift, 0.56]), top = W([-0.10 - 0.03 * a, 1.300, 0.215]), U = norm(sub(top, foot)); const low = mad(top, U, -0.42);
    return { lean: 0.16 * go, hands: [this.onShaft(low, U, D([-0.5, -0.45, 0.5]), L, 1, [0.80, -0.60, 0.05]), this.onShaft(top, U, D([0.45, -0.30, 0.8]), flip, -1, [0.90, -0.10, -0.40])] };
  }
}
