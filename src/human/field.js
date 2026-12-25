// 머리와 어깨 둘레의 거리를 격자에 재어 두고 사이를 이어 읽는다. 머리칼과 살이 옷과 갑옷을 파고들지 않게 하는 데 쓴다. 자리는 머리 기준 cm다.
import { clamp } from '../core/math.js';

export const GRID = { lo: [-19, -42, -27], cell: 0.7, dim: [55, 84, 62] };

/** 격자의 점마다 f(자리)를 불러 담는다. f가 받는 배열은 다음 점에서 다시 쓴다. */
export function measured(f) {
  const { lo, cell, dim } = GRID, out = new Float32Array(dim[0] * dim[1] * dim[2]), p = [0, 0, 0]; let i = 0;
  for (let z = 0; z < dim[2]; z++) for (let y = 0; y < dim[1]; y++) for (let x = 0; x < dim[0]; x++) { p[0] = lo[0] + x * cell; p[1] = lo[1] + y * cell; p[2] = lo[2] + z * cell; out[i++] = f(p); }
  return out;
}

/** 재어 둔 값에서 거리 d(p)와 바깥쪽 n(p)을 읽는다. */
export function sampled(values) {
  const { lo, cell, dim } = GRID, Y = dim[0], Z = dim[0] * dim[1], w = 0.3;
  const at = (x, y, z) => {
    const u = clamp((x - lo[0]) / cell, 0, dim[0] - 1.001), v = clamp((y - lo[1]) / cell, 0, dim[1] - 1.001), s = clamp((z - lo[2]) / cell, 0, dim[2] - 1.001), i = Math.floor(u), j = Math.floor(v), k = Math.floor(s), a = u - i, b = v - j, o = i + Y * j + Z * k;
    const row = (q) => values[q] + (values[q + 1] - values[q]) * a, near = row(o) + (row(o + Y) - row(o)) * b, far = row(o + Z) + (row(o + Z + Y) - row(o + Z)) * b; return near + (far - near) * (s - k);
  };
  return { d: (p) => at(p[0], p[1], p[2]), n: ([x, y, z]) => { const g = [at(x + w, y, z) - at(x - w, y, z), at(x, y + w, z) - at(x, y - w, z), at(x, y, z + w) - at(x, y, z - w)], l = Math.hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l]; } };
}
