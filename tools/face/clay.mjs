// 얼굴 그물을 그래픽 카드 없이 찰흙으로 그린다. 살결 그림과 머리칼을 빼면 살의 굴곡만 남아, 바깥선이 맞아도 깨진 곳이 보인다.
//   node tools/face/clay.mjs 낼그림.png 폭 높이 1cm의화소 구운폴더 ...     예: node tools/face/clay.mjs clay.png 420 480 24 assets/hero
// 줄마다 구운 얼굴 하나, 칸마다 본 각도 하나다. 마지막 두 칸은 옆과 위에서 스치는 빛이라 작은 굴곡도 드러난다.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Likeness } from '../../src/human/likeness.js';
import { HEAD_AT } from '../../src/human/skeleton.js';

const rad = Math.PI / 180, NOD = 3.6 * rad;
export const VIEWS = { front: 0, quarter: 24, half: 50, side: 90 };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
/** 시안의 빛. 왼쪽 위 앞에서 크게 비추고 둘레가 고르게 밝다 */
const STUDIO = { key: unit([-0.45, 0.55, 0.75]), strong: 0.62, sky: 0.42 };
const RAKE = { key: unit([-0.95, 0.12, 0.22]), strong: 1.0, sky: 0.06 }, TOP = { key: unit([0.0, 0.97, 0.2]), strong: 1.0, sky: 0.06 };
const COLUMNS = [['front', STUDIO], ['quarter', STUDIO], ['half', STUDIO], ['side', STUDIO], ['front', RAKE], ['front', TOP]];

export function png(path, w, h, rgb) {
  const table = png.table ??= Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (kind, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(kind, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(rows, y * (w * 3 + 1) + 1);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 6 })), chunk('IEND', Buffer.alloc(0))]));
}

/** build.py가 구운 얼굴과 두 눈. 점의 수(n), 삼각형의 수(m), 자리(p, cm), 방향(d), 색(c), 삼각형(t) */
export function read(folder) {
  const b = readFileSync(`${folder}/face.bin`), face = new Likeness(JSON.parse(readFileSync(`${folder}/face.json`)), b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), p = [], d = [], c = [], t = [];
  for (const part of ['head', 'eyeLeft', 'eyeRight']) {
    const from = p.length / 3, at = face.array(`${part}.p`), way = face.array(`${part}.n`), tone = part === 'head' ? [0.62, 0.50, 0.42] : [0.50, 0.52, 0.54];
    for (let i = 0; i < at.length / 3; i++) for (let k = 0; k < 3; k++) { p.push((at[i * 3 + k] - HEAD_AT[k]) * 100); d.push(way[i * 4 + k] / 32767); c.push(tone[k]); }
    for (const i of face.array(`${part}.index`)) t.push(from + i);
  }
  return { n: p.length / 3, m: t.length / 3, p: Float32Array.from(p), d: Float32Array.from(d), c: Float32Array.from(c), t: Uint32Array.from(t) };
}

/** 고개를 숙인 시안의 자리로 옮겨 turn도 옆에서 곧게 본다. 두 눈의 가운데가 (0, 0)이다. */
export function turned(v, turn, middle = 0) {
  const n = v.length / 3, out = new Float32Array(v.length), c = Math.cos(turn * rad), s = Math.sin(turn * rad), cn = Math.cos(NOD), sn = Math.sin(NOD);
  for (let i = 0; i < n; i++) { const x = v[i * 3], y0 = v[i * 3 + 1], z0 = v[i * 3 + 2] - middle, y = cn * y0 - sn * z0, z = sn * y0 + cn * z0; out[i * 3] = c * x - s * z; out[i * 3 + 1] = y; out[i * 3 + 2] = s * x + c * z; }
  return out;
}

/** 삼각형마다 화소를 채운다. put(화소, 세 몫, 세 점)은 가장 앞에 놓인 자리에서만 불린다. */
export function raster(p, tri, w, h, k, cx, cy, depth, put) {
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ax = cx + p[a] * k, ay = cy - p[a + 1] * k, bx = cx + p[b] * k, by = cy - p[b + 1] * k, dx = cx + p[c] * k, dy = cy - p[c + 1] * k, area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if (area >= 0) continue; // 뒤를 본 면
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, dx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, dy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((bx - x) * (dy - y) - (by - y) * (dx - x)) / area, v = ((dx - x) * (ay - y) - (dy - y) * (ax - x)) / area, q = 1 - u - v; if (u < 0 || v < 0 || q < 0) continue;
      const z = p[a + 2] * u + p[b + 2] * v + p[c + 2] * q, i = y * w + x; if (z > depth[i]) { depth[i] = z; put(i, u, v, q, a, b, c); }
    }
  }
}

function draw(mesh, view, light, w, h, k) {
  const W = w * 2, H = h * 2, K = k * 2, p = turned(mesh.p, VIEWS[view], 7), n = turned(mesh.d, VIEWS[view]), depth = new Float32Array(W * H).fill(-1e9), color = new Float32Array(W * H * 3).fill(0.16), cx = W * { front: 0.5, quarter: 0.53, half: 0.56, side: 0.50 }[view], cy = H * 0.46;
  // 빛에서 본 깊이로 그림자를 드리운다
  const L = light.key, sx = unit([L[2], 0, -L[0]]), sy = [L[1] * sx[2] - L[2] * sx[1], L[2] * sx[0] - L[0] * sx[2], L[0] * sx[1] - L[1] * sx[0]], S = 900, sk = 26, lit = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { lit[i] = p[i] * sx[0] + p[i + 1] * sx[1] + p[i + 2] * sx[2]; lit[i + 1] = p[i] * sy[0] + p[i + 1] * sy[1] + p[i + 2] * sy[2]; lit[i + 2] = p[i] * L[0] + p[i + 1] * L[1] + p[i + 2] * L[2]; }
  const cast = new Float32Array(S * S).fill(-1e9); raster(lit, mesh.t, S, S, sk, S / 2, S / 2, cast, () => {});
  const shaded = (x, y, z) => { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = Math.round(S / 2 + x * sk + i * 1.6), v = Math.round(S / 2 - y * sk + j * 1.6); s += u < 0 || v < 0 || u >= S || v >= S || cast[v * S + u] < z + 0.14 ? 1 : 0; } return s / 25; };
  raster(p, mesh.t, W, H, K, cx, cy, depth, (i, u, v, q, a, b, c) => {
    const at = (m, e) => m[a + e] * u + m[b + e] * v + m[c + e] * q, d = unit([at(n, 0), at(n, 1), at(n, 2)]), nl = Math.max(0, d[0] * L[0] + d[1] * L[1] + d[2] * L[2]), sh = nl > 0 ? shaded(at(lit, 0), at(lit, 1), at(lit, 2)) : 0;
    const half = unit([L[0], L[1], L[2] + 1]), gloss = Math.max(0, d[0] * half[0] + d[1] * half[1] + d[2] * half[2]) ** 40 * 0.10 * sh, bright = light.strong * nl * sh + light.sky * (0.72 + 0.28 * d[1]) * (0.6 + 0.4 * d[2]);
    for (let e = 0; e < 3; e++) color[i * 3 + e] = at(mesh.c, e) * bright + gloss;
  });
  const out = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let e = 0; e < 3; e++) { const i = (y * 2 * W + x * 2) * 3 + e, m = (color[i] + color[i + 3] + color[i + W * 3] + color[i + W * 3 + 3]) / 4; out[(y * w + x) * 3 + e] = 255 * Math.min(1, m) ** (1 / 2.2); }
  return out;
}

if (process.argv[1]?.endsWith('clay.mjs')) {
  const [to, w, h, k, ...rows] = process.argv.slice(2), pw = Number(w), ph = Number(h), W = pw * COLUMNS.length, all = new Uint8Array(W * ph * rows.length * 3);
  rows.forEach((path, r) => { const mesh = read(path); COLUMNS.forEach(([view, light], c) => { const one = draw(mesh, view, light, pw, ph, Number(k)); for (let y = 0; y < ph; y++) all.set(one.subarray(y * pw * 3, (y + 1) * pw * 3), ((r * ph + y) * W + c * pw) * 3); }); });
  png(to, W, ph * rows.length, all);
}
