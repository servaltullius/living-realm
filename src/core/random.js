// 씨앗이 같으면 언제나 같은 세상이 나오게 하는 난수와 잡음.

export class Random {
  constructor(seed = 1) { this.s = (seed * 2654435761) >>> 0 || 1; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(list) { return list[Math.floor(this.next() * list.length)]; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  /** 가운데가 도톰한 -1..1 난수. */
  bell() { return (this.next() + this.next() + this.next()) / 1.5 - 1; }
  fork(tag) { return new Random((this.s ^ Math.imul(tag + 1, 0x9e3779b1)) >>> 0); }
}

const hash2 = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** -1..1 값 잡음(2차원, 5차 보간). */
export function noise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm2(x, y, octaves = 5, seed = 0, gain = 0.5) {
  let sum = 0, amp = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, y, seed + i * 17) * amp;
    total += amp;
    amp *= gain;
    const nx = x * 1.6 - y * 1.2, ny = x * 1.2 + y * 1.6;
    x = nx + 3.1; y = ny + 7.7;
  }
  return sum / total;
}
export function ridge2(x, y, octaves = 5, seed = 0) {
  let sum = 0, amp = 0.5, total = 0, w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(x, y, seed + i * 31));
    n = n * n * w;
    w = Math.min(1, Math.max(0, n * 1.8));
    sum += n * amp; total += amp; amp *= 0.5;
    const nx = x * 1.6 - y * 1.2, ny = x * 1.2 + y * 1.6;
    x = nx; y = ny;
  }
  return sum / total;
}
