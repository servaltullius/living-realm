// 허리띠에 매단 칼집과 주머니. 치마를 누르지 않고 그 위에 얹혀, 들린 허벅지가 치마를 밀면 함께 밀려난다.
// 치마를 막는 몸으로 넣으면 허벅지와 칼집 사이에 천이 끼어, 멈춘 뒤에도 치맛자락이 허리띠 위에 걸려 있다.
// 모양과 자리는 human_body.wgsl의 gearSDF가 그린 것을 옮긴 것이니, 그쪽을 고치면 여기도 고친다. 길이는 cm다.
import { clamp } from '../core/math.js';

const rotX = ([x, y, z], a) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z], rotY = ([x, y, z], a) => [Math.cos(a) * x + Math.sin(a) * z, y, Math.cos(a) * z - Math.sin(a) * x], rotZ = ([x, y, z], a) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z];
const box = (q, h) => { const e = q.map((v, i) => Math.abs(v) - h[i]); return Math.hypot(...e.map((v) => Math.max(v, 0))) + Math.min(Math.max(...e), 0); };

/**
 * at: 가운데, turn: 물건의 좌표로 돌리는 회전, out: 그 좌표에서 몸 바깥쪽인 축, wide: 앞뒤 너비인 축과 그 반,
 * hinge: 매달린 높이, low: 아래 끝, inner: 몸 쪽 면, most: 가장 크게 기우는 각(라디안), slack: 기울고도 모자라면 통째로 물러나는 길이
 */
const HUNG = {
  sheath: { at: [22.5, 88, 1], turn: (p) => rotX(rotZ(p, -0.10), -0.26), out: 0, wide: [2, 2.6], hinge: 19, low: -12, inner: -1.0, most: 0.5, slack: 2.5, shape: (q) => Math.min(box([q[0], q[1] + 2, q[2]], [0.95, 9.5, 1.9 - 0.06 * (4 - q[1])]), Math.hypot(q[0], q[1] - clamp(q[1], 8.6, 18.8), q[2]) - 1.4) },
  pouch: { at: [-19.5, 99.5, -8.4], turn: (p) => rotX(rotY(p, 2.1), 0.30), out: 2, wide: [0, 3.9], hinge: 4.7, low: -4.4, inner: -1.65, most: 0.7, slack: 2.5, shape: (q) => box([q[0], q[1] - 0.15, q[2] - 0.25], [3.7, 4.4, 1.9]) },
};
const GAP = 0.3, AWAY = 14; // 천과 물건 사이의 틈, 이보다 멀리 나간 천은 따지지 않는다
const RISE = 0.018, FALL = 0.14; // 밀려날 때는 바로, 돌아올 때는 천천히 따라가는 시간(초)

/** 쉬는 자세의 점 p(cm)에서 그 물건까지의 거리. 안이면 음수다. */
export const toHung = (name, p) => { const g = HUNG[name]; return g.shape(g.turn(p.map((v, i) => v - g.at[i]))); };

/** 치마 위에 얹힌 물건 하나. 기운 각 tilt와 물러난 길이 back으로 뼈 bone의 자리를 정한다. */
class Rider {
  constructor(name, bone, hips) {
    Object.assign(this, HUNG[name], { bone, hips, tilt: 0, back: 0 }); const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => this.turn(v)); this.R = [0, 1, 2].map((r) => e.map((c) => c[r])); // 줄마다 물건 좌표의 한 축
  }
  /** 치마의 알갱이가 물건의 안쪽 면을 넘지 않도록 기울 각과 물러날 길이를 구한다. */
  fit(dt, { x, cols, rows }, m) {
    const k2 = m[0] ** 2 + m[4] ** 2 + m[8] ** 2, { R, at, out, wide, hinge, low, inner } = this, side = Math.sign(at[0]), pts = [];
    const local = (o) => { const a = x[o] - m[3], b = x[o + 1] - m[7], c = x[o + 2] - m[11], p = [0, 1, 2].map((i) => (100 * (m[i] * a + m[4 + i] * b + m[8 + i] * c)) / k2 - at[i]); return (p[0] + at[0]) * side < 6 ? null : R.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]); };
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols; i++) { // 알갱이 사이의 면까지 본다
      const a = local((i + j * cols) * 3); if (!a || Math.abs(a[wide[0]]) > wide[1] + 5) continue; const b = local((((i + 1) % cols) + j * cols) * 3), c = local((i + (j + 1) * cols) * 3), d = local((((i + 1) % cols) + (j + 1) * cols) * 3);
      if (b && c && d) for (let s = 0; s < 1; s += 0.34) for (let t = 0; t < 1; t += 0.34) pts.push(a.map((v, n) => (v * (1 - s) + b[n] * s) * (1 - t) + (c[n] * (1 - s) + d[n] * s) * t));
    }
    let tilt = 0, back = 0; const push = []; for (const q of pts) { const need = q[out] - inner + GAP; if (need > 0 && need < AWAY && q[1] > low && q[1] < hinge && Math.abs(q[wide[0]]) < wide[1]) push.push([need, hinge - q[1]]); }
    for (const [need, arm] of push) tilt = Math.max(tilt, Math.atan2(need, Math.max(arm, 4))); tilt = Math.min(tilt, this.most); for (const [need, arm] of push) back = Math.max(back, need - Math.tan(tilt) * arm); back = Math.min(back, this.slack);
    const ease = (now, goal) => now + (goal - now) * (1 - Math.exp(-dt / (goal > now ? RISE : FALL))); this.tilt = ease(this.tilt, tilt); this.back = ease(this.back, back);
  }
  /** 골반의 행렬에 기운 만큼을 더해 물건의 뼈에 적는다. */
  place(matrices) {
    const { R, at, out, hinge } = this, c = Math.cos(this.tilt), s = Math.sin(this.tilt), h = this.hips * 12, o = this.bone * 12, M = matrices;
    const move = (p) => { const d = p.map((v, i) => v * 100 - at[i]), q = R.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]), n = q[out], y = hinge - q[1]; q[out] = n * c + y * s + this.back; q[1] = hinge - y * c + n * s; return [0, 1, 2].map((i) => (R[0][i] * q[0] + R[1][i] * q[1] + R[2][i] * q[2] + at[i]) / 100); };
    const zero = move([0, 0, 0]), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => move(v).map((x, i) => x - zero[i])); for (let r = 0; r < 12; r += 4) { for (let k = 0; k < 3; k++) M[o + r + k] = M[h + r] * axes[k][0] + M[h + r + 1] * axes[k][1] + M[h + r + 2] * axes[k][2]; M[o + r + 3] = M[h + r] * zero[0] + M[h + r + 1] * zero[1] + M[h + r + 2] * zero[2] + M[h + r + 3]; }
  }
}

/** 치마를 입은 사람이 허리에 찬 칼집과 주머니. 치마가 없으면 골반에 붙어 있으면 된다. */
export const riders = (shape, bones) => ((shape.knife ?? 1) ? [new Rider('sheath', bones.sheath, bones.hips), new Rider('pouch', bones.pouch, bones.hips)] : []);
