// 무늬 층과 재질 표. 무늬는 모두 불러올 때 셰이더로 계산한다. 그림 파일은 없다.
import { paintBuildLayers } from './build_paint.js';

const SIZE = 1024;
/** 무늬 층 번호와 결의 깊이(slope). 0..7 몸에 걸치는 것(tex_body), 8..19 건물과 물건(tex_build), 20..31 땅과 나무(tex_nature). */
export const LAYER = {
  wool: { id: 0, slope: 3.2 }, linen: { id: 1, slope: 2.4 }, leather: { id: 2, slope: 2.6 }, iron: { id: 3, slope: 5 }, knit: { id: 4, slope: 5 }, mail: { id: 5, slope: 9 },
  // 건물과 물건
  plaster: { id: 8, slope: 6 }, timber: { id: 9, slope: 9 }, planks: { id: 10, slope: 7 }, shingle: { id: 11, slope: 7 }, thatch: { id: 12, slope: 7 }, masonry: { id: 13, slope: 12 }, slab: { id: 14, slope: 5 }, glass: { id: 15, slope: 1.5 }, rope: { id: 16, slope: 8 },
  endgrain: { id: 17, slope: 5 }, board: { id: 18, slope: 7.5 }, thatchEnd: { id: 19, slope: 7 },
  // 땅과 나무
  dirt: { id: 20, slope: 7 }, gravel: { id: 21, slope: 10 }, turf: { id: 22, slope: 9 }, litter: { id: 23, slope: 9 }, barkOak: { id: 24, slope: 10 }, barkBirch: { id: 25, slope: 4 }, rock: { id: 26, slope: 11 }, sand: { id: 27, slope: 6 }, needles: { id: 28, slope: 6 }, canopyLeaf: { id: 29, slope: 34 }, canopyPine: { id: 30, slope: 34 },
};
export const LAYER_COUNT = 32;

/** 고정물·잎이 쓰는 재질. scale은 무늬 좌표 1m에 무늬가 되풀이되는 횟수다. */
export const MATERIALS = {
  // 건물과 물건
  plaster: { layer: 'plaster', scale: 0.5 }, timber: { layer: 'timber', scale: 0.8 }, planks: { layer: 'planks', scale: 0.6 }, shingle: { layer: 'shingle', scale: 1.2 }, thatch: { layer: 'thatch', scale: 0.7 },
  masonry: { layer: 'masonry', scale: 0.55 }, slab: { layer: 'slab', scale: 0.6 }, iron: { layer: 'iron', scale: 3, metal: 1 }, rope: { layer: 'rope', scale: 4 }, cloth: { layer: 'linen', scale: 6 }, leather: { layer: 'leather', scale: 4 },
  windowLit: { layer: 'glass', scale: 3, rough: 0.35, glow: [5.2, 2.5, 0.85], glowGrain: 0.8 }, windowDark: { layer: 'glass', scale: 3, rough: 0.25, tint: [0.10, 0.11, 0.12], f0: 0.06 }, flame: { layer: 'plaster', glow: [26, 11, 3.2] }, ember: { layer: 'rock', scale: 4, glow: [9, 2.2, 0.35], glowGrain: 1 },
  endgrain: { layer: 'endgrain', scale: 2 }, board: { layer: 'board', scale: 0.8 }, thatchEnd: { layer: 'thatchEnd', scale: 1.67 }, room: { layer: 'planks', scale: 0.6, tint: [0.25, 0.22, 0.18], glow: [2.3, 0.82, 0.22], glowGrain: 1 },
  // 땅과 나무
  dirt: { layer: 'dirt', scale: 0.5 }, gravel: { layer: 'gravel', scale: 0.6 }, turf: { layer: 'turf', scale: 0.6 }, litter: { layer: 'litter', scale: 0.7 }, barkOak: { layer: 'barkOak', scale: 1 }, barkBirch: { layer: 'barkBirch', scale: 1 }, rock: { layer: 'rock', scale: 0.4, triplanar: true },
  leaf: { layer: 'linen', tint: [0.5, 0.5, 0.5], rough: 0.55, through: 0.9 }, blade: { layer: 'linen', tint: [0.5, 0.5, 0.5], rough: 0.6, through: 0.7 }, needle: { layer: 'linen', tint: [0.5, 0.5, 0.5], rough: 0.6, through: 0.25 },
};
export const MAT = Object.fromEntries(Object.keys(MATERIALS).map((k, i) => [k, i]));

export class Materials {
  static async create(gpu) {
    const m = new Materials();
    const mips = Math.log2(SIZE) + 1;
    m.texA = gpu.storageTexture(SIZE, SIZE, 'rgba8unorm', { layers: LAYER_COUNT, mips, label: 'matA' });
    m.texB = gpu.storageTexture(SIZE, SIZE, 'rgba8unorm', { layers: LAYER_COUNT, mips, label: 'matB' });
    const main = await gpu.compute('textures', 'main'), down = await gpu.compute('textures', 'down');
    const view = (t, layer, mip) => t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });
    for (const { id, slope } of Object.values(LAYER)) {
      const buf = new ArrayBuffer(16);
      new Uint32Array(buf)[0] = id; new Float32Array(buf)[1] = slope * (SIZE / 1024);
      const prm = gpu.uniform(new Uint8Array(buf));
      gpu.dispatchNow(main, [gpu.bind(main, { 0: view(m.texA, id, 0), 1: view(m.texB, id, 0), 2: prm })], SIZE / 8, SIZE / 8);
      for (const t of [m.texA, m.texB]) {
        for (let i = 1; i < mips; i++) {
          const g = Math.max(1, (SIZE >> i) / 8);
          gpu.dispatchNow(down, [gpu.bind(down, { 0: view(t, id, i), 3: view(t, id, i - 1), 4: gpu.linear })], g, g);
        }
      }
    }
    await paintBuildLayers(gpu, m, LAYER);
    // Material { layer u32, scale, bump, rough, tint(rgb, 금속), glow(rgb, 결), misc(f0, 얼룩, 세 방향, 비침) } = 64바이트
    const list = Object.values(MATERIALS);
    const data = new ArrayBuffer(list.length * 64);
    const f = new Float32Array(data), u = new Uint32Array(data);
    list.forEach((d, i) => {
      const o = i * 16;
      u[o] = LAYER[d.layer].id;
      f.set([d.scale ?? 1, d.bump ?? 1, d.rough ?? 1], o + 1);
      f.set([...(d.tint ?? [1, 1, 1]), d.metal ?? 0], o + 4);
      f.set([...(d.glow ?? [0, 0, 0]), d.glowGrain ?? 0], o + 8);
      f.set([d.f0 ?? 0.04, d.blot ?? 0.5, d.triplanar ? 1 : 0, d.through ?? 0], o + 12);
    });
    m.table = gpu.storage(new Uint8Array(data), 'materials');
    return m;
  }
}
