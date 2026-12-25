// 갑옷과 겉옷에 새기는 금빛 당초 무늬. 선을 그어 무늬 그림 한 장(금, 높이, 골)을 만든다. 길이는 cm다.
import { clamp, lerp } from '../../core/math.js';

const DENSITY = 28; // 1cm의 점 수
export const SIZE = [2048, 1024];
/** 무늬마다 그림에서 차지하는 자리. at 왼쪽 위(cm), span 가로와 세로(cm) */
const SPOT = { breast: { at: [0.2, 0.2], span: [24, 32] }, cap: { at: [24.6, 0.2], span: [21, 24] }, arm: { at: [46, 0.2], span: [22, 7] }, hem: { at: [46, 7.6], span: [13, 17] } };
/** 무늬 name 안의 자리 (x, y)cm를 그림의 자리(0..1)로 바꾼다. */
export const spot = (name, x, y) => { const { at, span } = SPOT[name]; return [((at[0] + clamp(x, 0, span[0])) * DENSITY) / SIZE[0], ((at[1] + clamp(y, 0, span[1])) * DENSITY) / SIZE[1]]; };
/** 무늬 name의 1cm가 그림에서 차지하는 크기와 왼쪽 위 자리. 셰이더가 스스로 자리를 셀 때 쓴다. */
export const frameOf = (name) => { const { at } = SPOT[name]; return [(at[0] * DENSITY) / SIZE[0], (at[1] * DENSITY) / SIZE[1], DENSITY / SIZE[0], DENSITY / SIZE[1]]; };

const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/** 세 점을 지나는 부드러운 곡선(2차 베지에의 가운데 점을 b가 지나도록 옮긴 것). */
const bend = (a, b, c, n = 26) => { const m = b.map((v, i) => 2 * v - (a[i] + c[i]) / 2); return Array.from({ length: n + 1 }, (_, k) => { const t = k / n; return a.map((v, i) => (1 - t) * (1 - t) * v + 2 * t * (1 - t) * m[i] + t * t * c[i]); }); };
/** 여러 점을 잇는 매끄러운 곡선. */
const flow = (P, n = 14) => { const out = []; for (let k = 0; k + 1 < P.length; k++) { const [a, b, c, d] = [P[Math.max(0, k - 1)], P[k], P[k + 1], P[Math.min(P.length - 1, k + 2)]]; for (let i = 0; i < n; i++) { const t = i / n; out.push(b.map((v, q) => v + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * v + 4 * c[q] - d[q] + t * (3 * (v - c[q]) + d[q] - a[q]))))); } } out.push(P.at(-1)); return out; };
/** 자리 at에서 ang 쪽으로 나가 말려 들어가는 소용돌이. turn의 부호가 도는 쪽이다. */
const curl = (at, ang, size, turn, n = 40) => { const out = [at]; let [x, y] = at, a = ang; const step = (size * 3.4) / n; for (let k = 1; k <= n; k++) { const t = k / n; x += Math.cos(a) * step * (1 - 0.72 * t); y += Math.sin(a) * step * (1 - 0.72 * t); a += (turn * 6.6) / n * (0.35 + 1.1 * t); out.push([x, y]); } return out; };

class Engraving {
  constructor() { const n = SIZE[0] * SIZE[1]; this.data = new Uint8ClampedArray(n * 4); this.far = new Float32Array(n).fill(Infinity); this.mid = new Float32Array(n); }
  on(name) { this.spot = SPOT[name]; return this; }
  /** 선 하나. wide(t)는 그 자리의 반폭(cm), vein은 가운데를 따라 난 골의 깊이다. 나중에 그은 선이 먼저 그은 것 위에 얹힌다. */
  line(path, wide, { vein = 0 } = {}) {
    const { data, far, mid } = this, { at, span } = this.spot, [W] = SIZE, D = DENSITY, n = path.length - 1, ox = Math.round(at[0] * D), oy = Math.round(at[1] * D), soft = 0.16, box = [Infinity, Infinity, 0, 0];
    for (let k = 0; k < n; k++) { // 점마다 가장 가까운 자리를 찾는다. mid는 가운데에서 가장자리까지 0..1이다
      const a = path[k], b = path[k + 1], ra = wide(k / n), rb = wide((k + 1) / n), m = Math.max(ra, rb) + soft, dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1e-9, lo = (i) => Math.max(0, Math.floor((Math.min(a[i], b[i]) - m) * D)), hi = (i) => Math.min(Math.floor(span[i] * D), Math.ceil((Math.max(a[i], b[i]) + m) * D)), [x0, y0, x1, y1] = [lo(0), lo(1), hi(0), hi(1)];
      box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
      for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) { const x = (px + 0.5) / D - a[0], y = (py + 0.5) / D - a[1], t = clamp((x * dx + y * dy) / q, 0, 1), d = Math.hypot(x - dx * t, y - dy * t), r = lerp(ra, rb, t), o = (oy + py) * W + ox + px; if (d - r < far[o]) { far[o] = d - r; mid[o] = d / Math.max(r, 1e-3); } }
    }
    for (let py = box[1]; py < box[3]; py++) for (let px = box[0]; px < box[2]; px++) {
      const k = (oy + py) * W + ox + px, o = k * 4, d = far[k], s = Math.min(mid[k], 1); far[k] = Infinity; if (d > soft) continue; const cover = clamp(0.5 - d * D, 0, 1), high = Math.sqrt(1 - s * s) * 0.7 + 0.3 - vein * Math.exp(-((s / 0.2) ** 2)), ditch = d > 0 ? Math.exp(-d / 0.05) : 0;
      data[o] = Math.max(data[o], cover * 255); data[o + 1] = lerp(data[o + 1] * (1 - 0.7 * ditch), high * 255, cover); data[o + 2] = lerp(Math.max(data[o + 2], ditch * 255), 0, cover);
    }
    return this;
  }
  /** 잎이나 깃털. 뿌리에서 가늘게 나와 불룩해졌다가 뾰족하게 끝난다. */
  leaf(a, b, c, wide, o = {}) { return this.line(bend(a, b, c), (t) => wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)), 0.75) * (1 - 0.25 * t) + 0.015, { vein: 0.45, ...o }); }
  /** 줄기. 끝으로 가며 가늘어진다. */
  stem(path, wide, end = 0.35) { return this.line(path, (t) => wide * lerp(1, end, t)); }
  /** 당초 한 줄기. P를 지난 뒤 반지름 size에서 점점 좁게 turn 쪽으로 감기고 끝에 구슬이 맺힌다. 잎 [줄기의 자리 0..1, 도는 쪽, 길이, 폭]은 줄기를 따라 누웠다가 끝에서 밖으로 휜다. 곧게 뻗은 잎은 가시로 보인다. */
  scroll(P, wide, size, turn, leaves = []) {
    const path = flow(P), m = path.length - 1, steps = 60, round = 7.6; let [x, y] = path[m], go = Math.atan2(y - path[m - 1][1], x - path[m - 1][0]);
    for (const [t, side, long, w] of leaves) { const k = Math.min(m - 1, Math.round(t * m)), a = path[k], b = path[k + 1], way = Math.atan2(b[1] - a[1], b[0] - a[0]), to = (q, r) => [a[0] + Math.cos(way + side * q) * r, a[1] + Math.sin(way + side * q) * r]; this.line(bend(a, to(0.16, long * 0.55), to(0.50, long)), (u) => w * Math.pow(Math.sin(Math.PI * Math.pow(0.04 + u * 0.95, 1.5)), 0.8) + 0.02, { vein: 0.35 }); }
    for (let k = 1; k <= steps; k++) { const step = (round / steps) * size * (1 - 0.80 * (k / steps)); go += (turn * round) / steps; x += Math.cos(go) * step; y += Math.sin(go) * step; path.push([x, y]); }
    this.line(path, (t) => wide * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.78)), 0.8)), { vein: 0.4 }); return this.line([[x, y], [x + 0.01, y]], () => wide * 0.9);
  }
  curl(at, ang, size, turn, wide) { const path = curl(at, ang, size, turn); this.stem(path, wide, 0.55); const e = path.at(-1); return this.line([e, e.map((v) => v + 0.01)], () => wide * 1.5); }
}

/** 가슴판. x는 한가운데에서 옆으로, y는 허리에서 위로 잰 거리이고 왼쪽과 오른쪽이 거울처럼 같다. */
function breast(e) {
  e.on('breast');
  const tips = [[12.6, 21.6], [11.9, 19.3], [10.8, 17.2], [9.5, 15.4], [8.1, 13.9], [6.7, 12.6], [5.3, 11.5]]; // 보석 밑에서 바깥 위로 펼친 날개
  tips.forEach((t, i) => { const root = [1.5 - i * 0.10, 14.6 - i * 0.75], m = mix(root, t, 0.55); e.leaf(root, [m[0] + 0.55, m[1] - 0.95 + i * 0.05], t, 0.52 - i * 0.025, { vein: 0.4 }); });
  [[5.6, 17.9], [5.1, 16.3], [4.5, 14.9], [3.9, 13.6], [3.2, 12.4]].forEach((t, i) => { const root = [1.3 - i * 0.08, 14.9 - i * 0.7], m = mix(root, t, 0.5); e.leaf(root, [m[0] + 0.2, m[1] - 0.45], t, 0.36, { vein: 0.3 }); });
  e.stem(flow([[1.9, 16.2], [4.6, 18.2], [8.4, 20.3], [13.4, 22.6]]), 0.15, 0.6);
  e.leaf([0, 13.2], [0, 7], [0, 0.9], 0.34, { vein: 0.5 }); // 가운데 줄기와, 밑단을 따라 퍼지는 잎
  e.scroll([[0.45, 9.8], [1.0, 7.0], [2.8, 5.0], [5.6, 4.2], [8.2, 4.9]], 0.30, 1.5, 1, [[0.22, 1, 3.4, 0.42], [0.50, 1, 2.6, 0.34], [0.46, -1, 2.8, 0.34], [0.78, -1, 5.2, 0.40]]);
  // 보석에서 솟아 어깨 쪽으로 흘러가다 말리는 큰 줄기와 그 밑의 작은 줄기
  e.scroll([[0.45, 21.7], [0.8, 23.6], [2.3, 25.4], [4.7, 26.1], [7.0, 25.3]], 0.32, 1.45, -1, [[0.12, 1, 3.4, 0.40], [0.42, -1, 2.8, 0.38], [0.52, 1, 2.6, 0.30], [0.80, 1, 3.0, 0.34]]);
  e.scroll([[1.4, 20.6], [2.4, 21.9], [3.9, 22.4]], 0.22, 0.85, -1, [[0.40, 1, 2.4, 0.28]]);
}
/** 어깨판. x는 어깨 꼭대기 선에서 앞이나 뒤로, y는 목 쪽 깃에서 바깥으로 잰 거리다. */
function cap(e) {
  e.on('cap'); e.leaf([0, 17.6], [0, 12.6], [0, 8.0], 0.86, { vein: 0.5 }); // 어깨 가장 바깥의 백합 꼴 잎
  for (const [a, b, c, w] of [[[0.3, 17.4], [2.3, 13.4], [1.9, 9.4], 0.66], [[0.4, 17.4], [3.9, 14.6], [4.6, 11.0], 0.58], [[0.5, 17.6], [4.4, 16.6], [6.6, 14.2], 0.48]]) e.leaf(a, b, c, w);
  e.scroll([[0.4, 18.0], [2.6, 18.7], [4.8, 18.2]], 0.26, 0.95, 1, [[0.55, -1, 3.2, 0.32]]); e.leaf([0, 17.8], [0, 18.9], [0, 20.2], 0.34);
  // 깃을 따라 돌아 앞자락에서 크게 말리는 줄기와, 거기서 갈라져 아래 모서리로 말리는 줄기
  e.scroll([[0, 3.2], [4.4, 3.3], [8.8, 4.0], [12.8, 6.2], [14.6, 9.8], [13.2, 13.0]], 0.40, 2.5, 1, [[0.18, 1, 3.6, 0.44], [0.38, 1, 4.0, 0.50], [0.50, -1, 3.8, 0.46], [0.62, 1, 3.4, 0.42], [0.90, -1, 4.2, 0.46]]);
  e.scroll([[14.6, 10.8], [15.9, 13.6], [15.3, 16.8]], 0.32, 1.7, 1, [[0.30, -1, 3.4, 0.40], [0.72, -1, 3.4, 0.38]]);
}
/** 팔뚝판. x는 팔꿈치에서 손목 쪽, y는 팔 바깥 한가운데에서 옆으로 잰 거리다. */
function arm(e) {
  e.on('arm'); e.leaf([1.6, 0], [5.6, 0], [10.4, 0], 0.62, { vein: 0.55 }); e.leaf([2.2, 0.5], [5.0, 1.9], [7.8, 1.9], 0.46);
  e.scroll([[2.6, 1.2], [4.4, 3.2], [7.2, 4.3], [9.4, 4.0]], 0.26, 0.95, -1, [[0.30, 1, 2.6, 0.32], [0.46, -1, 2.4, 0.30], [0.86, 1, 5.4, 0.30]]); e.scroll([[9.8, 0.2], [12.4, 1.3], [15.4, 1.9]], 0.18, 0.62, -1, [[0.80, 1, 3.8, 0.22]]);
}
/** 겉옷 자락의 트임 끝. x는 트임에서 옆으로, y는 밑단에서 위로 잰 거리다. */
function hem(e) {
  e.on('hem'); e.stem(flow([[1.5, 1.6], [2.2, 4.4], [1.5, 7.2], [2.1, 10.0], [1.6, 13.4]]), 0.085, 0.6); e.stem(flow([[1.5, 1.6], [4.4, 2.3], [7.2, 1.6], [10.6, 2.0]]), 0.085, 0.6); e.stem(flow([[1.8, 1.9], [3.6, 3.8], [5.2, 6.2]]), 0.085, 0.7);
  for (const [at, a, s, t] of [[[5.2, 6.2], 0.9, 1.1, 1], [[2.2, 4.4], 1.0, 0.9, -1], [[1.5, 7.2], 0.8, 0.9, -1], [[2.1, 10.0], 0.9, 0.7, -1], [[4.4, 2.3], 0.9, 0.9, -1], [[7.2, 1.6], 0.7, 0.9, 1], [[1.6, 13.4], 1.3, 0.6, -1], [[10.6, 2.0], 0.3, 0.6, 1]]) e.curl(at, a, s, t, 0.065);
  for (const [a, b, c] of [[[3.2, 3.4], [3.2, 5.0], [4.0, 6.4]], [[3.6, 3.8], [5.0, 4.2], [6.6, 3.8]], [[1.9, 8.6], [2.8, 9.0], [3.6, 10.0]], [[8.6, 1.7], [9.2, 2.8], [10.2, 3.4]]]) e.leaf(a, b, c, 0.20, { vein: 0.2 });
}
/** 무늬 그림. 점마다 [금이 덮인 정도, 높이, 둘레의 골, 0]이다. */
export function engrave() { const e = new Engraving(); breast(e); cap(e); arm(e); hem(e); return e.data; }
