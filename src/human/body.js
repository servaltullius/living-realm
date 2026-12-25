// 옷과 갑옷이 앉을 맨몸의 겉면까지 거리(cm). 원점은 두 발 사이 땅이고, 팔을 20도 벌린 쉬는 자세다.
// human_body.wgsl의 torsoSDF, armSDF, legSDF를 옮긴 것이니 그쪽 치수를 바꾸면 여기도 바꾼다.
import { REST, BONE } from './skeleton.js';

const joint = (name) => REST[BONE[name]].map((v) => v * 100);
/** 왼쪽 몸의 관절 자리(cm). */
export const JOINT = { shoulder: joint('armL'), elbow: joint('foreL'), wrist: joint('handL'), hip: joint('thighL'), knee: joint('shinL'), ankle: joint('footL') };

export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** 가운데 (cx, cy, cz), 반지름 (rx, ry, rz)인 타원체까지의 어림 거리. */
export function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = Math.hypot(a, b, c); if (k0 < 1e-4) return -Math.min(rx, ry, rz);
  return (k0 * (k0 - 1)) / Math.hypot(a / rx, b / ry, c / rz);
}
/** z축으로 t만큼 기운 타원체. */
function leaning(p, c, t, r) { const x = p[0] - c[0], y = p[1] - c[1], cs = Math.cos(t), sn = Math.sin(t); return ellipsoid(cs * x - sn * y, sn * x + cs * y, p[2] - c[2], 0, 0, 0, ...r); }
/** 굵기가 ra에서 rb로 변하는 둥근 기둥. */
export function cone(p, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - ra - (rb - ra) * t;
}
const between = (a, b, t, off = [0, 0, 0]) => a.map((v, i) => v + (b[i] - v) * t + off[i]);

/** 한 사람의 몸통, 팔, 다리. 점은 [x, y, z](cm)이고 팔과 다리는 어느 쪽이든 왼쪽으로 접어서 잰다. */
/** 한 사람만의 맨몸 치수(cm). 적지 않은 값은 0이고, 셰이더에는 이 차례로 넘어간다. ribs, belly, bust는 앞뒤로, thigh는 바깥으로 나온 길이고, seat, calf는 엉덩이와 종아리의 굵기, seatLow와 bustLow는 엉덩이와 가슴이 처진 길이, blade는 날개뼈 쪽 등이 뒤로 나온 길이, collar는 빗장뼈와 윗가슴이 앞으로 나온 길이다. */
export const FORM = ['ribs', 'belly', 'bust', 'seat', 'seatLow', 'thigh', 'calf', 'blade', 'bustLow', 'collar'];
export function bodyOf({ feminine: g = 0, weight: f = 0, muscle: m = 0.5, form = {} }) {
  const [ribs, belly, bust, seat, seatLow, thigh, calf, blade, bustLow, collar] = FORM.map((k) => form[k] ?? 0);
  const { shoulder: S, elbow: E, wrist: W, hip: H, knee: K, ankle: A } = JOINT, side = (p) => (p[0] < 0 ? [-p[0], p[1], p[2]] : p);
  const k = 1 - 0.17 * g + 0.10 * m, low = 1.7 * (1 - g), fore = between(E, W, 0.24), muscleAt = between(S, E, 0.56, [0, 0, 1]), thighAt = between(H, K, 0.42, [0.3 + thigh, 0, 1.6]), calfAt = between(K, A, 0.30, [0.2, 0, -2]), hipAt = [H[0] + 0.4, H[1] - 3, H[2]], top = [S[0], S[1] - low, S[2]];
  return {
    torso([x, y, z]) {
      const s = Math.abs(x); let d = smin(ellipsoid(x, y, z, 0, 126, -0.8, 15.6 - 1.9 * g, 19, 11.4 - 1.2 * g + ribs), ellipsoid(x, y, z, 0, 107.5, 0.4 + f * 1.8, 13.8 - 2.4 * g + f * 3.2, 14, 10 - 1.4 * g + f * 4.6 + belly), 6);
      d = smin(d, ellipsoid(x, y, z, 0, 95.5, -0.4, 16 + g + f * 1.6, 10.5, 11 + f * 1.5), 6); d = smin(d, ellipsoid(s, y, z, 7.2, 92 - seatLow, -5.5, 8.2 + seat, 8.6 + seat, 7.2 + seat), 4);
      d = smin(d, ellipsoid(s, y, z, 7.2, 132 - 3 * g - bustLow, 5.4 + 1.3 * g + bust, 8 - g, 6.6, 4.3 + 0.9 * g), 5.5); d = smin(d, cone([s, y, z], [2.5, 149.8, -4], [16 - 1.6 * g, 143.3 - 1.1 * g, -2.2], 3.7 - 0.5 * g, 4.4 - 0.9 * g), 4.5);
      if (blade > 0) d = smin(d, ellipsoid(s, y, z, 5.5, 137, -4 - blade, 7.5, 10, 5), 5);
      if (collar > 0) d = smin(d, ellipsoid(x, y, z, 0, 141, collar - 4, 15, 8.5, 6.5), 4);
      return smin(d, ellipsoid(s, y, z, 11.4 - 1.4 * g, 128, -4.5, 5.2, 12, 6.2), 4) - m * 0.4;
    },
    arm(p) {
      const s = side(p); let d = leaning(s, [S[0] + 0.5, S[1] - 2.8 - low, S[2]], -0.30, [5 * k, 6.9 * k, 5.5 * k]); d = smin(d, cone(s, top, E, 4.9 * k, 3.9 * k), 2.5); d = smin(d, leaning(s, muscleAt, -0.36, [4.3 * k, 8.4 * k, 4.4 * k]), 2.5);
      return smin(smin(d, cone(s, E, fore, 3.9 * k, 4.15 * k), 2), cone(s, fore, W, 4.15 * k, 2.55 * k), 2.5);
    },
    leg(p) {
      const s = side(p); let d = smin(cone(s, hipAt, K, 8.5 + f, 5.7), ellipsoid(...s, ...thighAt, 7.4, 16, 7), 4);
      return smin(smin(d, cone(s, K, A, 5.3, 3.7), 2.5), ellipsoid(...s, ...calfAt, 5.3 + calf, 11, 5.2 + calf), 3.5);
    },
  };
}

/** 거리 함수 d의 기울기(바깥쪽 단위 벡터). */
export function slope(d, p, e = 0.12) {
  const n = [0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return d(a) - d(b); }), l = Math.hypot(...n) || 1; return n.map((v) => v / l);
}
/** 점 p를 거리가 gap인 겉면으로 옮긴다. */
export function settle(d, p, gap, steps = 5) { let q = p; for (let i = 0; i < steps; i++) { const n = slope(d, q), far = d(q) - gap; q = q.map((v, k) => v - n[k] * far); } return q; }
/** from에서 way 쪽으로 나가며 거리가 gap이 되는 곳까지의 길이. from은 겉면 안쪽이어야 한다. */
export function reach(d, from, way, gap, most = 40) { let lo = 0, hi = most; for (let i = 0; i < 20; i++) { const r = (lo + hi) / 2; if (d(from.map((v, k) => v + way[k] * r)) < gap) lo = r; else hi = r; } return lo; }

/** 속옷의 목선. 양수면 목과 가슴 위가 드러난 안쪽이다. human_body.wgsl의 neckline과 같은 셈이다. 단위는 cm다. */
export const neckline = ([x, y, z]) => smin((y - 145.4) * 0.963 + z * 0.270, 12.2 + 2 * Math.max(y - 150, 0) - Math.hypot(x, z + 1), 5);
