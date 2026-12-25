// 얼굴의 표정. 눈길과 숨과 기분을 받아 표정마다의 값(0..1)을 낸다. 그 값으로 살을 옮기는 일은 likeness.js가 한다.
//
// 살아 있는 얼굴은 부위가 한꺼번에 움직이지 않는다. 눈동자가 먼저 튀고, 눈꺼풀이 따라오고, 눈썹과 입꼬리는 더 늦게 천천히 움직인다.
// 되풀이되는 파형은 기계처럼 보이므로 쓰지 않는다.
import { clamp, lerp, saturate, smoothstep } from '../core/math.js';

const ease = (t) => t * t * (3 - 2 * t);
/** 깜빡임의 길(초). 빨리 감고 잠깐 머물다가 천천히 뜬다. */
export const SHUT = 0.085, STAY = 0.030, OPEN = 0.230, BLINK = SHUT + STAY + OPEN;
/** 감긴 정도. t는 감기 시작한 뒤의 시간이다. */
export function lidAt(t) { return t <= 0 || t >= BLINK ? 0 : t < SHUT ? ease(t / SHUT) : t < SHUT + STAY ? 1 : 1 - ease(((t - SHUT - STAY) / OPEN) ** 0.7); }

/** 목표를 저마다의 빠르기(초)로 쫓는 값. 한꺼번에 출발하지 않게 부위마다 다르게 준다. */
class Follow {
  constructor(lag) { this.lag = lag; this.x = 0; this.v = 0; }
  step(goal, dt) { const w = 2 / this.lag, d = this.x - goal, e = Math.exp(-w * dt), k = (this.v + w * d) * dt; this.v = (this.v - w * k) * e; this.x = goal + (d + k) * e; return this.x; }
}

/** 눈알이 머리에 견줘 down(라디안, +아래)만큼 돌았을 때의 눈꺼풀. 구운 얼굴의 눈꺼풀은 눈길이 머리보다 gaze.level만큼 위를 볼 때의 모양이다. */
export const lidsFor = (gaze, down) => { const d = down + (gaze.level ?? 0); return { lookDown: saturate(d / gaze.lookDown), lookUp: saturate(-d / gaze.lookUp) }; };

export class Mood {
  /** gaze: 눈길 표정이 1일 때 눈알이 도는 각(라디안). warm: 웃음기 */
  constructor(rng, gaze, { warm = 0 } = {}) {
    this.rng = rng; this.gaze = gaze; this.warm = warm; this.out = {}; this.blinkAt = -1; this.blinkIn = rng.range(1, 4); this.depth = 1; this.lag = 0; this.dart = [0, 0]; this.dartIn = 0; this.was = [0, 0];
    this.smile = { goal: 0.5, wait: 0, lean: rng.range(-0.12, 0.12) }; this.brow = { goal: 0, side: 0, wait: rng.range(2, 5), hold: 0 }; this.lips = { goal: 0, wait: rng.range(6, 14), hold: 0 };
    this.f = Object.fromEntries(Object.entries({ eyeX: 0.030, eyeY: 0.030, lid: 0.055, smileL: 0.55, smileR: 0.62, cheek: 0.72, squint: 0.42, browIn: 0.22, browOutL: 0.26, browOutR: 0.29, browDown: 0.35, press: 0.16, jaw: 0.12, nostril: 0.20 }).map(([k, lag]) => [k, new Follow(lag)]));
  }

  /** 눈이 한 점을 보는 동안에도 조금씩 튀는 만큼(라디안). near: 사람을 마주 보는가. 그때는 상대의 두 눈과 입 사이를 오간다. */
  saccade(dt, near) {
    if ((this.dartIn -= dt) < 0) { const { rng } = this, wide = near ? 0.030 : 0.018; this.dartIn = 0.18 + 0.9 * rng.next() ** 2; this.dart = [rng.bell() * wide, rng.bell() * wide * 0.7]; }
    return [this.f.eyeX.step(this.dart[0], dt), this.f.eyeY.step(this.dart[1], dt)];
  }

  /**
   * 한 장. c: { yaw, pitch: 눈알이 머리에 견줘 돈 각(+왼쪽, +아래), effort 0..1: 숨찬 정도, breath: 숨의 자리(라디안), talk: 턱이 벌어진 각, near: 사람을 마주 보는가 }
   * 표정 이름마다의 값을 돌려준다.
   */
  step(dt, { yaw = 0, pitch = 0, effort = 0, breath = 0, talk = 0, near = false }) {
    const { rng, f, out, gaze } = this, puff = effort ** 1.5;
    // 깜빡임. 눈길을 크게 옮길 때 자주 함께 깜빡이고, 가끔 덜 감거나 두 번 잇는다
    const leap = Math.hypot(yaw - this.was[0], pitch - this.was[1]) / Math.max(dt, 1e-3); this.was = [yaw, pitch]; if (this.blinkAt < 0 && leap > 3.2 && this.blinkIn > 0.4 && rng.next() < 1 - Math.exp(-dt * 9)) this.blinkIn = 0;
    if (this.blinkAt < 0 && (this.blinkIn -= dt) <= 0) { this.blinkAt = 0; this.depth = rng.next() < 0.14 ? rng.range(0.55, 0.8) : 1; this.lag = rng.range(-0.008, 0.008); }
    if (this.blinkAt >= 0 && (this.blinkAt += dt) > BLINK + 0.01) { this.blinkAt = -1; this.blinkIn = rng.next() < 0.10 ? rng.range(0.08, 0.2) : 1.4 + 3.4 * -Math.log(1 - 0.93 * rng.next()) * lerp(1, 0.75, puff); }
    out.blinkL = this.depth * lidAt(this.blinkAt); out.blinkR = this.depth * lidAt(this.blinkAt < 0 ? -1 : this.blinkAt - this.lag);
    // 눈꺼풀은 눈동자를 따라간다. 감는 동안에는 그 몫을 거둔다. 그대로 더하면 위를 볼 때는 덜 감기고 아래를 볼 때는 아랫눈꺼풀을 지나친다
    const free = 1 - Math.min(out.blinkL, out.blinkR), down = f.lid.step(pitch, dt); const lids = lidsFor(gaze, down); out.lookDown = lids.lookDown * free; out.lookUp = lids.lookUp * free; out.lookLeft = saturate(yaw / gaze.lookLeft); out.lookRight = saturate(-yaw / gaze.lookRight);
    // 웃음기는 몇 초마다 짙어졌다 옅어진다. 볼과 눈가는 입꼬리보다 늦게 따라온다
    const s = this.smile; if ((s.wait -= dt) < 0) { s.wait = rng.range(2.5, 7); s.goal = near ? rng.range(0.65, 1) : rng.range(0.2, 0.7); } const smile = this.warm * s.goal * 0.42 * (1 - 0.6 * puff);
    out.smileL = saturate(f.smileL.step(smile * (1 + s.lean), dt)); out.smileR = saturate(f.smileR.step(smile * (1 - s.lean), dt)); out.cheek = saturate(f.cheek.step(smile * 1.25, dt)); out.squint = saturate(f.squint.step(0.05 + smile * 0.62 + puff * 0.16, dt)) * free;
    // 눈썹. 이따금 한쪽이나 양쪽이 슬쩍 올라갔다 내려온다
    const b = this.brow; if (b.hold > 0) { if ((b.hold -= dt) <= 0) b.goal = 0; } else if ((b.wait -= dt) < 0) { b.wait = rng.range(3.5, 10); b.hold = rng.range(0.25, 1.1); b.goal = rng.range(0.12, 0.34); b.side = rng.next() < 0.35 ? rng.bell() : 0; }
    const up = b.goal + saturate(-down / 0.35) * 0.35; out.browIn = saturate(f.browIn.step(up * 0.8 + puff * 0.14, dt)); out.browOutL = saturate(f.browOutL.step(up * (1 + b.side), dt)); out.browOutR = saturate(f.browOutR.step(up * (1 - b.side), dt)); out.browDown = saturate(f.browDown.step(puff * 0.20 + (this.warm ? 0 : 0.05), dt)); out.wide = clamp(b.goal * 0.35, 0, 0.12) * free;
    // 입. 이따금 입술을 살짝 다물고, 숨이 차면 입으로 숨을 쉰다. 들이쉴 때 콧구멍이 벌어진다
    const l = this.lips; if (l.hold > 0) { if ((l.hold -= dt) <= 0) l.goal = 0; } else if ((l.wait -= dt) < 0) { l.wait = rng.range(8, 20); l.hold = rng.range(0.3, 0.8); l.goal = rng.range(0.15, 0.4); }
    const inhale = smoothstep(-0.3, 0.9, Math.cos(breath)); out.jaw = saturate(f.jaw.step(puff * lerp(0.10, 0.17, inhale) + talk * 1.6, dt)); out.press = saturate(f.press.step(talk > 0.01 || puff > 0.15 ? 0 : l.goal, dt)); out.nostril = saturate(f.nostril.step(inhale * lerp(0.10, 0.55, puff), dt));
    return out;
  }
}
