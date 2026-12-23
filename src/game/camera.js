// 주인공을 따라가는 카메라. 어깨 너머에서 보고, 벽과 땅에 막히면 당겨진다.
import { clamp, damp, lerp, smoothstep, wrapAngle, norm, sub, add, mul, DEG, TAU } from '../core/math.js';
import { noise2 } from '../core/random.js';

const NEAR = 1.35, FAR = 9, START = 4.5;
const WHISKERS = [[0.05, 0.97], [0.12, 0.88], [0.21, 0.66], [0.33, 0.42]].flatMap(([a, k]) => [[a, k], [-a, k]]); // 옆으로 더듬는 각과, 거기 막힌 벽을 미리 따르는 정도. 가까운 각일수록 실제로 막혔을 때와 거의 같게 당겨 두어야 모서리를 스칠 때 튀지 않는다
const LEADS = [0.04, 0.08, 0.13, 0.19, 0.26, 0.34, 0.43, 0.53, 0.66, 0.8, 0.95]; // 주인공이 갈 자리를 몇 초 앞까지 미리 더듬는지. 처마 밑이나 벽 모서리에 들어설 때 줄이 그 길이에 맞게 와 있도록 고르게 당긴다
/** 임계 감쇠로 목표를 따라가는 값 */
const follow = (s, goal, w, dt) => { const e = Math.exp(-w * dt), d = s.x - goal, k = (s.v + w * d) * dt; s.v = (s.v - w * k) * e; s.x = goal + (d + k) * e; return s.x; };

export class Camera {
  constructor(space) {
    this.space = space; this.yaw = 0; this.pitch = 0.16; this.zoom = START; this.at = [0, 1, 2].map(() => ({ x: 0, v: 0 })); this.arm = START; this.side = { x: 0.42, v: 0 }; this.eye = { x: 1.5, v: 0 }; this.mine = 0; this.time = 0; this.fovRun = 0; this.fresh = true;
    this.view = { position: [0, 2, -4], forward: [0, 0, 1], fov: 46 * DEG, near: 0.05 };
  }
  /** 다음 프레임에 바로 제자리에서 시작한다. */
  cut(yaw) { this.yaw = yaw; this.fresh = true; }

  /**
   * hero: { pos, yaw, speed, sit }, turn: 사용자가 돌린 양, zoom: 휠, auto: 스스로 걷는 정도 0..1
   * yaw는 카메라가 보는 쪽이다.
   */
  update(dt, hero, { turn, zoom, auto }) {
    this.time += dt; const used = Math.abs(turn[0]) + Math.abs(turn[1]) > 1e-5; this.mine = used ? 5 : Math.max(0, this.mine - dt); // 사용자가 돌린 시선은 한동안 그대로 둔다
    this.yaw = wrapAngle(this.yaw + turn[0]); this.pitch = clamp(this.pitch + turn[1], -0.62, 1.15); if (zoom) this.zoom = clamp(this.zoom * Math.pow(1.13, zoom), NEAR, FAR);
    const free = smoothstep(1.6, 0, this.mine), t = this.time; let dist = this.zoom, goalPitch = null;
    if (hero.speed > 0.4 || auto > 0.5) { // 걷는 쪽을 천천히 따라 돈다
      const drift = auto * (0.62 * noise2(t * 0.035, 3.7, 5) + 0.18 * noise2(t * 0.11, 9.1, 6)) * 1.5; const off = wrapAngle(hero.yaw + (hero.sit ? Math.PI * 0.82 : drift) - this.yaw); const pace = lerp(0.55, 0.42, auto) * Math.min(1, hero.speed / 1.3 + auto * 0.6);
      const w = (this.swing ??= { v: 0 }); const want = clamp(off * pace * (1 - 0.75 * smoothstep(1.9, 2.9, Math.abs(off)) * (1 - auto)), -0.9, 0.9) * free; w.v = lerp(w.v, want, damp(0.35, dt)); this.yaw = wrapAngle(this.yaw + w.v * dt); goalPitch = 0.13 + auto * 0.05 * noise2(t * 0.05, 1.3, 7);
    } else if (this.swing) this.swing.v *= 1 - damp(0.2, dt);
    if (goalPitch !== null) this.pitch = lerp(this.pitch, goalPitch, damp(2.6, dt) * free);
    dist *= 1 + auto * free * 0.22 * noise2(t * 0.04, 6.2, 8);

    const high = follow(this.eye, hero.sit ? 1.12 : lerp(1.46, 1.22, smoothstep(1.8, 5, dist)), 4, dt); const P = [hero.pos[0], hero.pos[1] + high, hero.pos[2]];
    if (this.fresh) { this.at.forEach((s, i) => { s.x = P[i]; s.v = 0; }); this.arm = dist; }
    const at = [follow(this.at[0], P[0], 20, dt), follow(this.at[1], P[1], 8, dt), follow(this.at[2], P[2], 20, dt)];
    const cp = Math.cos(this.pitch), f = [Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp], right = [-Math.cos(this.yaw), 0, Math.sin(this.yaw)];
    // 어깨 쪽으로 비켜서되, 옆이 막혀 있으면 덜 비켜선다
    const wide = follow(this.side, lerp(0.44, 0.30, smoothstep(2, 6, dist)), 3, dt); const s = this.space.reach(at, right, wide + 0.05, 0.2) - 0.05, pivot = add(at, mul(right, Math.max(0, s)));
    const room = this.space.reach(pivot, mul(f, -1), dist), low = this.space.skim(pivot, mul(f, -1), room); let ease = low; // 벽은 곧바로, 땅과 마루는 조금 떠오르며 부드럽게 당겨진다. 곧 막힐 자리는 미리 알고 천천히 다가간다
    for (const [a, k] of WHISKERS) { const y = this.yaw + a, to = [-Math.sin(y) * cp, -f[1], -Math.cos(y) * cp], r = this.space.skim(pivot, to, this.space.reach(pivot, to, dist)); ease = Math.min(ease, lerp(dist, r, k)); }
    const go = [Math.sin(hero.yaw), 0, Math.cos(hero.yaw)], ahead = hero.speed > 0.2 ? this.space.reach(pivot, go, hero.speed * LEADS.at(-1)) : 0; let pull = 0;
    for (const after of LEADS) { const step = hero.speed * after; if (step > ahead) break; pull = Math.max(pull, (this.arm - this.space.reach(add(pivot, mul(go, step)), mul(f, -1), dist)) / after); }
    const from = this.arm, target = Math.min(low, Math.max(0.42, ease)); this.arm = this.fresh ? target : target < this.arm ? lerp(this.arm, target, damp(room < this.arm ? 0.03 : low < this.arm ? 0.09 : 0.16, dt)) : lerp(this.arm, target, damp(0.30, dt)); if (!this.fresh && pull > 0) this.arm = Math.min(this.arm, Math.max(0.42, from - pull * dt)); this.arm = Math.min(this.arm, room + 0.04);
    const eye = add(pivot, mul(f, -this.arm)); eye[1] = Math.max(eye[1], this.space.heightAt(eye[0], eye[2]) + 0.24);
    const sway = 0.0016 * (1 + auto); const aim = norm(add(f, [noise2(t * 0.5, 2, 1) * sway, noise2(t * 0.6, 4, 2) * sway, noise2(t * 0.5, 7, 3) * sway])); this.fovRun = lerp(this.fovRun, smoothstep(2.4, 4.4, hero.speed), damp(0.35, dt));
    Object.assign(this.view, { position: eye, forward: aim, fov: lerp(46, 49, this.fovRun) * DEG }); this.fresh = false; this.inside = Math.hypot(eye[0] - at[0], eye[1] - at[1] - 0.1, eye[2] - at[2]) < 0.46; return this.view; // 벽에 밀려 몸에 닿으면 몸을 그리지 않는다
  }
}
