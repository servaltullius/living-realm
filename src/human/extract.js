// 거리 함수(human_*.wgsl)에서 삼각형 그물을 뽑는다. 표본 재기는 그래픽 카드가, 잇기는 CPU가 한다.
import { jointTable, skinWeights, HEAD_AT } from './skeleton.js';

export const PART = { head: 0, hands: 1, tunic: 2, trousers: 3, gear: 4, boots: 5, cowl: 6, hat: 7 };
const N = 25, C = N - 1;       // 덩어리 하나의 표본 수와 칸 수
const BATCH = 400;
const REFINE_STEPS = 34;       // human_mesh.wgsl의 refine이 한 점에서 재는 횟수
// 부위마다 찾아볼 상자(cm)
const BOUNDS = {
  0: [[-14, 134, -16], [14, 182, 14]], 1: [[-50, 64, -14], [50, 102, 20]], 2: [[-46, 78, -20], [46, 156, 18]], 3: [[-22, 28, -20], [22, 104, 20]],
  4: [[-46, 74, -24], [46, 152, 24]], 5: [[-24, -1, -16], [24, 46, 22]], 6: [[-26, 120, -28], [26, 156, 16]], 7: [[-22, 154, -22], [22, 188, 24]],
};

/** 한 사람의 생김새. human_head.wgsl의 prm과 짝이다. */
export function packShape(s) {
  const d = { faceWidth: 1, faceLength: 1, nose: 1, jaw: 1, brow: 0.5, cheek: 0, lips: 1, eyeOpen: 1, age: 0.15, ears: 1, noseBridge: 0.5, chin: 0.4, feminine: 0, weight: 0, muscle: 0.5, smile: 0, bootTop: 37, cuff: 11, vest: 1, bracers: 1, knife: 1, hood: 1, hat: 0, skirt: 0, ...s };
  return new Float32Array([
    d.faceWidth, d.faceLength, d.nose, d.jaw, d.brow, d.cheek, d.lips, d.eyeOpen, d.age, d.ears, d.noseBridge, d.chin,
    d.feminine, d.weight, d.muscle, d.smile, d.bootTop, d.cuff, 0, 0,
    d.vest, d.bracers, d.knife, d.hood, d.hat, d.skirt, 0, 0,
  ]);
}

export class Extractor {
  static async create(gpu) {
    const e = new Extractor(gpu);
    const { device } = gpu;
    const S = GPUShaderStage.COMPUTE;
    const b = (binding, type) => ({ binding, visibility: S, buffer: { type } });
    e.layout = device.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'read-only-storage'), b(4, 'storage'), b(5, 'storage')] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [e.layout] });
    [e.coarse, e.dense, e.refine] = await Promise.all(['coarse', 'dense', 'refine'].map((n) => gpu.compute('human_mesh', n, undefined, layout)));
    e.joints = gpu.storage(jointTable());
    e.dummy = gpu.storage(64);
    return e;
  }
  constructor(gpu) { this.gpu = gpu; }

  async run(pipeline, part, cell, prm, src, count, outSize, groups, useStruct) {
    const { gpu } = this;
    const job = new ArrayBuffer(32);
    new Uint32Array(job).set([part, count, 0, N, REFINE_STEPS]); new Float32Array(job)[2] = cell;
    const u = gpu.uniform(new Uint8Array(job)), s = gpu.storage(src), o = gpu.storage(outSize), p = gpu.storage(prm);
    gpu.dispatchNow(pipeline, [gpu.bind(this.layout, { 0: u, 1: p, 2: this.joints, 3: s, 4: useStruct ? this.dummy : o, 5: useStruct ? o : this.dummy })], ...groups);
    const data = await gpu.readBuffer(o, outSize);
    [u, s, o, p].forEach((x) => x.destroy());
    return new Float32Array(data);
  }

  /** 부위 하나의 그물. cell은 칸 크기(cm). 결과의 자리는 미터다. */
  async extract(part, shape, cell) {
    const prm = packShape(shape);
    const [lo, hi] = BOUNDS[part];
    const step = cell * C;
    const dim = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / step));
    const all = [];
    for (let z = 0; z < dim[2]; z++) for (let y = 0; y < dim[1]; y++) for (let x = 0; x < dim[0]; x++) all.push([x, y, z]);
    const centers = new Float32Array(all.length * 4);
    all.forEach((c, i) => centers.set([lo[0] + (c[0] + 0.5) * step, lo[1] + (c[1] + 0.5) * step, lo[2] + (c[2] + 0.5) * step, 0], i * 4));
    const coarse = await this.run(this.coarse, part, cell, prm, centers, all.length, all.length * 4, [Math.ceil(all.length / 64)], false);
    const chunks = all.filter((_, i) => Math.abs(coarse[i]) < step * 1.5);

    const fields = new Map();
    const key = (x, y, z) => x + 512 * (y + 512 * z);
    for (let b = 0; b < chunks.length; b += BATCH) {
      const part0 = chunks.slice(b, b + BATCH);
      const src = new Float32Array(part0.length * 4);
      part0.forEach((c, i) => src.set([lo[0] + c[0] * step, lo[1] + c[1] * step, lo[2] + c[2] * step, 0], i * 4));
      const n3 = N * N * N;
      const out = await this.run(this.dense, part, cell, prm, src, part0.length, part0.length * n3 * 4, [N / 5, N / 5, (N / 5) * part0.length], false);
      part0.forEach((c, i) => fields.set(key(...c), { c, f: out.subarray(i * n3, (i + 1) * n3), id: null }));
    }

    // 표면이 지나는 칸마다 꼭짓점 하나(표면 그물). 칸이 수천만 개라 안쪽 반복에서는 배열을 만들지 않는다
    let pos = new Float32Array(1 << 16), count = 0; const NN = N * N, CC = C * C, corner = [0, 1, N, N + 1, NN, NN + 1, NN + N, NN + N + 1], v = new Float32Array(8);
    for (const ch of fields.values()) {
      const { f, c } = ch; let id = null;
      for (let k = 0; k < C; k++) for (let j = 0; j < C; j++) for (let i = 0, o = N * (j + N * k); i < C; i++, o++) {
        const inside = f[o] < 0; if (inside === f[o + 1] < 0 && inside === f[o + N] < 0 && inside === f[o + N + 1] < 0 && inside === f[o + NN] < 0 && inside === f[o + NN + 1] < 0 && inside === f[o + NN + N] < 0 && inside === f[o + NN + N + 1] < 0) continue;
        for (let q = 0; q < 8; q++) v[q] = f[o + corner[q]]; let sx = 0, sy = 0, sz = 0, n = 0;
        for (let q = 0; q < 8; q++) for (let ax = 0; ax < 3; ax++) { const r = q | (1 << ax); if (r === q || v[q] < 0 === v[r] < 0) continue; const t = v[q] / (v[q] - v[r]); sx += (q & 1) + (ax === 0 ? t : 0); sy += ((q >> 1) & 1) + (ax === 1 ? t : 0); sz += ((q >> 2) & 1) + (ax === 2 ? t : 0); n++; }
        if (count * 4 === pos.length) { const more = new Float32Array(pos.length * 2); more.set(pos); pos = more; }
        id ??= new Int32Array(C * CC).fill(-1); id[i + C * j + CC * k] = count; const w = count++ * 4; pos[w] = lo[0] + (c[0] * C + i + sx / n) * cell; pos[w + 1] = lo[1] + (c[1] * C + j + sy / n) * cell; pos[w + 2] = lo[2] + (c[2] * C + k + sz / n) * cell;
      }
      ch.id = id;
    }
    let idx = new Uint32Array(1 << 18), used = 0; const near = new Array(8); // 이 덩어리와 앞쪽(-x, -y, -z)으로 맞닿은 덩어리들
    const cellId = (i, j, k) => { let b = 0; if (i < 0) { i += C; b = 1; } if (j < 0) { j += C; b |= 2; } if (k < 0) { k += C; b |= 4; } const id = near[b]; return id ? id[i + C * j + CC * k] : -1; };
    for (const { f, c } of fields.values()) {
      for (let b = 0; b < 8; b++) near[b] = fields.get(key(c[0] - (b & 1), c[1] - ((b >> 1) & 1), c[2] - (b >> 2)))?.id ?? null;
      for (let k = 0; k < C; k++) for (let j = 0; j < C; j++) for (let i = 0, o = N * (j + N * k); i < C; i++, o++) {
        const s0 = f[o] < 0;
        for (let ax = 0; ax < 3; ax++) {
          if (s0 === f[o + (ax === 0 ? 1 : ax === 1 ? N : NN)] < 0) continue; let q0, q1, q2, q3; // 이 모서리를 둘러싼 네 칸
          if (ax === 0) { q0 = cellId(i, j - 1, k - 1); q1 = cellId(i, j, k - 1); q2 = cellId(i, j, k); q3 = cellId(i, j - 1, k); } else if (ax === 1) { q0 = cellId(i - 1, j, k - 1); q1 = cellId(i - 1, j, k); q2 = cellId(i, j, k); q3 = cellId(i, j, k - 1); } else { q0 = cellId(i - 1, j - 1, k); q1 = cellId(i, j - 1, k); q2 = cellId(i, j, k); q3 = cellId(i - 1, j, k); }
          if (q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) continue; if (used + 6 > idx.length) { const more = new Uint32Array(idx.length * 2); more.set(idx); idx = more; }
          if (s0) { idx[used++] = q0; idx[used++] = q1; idx[used++] = q2; idx[used++] = q0; idx[used++] = q2; idx[used++] = q3; } else { idx[used++] = q0; idx[used++] = q2; idx[used++] = q1; idx[used++] = q0; idx[used++] = q3; idx[used++] = q2; }
        }
      }
    }
    const out = await this.run(this.refine, part, cell, prm, pos.slice(0, count * 4), count, count * 64, [Math.ceil(count / 64)], true);
    return { part, count, data: out, indices: idx.slice(0, used) };
  }

  /** 머리 둘레의 거리를 격자로 재어 둔다. 머리칼이 살과 옷(parts)을 파고들지 않게 하는 데 쓴다. 자리는 머리 기준 cm다. */
  async around(parts, shape) {
    const lo = [-19, -42, -27], h = 0.7, dim = [55, 84, 62], n = dim[0] * dim[1] * dim[2]; const at = HEAD_AT.map((x) => x * 100), src = new Float32Array(n * 4); const prm = packShape(shape); let i = 0;
    for (let z = 0; z < dim[2]; z++) for (let y = 0; y < dim[1]; y++) for (let x = 0; x < dim[0]; x++, i += 4) { src[i] = at[0] + lo[0] + x * h; src[i + 1] = at[1] + lo[1] + y * h; src[i + 2] = at[2] + lo[2] + z * h; }
    const all = await Promise.all(parts.map((p) => this.run(this.coarse, p, h, prm, src, n, n * 4, [Math.ceil(n / 64)], false))); const f = all[0]; for (const g of all.slice(1)) for (let k = 0; k < n; k++) if (g[k] < f[k]) f[k] = g[k];
    const d = (p) => {
      let o = 0; const t = [0, 0, 0]; for (let k = 2; k >= 0; k--) { const x = Math.min(dim[k] - 1.001, Math.max(0, (p[k] - lo[k]) / h)), q = Math.floor(x); t[k] = x - q; o = o * dim[k] + q; }
      const X = 1, Y = dim[0], Z = dim[0] * dim[1]; const e = (b) => f[b] + (f[b + X] - f[b]) * t[0]; const a = e(o) + (e(o + Y) - e(o)) * t[1], b = e(o + Z) + (e(o + Z + Y) - e(o + Z)) * t[1]; return a + (b - a) * t[2];
    };
    const w = 0.3; return { d, n: (p) => { const g = [d([p[0] + w, p[1], p[2]]) - d([p[0] - w, p[1], p[2]]), d([p[0], p[1] + w, p[2]]) - d([p[0], p[1] - w, p[2]]), d([p[0], p[1], p[2] + w]) - d([p[0], p[1], p[2] - w])]; const l = Math.hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l]; } };
  }

  /** 그물에 뼈 비중을 붙여 꼭짓점 버퍼로 만든다. filter(m)로 재질 번호를 골라 담을 수 있다. */
  skinned(meshes) {
    const total = meshes.reduce((t, m) => t + m.count, 0), ni = meshes.reduce((t, m) => t + m.indices.length, 0);
    const buf = new ArrayBuffer(total * 44); const f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf); const index = new Uint32Array(ni); let v0 = 0, i0 = 0;
    const b8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (const m of meshes) {
      for (let v = 0; v < m.count; v++) {
        const s = v * 16, o = (v0 + v) * 44, d = m.data; const p = [d[s] / 100, d[s + 1] / 100, d[s + 2] / 100];
        f.set(p, o / 4); i16[o / 2 + 6] = d[s + 4] * 32767; i16[o / 2 + 7] = d[s + 5] * 32767; i16[o / 2 + 8] = d[s + 6] * 32767; i16[o / 2 + 9] = d[s + 7] * 32767;
        const w = skinWeights(p, m.part); let left = 255; w.forEach(([b, x], k) => { const q = k === w.length - 1 ? left : Math.min(left, b8(x)); u8[o + 20 + k] = b; u8[o + 24 + k] = q; left -= q; });
        for (let k = 0; k < 4; k++) { u8[o + 28 + k] = b8(d[s + 8 + k]); u8[o + 32 + k] = b8(d[s + 12 + k]); }
        f[o / 4 + 9] = 0; f[o / 4 + 10] = 0;
      }
      for (let k = 0; k < m.indices.length; k++) index[i0 + k] = m.indices[k] + v0; v0 += m.count; i0 += m.indices.length;
    }
    return { vertex: this.gpu.vertex(new Uint8Array(buf), 'human'), index: this.gpu.index(index, 'human'), indexCount: ni, vertexCount: total };
  }
}
