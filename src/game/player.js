// 주인공. 조작을 받으면 그대로 따르고, 조작을 놓으면 잠시 뒤 스스로 마을을 거닌다.
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math.js';
import { Random } from '../core/random.js';
import { Act, RISEN } from '../human/act.js';
import { planPath } from '../sim/paths.js';

export const WALK = 1.38, RUN = 4.3; // 걷고 뛰는 가장 빠른 속도(m/s)
const RADIUS = 0.30;
const LET_GO = 3.5; // 손을 놓고 이만큼 지나면 스스로 걷는다(초)
const CLOSE = 1.55, FAR = 1.85; // 이야기할 때 다가서는 거리와, 이보다 멀면 다가서기 시작하는 거리(m)

export class Player {
  /** guide.next([x, z]) → { path, purpose, seat, lookAt, wait } 가 갈 곳을 골라 주고, guide.release()가 맡은 의자를 돌려준다. */
  constructor({ person, motion, space, guide, sights, at, yaw }) {
    Object.assign(this, { person, motion, space, guide }); this.sights = sights.map(([x, y, z]) => [x, space.heightAt(x, z) + y, z]); this.sight = null; this.sightFor = 2; this.pos = [at[0], space.heightAt(...at), at[1]]; this.yaw = yaw; this.speed = 0; this.spin = 0; this.idle = LET_GO; this.auto = true; this.goal = null; this.seat = null; this.lookAt = null; this.stuck = 0; this.vel = [0, 0]; this.rng = new Random(17); this.act = new Act({ seed: 17 }); this.partner = null; this.closing = 0; this.voice = 0; this.carry = null; this.reach = null; // partner()는 마주 이야기하는 사람의 머리 자리, voice는 말하는 정도, carry는 손에 든 것
    motion.place(this.pos, yaw, space.heightAt);
  }
  /** 같은 몸에 다른 장비를 입은 사람으로 바꾼다. 하던 동작은 그대로 이어진다. */
  wear(person) { person.position = this.person.position; this.person = this.motion.person = person; }
  /** 지금 바로 맡긴다. */
  letGo() { this.idle = LET_GO; this.auto = true; this.drop(); }
  /** 손에 보이는 짐. 앉으면 내려놓고, 다 일어서서 팔이 제자리에 오면 든다. 일어서는 도중에 들면 무릎을 떠나는 손이 짐으로 옷자락을 지난다. */
  get held() { return this.seat || this.low ? null : this.carry; }
  /** 앉았거나 아직 다 일어서지 않았나 */
  get low() { return this.motion.s.sit.x > RISEN; }
  /** 가던 곳을 그만둔다. 맡아 둔 의자도 돌려준다. */
  drop() { this.goal = this.seat = this.lookAt = null; this.guide.release(); }

  /** 그 사람과 마주 선다. head()는 그 사람의 머리 자리다. 이야기하는 동안에는 조작을 받지 않고 스스로 걷지도 않는다. */
  face(head) { this.auto = false; if (!this.seat) this.drop(); this.partner = head; this.closing = 2.5; }
  /** 이야기를 마친다. 곧바로 혼자 걸어가 버리지 않게 조금 더 기다린다. */
  part() { this.partner = null; this.voice = 0; this.idle = -8; }
  /** 사용자가 고른 자리로 간다. 닿아서 lookAt을 보고 서면 done을 부른다. seat가 있으면 사용자가 움직일 때까지 앉아 있는다. */
  goTo(to, goal) { this.auto = false; this.drop(); this.idle = 0; this.goal = { path: planPath([this.pos[0], this.pos[2]], to), i: 0, pace: WALK * 0.95, wait: Infinity, own: true, ...goal }; this.stuck = 0; }
  sit(place) { this.goTo(place.way[0], { seat: place.seat }); this.guide.take(place); }

  /** 이야기 상대를 보고 선다. [볼 쪽, 빠르기] */
  meet(dt) {
    const [x, , z] = this.partner(), dx = x - this.pos[0], dz = z - this.pos[2], far = Math.hypot(dx, dz), way = Math.atan2(dx, dz), off = Math.abs(wrapAngle(way - this.yaw)); if (this.seat) return [null, 0]; this.closing = far > (this.speed > 0 ? CLOSE : FAR) ? this.closing - dt : Math.min(this.closing, 0);
    return [off > (this.speed > 0 || this.facing ? 0.06 : 0.25) ? ((this.facing = true), way) : ((this.facing = false), null), this.closing > 0 ? 0.9 : 0];
  }

  update(dt, input, camYaw, others) {
    const [mx, my] = this.partner ? [0, 0] : input.move, push = Math.hypot(mx, my); if (input.pressed.has('KeyF') && !this.partner) { if (this.auto) { this.auto = false; this.idle = -8; this.drop(); } else this.letGo(); }
    if (push > 0.05) { this.idle = 0; this.auto = false; this.drop(); } else if (!this.auto && !this.partner && !this.goal?.own && (this.idle += dt) > LET_GO) this.letGo();
    let want = null, pace = 0;
    if (push > 0.05) { want = camYaw + Math.atan2(-mx, my); pace = input.run ? RUN * Math.max(0.6, push) : WALK * Math.max(0.55, push); }
    else if (this.partner) [want, pace] = this.meet(dt); else if (this.auto || this.goal) [want, pace] = this.stroll(dt);
    if (this.low) pace = 0; // 다 일어선 뒤에 걷는다
    this.move(dt, want, pace, others);
    const sit = this.seat ? { pos: this.seat.pos } : undefined; this.act.set({ sit: !!sit, carry: this.reach?.item ?? (sit ? null : this.carry), reach: this.reach?.left, speak: this.voice, listen: !!this.partner && this.voice < 0.1 }); this.motion.update(dt, { pos: [...this.pos], vel: this.vel, yaw: this.yaw, ground: this.space.heightAt, lookAt: this.partner?.() ?? this.lookAt ?? this.watch(dt, others) ?? undefined, sit, act: (...a) => this.act.apply(...a) });
  }

  /** 가는 길에 눈길을 주는 곳. 지나가는 사람이 먼저고, 없으면 집이나 나무나 물을 이따금 본다. 뛸 때는 앞을 본다. */
  watch(dt, others) {
    this.sightFor -= dt; const [x, , z] = this.pos; const seen = (p, wide, far) => { const d = Math.hypot(p[0] - x, p[2] - z); return d > 1.2 && d < far && Math.abs(wrapAngle(Math.atan2(p[0] - x, p[2] - z) - this.yaw)) < wide ? d : 0; };
    if (this.speed > 2.4) { this.sight = null; return null; }
    if (this.sight && (this.sightFor < 0 || !seen(this.sight(), 1.25, 60))) { this.sight = null; this.sightFor = this.rng.range(1.2, 3.6); }
    if (!this.sight && this.sightFor < 0) {
      const near = others.filter((o) => seen(o.head, 1.0, 9)).sort((a, b) => seen(a.head, 1.0, 9) - seen(b.head, 1.0, 9))[0]; const spots = this.sights.filter((p) => seen(p, 1.0, 45) > 3);
      if (near && this.rng.next() < 0.7) { this.sight = () => near.head; this.sightFor = this.rng.range(1.2, 2.6); } else if (spots.length) { const p = this.rng.pick(spots); this.sight = () => p; this.sightFor = this.rng.range(1.6, 3.4); } else this.sightFor = 1.5;
    }
    return this.sight?.() ?? null;
  }

  move(dt, want, pace, others) {
    const { space } = this; let slow = 1;
    if (want !== null) { // 몸을 돌리는 만큼 걸음을 늦춘다. 뒤로 돌 때는 거의 제자리에서 돈다
      const off = wrapAngle(want - this.yaw); const limit = lerp(this.speed < 0.3 ? 5.2 : 3.8, 3.4, smoothstep(1.5, 4, this.speed)); const goal = clamp(off * 6.5, -limit, limit); this.spin = lerp(this.spin, goal, damp(0.055, dt)); slow = lerp(1, 0.12, smoothstep(0.7, 2.3, Math.abs(off)));
    } else this.spin = lerp(this.spin, 0, damp(0.05, dt));
    this.yaw = wrapAngle(this.yaw + this.spin * dt); const goal = pace * slow, up = lerp(3.0, 3.4, smoothstep(1.4, 3, goal)), down = lerp(3.6, 7.0, smoothstep(1.5, 3.5, this.speed)); this.speed += clamp(goal - this.speed, -down * dt, up * dt); if (this.speed < 0.02 && goal === 0) this.speed = 0;
    const x = this.pos[0] + Math.sin(this.yaw) * this.speed * dt, z = this.pos[2] + Math.cos(this.yaw) * this.speed * dt; const [px, pz] = this.speed > 0 || others.length ? space.push(x, z, RADIUS, others) : [x, z]; const vx = (px - this.pos[0]) / dt, vz = (pz - this.pos[2]) / dt, real = Math.hypot(vx, vz);
    // 벽에 막히면 실제로 나아간 만큼만 발을 옮긴다
    if (real < this.speed) this.speed = lerp(this.speed, Math.max(real, 0), damp(0.06, dt)); const k = damp(0.03, dt); const cap = Math.max(this.speed, 0.6) / Math.max(real, 1e-6); const q = Math.min(1, cap); this.vel = [lerp(this.vel[0], vx * q, k), lerp(this.vel[1], vz * q, k)]; if (this.speed === 0 && real < 0.02) this.vel = [0, 0];
    this.pos = [px, lerp(this.pos[1], space.heightAt(px, pz), this.speed > 0 ? damp(0.035, dt) : damp(0.08, dt)), pz];
  }

  /** 스스로 걷기. [가고 싶은 쪽, 빠르기] */
  stroll(dt) {
    const here = [this.pos[0], this.pos[2]]; if (!this.goal) { const g = this.guide.next(here); this.goal = { ...g, i: 0, wait: g.wait ?? 0, pace: WALK * this.rng.range(0.86, 1.02) }; this.lookAt = null; this.stuck = 0; }
    const g = this.goal; const p = g.path; while (g.i < p.length - 1 && Math.hypot(p[g.i][0] - here[0], p[g.i][1] - here[1]) < 0.9) g.i++;
    const end = p.at(-1), left = Math.hypot(end[0] - here[0], end[1] - here[1]);
    if (g.i >= p.length - 1 && left < (g.seat ? 0.28 : 0.45) || g.arrived) {
      g.arrived = true; this.lookAt = g.lookAt ?? null; if (g.done) { const w = Math.atan2(g.lookAt[0] - here[0], g.lookAt[2] - here[1]); if (Math.abs(wrapAngle(w - this.yaw)) > 0.12) return [w, 0]; this.drop(); g.done(); return [null, 0]; } g.wait -= dt; if (g.wait <= 0) { this.seat = null; this.goal = null; return [null, 0]; }
      if (g.seat) { const off = Math.abs(wrapAngle(g.seat.yaw - this.yaw)); if (off < 0.12 && this.speed < 0.05) this.seat = g.seat; return [this.seat ? null : g.seat.yaw, 0]; }
      if (g.lookAt) { const w = Math.atan2(g.lookAt[0] - here[0], g.lookAt[2] - here[1]); return [Math.abs(wrapAngle(w - this.yaw)) > 0.5 || this.facing ? ((this.facing = Math.abs(wrapAngle(w - this.yaw)) > 0.12), w) : null, 0]; }
      return [null, 0];
    }
    const q = p[g.i], way = Math.atan2(q[0] - here[0], q[1] - here[1]); this.stuck = this.speed < 0.25 && Math.abs(wrapAngle(way - this.yaw)) < 0.6 ? this.stuck + dt : 0; if (this.stuck > 1.6) { if (g.own) this.drop(); else this.goal = null; return [null, 0]; } // 막히면 다른 곳으로 간다
    return [way, g.pace * lerp(0.45, 1, smoothstep(0.2, 1.4, left))];
  }
}
