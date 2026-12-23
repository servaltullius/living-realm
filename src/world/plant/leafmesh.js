// 잎 한 장의 삼각형. 열쇠는 잎 하나의 꼭짓점 수이고, 점의 자리는 plant.wgsl이 정한다(20 코앞, 7 가까이, 4 멀리).
const near = [0, 3, 2, 0, 2, 1, 17, 18, 19, 17, 19, 16];
for (let row = 0; row < 5; row++) { const l = row * 3 + 1, m = l + 1, r = l + 2; near.push(m, r, r + 3, m, r + 3, m + 3, l, m, m + 3, l, m + 3, l + 3); }
export const LEAF_TRIANGLES = { 20: near, 7: [0, 5, 1, 1, 5, 6, 1, 6, 2, 0, 1, 3, 1, 4, 3, 1, 2, 4], 4: [0, 1, 2, 0, 2, 3] };

/** 꼭짓점 points개짜리 모양을 count번 되풀이하는 삼각형 번호. */
export function repeat(one, points, count) {
  const n = one.length, out = new Uint32Array(count * n); for (let i = 0, o = 0; i < count; i++) for (let k = 0; k < n; k++) out[o++] = i * points + one[k]; return out;
}
