// 잎 한 장의 삼각형. 열쇠는 잎 하나의 꼭짓점 수이고, 점의 자리는 plant.wgsl의 leafPoint가 정한다(38 코앞, 11 가까이, 4 멀리).
// 38: 0 밑동, 가로줄 열둘(왼쪽, 가운데, 오른쪽), 37 끝. 11: 0 밑동, 1 가운데, 오른쪽과 왼쪽을 번갈아 네 쌍, 10 끝.
const ROWS = 12, near = [0, 3, 2, 0, 2, 1], last = ROWS * 3 - 2;
for (let row = 0; row < ROWS - 1; row++) { const l = row * 3 + 1, m = l + 1, r = l + 2; near.push(m, r, r + 3, m, r + 3, m + 3, l, m, l + 3, m, m + 3, l + 3); }
near.push(last + 1, last + 2, last + 3, last + 1, last + 3, last);
const fan = []; for (let i = 0; i < 10; i += 2) fan.push(1, i, i + 2, 1, i < 8 ? i + 3 : 10, i && i + 1);
export const LEAF_TRIANGLES = { 38: near, 11: fan, 4: [0, 1, 2, 0, 2, 3] };

/** 꼭짓점 points개짜리 모양을 count번 되풀이하는 삼각형 번호. */
export function repeat(one, points, count) {
  const n = one.length, out = new Uint32Array(count * n); for (let i = 0, o = 0; i < count; i++) for (let k = 0; k < n; k++) out[o++] = i * points + one[k]; return out;
}
