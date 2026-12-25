// 등에 걸친 망토의 겉을 잰다. 긴 머리칼은 이 표를 보고 망토 속에 묻히지 않게 그 위에 얹힌다(strand.wgsl의 over).
const COLS = 23, ROWS = 27, CELL = 0.02, X0 = -0.22, Y0 = 1.12; // 가슴 뼈의 쉬는 자리 좌표(m)로 등 뒤에 세운 격자
const LEAN = 0.9 * CELL, DIP = 1.3 * CELL; // 표는 이웃한 칸보다 위아래로 LEAN, 옆으로 DIP보다 더 몸 쪽으로 꺼지지 않는다. 그래서 머리칼이 깃을 비스듬히 타고 넘고, 깊은 주름은 건너뛴다
const LIFT = 0.05, BARE = -0.13; // 그렇게 건너뛰어도 실제 망토에서 LIFT(m)보다 멀어지지 않는다. 끝이 없으면 뛰기 시작해 망토가 비스듬히 날릴 때 목덜미의 머리칼까지 멀리 끌려 나온다. 망토가 없는 칸은 등의 자리 BARE에서 센다
const NONE = 1; // 망토가 없다. 몸 앞쪽이라 아무것도 밀지 않는다
const SPAN = COLS * ROWS, HEAD = 8;

/** 칸 수, 줄 수, 칸 크기, 첫 칸의 x와 y를 적고 그 뒤에 지금 장과 지난 장의 표를 잇는다. */
export const blank = () => { const d = new Float32Array(HEAD + SPAN * 2).fill(NONE); d.set([COLS, ROWS, CELL, X0, Y0, 0, 0, 0]); return d; };

/** 지금 장의 표를 지난 장의 자리에 옮긴다. */
export const keep = (table) => { table.copyWithin(HEAD + SPAN, HEAD, HEAD + SPAN); };

/** 망토(sim/cloth.js)의 겉을 out에 새로 잰다. m은 가슴 뼈의 행렬(3×4, 줄 먼저)이다. 겹친 자락은 가장 바깥 것을 남긴다. */
export function measure({ x, cols, rows }, m, out) {
  const now = out.subarray(HEAD, HEAD + SPAN); now.fill(NONE); const kk = m[2] * m[2] + m[6] * m[6] + m[10] * m[10], top = Math.min(rows, 18), P = new Float32Array(cols * top * 3);
  for (let i = 0; i < cols * top; i++) { const a = x[i * 3] - m[3], b = x[i * 3 + 1] - m[7], c = x[i * 3 + 2] - m[11]; for (let q = 0; q < 3; q++) P[i * 3 + q] = (m[q] * a + m[4 + q] * b + m[8 + q] * c) / kk; P[i * 3] = (P[i * 3] - X0) / CELL; P[i * 3 + 1] = (P[i * 3 + 1] - Y0) / CELL; }
  const face = (a, b, c) => {
    const ax = P[a * 3], ay = P[a * 3 + 1], bx = P[b * 3], by = P[b * 3 + 1], cx = P[c * 3], cy = P[c * 3 + 1], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(area) < 1e-6) return;
    const i1 = Math.min(COLS - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(ROWS - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= j1; j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
      const v = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / area, w = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / area; if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) continue;
      const z = P[a * 3 + 2] * (1 - v - w) + P[b * 3 + 2] * v + P[c * 3 + 2] * w, k = j * COLS + i; if (z < now[k]) now[k] = z;
    }
  };
  for (let j = 0; j < top - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; face(a, a + 1, a + cols); face(a + 1, a + cols + 1, a + cols); }
  const least = now.map((z) => (z === NONE ? BARE : z) - LIFT);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const k = j * COLS + i; if (i) now[k] = Math.min(now[k], now[k - 1] + DIP); if (j) now[k] = Math.min(now[k], now[k - COLS] + LEAN); }
  for (let j = ROWS - 1; j >= 0; j--) for (let i = COLS - 1; i >= 0; i--) { const k = j * COLS + i; if (i < COLS - 1) now[k] = Math.min(now[k], now[k + 1] + DIP); if (j < ROWS - 1) now[k] = Math.min(now[k], now[k + COLS] + LEAN); }
  for (let k = 0; k < SPAN; k++) now[k] = Math.max(now[k], least[k]);
}

/** 표에서 가슴 좌표 (x, y)의 망토 겉을 읽는다. strand.wgsl의 capeAt과 같다. */
export function read(table, x, y, old = 0) {
  const gx = Math.min(COLS - 1.001, Math.max(0, (x - X0) / CELL)), gy = Math.min(ROWS - 1.001, Math.max(0, (y - Y0) / CELL)), i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = HEAD + old * SPAN + j * COLS + i;
  return (table[k] * (1 - u) + table[k + 1] * u) * (1 - v) + (table[k + COLS] * (1 - u) + table[k + COLS + 1] * u) * v;
}
