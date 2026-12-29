// 마을의 길을 찾는다. 막힌 곳을 잰 지도 위에서 걷기 좋은 길을 고르고, 사람이 걷는 선처럼 둥글린다.
// 같은 막힌 곳으로 만든 지도는 하나뿐이다. 그래서 주민과 주인공이 의자가 비었는지를 함께 안다.
import { clamp, lerp, smoothstep } from '../core/math.js';
import { Random } from '../core/random.js';
import { BUILDINGS, FENCES, LAKE, PROPS, ROADS, SQUARE, fromBuilding } from '../world/layout.js';
import { PIER, heightAt, shoreDistance } from '../world/terrain.js';

export const BODY = 0.32; // 몸의 반지름(m)
const MARGIN = 0.42; // 길은 막힌 곳에서 적어도 이만큼 떨어진다
const SLIM = 0.30, FINE = 0.05; // 주인공이 비집고 들어갈 수 있는 가장 좁은 틈의 반과, 그런 틈에서 나가는 길을 찾는 칸(m)
const FAR = 2.5; // 이보다 트인 곳은 더 재지 않는다
const CELL = 0.5, X0 = -76, Z0 = -112, W = 305, H = 447; // 지도의 칸과 넓이. 잔교 가운데(x = 17)에 칸이 놓인다
const BUCKET = 4;

// ── 막힌 곳 ─────────────────────────────────────────────────────────────
/** 부품이 준 막힌 곳({ at, half, yaw } 또는 { at, r })과 Space가 고쳐 담은 것({ x, z, c, n, hx, hz, r })을 한 모양으로 만든다. */
function solidOf(s) {
  if (!s.at) return s;
  const [x, z] = s.at; if (!s.half) return { x, z, c: 1, n: 0, box: false, hx: 0, hz: 0, r: s.r, reach: s.r };
  return { x, z, c: Math.cos(s.yaw ?? 0), n: Math.sin(s.yaw ?? 0), box: true, hx: s.half[0], hz: s.half[1], r: 0, reach: Math.hypot(...s.half) };
}
/** 막힌 곳 겉까지의 거리. 안쪽은 음수다. */
function gap(s, x, z) {
  const dx = x - s.x, dz = z - s.z; if (!s.box) return Math.sqrt(dx * dx + dz * dz) - s.r;
  const u = Math.abs(dx * s.c - dz * s.n) - s.hx, v = Math.abs(dx * s.n + dz * s.c) - s.hz; if (u <= 0 && v <= 0) return Math.max(u, v);
  const a = Math.max(0, u), b = Math.max(0, v); return Math.sqrt(a * a + b * b);
}
/** 물까지의 거리. 잔교 위에서는 널판 끝까지의 거리다. */
function dry(x, z) {
  if (z < LAKE.shoreZ - 14) return FAR; const shore = shoreDistance(x, z) - 0.3;
  return Math.max(shore, Math.min(PIER.half - Math.abs(x - PIER.x), PIER.z1 - z, z - PIER.z0));
}

class Net {
  constructor(colliders) {
    this.solids = colliders.map(solidOf); this.seats = []; this.buckets = new Map(); const room = (this.room = new Float32Array(W * H).fill(FAR));
    for (const s of this.solids) {
      const R = s.reach + FAR; for (let i = Math.floor((s.x - R) / BUCKET); i <= Math.floor((s.x + R) / BUCKET); i++) for (let j = Math.floor((s.z - R) / BUCKET); j <= Math.floor((s.z + R) / BUCKET); j++) { const k = i * 4096 + j, list = this.buckets.get(k); if (list) list.push(s); else this.buckets.set(k, [s]); }
      const i0 = Math.max(0, Math.ceil((s.x - R - X0) / CELL)), i1 = Math.min(W - 1, Math.floor((s.x + R - X0) / CELL)), j1 = Math.min(H - 1, Math.floor((s.z + R - Z0) / CELL));
      for (let j = Math.max(0, Math.ceil((s.z - R - Z0) / CELL)); j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = gap(s, X0 + i * CELL, Z0 + j * CELL), k = j * W + i; if (d < room[k]) room[k] = d; }
    }
    for (let j = Math.ceil((LAKE.shoreZ - 14 - Z0) / CELL); j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; room[k] = Math.min(room[k], dry(X0 + i * CELL, Z0 + j * CELL)); }
    this.layCost(); this.flood();
    this.g = new Float32Array(W * H); this.from = new Int32Array(W * H); this.mark = new Int32Array(W * H); this.round = 0; this.heap = new Int32Array(W * H * 2); this.key = new Float32Array(W * H * 2);
  }

  /** 걷기 싫은 정도. 길 위가 1이고 풀밭은 더 크다. 벽에 바짝 붙는 것도 꺼린다. */
  layCost() {
    const edge = new Float32Array(W * H).fill(5);
    for (const r of ROADS) for (let n = 1; n < r.points.length; n++) {
      const [ax, az] = r.points[n - 1], [bx, bz] = r.points[n], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz, R = r.width / 2 + 5, i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R - X0) / CELL)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx) + R - X0) / CELL)), j1 = Math.min(H - 1, Math.floor((Math.max(az, bz) + R - Z0) / CELL));
      for (let j = Math.max(0, Math.ceil((Math.min(az, bz) - R - Z0) / CELL)); j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * CELL - ax, z = Z0 + j * CELL - az, t = clamp((x * vx + z * vz) / l2, 0, 1), dx = x - vx * t, dz = z - vz * t, k = j * W + i; edge[k] = Math.min(edge[k], Math.sqrt(dx * dx + dz * dz) - r.width / 2); }
    }
    const cost = (this.cost = new Float32Array(W * H)), [cx, cz] = SQUARE.center;
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) { const x = X0 + i * CELL - cx, z = Z0 + j * CELL - cz; let c = edge[k] <= 0 ? 1 : lerp(1.1, 1.75, smoothstep(0, 4, edge[k])); if (x * x + z * z < SQUARE.radius ** 2) c = Math.min(c, 1.06); cost[k] = c * (1 + 0.9 * smoothstep(1.3, MARGIN, this.room[k])); }
  }
  /** 마당에서 걸어서 닿는 칸만 연다. */
  flood() {
    const open = (this.open = new Uint8Array(W * H)), stack = [this.cell(...SQUARE.center)]; open[stack[0]] = 1;
    while (stack.length) { const k = stack.pop(), i = k % W; for (const n of [i > 0 ? k - 1 : k, i < W - 1 ? k + 1 : k, k - W, k + W]) if (n >= 0 && n < W * H && !open[n] && this.room[n] >= MARGIN) { open[n] = 1; stack.push(n); } }
  }

  cell(x, z) { return clamp(Math.round((z - Z0) / CELL), 0, H - 1) * W + clamp(Math.round((x - X0) / CELL), 0, W - 1); }
  at(k) { return [X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL]; }

  /** 가장 가까운 막힌 곳이나 물까지의 거리(m). FAR에서 멈춘다. */
  clearance(x, z) { let d = dry(x, z); const list = this.buckets.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET)); if (list) for (const s of list) { const g = gap(s, x, z); if (g < d) d = g; } return Math.min(d, FAR); }
  /** 지도에서 읽은 clearance. 칸 사이를 이어 읽어 0.2m쯤 어긋날 수 있지만 빠르다. */
  roomAt(x, z) { const u = clamp((x - X0) / CELL, 0, W - 1.001), v = clamp((z - Z0) / CELL, 0, H - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i, { room } = this; return lerp(lerp(room[k], room[k + 1], a), lerp(room[k + W], room[k + W + 1], a), b); }
  /** (x, z)가 막힌 곳에서 r보다 떨어졌나. 트인 곳은 지도만 보고, 가까우면 제대로 잰다. */
  clear(x, z, r) { return this.roomAt(x, z) > r + 0.45 || this.clearance(x, z) >= r; }
  /** 막힌 곳에서 r만큼 밀려난 자리. */
  push(x, z, r) {
    for (let n = 0; n < 4; n++) {
      const d = this.clearance(x, z); if (d >= r) break;
      const e = 0.02, gx = this.clearance(x + e, z) - this.clearance(x - e, z), gz = this.clearance(x, z + e) - this.clearance(x, z - e), l = Math.hypot(gx, gz); if (l < 1e-9) break; x += (gx / l) * (r - d + 1e-4); z += (gz / l) * (r - d + 1e-4);
    }
    return [x, z];
  }
  /** (x, z)에서 가장 가까운 열린 칸. ok(x, z)로 더 고를 수 있다. */
  nearest(x, z, ok = () => true) {
    const k = this.cell(x, z), i = k % W, j = Math.floor(k / W); let best = -1, near = Infinity;
    for (let r = 0; r < 60 && r * CELL <= near + CELL; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a += Math.abs(b) === r ? 1 : 2 * r || 1) { const p = i + a, q = j + b, n = q * W + p; if (p < 0 || q < 0 || p >= W || q >= H || !this.open[n]) continue; const c = this.at(n), d = Math.hypot(c[0] - x, c[1] - z); if (d < near && ok(...c)) { near = d; best = n; } }
    return best;
  }

  /** a에서 b까지 곧게 갈 때 몸이 지나는 가장 좁은 틈. 막힌 곳을 지나면 음수다. */
  strait([ax, az], [bx, bz]) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05); let d = FAR; for (let i = 0; i <= n; i++) d = Math.min(d, this.clearance(lerp(ax, bx, i / (n || 1)), lerp(az, bz, i / (n || 1)))); return d; }
  /**
   * from에서 지도에 열린 칸까지 가는 길 [칸, [자리, …]]. 대개는 가장 가까운 칸으로 곧게 간다.
   * 집과 울타리 사이처럼 몸은 들어가지만 지도에는 닫힌 틈이거나 그 칸이 울타리 너머이면, 틈을 따라 나가는 길을 잘게 찾는다.
   */
  leave(from) {
    const near = this.nearest(...from), slim = Math.min(SLIM, this.clearance(...from)) - FINE * 0.75; // 칸이 틈 한가운데에 놓이지 않는 만큼 봐준다
    if (this.strait(from, this.at(near)) >= slim) return [near, []];
    const spot = (i, j) => [from[0] + i * FINE, from[1] + j * FINE], N = 1024, key = (i, j) => (j + N / 2) * N + i + N / 2, came = new Map([[key(0, 0), null]]); let line = [[0, 0]];
    while (line.length) {
      const next = []; for (const c of line) {
        const p = spot(...c), k = this.cell(...p); if (this.open[k] && this.strait(p, this.at(k)) >= slim) { const way = []; for (let q = c; q; q = came.get(key(...q))) way.push(spot(...q)); return [k, way.reverse().slice(1)]; }
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const i = c[0] + a, j = c[1] + b, n = key(i, j); if (Math.abs(i) >= N / 2 || Math.abs(j) >= N / 2 || came.has(n) || this.clearance(...spot(i, j)) < slim) continue; came.set(n, c); next.push([i, j]); }
      } line = next;
    }
    return [near, []];
  }

  /** 칸에서 칸으로 가장 싼 길. avoid는 돌아갈 사람들 [{ x, z, r }]이다. 길이 없으면 null */
  search(start, goal, avoid) {
    const { g, from, mark, cost, open, heap, key } = this, round = (this.round += 2), gx = goal % W, gz = Math.floor(goal / W); let size = 0;
    const guess = (k) => { const a = Math.abs((k % W) - gx), b = Math.abs(Math.floor(k / W) - gz); return a > b ? a + 0.4142 * b : b + 0.4142 * a; };
    const put = (k, f) => { let i = size++; while (i) { const p = (i - 1) >> 1; if (key[p] <= f) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = f; };
    const take = () => { const top = heap[0], k = heap[--size], f = key[size]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && key[c + 1] < key[c]) c++; if (key[c] >= f) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = k; key[i] = f; return top; };
    const shut = (k) => { if (!open[k]) return true; for (const o of avoid) if (Math.hypot(X0 + (k % W) * CELL - o.x, Z0 + Math.floor(k / W) * CELL - o.z) < o.r + MARGIN && k !== start) return true; return false; };
    g[start] = 0; from[start] = -1; mark[start] = round - 1; put(start, guess(start));
    while (size) {
      const k = take(); if (k === goal) { const path = []; for (let n = k; n >= 0; n = from[n]) path.push(n); return path.reverse(); } if (mark[k] === round) continue; mark[k] = round; const i = k % W; // 홀수 표시는 줄 선 칸, 짝수는 다 본 칸
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if ((!a && !b) || i + a < 0 || i + a >= W) continue; const n = k + b * W + a; if (n < 0 || n >= W * H || mark[n] === round || shut(n) || (a && b && (!open[k + a] || !open[k + b * W]))) continue;
        const c = g[k] + (a && b ? 1.4142 : 1) * 0.5 * (cost[k] + cost[n]); if (mark[n] === round - 1 && c >= g[n]) continue; g[n] = c; from[n] = k; mark[n] = round - 1; put(n, c + guess(n));
      }
    }
    return null;
  }

  /** 두 자리 사이를 곧게 걸을 때 드는 값(칸 단위). 막히면 Infinity */
  straight([ax, az], [bx, bz], avoid) {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 0.3)); let sum = 0;
    for (let i = 0; i <= n; i++) { const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n); if (!this.clear(x, z, MARGIN - 0.03)) return Infinity; for (const o of avoid) if (Math.hypot(x - o.x, z - o.z) < o.r + MARGIN - 0.03) return Infinity; sum += this.cost[this.cell(x, z)]; }
    return (sum / (n + 1)) * (l / CELL);
  }

  /** 앉을 자리마다 다가갈 길을 정한다. way의 처음은 걸어서 닿는 자리, 끝은 앉기 직전에 서는 자리다. 앞이 상으로 막힌 의자는 옆으로 들어간다. */
  furnish(seats) {
    this.seats = seats.map((seat, i) => {
      const { pos: [x, , z], yaw } = seat, s = Math.sin(yaw), c = Math.cos(yaw), to = (side, front) => [x + c * side + s * front, z - s * side + c * front], stand = to(0, SEAT_FRONT), free = (p) => this.clearance(...p) >= BODY + 0.02 && this.open[this.nearest(...p)] && Math.hypot(...this.at(this.nearest(...p)).map((v, k) => v - p[k])) < 0.8;
      for (let f = 0.56; f < 0.8; f += 0.06) if (free(to(0, f))) return { seat, id: i, front: true, way: [to(0, f), stand], by: null }; // by는 앉았거나 앉으러 오는 사람
      for (let q = 0.6; q < 2.4; q += 0.1) for (const side of [q, -q]) if (free(to(side, 0.22))) return { seat, id: i, front: false, way: [to(side, 0.22), to(0, 0.22), stand], by: null };
      return null;
    }).filter(Boolean);
    for (const a of this.seats) a.group = this.seats.find((b) => Math.hypot(a.seat.pos[0] - b.seat.pos[0], a.seat.pos[2] - b.seat.pos[2]) < 1.75).id; // 한 의자나 한 상에 둘러앉은 자리
    return this.seats;
  }
}
/** 앉은 사람의 발은 엉덩이보다 이만큼 앞에 놓인다(m). */
export const SEAT_FRONT = 0.40;

const nets = new WeakMap(); let latest = null;
/** 막힌 곳 목록으로 지도를 만든다. 같은 목록이면 만들어 둔 것을 준다. */
export function survey(colliders) {
  let net = nets.get(colliders); if (!net || net.solids.length !== colliders.length) nets.set(colliders, (net = new Net(colliders)));
  return (latest = net);
}
/** 막힌 곳을 아직 받지 못했을 때 설계도만 보고 정한 집과 울타리와 물건. */
const drawn = () => [
  ...BUILDINGS.map((b) => ({ at: b.at, half: [b.w / 2 + 0.1, b.d / 2 + 0.1], yaw: b.yaw })), ...PROPS.map((p) => ({ at: p.at, r: 1 })),
  ...FENCES.flatMap((line) => line.slice(1).map((b, i) => { const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1]; return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], half: [Math.hypot(dx, dz) / 2, 0.1], yaw: Math.atan2(-dz, dx) }; })),
];

// ── 길 ─────────────────────────────────────────────────────────────────
/**
 * from에서 to까지 걷는 길 [[x, z], …]. 막힌 곳을 비켜 가고 모퉁이는 둥글다. to가 막혔으면 그 곁에서 끝나고, 갈 수 없으면 from만 돌려준다.
 * net을 주지 않으면 마지막으로 만든 지도를 쓴다. avoid는 돌아갈 사람들 [{ x, z, r }]이다.
 */
export function planPath(from, to, net = latest ?? survey(drawn()), avoid = []) {
  const [start, out] = net.leave(from), goal = net.nearest(...to), cells = net.search(start, goal, avoid); if (!cells) return [[...from]];
  const grid = cells.map((k) => net.at(k)), line = [[...from]]; let i = 0; if (net.clearance(...to) >= BODY) grid.push([...to]);
  while (i < grid.length - 1) { // 곧게 갈 수 있으면 사이의 칸을 건너뛴다. 풀밭을 가로질러 더 힘들어지면 길을 따른다
    let j = i + 1, far = j, miss = 0, spent = 0; for (; j < grid.length && miss < 5; j++) { const a = grid[j - 1], b = grid[j]; spent += (Math.hypot(b[0] - a[0], b[1] - a[1]) / CELL) * net.cost[net.cell(...b)]; if (net.straight(grid[i], b, avoid) <= spent * 1.03 + 0.3) { far = j; miss = 0; } else miss++; }
    i = far; line.push(grid[i]);
  }
  const way = soften(out.length ? [out.at(-1), ...line.slice(1)] : line, net); return out.length ? [[...from], ...out.slice(0, -1), ...way] : way;
}
/** 꺾이는 곳을 둥글리고 1m가 넘는 토막을 나눈다. */
function soften(line, net) {
  const out = [line[0]]; const add = (p) => { const a = out.at(-1), l = Math.hypot(p[0] - a[0], p[1] - a[1]); if (l < 0.05) return; for (let n = Math.ceil(l), k = 1; k <= n; k++) out.push([lerp(a[0], p[0], k / n), lerp(a[1], p[1], k / n)]); };
  for (let i = 1; i < line.length - 1; i++) {
    const [p, q, r] = [line[i - 1], line[i], line[i + 1]], a = Math.hypot(p[0] - q[0], p[1] - q[1]), b = Math.hypot(r[0] - q[0], r[1] - q[1]); if (a < 0.05 || b < 0.05) continue; let arc = [q];
    for (let cut = Math.min(2.6, a * 0.48, b * 0.48); cut > 0.2; cut *= 0.6) {
      const u = [q[0] + ((p[0] - q[0]) / a) * cut, q[1] + ((p[1] - q[1]) / a) * cut], v = [q[0] + ((r[0] - q[0]) / b) * cut, q[1] + ((r[1] - q[1]) / b) * cut]; const bend = Array.from({ length: 9 }, (_, k) => { const t = k / 8, s = 1 - t; return [s * s * u[0] + 2 * s * t * q[0] + t * t * v[0], s * s * u[1] + 2 * s * t * q[1] + t * t * v[1]]; });
      if (bend.every((c, k) => { const o = bend[Math.max(0, k - 1)]; return net.clear(...c, MARGIN - 0.05) && net.clear((c[0] + o[0]) / 2, (c[1] + o[1]) / 2, MARGIN - 0.05); })) { arc = bend; break; }
    }
    arc.forEach(add);
  }
  if (line.length > 1) add(line.at(-1)); return out;
}

// ── 구경 다니기 ──────────────────────────────────────────────────────────
const inn = BUILDINGS.find((b) => b.kind === 'inn'), smithy = BUILDINGS.find((b) => b.kind === 'smithy'), farm = BUILDINGS.find((b) => b.id === 'farm'), boat = BUILDINGS.find((b) => b.id === 'boat'), well = PROPS.find((p) => p.kind === 'well').at, benches = PROPS.filter((p) => p.kind === 'bench'), road = Object.fromEntries(ROADS.map((r) => [r.id, r.points]));
const nearBench = (x, z) => benches.reduce((a, b) => (Math.hypot(a.at[0] - x, a.at[1] - z) < Math.hypot(b.at[0] - x, b.at[1] - z) ? a : b)).at;
export const SUNSET = [40, 8, 200]; // 호수 건너로 해가 지는 쪽
/**
 * 볼 만한 곳. at은 설 자리, look은 [x, 땅에서의 높이, z], wait는 머무는 시간의 폭(초)이다. sit이면 at 둘레의 빈 의자에 앉는다.
 * 앞에 적은 곳부터 먼저 고르기 쉽다.
 */
const PLACES = [
  { purpose: 'look', at: [well[0] - 2.2, well[1] - 0.6], look: [well[0], 0.9, well[1]], wait: [5, 10] },
  { purpose: 'sit', at: nearBench(...fromBuilding(inn, 0, 6)), look: null, wait: [22, 45] },
  { purpose: 'look', at: fromBuilding(smithy, -1.4, smithy.d / 2 + 2.4), look: [...fromBuilding(smithy, -1.55, -0.6)].toSpliced(1, 0, 1.2), wait: [8, 15] },
  { purpose: 'look', at: [PIER.x - 0.1, PIER.z1 - 1.5], look: SUNSET, wait: [14, 28] },
  { purpose: 'sit', at: nearBench(PIER.x, LAKE.shoreZ), look: SUNSET, wait: [25, 50] },
  { purpose: 'look', at: fromBuilding(boat, -1.5, boat.d / 2 + 2.6), look: [PIER.x, 0.4, PIER.z1], wait: [5, 10] },
  { purpose: 'sit', at: nearBench(...well), look: null, wait: [22, 45] },
  { purpose: 'stroll', at: road.west[2], look: [farm.at[0], 2.4, farm.at[1]], wait: [2, 6] },
  { purpose: 'stroll', at: road.east[2], look: [35, 1.4, -34], wait: [2, 5] },
  { purpose: 'look', at: road.main[1].map((v, i) => lerp(v, road.main[2][i], 0.7)), look: [0, 4, 10], wait: [7, 13] },
];

/** 주인공이 스스로 걸을 때 갈 곳을 고른다. 오래 가지 않은 곳일수록, 가까울수록 잘 뽑힌다. */
export class Wanderer {
  constructor(seed, colliders) { this.rng = new Random(seed); this.net = survey(colliders); this.turn = 0; this.last = PLACES.map((_, i) => i - PLACES.length); this.here = -1; this.seat = null; }

  /** 사용자가 고른 의자를 맡는다. */
  take(place) { this.release(); this.seat = place; place.by = this; }
  /** 맡아 둔 의자를 돌려준다. */
  release() { if (this.seat) this.seat.by = null; this.seat = null; }

  /** 다음에 갈 곳. { path, purpose: 'stroll' | 'look' | 'sit', seat?, lookAt?, wait } */
  next(from) {
    const { rng, net } = this; this.turn++; const seats = PLACES.map((p) => (p.purpose === 'sit' ? net.seats.filter((s) => s.front && !s.by && Math.hypot(s.seat.pos[0] - p.at[0], s.seat.pos[2] - p.at[1]) < 2) : null));
    const wants = PLACES.map((p, i) => (i === this.here || seats[i]?.length === 0 ? 0 : (this.turn - this.last[i]) ** 3 / (1 + Math.hypot(p.at[0] - from[0], p.at[1] - from[1]) / 40))); let r = rng.next() * wants.reduce((a, b) => a + b, 0); const i = Math.max(0, wants.findIndex((w) => w > 0 && (r -= w) <= 0));
    const p = PLACES[i], place = seats[i] ? rng.pick(seats[i]) : null, look = p.look && [p.look[0], heightAt(p.look[0], p.look[2]) + p.look[1], p.look[2]]; this.here = i; this.last[i] = this.turn; this.release(); this.seat = place; if (place) place.by = this; // 가는 동안 남이 앉지 않게 맡아 둔다
    return { path: planPath(from, place ? place.way[0] : p.at, net), purpose: p.purpose, wait: rng.range(...p.wait), ...(place && { seat: place.seat }), ...(look && { lookAt: look }) };
  }
}
