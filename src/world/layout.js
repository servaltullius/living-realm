// 첫 마을의 설계도. 집, 길, 물건, 사람이 다니는 길의 자리를 여기서만 정한다.
// 자리는 [x, z] 미터. 길은 남쪽(-z) 들머리에서 여관 마당을 지나 북쪽(+z) 호수로 간다. 해는 호수 쪽으로 진다.
// yaw는 세로축 회전(라디안)이고 건물의 앞면은 제 좌표의 +z다. yaw가 PI/2이면 앞이 +x를 본다.

const E = Math.PI / 2, W = -Math.PI / 2, S = Math.PI, N = 0;

export const SQUARE = { center: [3, 34], radius: 11 };
export const LAKE = { shoreZ: 100, level: -1.6 };

/** 길. width는 다져진 너비다. */
export const ROADS = [
  { id: 'main', width: 4.4, points: [[-10, -150], [-6, -95], [-3, -70], [2, -48], [3, -26], [-1, -6], [-2, 12], [2, 28], [4, 40], [6, 50], [12, 72], [16, 92], [17, 99]] },
  { id: 'west', width: 2.4, points: [[-2, 24], [-14, 19], [-28, 22], [-40, 34], [-62, 38]] },
  { id: 'east', width: 2.4, points: [[3, -28], [16, -31], [30, -30], [46, -36], [70, -44]] },
];

/**
 * 건물. w는 앞면 너비, d는 깊이, floors는 층수, roof는 'thatch' | 'shingle'.
 * lit는 저녁에 불이 켜지는 창의 비율, smoke는 굴뚝 연기.
 */
export const BUILDINGS = [
  { id: 'inn', kind: 'inn', at: [-14, 33], yaw: E, w: 16, d: 9, floors: 2, roof: 'shingle', lit: 0.9, smoke: true, seed: 1 },
  { id: 'h1', kind: 'house', at: [-8.8, -62], yaw: E + 0.06, w: 8, d: 6.5, floors: 1, roof: 'thatch', lit: 0.5, smoke: true, seed: 11 },
  { id: 'h2', kind: 'house', at: [10.2, -51], yaw: W + 0.05, w: 9, d: 6.5, floors: 1, roof: 'shingle', lit: 0.6, smoke: false, seed: 12 },
  { id: 'h3', kind: 'house', at: [-8.2, -38], yaw: E - 0.08, w: 7.5, d: 6, floors: 1, roof: 'thatch', lit: 0.4, smoke: true, seed: 13 },
  { id: 'h4', kind: 'house', at: [12, -13], yaw: W - 0.05, w: 9.5, d: 7, floors: 2, roof: 'shingle', lit: 0.6, smoke: true, seed: 14 },
  { id: 'h5', kind: 'house', at: [-10.4, -16], yaw: E + 0.04, w: 8.5, d: 6.5, floors: 1, roof: 'thatch', lit: 0.3, smoke: false, seed: 15 },
  { id: 'h6', kind: 'house', at: [-11.2, 6], yaw: E, w: 8, d: 6.5, floors: 2, roof: 'shingle', lit: 0.6, smoke: true, seed: 16 },
  { id: 'smithy', kind: 'smithy', at: [10, 9], yaw: W, w: 9, d: 7, floors: 1, roof: 'shingle', lit: 0.5, smoke: true, seed: 17 },
  { id: 'shop', kind: 'house', at: [18, 31], yaw: W, w: 10, d: 7, floors: 2, roof: 'shingle', lit: 0.7, smoke: false, seed: 18 },
  { id: 'h9', kind: 'house', at: [-7, 55], yaw: S + 0.1, w: 9, d: 6.5, floors: 1, roof: 'thatch', lit: 0.5, smoke: true, seed: 19 },
  { id: 'boat', kind: 'shed', at: [22, 84], yaw: W, w: 6, d: 5, floors: 1, roof: 'shingle', lit: 0, smoke: false, seed: 20 },
  { id: 'farm', kind: 'house', at: [-42, 24], yaw: N, w: 10, d: 7, floors: 1, roof: 'thatch', lit: 0.5, smoke: true, seed: 21 },
  { id: 'barn', kind: 'shed', at: [40, -44], yaw: N, w: 11, d: 8, floors: 1, roof: 'thatch', lit: 0, smoke: false, seed: 22 },
];

/** 길가 물건. 종류는 props.js가 안다. */
export const PROPS = [
  { kind: 'well', at: [6.5, 36], yaw: 0.4 },
  { kind: 'bench', at: [-7.6, 27.4], yaw: E }, { kind: 'bench', at: [-7.6, 38.6], yaw: E }, { kind: 'bench', at: [9.6, 41.4], yaw: S + 0.7 }, { kind: 'bench', at: [14.6, 90], yaw: N },
  { kind: 'table', at: [-6.2, 41.8], yaw: 0.1 },
  { kind: 'barrels', at: [-8.6, 24.2], yaw: 0.3 }, { kind: 'barrels', at: [13.6, 27], yaw: 1.2 }, { kind: 'barrels', at: [6.4, 5.2], yaw: 2.0 },
  { kind: 'crates', at: [13.2, 36.4], yaw: 0.2 }, { kind: 'crates', at: [-6.6, -58], yaw: 0.5 }, { kind: 'crates', at: [18.6, 80.6], yaw: 0.9 },
  { kind: 'cart', at: [8.8, 20.6], yaw: 2.2 }, { kind: 'cart', at: [-6.2, -30.4], yaw: 0.15 },
  { kind: 'woodpile', at: [-10.8, -56.6], yaw: E }, { kind: 'woodpile', at: [12.4, -6.9], yaw: 0 }, { kind: 'woodpile', at: [-11.6, 11.2], yaw: 0 },
  { kind: 'haystack', at: [35, -34], yaw: 0 }, { kind: 'haystack', at: [31.5, -37], yaw: 1 },
  { kind: 'signpost', at: [5.4, -23.6], yaw: 0.5 }, { kind: 'trough', at: [11.4, 24.6], yaw: 1.9 },
];
/** 울타리. 점을 이은 선을 따라 세운다. */
export const FENCES = [
  [[-5.2, -56.5], [-5.4, -50], [-12, -48.5], [-14, -56]], [[-4.2, -45], [-3.8, -33.2], [-12.4, -32.6]], [[6.4, -44.6], [6.6, -38], [16, -38.6], [17, -46]],
  [[-6.2, -10.6], [-6.4, -2.2], [-15, -1.8]], [[-32, 27], [-34, 44], [-52, 46]], [[24, -26], [48, -31]], [[24, -35], [34, -34.4]],
];
/** 등불. 'post'는 길가 기둥, 'wall'은 벽에 건 것. 밤이 되면 켜진다. */
export const LANTERNS = [
  { kind: 'post', at: [-3.6, -64] }, { kind: 'post', at: [5.6, -34] }, { kind: 'post', at: [-4.4, -9] }, { kind: 'post', at: [2.4, 15] },
  { kind: 'post', at: [9.6, 28.4] }, { kind: 'post', at: [-3.6, 43.4] }, { kind: 'post', at: [9.4, 57] }, { kind: 'post', at: [18.6, 93] },
];

/** 큰 나무. kind는 'oak' | 'birch' | 'maple' | 'pine'. 숲은 terrain/trees 쪽에서 따로 채운다. */
export const TREES = [
  { kind: 'oak', at: [11.6, 45.6], size: 1.25 }, { kind: 'maple', at: [-6.6, 14.6], size: 1.0 }, { kind: 'birch', at: [6.8, -4.4], size: 0.95 }, { kind: 'maple', at: [6.8, -33], size: 1.05 },
  { kind: 'birch', at: [-6.8, -26], size: 1.0 }, { kind: 'birch', at: [-8.6, -28.4], size: 0.85 }, { kind: 'oak', at: [9.4, -66], size: 1.15 }, { kind: 'maple', at: [-9.6, -74], size: 1.1 },
  { kind: 'maple', at: [-3.4, 66], size: 1.15 }, { kind: 'birch', at: [19.6, 68], size: 1.0 }, { kind: 'birch', at: [8.6, 84], size: 0.9 }, { kind: 'oak', at: [-24, 12], size: 1.2 }, { kind: 'maple', at: [23, 14], size: 1.05 }, { kind: 'oak', at: [26, -20], size: 1.1 },
];

/** 지나가는 사람의 눈길을 끄는 곳. [x, 땅에서의 높이, z] */
export const SIGHTS = [
  [-9, 6.5, 33], [-9, 2.6, 30], [6.5, 1.2, 36], [5.5, 2.2, 9], [13, 5, 31], [11.6, 6, 45.6], [40, 8, 200], [22, 2.5, 84], [17, 0.6, 108], [-6.6, 5, 14.6], [6.8, 4, -4.4], [7, 5, -13], [-6.4, 2, -16], [-7, 4, 6], [6.8, 5, -33],
  [-6.8, 4, -26], [-6.2, 1.2, -30.4], [6, 2.4, -51], [-5, 2.2, -38], [-5, 2.4, -62], [5.4, 2, -23.6], [-7, 2.6, 52], [-3.4, 5, 66], [8.8, 1, 20.6], [-24, 6, 12], [35, 1.4, -34],
];

const wrap = (b, x, z) => { const dx = x - b.at[0], dz = z - b.at[1], c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
/** 세계 자리를 건물 좌표로. 돌려주는 값은 [너비 방향, 앞쪽]. */
export const toBuilding = wrap;
/** 건물 좌표를 세계 자리로. */
export const fromBuilding = (b, lx, lz) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.at[0] + lx * c + lz * s, b.at[1] - lx * s + lz * c]; };

/** 점에서 길까지의 거리와 길의 너비, 가장 가까운 길 위의 점. */
export function nearestRoad(x, z) {
  let best = { d: 1e9, width: 0, at: [0, 0], id: '' };
  for (const r of ROADS) for (let i = 0; i < r.points.length - 1; i++) {
    const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1]; const vx = bx - ax, vz = bz - az; const t = Math.min(1, Math.max(0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); const px = ax + vx * t, pz = az + vz * t; const d = Math.hypot(x - px, z - pz);
    if (d - r.width / 2 < best.d - best.width / 2) best = { d, width: r.width, at: [px, pz], id: r.id };
  }
  return best;
}
