// 천. 알갱이를 격자로 놓고 실로 이어 당긴다(XPBD). 몸은 캡슐 여러 개로 어림해 천을 밀어낸다.
// 자리는 모두 세계 좌표(m)다. 화면에는 cloth.wgsl이 알갱이 사이를 매끄러운 곡면으로 이어 그린다.
import { clamp } from '../core/math.js';

const STEP = 1 / 420; // 한 번에 나아가는 시간. 단단함이 이 값에 맞춰져 있다
const LONGEST = 1 / 120; // 멀리서 성기게 계산해도 한 번에 이보다 오래 나아가지 않는다. 더 길면 다리가 천을 지나쳐 치마가 걸린다
const MOST = 24; // 한 프레임에 나아가는 횟수의 끝. 느린 화면(1/20초)까지 촘촘함을 지킨다
const GRAVITY = 9.8;
const BEYOND = 0.16; // 손을 넘어간 천을 이만큼까지 붙잡아 되돌린다(m)
const CALM = 2; // 망토 속의 마찰(1/초). 어깨가 가는 빠르기에서 벗어난 흔들림이 이만큼씩 잦아든다. 없으면 달리며 뒤로 치는 팔꿈치가 자락을 양옆으로 번갈아 튕긴다. 치마는 다리에 눌려 스스로 잦아들어 쓰지 않는다
const ASTRIDE = 2.5, OVER = 0.010; // 이웃한 두 알갱이가 이 배보다 벌어져 다리를 끼고 있으면, 한 번 나아갈 때마다 이만큼(m) 다리 너머로 넘겨 준다. 앉은 허벅지에 팽팽하게 걸친 자락은 2.5배를 넘지 않는다

/** 천을 미는 몸. 끝점 둘과 반지름 둘을 가진 캡슐들이며, 지난 프레임의 자리도 함께 둔다. */
export class Body {
  /** solid 앞에서부터 이만큼이 몸통과 다리다. 나머지는 옷 밖에 있는 손과 짐이라, 천을 처음 늘어뜨릴 때는 따지지 않는다. */
  constructor(count, solid = count) { this.count = this.own = count; this.solid = solid; this.now = new Float32Array((count + 1) * 8); this.before = new Float32Array((count + 1) * 8); this.load = null; }
  /** 새 자리를 쓰기 전에 부른다. */
  turn() { [this.now, this.before] = [this.before, this.now]; }
  set(i, a, b, ra, rb) { const d = this.now, o = i * 8; d[o] = a[0]; d[o + 1] = a[1]; d[o + 2] = a[2]; d[o + 3] = ra; d[o + 4] = b[0]; d[o + 5] = b[1]; d[o + 6] = b[2]; d[o + 7] = rb; }
  /** 손에 든 짐을 맨 뒤에 놓는다. 없으면 null이다. 새로 든 짐은 지난 자리도 지금 자리로 맞춘다. */
  bear(load) {
    this.count = this.own + (load ? 1 : 0); if (load) { const o = this.own * 8; this.set(this.own, ...load.bulk); if (load !== this.load) this.before.set(this.now.subarray(o, o + 8), o); } this.load = load;
  }
  /** 손과 짐마다 가장 가까운 다리나 몸통 쪽 방향. 천은 언제나 손보다 그쪽에 머문다. */
  inward() {
    const d = this.now, out = (this.toward ??= new Float32Array(this.now.length)); for (let c = this.solid * 8; c < this.count * 8; c += 8) {
      const x = (d[c] + d[c + 4]) / 2, y = (d[c + 1] + d[c + 5]) / 2, z = (d[c + 2] + d[c + 6]) / 2; let best = Infinity;
      for (let o = 0; o < this.solid * 8; o += 8) { const bx = d[o + 4] - d[o], by = d[o + 5] - d[o + 1], bz = d[o + 6] - d[o + 2], t = Math.min(1, Math.max(0, ((x - d[o]) * bx + (y - d[o + 1]) * by + (z - d[o + 2]) * bz) / (bx * bx + by * by + bz * bz || 1))), dx = d[o] + bx * t - x, dy = d[o + 1] + by * t - y, dz = d[o + 2] + bz * t - z, l = Math.hypot(dx, dy, dz) || 1, far = l - d[o + 3] - (d[o + 7] - d[o + 3]) * t; if (far < best) { best = far; out[c] = dx / l; out[c + 1] = dy / l; out[c + 2] = dz / l; } }
    }
    return out;
  }
  /** 점에서 몸통과 다리까지의 거리. 안이면 음수다. */
  distance(x, y, z) {
    const d = this.now; let best = Infinity; for (let o = 0; o < this.solid * 8; o += 8) { const ax = d[o], ay = d[o + 1], az = d[o + 2], bx = d[o + 4] - ax, by = d[o + 5] - ay, bz = d[o + 6] - az, t = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz || 1))); best = Math.min(best, Math.hypot(x - ax - bx * t, y - ay - by * t, z - az - bz * t) - d[o + 3] - (d[o + 7] - d[o + 3]) * t); }
    return best;
  }
}

/**
 * 안에 입은 치마의 겉면. 허리에서 내려다본 방향(BINS)과 높이(ROWS)마다 치마가 얼마나 벌어져 있는지 적어 두고,
 * 그 위에 걸친 망토가 이보다 안으로 들어가지 않게 한다.
 */
export class Shell {
  constructor() { this.r = new Float32Array(BINS * ROWS); this.cx = new Float32Array(ROWS); this.cz = new Float32Array(ROWS); this.top = this.bottom = 0; }
  fit({ x, cols, rows, count }) {
    const { r, cx, cz } = this; let top = -1e9, bottom = 1e9; for (let i = 0; i < count; i++) { const y = x[i * 3 + 1]; if (y > top) top = y; if (y < bottom) bottom = y; } this.top = top; this.bottom = bottom; const up = (ROWS - 1) / Math.max(0.05, top - bottom);
    // 높이마다의 한가운데는 치마 한 줄의 평균 자리를 이어 구한다
    const my = [], mx = [], mz = []; for (let j = 0; j < rows; j++) { let a = 0, b = 0, c = 0; for (let i = 0; i < cols; i++) { const o = (i + j * cols) * 3; a += x[o]; b += x[o + 1]; c += x[o + 2]; } mx.push(a / cols); my.push(b / cols); mz.push(c / cols); }
    for (let k = 0; k < ROWS; k++) { const y = top - k / up; let j = 0; while (j < rows - 2 && my[j + 1] > y) j++; const t = clamp((my[j] - y) / Math.max(1e-4, my[j] - my[j + 1]), 0, 1); cx[k] = mx[j] + (mx[j + 1] - mx[j]) * t; cz[k] = mz[j] + (mz[j + 1] - mz[j]) * t; }
    r.fill(0); const put = (px, py, pz) => { const k = clamp(Math.round((top - py) * up), 0, ROWS - 1), dx = px - cx[k], dz = pz - cz[k], b = Math.round((Math.atan2(dx, dz) / TAU + 1) * BINS) % BINS, o = k * BINS + b, d = Math.hypot(dx, dz); if (d > r[o]) r[o] = d; };
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols; i++) { const a = (i + j * cols) * 3, b = ((i + 1) % cols + j * cols) * 3, c = a + cols * 3, d = b + cols * 3; for (let v = 0; v < 4; v++) for (let u = 0; u < 3; u++) { const s = u / 3, t = v / 4, A = (1 - s) * (1 - t), B = s * (1 - t), C = (1 - s) * t, D = s * t; put(x[a] * A + x[b] * B + x[c] * C + x[d] * D, x[a + 1] * A + x[b + 1] * B + x[c + 1] * C + x[d + 1] * D, x[a + 2] * A + x[b + 2] * B + x[c + 2] * C + x[d + 2] * D); } }
    for (let k = 0; k < ROWS; k++) for (let b = 0; b < BINS; b++) if (!r[k * BINS + b]) r[k * BINS + b] = Math.max(r[k * BINS + (b + 1) % BINS], r[k * BINS + (b + BINS - 1) % BINS], k ? r[(k - 1) * BINS + b] : 0);
  }
  /** 알갱이 o가 치마 속에 들어갔으면 바깥으로 옮긴다. */
  push(x, o, gap) {
    const y = x[o + 1]; if (y > this.top || y < this.bottom - 0.05) return; const k = clamp((this.top - y) / Math.max(0.05, this.top - this.bottom), 0, 1) * (ROWS - 1), k0 = Math.min(ROWS - 2, Math.floor(k)), t = k - k0; const cx = this.cx[k0] + (this.cx[k0 + 1] - this.cx[k0]) * t, cz = this.cz[k0] + (this.cz[k0 + 1] - this.cz[k0]) * t; const dx = x[o] - cx, dz = x[o + 2] - cz, d = Math.hypot(dx, dz) + 1e-6; if (d > 0.6) return;
    const a = (Math.atan2(dx, dz) / TAU + 1) * BINS, b0 = Math.floor(a) % BINS, b1 = (b0 + 1) % BINS, f = a - Math.floor(a), r = this.r, p = k0 * BINS, q = p + BINS; const want = ((r[p + b0] * (1 - f) + r[p + b1] * f) * (1 - t) + (r[q + b0] * (1 - f) + r[q + b1] * f) * t) + gap * clamp((this.top - y) / 0.06, 0, 1); if (d >= want) return; const s = Math.min(want - d, 0.03) / d; x[o] += dx * s; x[o + 2] += dz * s;
  }
}
const BINS = 48, ROWS = 14, TAU = Math.PI * 2;
const FOLD = 0.013; // 접힌 두 자락 사이의 틈(m)

export class Cloth {
  /**
   * cols × rows 알갱이. 첫 줄은 몸에 꿰여 있다.
   * width(t): 위에서 t(0..1)만큼 내려온 줄의 옷감 폭(m), length: 세로 길이(m), wrap: 좌우가 이어진 치마인가
   * stiff: 접힘에 버티는 정도, weight: 옷감 무게(kg/m²), folds: 접힌 자락끼리 부딪히는가, facing: 앞섶 안쪽에 심을 대어 가장자리가 등 쪽으로 말리지 않게 하는가
   * drop(i): 꿰인 자리가 가장 높은 칸보다 낮은 만큼(m). 그 칸은 그만큼 짧게 재단해 밑단의 높이를 맞춘다
   * slits: 위에서 아래로 트인 자리 [칸, 양옆 칸 수]. 화소로 잘라 낼 뿐 실은 이어져 있어, part로 벌려 준다
   * spread(t): 두꺼운 옷감이 뻣뻣해서 그 줄의 양옆이 이보다(m) 가까이 모이지 않는 너비. 없으면 팔에 밀린 망토가 등 가운데로 모여 띠처럼 된다
   */
  constructor({ cols, rows, width, length, wrap = false, stiff = 1, weight = 0.55, margin = 0.008, folds = false, facing = false, spread = null, slits = [], drop = () => 0 }) {
    Object.assign(this, { cols, rows, wrap, length, margin, width }); const n = (this.count = cols * rows);
    this.x = new Float32Array(n * 3); this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.pins = new Float32Array(cols * 3); this.pinsBefore = new Float32Array(cols * 3); this.drag = 1 / weight; this.ready = false; this.coarse = 1; // coarse: 멀리 있을 때 계산을 몇 배 성기게 하나
    this.touched = new Int32Array(n); this.touch = new Float32Array(n * 6); this.beat = 0; // touch: 이번 걸음에 알갱이를 민 몸의 방향과, 그 몸을 따라 끌려간 만큼
    const hang = Array.from({ length: cols }, (_, i) => (length - drop(i)) / (rows - 1)), deep = (q) => drop(q % cols) + Math.floor(q / cols) * hang[q % cols], across = (a, b, w) => Math.hypot(deep(b) - deep(a), w), gaps = wrap ? cols : cols - 1; const w = (j) => width(j / (rows - 1)) / gaps; const A = [], B = [], R = [], C = []; const at = (i, j) => (wrap ? (i + cols) % cols : i) + j * cols;
    const link = (a, b, r, c) => { A.push(a); B.push(b); R.push(r); C.push(c / (STEP * STEP)); }; const inside = (i) => wrap || (i >= 0 && i < cols);
    // 같은 줄끼리 모아 두면 앞에서부터 차례로 풀 때 빨리 수렴한다
    for (let j = 1; j < rows; j++) for (let i = 0; i < cols; i++) link(at(i, j - 1), at(i, j), hang[i], 0);
    for (let j = 1; j < rows; j++) for (let i = 0; i < gaps; i++) link(at(i, j), at(i + 1, j), across(at(i, j), at(i + 1, j), w(j)), 2e-7);
    for (let j = 1; j < rows; j++) for (let i = 0; i < cols; i++) for (const s of [-1, 1]) if (inside(i + s)) link(at(i, j - 1), at(i + s, j), across(at(i, j - 1), at(i + s, j), (w(j) + w(j - 1)) / 2), 1.6e-5);
    for (let j = 2; j < rows; j++) for (let i = 0; i < cols; i++) link(at(i, j - 2), at(i, j), 2 * hang[i], 1.2e-4 / stiff);
    for (let j = 1; j < rows; j++) for (let i = 0; i < cols; i++) if (inside(i + 2)) link(at(i, j), at(i + 2, j), across(at(i, j), at(i + 2, j), 2 * w(j)), 2.2e-4 / stiff);
    this.struts = []; if (facing) for (let j = 2; j < rows; j++) for (const [n, k] of [[3, 0.86], [6, 0.76], [9, 0.62]]) for (const [i, m] of [[0, n], [cols - 1, cols - 1 - n]]) this.struts.push([at(i, j) * 3, at(m, j) * 3, n * w(j) * k]); // [가장자리, 안쪽, 이보다 가까워지지 않는 거리]
    this.spreads = []; if (spread) for (let j = 2; j < rows; j++) for (const [n, k] of [[1, 1], [5, 0.80], [10, 0.52]]) this.spreads.push([at(n, j) * 3, at(cols - 1 - n, j) * 3, spread(j / (rows - 1)) * k]);
    this.a = new Int32Array(A.map((q) => q * 3)); this.b = new Int32Array(B.map((q) => q * 3)); this.rest = new Float32Array(R); this.soft = new Float32Array(C); this.links = A.length; this.hang = hang;
    this.parted = 0; this.loose = []; for (const [c, half] of slits) { const near = (q) => Math.abs(((q % cols) - c + cols * 1.5) % cols - cols / 2) <= half; for (let k = 0; k < this.links; k++) if (A[k] % cols !== B[k] % cols && near(A[k]) && near(B[k])) { const up = deep(B[k]) - deep(A[k]); this.loose.push({ k, up, across: Math.sqrt(R[k] ** 2 - up * up), low: Math.floor(B[k] / cols) / (rows - 1) }); } }
    this.near = new Int32Array(n * 24); this.folds = folds; if (folds) { this.foldPair = new Int32Array(n * 24); this.foldNormal = new Float32Array(n * 36); this.normal = new Float32Array(n * 3); this.head = new Int32Array(4096); this.next = new Int32Array(n); }
  }
  /** 트인 자리를 가로지르는 실을 밑단에서 open배만큼 더 길게 풀어 준다. 0이면 처음 길이로 돌아간다. */
  part(open) {
    if (Math.abs(open - this.parted) < 0.01) return; this.parted = open; for (const { k, up, across, low } of this.loose) this.rest[k] = Math.hypot(up, across * (1 + open * low));
  }
  setPin(i, p) { const o = i * 3; this.pins[o] = p[0]; this.pins[o + 1] = p[1]; this.pins[o + 2] = p[2]; }
  turn() { [this.pins, this.pinsBefore] = [this.pinsBefore, this.pins]; }

  /** 꿰인 줄에서 ledge(m)만큼 옆으로 나갔다가 아래로 늘어뜨려 놓는다. out(i)는 그 칸이 벌어지는 수평 방향이다. body를 주면 몸을 두르는 천이 다리 뒤로 끼지 않도록 몸 밖으로 밀어낸 자리에서 시작한다. */
  drape(out, ledge, body = null) {
    const { cols, rows, x, pins, hang } = this; for (let i = 0; i < cols; i++) { const d = out(i); for (let j = 0; j < rows; j++) { const o = (i + j * cols) * 3, s = j * hang[i], side = Math.min(s, ledge * 1.5); x[o] = pins[i * 3] + d[0] * side; x[o + 1] = pins[i * 3 + 1] - Math.max(0, s - ledge); x[o + 2] = pins[i * 3 + 2] + d[2] * side; } }
    if (body) {
      let cx = 0, cz = 0; for (let i = 0; i < cols; i++) { cx += pins[i * 3] / cols; cz += pins[i * 3 + 2] / cols; }
      for (let o = cols * 3; o < x.length; o += 3) { const dx = x[o] - cx, dz = x[o + 2] - cz, r = Math.hypot(dx, dz) || 1; let far = r; for (let q = r; q < r + 0.45; q += 0.015) if (body.distance(cx + (dx / r) * q, x[o + 1], cz + (dz / r) * q) < 0.01) far = q + 0.015; x[o] = cx + (dx / r) * far; x[o + 2] = cz + (dz / r) * far; }
    }
    this.v.fill(0); this.pinsBefore.set(pins); this.p.set(x); this.ready = true;
  }

  /** 옷감 위에서는 멀지만 공간에서는 가까운 알갱이 짝을 찾는다. 짝마다 어느 쪽에 있었는지를 함께 적는다. */
  findFolds() {
    const { x, normal: N, cols, count, head, next, foldPair, foldNormal } = this, C = 1 / 0.05, R2 = 0.046 ** 2; const cell = (a, b, c) => ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) & 4095; head.fill(-1); let m = 0; const limit = foldPair.length / 2;
    for (let i = cols; i < count; i++) { const a = Math.floor(x[i * 3] * C), b = Math.floor(x[i * 3 + 1] * C), c = Math.floor(x[i * 3 + 2] * C);
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) for (let j = head[cell(a + da, b + db, c + dc)]; j >= 0; j = next[j]) {
        const dx = x[i * 3] - x[j * 3], dy = x[i * 3 + 1] - x[j * 3 + 1], dz = x[i * 3 + 2] - x[j * 3 + 2]; if (dx * dx + dy * dy + dz * dz > R2 || Math.abs((i % cols) - (j % cols)) < 4 && Math.abs(Math.floor(i / cols) - Math.floor(j / cols)) < 3 || m >= limit) continue;
        let nx = N[j * 3], ny = N[j * 3 + 1], nz = N[j * 3 + 2]; const s = nx * N[i * 3] + ny * N[i * 3 + 1] + nz * N[i * 3 + 2] < 0 ? -1 : 1; nx += s * N[i * 3]; ny += s * N[i * 3 + 1]; nz += s * N[i * 3 + 2]; const l = (dx * nx + dy * ny + dz * nz < 0 ? -1 : 1) * (Math.hypot(nx, ny, nz) || 1); foldPair[m * 2] = i * 3; foldPair[m * 2 + 1] = j * 3; foldNormal[m * 3] = nx / l; foldNormal[m * 3 + 1] = ny / l; foldNormal[m * 3 + 2] = nz / l; m++;
      }
      const k = cell(a, b, c); next[i] = head[k]; head[k] = i;
    }
    return m;
  }

  /**
   * 다리 하나를 양옆에서 끼고 벌어진 이웃 알갱이 짝을 찾는다. 계단에서 무릎을 높이 들 때 치마가 이렇게 갈라지면, 서로 당기는 힘이 다리에 막혀 스스로 풀리지 못한다.
   * 짝마다 [알갱이, 알갱이, 다리를 넘어갈 방향]을 돌려준다.
   */
  findAstride(body) {
    const { x, a, b, rest, cols, rows, pins } = this, d = body.now, found = [], first = (rows - 1) * cols; let cx = 0, cz = 0; for (let i = 0; i < cols * 3; i += 3) { cx += pins[i] / cols; cz += pins[i + 2] / cols; }
    for (let k = first; k < first * 2; k++) { // 옆으로 이은 실
      const i = a[k], j = b[k], lx = x[j] - x[i], ly = x[j + 1] - x[i + 1], lz = x[j + 2] - x[i + 2]; if (lx * lx + ly * ly + lz * lz < (ASTRIDE * rest[k]) ** 2) continue;
      const mx = x[i] + lx / 2, my = x[i + 1] + ly / 2, mz = x[i + 2] + lz / 2; for (let o = 0; o < body.solid * 8; o += 8) {
        const bx = d[o + 4] - d[o], by = d[o + 5] - d[o + 1], bz = d[o + 6] - d[o + 2], n = Math.hypot(bx, by, bz) || 1, s = clamp(((mx - d[o]) * bx + (my - d[o + 1]) * by + (mz - d[o + 2]) * bz) / (n * n), 0, 1); if (Math.hypot(mx - d[o] - bx * s, my - d[o + 1] - by * s, mz - d[o + 2] - bz * s) > d[o + 3] + (d[o + 7] - d[o + 3]) * s) continue;
        // 곧게 선 다리의 바깥쪽을 다리가 돌아간 만큼 돌린다. 허벅지를 들면 앞자락은 위로, 뒷자락은 아래로 넘어간다
        const c = i % (cols * 3), px = pins[c] - cx, pz = pins[c + 2] - cz, turn = (px * bx + pz * bz) / (n - by + 1e-9), ox = px - turn * bx / n, oy = turn * (1 - by / n), oz = pz - turn * bz / n;
        const nx = by * lz - bz * ly, ny = bz * lx - bx * lz, nz = bx * ly - by * lx, l = (nx * ox + ny * oy + nz * oz < 0 ? -1 : 1) * (Math.hypot(nx, ny, nz) || 1); found.push([i, j, nx / l * OVER, ny / l * OVER, nz / l * OVER]); break;
      }
    }
    return found;
  }

  /** dt만큼 움직인다. wind(x, y, z, out)는 그 자리의 바람(m/s), floor(x, z)는 땅 높이, shell은 안에 입은 치마의 겉면이다. */
  step(dt, body, wind, floor, shell = null) {
    const { x, p, v, a, b, rest, soft, links, cols, count, near, touched, touch } = this; const steps = clamp(Math.ceil(dt / Math.min(STEP * this.coarse, LONGEST) - 0.01), 1, MOST), h = dt / steps, ih = 1 / h, scale = (STEP * STEP) / (h * h); const n3 = count * 3, free = cols * 3; const now = body.now, was = body.before;
    // 이번 프레임에 닿을 만한 알갱이와 캡슐만 고른다. 알갱이는 아직 지난 자리에 있으므로 몸이 지나온 자리까지 살핀다
    let pairs = 0; const M = this.margin, hands = body.solid * 8, toward = body.solid < body.count ? body.inward() : null; for (let k = 0; k < body.count; k++) { // 손을 먼저, 몸을 나중에 본다. 거꾸로면 손이 천을 몸속으로 밀어 넣어 안에 입은 바지가 드러난다
      const c = (k + body.solid) % body.count, o = c * 8; const mx = Math.min(now[o], now[o + 4], was[o], was[o + 4]), Mx = Math.max(now[o], now[o + 4], was[o], was[o + 4]), my = Math.min(now[o + 1], now[o + 5], was[o + 1], was[o + 5]), My = Math.max(now[o + 1], now[o + 5], was[o + 1], was[o + 5]), mz = Math.min(now[o + 2], now[o + 6], was[o + 2], was[o + 6]), Mz = Math.max(now[o + 2], now[o + 6], was[o + 2], was[o + 6]), r = Math.max(now[o + 3], now[o + 7]) + M + (c < body.solid ? 0.07 : BEYOND);
      for (let i = free; i < n3; i += 3) if (x[i] > mx - r && x[i] < Mx + r && x[i + 1] > my - r && x[i + 1] < My + r && x[i + 2] > mz - r && x[i + 2] < Mz + r && pairs < near.length - 1) { near[pairs++] = i; near[pairs++] = o; }
    }
    // 바람은 천의 면을 민다. 면의 방향은 프레임마다 한 번만 잰다
    const f = (this.force ??= new Float32Array(n3)), g = [0, 0, 0]; for (let j = 1; j < this.rows; j++) for (let i = 0; i < cols; i++) {
      const o = (i + j * cols) * 3, l = (this.wrap ? (i + cols - 1) % cols : Math.max(0, i - 1)) + j * cols, r = (this.wrap ? (i + 1) % cols : Math.min(cols - 1, i + 1)) + j * cols, u = o - free, d = j < this.rows - 1 ? o + free : o; const ax = x[r * 3] - x[l * 3], ay = x[r * 3 + 1] - x[l * 3 + 1], az = x[r * 3 + 2] - x[l * 3 + 2], bx = x[d] - x[u], by = x[d + 1] - x[u + 1], bz = x[d + 2] - x[u + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len; if (this.folds) { this.normal[o] = nx; this.normal[o + 1] = ny; this.normal[o + 2] = nz; } wind(x[o], x[o + 1], x[o + 2], g); const rx = g[0] - v[o], ry = g[1] - v[o + 1], rz = g[2] - v[o + 2]; const s = (rx * nx + ry * ny + rz * nz) * 1.15 * this.drag, t = 0.10 * this.drag; f[o] = nx * s + rx * t; f[o + 1] = ny * s + ry * t; f[o + 2] = nz * s + rz * t;
    }
    const e = free - 3, ux = this.pins[e] - this.pins[0], uz = this.pins[e + 2] - this.pins[2], ul = Math.hypot(ux, uz) || 1, sx = ux / ul, sz = uz / ul; // 꿰인 줄이 뻗은 옆 방향
    const astride = this.wrap ? this.findAstride(body) : [];
    const folds = this.folds ? this.findFolds() : 0, fa = this.foldPair, fn = this.foldNormal; const keep = Math.exp(-0.9 * h), grip = 0.30;
    const calm = this.wrap ? 0 : 1 - Math.exp(-CALM * h), go = [0, 0, 0]; if (calm) for (let i = 0; i < free; i++) go[i % 3] += (this.pins[i] - this.pinsBefore[i]) / (cols * dt); // 꿰인 줄이 가는 빠르기
    for (let q = 1; q <= steps; q++) {
      const t = q / steps, u = 1 - t; for (let i = 0; i < free; i++) { p[i] = x[i]; x[i] = this.pinsBefore[i] * u + this.pins[i] * t; }
      if (calm) for (let i = free; i < n3; i++) v[i] += (go[i % 3] - v[i]) * calm;
      for (let i = free; i < n3; i += 3) { v[i] = (v[i] + f[i] * h) * keep; v[i + 1] = (v[i + 1] + (f[i + 1] - GRAVITY) * h) * keep; v[i + 2] = (v[i + 2] + f[i + 2] * h) * keep; p[i] = x[i]; p[i + 1] = x[i + 1]; p[i + 2] = x[i + 2]; x[i] += v[i] * h; x[i + 1] += v[i + 1] * h; x[i + 2] += v[i + 2] * h; }
      for (let k = 0; k < links; k++) {
        const i = a[k], j = b[k]; const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2]; const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; const wi = i < free ? 0 : 1, c = (l - rest[k]) / (l * (wi + 1 + soft[k] * scale)); x[i] += dx * c * wi; x[i + 1] += dy * c * wi; x[i + 2] += dz * c * wi; x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c;
      }
      for (const [i, j, least] of this.struts) { const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; if (l >= least) continue; const c = (l - least) / l * 0.10; x[i] += dx * c; x[i + 1] += dy * c; x[i + 2] += dz * c; x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c; }
      for (const [i, j, least] of this.spreads) { const s = (x[j] - x[i]) * sx + (x[j + 2] - x[i + 2]) * sz; if (s >= least) continue; const c = (least - s) * 0.03; x[i] -= sx * c; x[i + 2] -= sz * c; x[j] += sx * c; x[j + 2] += sz * c; }
      for (const [i, j, nx, ny, nz] of astride) for (const o of [i, j]) { x[o] += nx; x[o + 1] += ny; x[o + 2] += nz; }
      this.beat = (this.beat + 1) | 0; for (let k = 0; k < pairs; k += 2) {
        const i = near[k], o = near[k + 1]; const ax = was[o] * u + now[o] * t, ay = was[o + 1] * u + now[o + 1] * t, az = was[o + 2] * u + now[o + 2] * t; const bx = was[o + 4] * u + now[o + 4] * t - ax, by = was[o + 5] * u + now[o + 5] * t - ay, bz = was[o + 6] * u + now[o + 6] * t - az; const qx = x[i] - ax, qy = x[i + 1] - ay, qz = x[i + 2] - az;
        let s = (qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz + 1e-9); s = s < 0 ? 0 : s > 1 ? 1 : s; const r = now[o + 3] + (now[o + 7] - now[o + 3]) * s + M; const nx = qx - bx * s, ny = qy - by * s, nz = qz - bz * s, d2 = nx * nx + ny * ny + nz * nz; if (o >= hands) { // 손은 옷자락 밖에 있다. 손 밖으로 넘어간 천도 안쪽으로 되돌린다
          const tx = toward[o], ty = toward[o + 1], tz = toward[o + 2], side = nx * tx + ny * ty + nz * tz, off = d2 - side * side; if (off >= r * r || side < -BEYOND) continue; const push = Math.min(Math.sqrt(r * r - off) - side, 0.02); if (push > 0) { x[i] += tx * push; x[i + 1] += ty * push; x[i + 2] += tz * push; } continue;
        }
        if (d2 >= r * r) continue; const d = Math.sqrt(d2) + 1e-9, k1 = (r - d) / d, g = i / 3, h6 = g * 6;
        // 엇갈려 지나는 두 다리 사이에 낀 천은 둘의 한가운데 두고 어느 쪽도 따라가지 않는다. 저마다 끌고 가게 두면 단이 길게 늘어난다
        if (touched[g] === this.beat && (touch[h6] * nx + touch[h6 + 1] * ny + touch[h6 + 2] * nz) < -0.3 * d) { x[i] += nx * k1 * 0.5 + touch[h6 + 3]; x[i + 1] += ny * k1 * 0.5 + touch[h6 + 4]; x[i + 2] += nz * k1 * 0.5 + touch[h6 + 5]; touch[h6 + 3] = touch[h6 + 4] = touch[h6 + 5] = 0; continue; }
        x[i] += nx * k1; x[i + 1] += ny * k1; x[i + 2] += nz * k1;
        // 닿은 자리에서는 몸을 따라간다
        const m = 1 / steps, w = 1 - s; const cx = ((now[o] - was[o]) * w + (now[o + 4] - was[o + 4]) * s) * m, cy = ((now[o + 1] - was[o + 1]) * w + (now[o + 5] - was[o + 5]) * s) * m, cz = ((now[o + 2] - was[o + 2]) * w + (now[o + 6] - was[o + 6]) * s) * m; const ex = x[i] - p[i] - cx, ey = x[i + 1] - p[i + 1] - cy, ez = x[i + 2] - p[i + 2] - cz, en = (ex * nx + ey * ny + ez * nz) / d2; const gx = (ex - nx * en) * grip, gy = (ey - ny * en) * grip, gz = (ez - nz * en) * grip; x[i] -= gx; x[i + 1] -= gy; x[i + 2] -= gz; touched[g] = this.beat; touch[h6] = nx / d; touch[h6 + 1] = ny / d; touch[h6 + 2] = nz / d; touch[h6 + 3] = gx; touch[h6 + 4] = gy; touch[h6 + 5] = gz;
      }
      if (shell) for (let i = free; i < n3; i += 3) shell.push(x, i, 0.014);
      for (let k = 0; k < folds; k++) { // 접혀 겹친 자락은 처음 있던 쪽에 머문다
        const i = fa[k * 2], j = fa[k * 2 + 1], nx = fn[k * 3], ny = fn[k * 3 + 1], nz = fn[k * 3 + 2], dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2]; const d = dx * nx + dy * ny + dz * nz; if (d >= FOLD || dx * dx + dy * dy + dz * dz - d * d > 0.0012) continue; const s = Math.min(FOLD - d, 0.012) * 0.5; x[i] += nx * s; x[i + 1] += ny * s; x[i + 2] += nz * s; x[j] -= nx * s; x[j + 1] -= ny * s; x[j + 2] -= nz * s;
      }
      for (let i = free; i < n3; i++) { let s = (x[i] - p[i]) * ih; v[i] = s > 14 ? 14 : s < -14 ? -14 : s; }
    }
    const low = n3 - free * Math.ceil(this.rows * 0.35); for (let i = Math.max(free, low); i < n3; i += 3) { const y = floor(x[i], x[i + 2]) + 0.012; if (x[i + 1] < y) { x[i + 1] = y; v[i] *= 0.5; v[i + 1] = 0; v[i + 2] *= 0.5; } }
  }
}
