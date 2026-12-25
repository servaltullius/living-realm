// 허리띠에 매단 칼집과 주머니. 치마를 누르지 않고 그 위에 얹혀, 들린 허벅지가 치마를 밀면 함께 밀려난다.
// 치마를 막는 몸으로 넣으면 허벅지와 칼집 사이에 천이 끼어, 멈춘 뒤에도 치맛자락이 허리띠 위에 걸려 있다.
// 모양과 자리는 human_body.wgsl의 gearSDF가 그린 것을 옮긴 것이니, 그쪽을 고치면 여기도 고친다. 길이는 cm다.
import { clamp, cross, dot, mad, mul, norm } from '../core/math.js';

const rotX = ([x, y, z], a) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z], rotY = ([x, y, z], a) => [Math.cos(a) * x + Math.sin(a) * z, y, Math.cos(a) * z - Math.sin(a) * x], rotZ = ([x, y, z], a) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z];
const box = (q, h) => { const e = q.map((v, i) => Math.abs(v) - h[i]); return Math.hypot(...e.map((v) => Math.max(v, 0))) + Math.min(Math.max(...e), 0); };

/**
 * at: 가운데, turn: 물건의 좌표로 돌리는 회전, out: 그 좌표에서 몸 바깥쪽인 축, wide: 앞뒤 너비인 축과 그 반,
 * hinge: 매달린 높이, low: 아래 끝, inner(높이, 앞뒤 자리): 거기서 몸 쪽 면이 있는 곳. 물건이 없는 자리면 Infinity, most: 가장 크게 기우는 각(라디안), slack: 기울고도 모자라면 통째로 물러나는 길이,
 * swing: 몸이 흔들릴 때 매달린 곳을 축으로 앞뒤로 흔들리는 진자의 [빠르기(라디안/초), 매달린 곳에서 무게가 실린 곳까지(m), 가장 크게 흔들리는 각(라디안)]. 그 각에 다가갈수록 뻣뻣해진다. 없으면 흔들리지 않는다
 */
const HUNG = {
  sheath: { at: [22.5, 88, 1], turn: (p) => rotX(rotZ(p, -0.10), -0.26), out: 0, wide: [2, 2.6], hinge: 19, low: -12, inner: () => -1.0, most: 0.5, slack: 2.5, shape: (q) => Math.min(box([q[0], q[1] + 2, q[2]], [0.95, 9.5, 1.9 - 0.06 * (4 - q[1])]), Math.hypot(q[0], q[1] - clamp(q[1], 8.6, 18.8), q[2]) - 1.4) },
  pouch: { at: [-19.5, 99.5, -8.4], turn: (p) => rotX(rotY(p, 2.1), 0.30), out: 2, wide: [0, 3.9], hinge: 4.7, low: -4.4, inner: () => -1.65, most: 0.7, slack: 2.5, shape: (q) => box([q[0], q[1] - 0.15, q[2] - 0.25], [3.7, 4.4, 1.9]) },
};
const across = (q, [x, y, z]) => q[0] * x + q[1] * y + q[2] * z;
/** 기사의 긴 칼. hilt는 자루 끝, way는 칼끝 쪽, edge는 날 쪽, flat은 몸 바깥쪽이다. */
export const SWORD = (() => { const hilt = [13.1, 109.0, 18.8], way = norm([0.380, -0.735, -0.550]), flat = norm(mad([1, 0, 0], way, -way[0])), edge = cross(flat, way); return { hilt, way, flat, edge, axes: [edge, mul(way, -1), flat], length: 99 }; })();
/** 기사가 매단 주머니와 물병의 가운데 자리와, 앞에서 왼쪽으로 돌아간 각. */
export const BAG = { pouch: { at: [-15.7, 98.4, -15.5], angle: -2.30 }, flask: { at: [-13.3, 92.2, 12.2], angle: -0.78 } };
/** 기사가 찬 것들이 치마에 얹히는 모양. 그물은 armor/knight.js가 SWORD와 BAG의 자리에 빚는다. */
const KNIGHT = {
  sheath: { at: mad(SWORD.hilt, SWORD.way, 50), turn: (p) => SWORD.axes.map((a) => across(p, a)), out: 2, wide: [0, 3.2], hinge: 37, low: -50, inner: () => -1.4, most: 0.16, slack: 3, swing: [9, 0.6, 0.12], shape: ([x, y, z]) => (y > 29 ? Math.hypot(x, y - clamp(y, 32, 48), z) - 1.4 : box([x, y + 10, z], [2.6 - 0.45 * clamp((-10 - y) / 39, -1, 1), 39, 1.1])) },
  pouch: { at: BAG.pouch.at, turn: (p) => rotY(p, -BAG.pouch.angle), out: 2, wide: [0, 5.0], hinge: 9, low: -5.6, inner: () => -2.3, most: 0.35, slack: 3, swing: [15, 0.2, 0.10], shape: (q) => box(q, [4.7, 5.3, 2.1]) },
  flask: { at: BAG.flask.at, turn: (p) => rotY(p, -BAG.flask.angle), out: 2, wide: [0, 3.6], hinge: 11, low: -3.6, inner: (y, w) => (y * y + w * w < 3.6 ** 2 ? -Math.sqrt(3.6 ** 2 - y * y - w * w) : y > 0 && Math.abs(w) < 1.4 ? -1.3 : Infinity), most: 1.0, slack: 3.5, swing: [12, 0.12, 0.35], shape: (q) => Math.hypot(...q) - 3.6 },
};
const GAP = 0.3, AWAY = 14; // 천과 물건 사이의 틈, 이보다 멀리 나간 천은 따지지 않는다
const DAMP = 0.3, STEADY = 0.04; // 흔들림이 잦아드는 비, 골반의 빠르기를 고르는 시간(초). 걸음의 잔떨림까지 따르면 덜덜 떤다
const RISE = 0.018, FALL = 0.14; // 밀려날 때는 바로, 돌아올 때는 천천히 따라가는 시간(초)

/** 그 사람이 허리에 찬 것들. */
export const carried = (look) => (look.armor ? KNIGHT : (look.shape.knife ?? 1) ? HUNG : {});
/** 쉬는 자세의 점 p(cm)에서 그 물건까지의 거리. 안이면 음수다. */
export const toHung = (name, p, set = HUNG) => { const g = set[name]; return g.shape(g.turn(p.map((v, i) => v - g.at[i]))); };

/** 치마 위에 얹힌 물건 하나. 기운 각 tilt와 물러난 길이 back으로 뼈 bone의 자리를 정한다. 골반의 굵기가 달라도 제 모양은 지키고, 매달린 곳이 옮겨간 만큼만 함께 옮겨간다. 그래서 물건을 빚은 자리(made)와 매달린 자리(at)가 다르다. */
class Rider {
  constructor(spec, bone, hips, pose) {
    Object.assign(this, spec, { bone, hips, pose, made: spec.at, tilt: 0, back: 0, lean: 0, rush: 0, last: null, speed: null }); const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => this.turn(v)); this.R = [0, 1, 2].map((r) => e.map((c) => c[r])); // 줄마다 물건 좌표의 한 축
    const by = pose.shifted(hips, spec.at.map((v, i) => (v + this.R[1][i] * spec.hinge) / 100)); this.at = spec.at.map((v, i) => v + by[i] * 100);
  }
  /** 매달린 곳이 움직인 빠르기의 변화로 앞뒤로 흔들리는 각 lean을 구한다. m은 골반의 행렬이다. */
  sway(dt, m) {
    if (!this.swing) return; const { R, at, hinge, wide, swing: [fast, long, most] } = this, turn = (v) => [0, 1, 2].map((r) => m[r * 4] * v[0] + m[r * 4 + 1] * v[1] + m[r * 4 + 2] * v[2]);
    const here = turn(at.map((v, i) => (v + R[1][i] * hinge) / 100)).map((v, r) => v + m[r * 4 + 3]), { last, speed } = this; this.last = here; const v = last && here.map((x, i) => (x - last[i]) / dt);
    if (!v || Math.hypot(...v) > 9) { this.speed = null; this.lean = this.rush = 0; return; } // 달려서는 갈 수 없는 거리를 한 번에 옮겼다
    if (!speed) { this.speed = v; return; } const ease = 1 - Math.exp(-dt / STEADY), pull = v.map((x, i) => ((x - speed[i]) * ease) / dt); this.speed = speed.map((x, i) => x + pull[i] * dt);
    const push = dot(pull, norm(turn(R[wide[0]]))) / long; this.rush += (-push - fast * fast * (1 + 3 * (this.lean / most) ** 2) * this.lean - 2 * DAMP * fast * this.rush) * dt; this.lean += this.rush * dt; if (Math.abs(this.lean) > most) { this.lean = Math.sign(this.lean) * most; this.rush = 0; }
  }
  /** 치마의 알갱이가 물건의 안쪽 면을 넘지 않도록 기울 각과 물러날 길이를 구한다. */
  fit(dt, { x, cols, rows }, m) {
    const k2 = m[0] ** 2 + m[4] ** 2 + m[8] ** 2, { R, at, out, wide, hinge, low, inner } = this, side = Math.sign(at[0]), pts = [], cl = Math.cos(this.lean), sl = Math.sin(this.lean);
    const local = (o) => { const a = x[o] - m[3], b = x[o + 1] - m[7], c = x[o + 2] - m[11], p = [0, 1, 2].map((i) => (100 * (m[i] * a + m[4 + i] * b + m[8 + i] * c)) / k2 - at[i]); if ((p[0] + at[0]) * side < 6) return null; const q = R.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), w = q[wide[0]], y = hinge - q[1]; q[wide[0]] = w * cl - y * sl; q[1] = hinge - y * cl - w * sl; return q; };
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols; i++) { // 알갱이 사이의 면까지 본다
      const a = local((i + j * cols) * 3); if (!a || Math.abs(a[wide[0]]) > wide[1] + 5) continue; const b = local((((i + 1) % cols) + j * cols) * 3), c = local((i + (j + 1) * cols) * 3), d = local((((i + 1) % cols) + (j + 1) * cols) * 3);
      if (b && c && d) for (let s = 0; s < 1; s += 0.34) for (let t = 0; t < 1; t += 0.34) pts.push(a.map((v, n) => (v * (1 - s) + b[n] * s) * (1 - t) + (c[n] * (1 - s) + d[n] * s) * t));
    }
    // 기울면 닿는 자리도 바뀌므로, 기울인 물건에서 다시 재어 가며 맞춘다. 끝까지 기울고도 남은 만큼은 물러난다.
    const press = (tilt, f) => { const c = Math.cos(tilt), s = Math.sin(tilt); for (const q of pts) { const w = q[wide[0]], h = hinge - q[1], arm = h * c + q[out] * s, need = q[out] * c - h * s - inner(hinge - arm, w) + GAP; if (need > 0 && need < AWAY && arm > 0 && arm < hinge - low && Math.abs(w) < wide[1]) f(need, arm); } };
    let tilt = 0, back = 0; for (let n = 0, more = 1; n < 4 && more > 0.01 && tilt < this.most; n++) { more = 0; press(tilt, (need, arm) => { more = Math.max(more, Math.atan2(need, Math.max(arm, 4))); }); tilt = Math.min(tilt + more, this.most); }
    press(tilt, (need) => { back = Math.max(back, need / Math.cos(tilt)); }); back = Math.min(back, this.slack);
    const ease = (now, goal) => now + (goal - now) * (1 - Math.exp(-dt / (goal > now ? RISE : FALL))); this.tilt = ease(this.tilt, tilt); this.back = ease(this.back, back);
  }
  /** 골반과 함께 움직이는 쉬는 자세의 점 p(cm)에서 지금 기울고 물러난 물건까지의 거리. 안이면 음수다. */
  gap(p) {
    const { R, at, out, wide, hinge, back } = this, c = Math.cos(this.tilt), s = Math.sin(this.tilt), cl = Math.cos(this.lean), sl = Math.sin(this.lean), d = p.map((v, i) => v - at[i]), q = R.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]);
    const w = q[wide[0]], k = hinge - q[1], y = k * cl + w * sl, n = q[out] - back; q[wide[0]] = w * cl - k * sl; q[out] = n * c - y * s; q[1] = hinge - y * c - n * s; return this.shape(q);
  }
  /** 골반의 행렬 m에 기운 만큼을 더해 물건의 뼈에 적는다. */
  place(M, m) {
    const { R, at, made, out, wide, hinge } = this, c = Math.cos(this.tilt), s = Math.sin(this.tilt), cl = Math.cos(this.lean), sl = Math.sin(this.lean), o = this.bone * 12;
    const move = (p) => { const d = p.map((v, i) => v * 100 - made[i]), q = R.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]), n = q[out], y = hinge - q[1]; q[out] = n * c + y * s + this.back; q[1] = hinge - y * c + n * s; const w = q[wide[0]], k = hinge - q[1]; q[wide[0]] = w * cl + k * sl; q[1] = hinge - k * cl + w * sl; return [0, 1, 2].map((i) => (R[0][i] * q[0] + R[1][i] * q[1] + R[2][i] * q[2] + at[i]) / 100); };
    const zero = move([0, 0, 0]), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => move(v).map((x, i) => x - zero[i])); for (let r = 0; r < 12; r += 4) { for (let k = 0; k < 3; k++) M[o + r + k] = m[r] * axes[k][0] + m[r + 1] * axes[k][1] + m[r + 2] * axes[k][2]; M[o + r + 3] = m[r] * zero[0] + m[r + 1] * zero[1] + m[r + 2] * zero[2] + m[r + 3]; }
  }
}

/** 치마를 입은 사람이 허리에 찬 칼집과 주머니. 치마가 없으면 골반에 붙어 있으면 된다. */
export const riders = ({ look, pose }, bones) => Object.entries(carried(look)).map(([k, spec]) => new Rider(spec, bones[k], bones.hips, pose));
