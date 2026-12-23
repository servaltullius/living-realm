// 골짜기의 땅. 높이와 땅의 성질은 survey 하나가 정하고, 그물과 먼 산 지도는 그 값을 옮겨 적는다.
import { Random } from '../core/random.js';
import { clamp, lerp, smoothstep, norm, cross, mat4FromQuatPos, quatMul, quatY, quatAxis } from '../core/math.js';
import { Drawable } from '../gpu/renderer.js';
import { Instances, MeshBuilder } from '../gpu/mesh.js';
import { MAT } from '../gpu/materials.js';
import { BUILDINGS, LAKE, ROADS, SQUARE, TREES } from './layout.js';

/** 먼 숲은 나무를 하나씩 세우지 않고 땅 위에 우듬지 껍질을 씌운다. center에서 from(m)부터 자라 full(m)에서 다 큰다. */
export const FOREST_SHELL = { center: [0, -20], from: 135, full: 205, height: 17 };
/** 셰이더가 읽는 넓은 높이 지도의 자리와 크기(m). */
const MAP = { center: [0, 400], size: 8192, res: 400 };
/** 해가 지는 쪽. 이 방향의 산은 낮게 눌러 노을 길을 튼다. */
const SUNSET = [Math.sin((24 * Math.PI) / 180), Math.cos((24 * Math.PI) / 180)];

/** Math.hypot은 느려서, 수십만 번 부르는 이 파일에서는 쓰지 않는다. */
const dist2 = (a, b) => Math.sqrt(a * a + b * b);

// ── 잡음 ───────────────────────────────────────────────────────────────
// 땅은 수십만 번 물으므로 난수표를 미리 뽑아 두고 읽는다.
const LATTICE = (() => { const r = new Random(20261), t = new Float32Array(65536); for (let i = 0; i < t.length; i++) t[i] = r.next() * 2 - 1; return t; })();
function noise(x, y) {
  let xi = x | 0, yi = y | 0; if (xi > x) xi--; if (yi > y) yi--; const fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const r0 = (yi & 255) << 8, r1 = ((yi + 1) & 255) << 8, c0 = xi & 255, c1 = (xi + 1) & 255;
  const a = LATTICE[r0 | c0], b = LATTICE[r1 | c0], p = a + (LATTICE[r0 | c1] - a) * u, q = b + (LATTICE[r1 | c1] - b) * u; return p + (q - p) * v;
}
/** noise와 같은 값에, 기울기를 gx와 gy에 남긴다. */
let gx = 0, gy = 0;
function noiseSlope(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const r0 = (yi & 255) << 8, r1 = ((yi + 1) & 255) << 8, c0 = xi & 255, c1 = (xi + 1) & 255; const a = LATTICE[r0 | c0], k1 = LATTICE[r0 | c1] - a, c = LATTICE[r1 | c0], k2 = c - a, k3 = LATTICE[r1 | c1] - c - k1;
  gx = 30 * fx * fx * (fx * (fx - 2) + 1) * (k1 + k3 * v); gy = 30 * fy * fy * (fy * (fy - 2) + 1) * (k2 + k3 * u); return a + k1 * u + k2 * v + k3 * u * v;
}
function fbm(x, y, oct) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); t += a; a *= 0.5; const nx = 1.6 * x - 1.2 * y + 13.7; y = 1.2 * x + 1.6 * y + 5.1; x = nx; }
  return s / t;
}
/** 비탈이 가파를수록 잔굴곡이 줄어 물에 깎인 산처럼 보이는 잡음. 대략 -1..1. */
function crag(x, y, oct) {
  let s = 0, a = 0.62, dx = 0, dy = 0;
  for (let i = 0; i < oct; i++) { const n = noiseSlope(x, y); dx += gx * 0.5; dy += gy * 0.5; s += (a * n) / (1 + dx * dx + dy * dy); a *= 0.52; const nx = 1.6 * x - 1.2 * y + 31.7; y = 1.2 * x + 1.6 * y + 17.3; x = nx; }
  return s;
}

/** 산등성이. 꼭대기가 바늘처럼 뾰족해지지 않게 조금 무디다. */
const crest = (x, y) => { const n = noise(x, y); return 1.06 - Math.sqrt(n * n + 0.0036); };

// ── 길 ─────────────────────────────────────────────────────────────────
// 설계도의 꺾인 길을 둥글게 다듬고, 4m 칸마다 가까운 토막만 적어 둔다.
const ROAD_REACH = 11, CELL = 4;
const roadCells = new Map();
const cellKey = (i, j) => (i + 512) * 1024 + (j + 512);
ROADS.forEach((road, id) => {
  const p = road.points, pts = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]; const la = dist2(a[0] - b[0], a[1] - b[1]), lc = dist2(c[0] - b[0], c[1] - b[1]); const cut = Math.min(3.5, la * 0.45, lc * 0.45);
    const s = [b[0] + ((a[0] - b[0]) * cut) / la, b[1] + ((a[1] - b[1]) * cut) / la], e = [b[0] + ((c[0] - b[0]) * cut) / lc, b[1] + ((c[1] - b[1]) * cut) / lc];
    for (let k = 0; k <= 5; k++) { const t = k / 5, q = 1 - t; pts.push([q * q * s[0] + 2 * q * t * b[0] + t * t * e[0], q * q * s[1] + 2 * q * t * b[1] + t * t * e[1]]); }
  }
  pts.push(p[p.length - 1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const vx = bx - ax, vz = bz - az; const seg = { id, half: road.width / 2, ax, az, vx, vz, inv: 1 / (vx * vx + vz * vz || 1) }; const m = ROAD_REACH + CELL;
    for (let j = Math.floor((Math.min(az, bz) - m) / CELL); j <= Math.floor((Math.max(az, bz) + m) / CELL); j++) for (let k = Math.floor((Math.min(ax, bx) - m) / CELL); k <= Math.floor((Math.max(ax, bx) + m) / CELL); k++) {
      if (segDist(seg, (k + 0.5) * CELL, (j + 0.5) * CELL) > ROAD_REACH + CELL * 0.75) continue;
      const key = cellKey(k, j); if (!roadCells.has(key)) roadCells.set(key, []); roadCells.get(key).push(seg);
    }
  }
});
function segDist(s, x, z) { const dx = x - s.ax, dz = z - s.az; const t = clamp((dx * s.vx + dz * s.vz) * s.inv, 0, 1); return dist2(dx - s.vx * t, dz - s.vz * t); }
const roadD = new Float64Array(ROADS.length);
/** 길 가장자리까지의 거리(안쪽이 음수)와, 그 길 가운데까지의 거리를 road에 적는다. */
const road = { edge: ROAD_REACH, lat: ROAD_REACH };
function findRoad(x, z) {
  road.edge = ROAD_REACH; road.lat = ROAD_REACH; const list = roadCells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return;
  roadD.fill(99); for (const s of list) { const d = segDist(s, x, z); if (d < roadD[s.id]) roadD[s.id] = d; }
  for (let i = 0; i < roadD.length; i++) { const e = roadD[i] - ROADS[i].width / 2; if (e < road.edge) { road.edge = e; road.lat = roadD[i]; } }
}

// ── 호수와 큰 지형 ──────────────────────────────────────────────────────
const ellipse = (x, z) => { const ex = (x + 10) / 440, ez = (z - 432) / 332; const k0 = dist2(ex, ez); return (k0 * (k0 - 1)) / (dist2(ex / 440, ez / 332) || 1e-6); };
/** 해가 지는 쪽으로 길게 뻗은 물길까지의 거리. */
const inlet = (x, z) => { const ax = x - 90, az = z - 480; const t = clamp(ax * SUNSET[0] + az * SUNSET[1], 0, 1900); return dist2(ax - SUNSET[0] * t, az - SUNSET[1] * t) - (150 + t * 0.075); };
/** 물가까지의 거리(m). 땅이 양수, 물이 음수. */
export function shoreDistance(x, z) {
  // 물가의 굽이는 물가 가까이에서만 센다. 잔교 둘레는 반듯하게 둔다.
  const calm = Math.max(smoothstep(45, 150, Math.abs(x - 17)), smoothstep(170, 320, z)) * (1 - smoothstep(120, 260, Math.abs(Math.min(ellipse(x, z), inlet(x, z))))); let wx = x, wz = z;
  if (calm > 0) { wx += calm * 42 * fbm(x / 170, z / 170 + 9, 3); wz += calm * 42 * fbm(x / 170 + 31, z / 170, 3); }
  let d = ellipse(wx, wz); const arm = inlet(wx, wz); const h = clamp(0.5 + (arm - d) / 160, 0, 1); d = lerp(arm, d, h) - 80 * h * (1 - h);
  if (d < 40) { const isle = 30 - dist2(wx + 165, (wz - 318) * 1.5); if (isle > d) d = isle; }
  return d + noise(x * 0.11, z * 0.11) * 0.7 * (1 + calm);
}
/** 마을 둥근 상자의 바깥 거리(m). 안은 0. */
const villageDistance = (x, z) => Math.max(0, dist2(Math.max(0, Math.abs(x - 3) - 52), Math.max(0, Math.abs(z + 26) - 104)) - 14);

const PIER_X = 17, PIER_Z = 98.2;
/** 잔교. z 방향으로 뻗고, 뭍쪽 끝은 길이 끝나는 흙둑에 걸친다. */
export const PIER = { x: PIER_X, z0: PIER_Z, z1: PIER_Z + 12.6, half: 0.95, top: -0.98 };

/** 건물과 길이 없을 때의 땅. */
function valley(x, z, dShore, dVillage) {
  const near = 1 - smoothstep(0, 60, dVillage);
  let h = 0.55 - 0.0145 * clamp(z, -170, 110) + near * 0.24 * fbm(x / 26 + 3, z / 26, 2);
  if (dVillage > 0) {
    const out = Math.min(dVillage, Math.max(0, dShore) * 1.15);
    const pass = 1 - 0.8 * Math.exp(-(((x + 10 - (z + 150) * 0.12) / 46) ** 2)) * smoothstep(-90, -170, z);
    const roll = 0.62 + 0.75 * fbm(x / 330, z / 330 + 4, 3);
    h += 120 * (1 - Math.exp(-Math.pow(out / 230, 1.45))) * roll * pass;
    h += (2.6 * fbm(x / 58, z / 58, 3) + 0.5 * noise(x / 9, z / 9)) * smoothstep(0, 50, out);
    if (out > 260) {
      const wx = x + 260 * noise(x / 1500, z / 1500 + 7), wz = z + 260 * noise(x / 1500 + 5, z / 1500); const rise = smoothstep(260, 2300, out);
      const spine = crest(wx / 1250 + 2.3, wz / 1250 + 0.7), rib = crest(wx / 370 + 1.1, wz / 370 + 8.4), spur = crest(wx / 145 + 6.2, wz / 145 + 2.9); const rock = 0.5 + 0.62 * crag(wx / 900 + 4.2, wz / 900 + 1.3, out > 900 ? 6 : 7);
      h += rise * (130 + 760 * clamp(spine * spine * 0.62 + rock * 0.62 - 0.12, 0, 1.25) + 165 * (rib * rib - 0.35) + 60 * (spur * spur - 0.35) * (0.4 + rock));
    }
    // 노을 길: 해 쪽으로는 산줄기를 납작하게 눌러 눈높이에서 2도 남짓까지만 솟게 한다. 능선의 굽이는 그대로 남는다.
    const along = x * SUNSET[0] + z * SUNSET[1]; if (along > 0) {
      const w = 130 + 0.12 * along, off = Math.abs(x * SUNSET[1] - z * SUNSET[0]) + 0.16 * along * noise(x / 640 + 3, z / 640) + 0.05 * along * noise(x / 190 + 1, z / 190 + 6); const open = lerp(1, smoothstep(w, w * 4.4, off), smoothstep(30, 420, along)), low = along * 0.042;
      if (open < 1 && h > 0) { const squash = low / (low + 430), t = lerp(squash, 1, open); h = h * t; const cap = low + 2000 * open; if (h > cap) h = cap + (h - cap) * 0.15; }
    }
  }
  if (dShore > 24) return h;
  if (dShore < 0) { const s = -dShore; return LAKE.level - 0.1 * s - 12 * smoothstep(8, 95, s) - 0.05 * near * noise(x * 0.8, z * 0.8); }
  return lerp(LAKE.level + 0.085 * dShore, h, smoothstep(0, dVillage > 0 ? 24 : 13, dShore));
}

// ── 건물 자리와 나무 ────────────────────────────────────────────────────
const pads = BUILDINGS.map((b) => {
  const [x, z] = b.at; const c = Math.cos(b.yaw), s = Math.sin(b.yaw); const front = [x + s * (b.d / 2 + 0.6), z + c * (b.d / 2 + 0.6)];
  // 문 앞에서 길까지 발길에 닳은 자리
  let to = front, best = 1e9; for (const r of ROADS) for (let i = 0; i < r.points.length - 1; i++) { const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1]; const vx = bx - ax, vz = bz - az; const t = clamp(((front[0] - ax) * vx + (front[1] - az) * vz) / (vx * vx + vz * vz), 0, 1); const p = [ax + vx * t, az + vz * t]; const d = dist2(p[0] - front[0], p[1] - front[1]); if (d < best) { best = d; to = p; } }
  const vx = to[0] - front[0], vz = to[1] - front[1];
  return { x, z, c, s, hw: b.w / 2 + 0.35, hd: b.d / 2 + 0.35, reach: dist2(b.w, b.d) / 2 + 5, near: dist2(b.w, b.d) / 2 + 3 + best, h: valley(x, z, shoreDistance(x, z), villageDistance(x, z)), path: { ax: front[0], az: front[1], vx, vz, inv: 1 / (vx * vx + vz * vz || 1) }, busy: b.kind === 'inn' || b.kind === 'smithy' ? 1 : 0.7 };
});
const treeSpots = TREES.map((t) => ({ x: t.at[0], z: t.at[1], r: { oak: 6.2, maple: 5.4, birch: 4, pine: 3.4 }[t.kind] * t.size, amount: t.kind === 'pine' ? 0.4 : 1 }));

/** 한 자리의 높이와 땅의 성질. survey가 채운다. */
const at = { h: 0, edge: ROAD_REACH, lat: ROAD_REACH, wear: 0, leaf: 0, forest: 0, shore: 0 };
function survey(x, z, detail) {
  const dS = shoreDistance(x, z), dV = villageDistance(x, z); let h = valley(x, z, dS, dV); at.shore = dS; at.edge = ROAD_REACH; at.lat = ROAD_REACH; at.wear = 0; at.leaf = 0; at.forest = 0;
  if (dV < 60) {
    let flat = 0, wall = 9, step = 0;
    if (dV === 0) for (const p of pads) {
      const dx = x - p.x, dz = z - p.z; const dd = dx * dx + dz * dz; if (detail && dd < p.near * p.near) step = Math.max(step, p.busy * (1 - smoothstep(0.5, 2.2, segDist(p.path, x, z)))); if (dd > p.reach * p.reach) continue;
      const qx = Math.abs(dx * p.c - dz * p.s) - p.hw, qz = Math.abs(dx * p.s + dz * p.c) - p.hd; const d = dist2(Math.max(qx, 0), Math.max(qz, 0)); const w = 1 - smoothstep(0, 2, d);
      if (w > flat) flat = w; if (w > 0) h = lerp(h, p.h, w); if (d < wall) wall = d;
    }
    findRoad(x, z); const yard = dist2(x - SQUARE.center[0], z - SQUARE.center[1]) - SQUARE.radius + 0.9 * noise(x * 0.23, z * 0.23);
    const wander = 0.16 * noise(x * 0.17 + 8, z * 0.17); const lat = road.lat + wander; let edge = road.edge + 0.35 * noise(x * 0.31, z * 0.31 + 5);
    const soft = (1 - flat * 0.9) * (0.35 + 0.65 * smoothstep(3, 14, dS)), inYard = 1 - smoothstep(-2.5, 1, yard);
    const rough = 0.05 * noise(x * 0.62, z * 0.62) + 0.022 * noise(x * 1.7, z * 1.7);
    // 길은 둘레보다 낮고, 바퀴가 다닌 두 줄은 더 낮으며, 밀려난 흙이 길섶에 얕게 쌓인다.
    let cut = -0.085 * (1 - smoothstep(-1, 0.6, edge)) + 0.035 * Math.exp(-(((edge - 0.65) / 0.42) ** 2));
    const rut = Math.exp(-(((lat - 0.72) / 0.17) ** 2)) * (0.45 + 0.75 * smoothstep(-0.5, 0.5, noise(x * 0.12 + 3, z * 0.12))); cut -= 0.05 * rut * (1 - 0.7 * inYard);
    cut = Math.min(cut, -0.05 * inYard);
    h += (rough + cut) * soft;
    // 길 끝의 흙둑. 마루에 바로 올라설 수 있게 돋운다.
    const bx = Math.abs(x - PIER_X), bank = (1 - smoothstep(1.25, 2.6, bx)) * smoothstep(90, 95, z) * (1 - smoothstep(PIER_Z + 0.25, PIER_Z + 1.5, z)); if (bank > 0) h = lerp(h, Math.max(h, PIER.top - 0.05 + 0.02 * noise(x * 2, z * 2)), bank);
    at.edge = Math.min(edge, yard + 0.4); at.lat = lat + inYard * 6;
    if (detail) {
      let leaf = 0; for (const t of treeSpots) { const d2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r); if (d2 < 6) leaf += t.amount * Math.exp(-d2 * 1.15); }
      at.leaf = Math.min(1, leaf + 0.45 * (1 - smoothstep(0.1, 0.8, wall)) * (1 - step));
      at.wear = Math.max(step, 0.75 * (1 - smoothstep(0.2, 1.5, wall)) * (0.6 + 0.4 * noise(x * 0.5, z * 0.5)));
    }
  }
  at.h = h;
  if (detail && dV > 0 && dS > 4) {
    const line = 415 + 110 * fbm(x / 260, z / 260 + 2, 2); const gap = smoothstep(-0.46, -0.16, fbm(x / 110 + 6, z / 110, 2) + 0.0012 * dV);
    at.forest = smoothstep(4, 30, dV + 9 * noise(x / 13, z / 13)) * smoothstep(2, 24, dS) * gap * (1 - smoothstep(line - 90, line + 50, h)) * smoothstep(0.5, 4, at.edge);
  }
  return h;
}

/** 물 밑을 포함한 맨땅의 높이. */
export const bedAt = (x, z) => survey(x, z, false);
const onPier = (x, z) => Math.abs(x - PIER.x) <= PIER.half && z >= PIER.z0 && z <= PIER.z1;
/** 발을 디디는 높이. 잔교 위에서는 널판의 높이다. */
export function heightAt(x, z) { return onPier(x, z) ? PIER.top : survey(x, z, false); }
/** 숲의 빽빽함 0..1. 마을 안은 0이다. */
export function forestAt(x, z) { survey(x, z, true); return at.forest; }
/** 먼 숲의 껍질이 나무를 대신하는 정도 0..1. 1이 아닌 곳은 진짜 나무가 서야 한다. 가장자리가 한 줄로 끊기지 않게 들쭉날쭉하다. */
export function shellShare(x, z) { const S = FOREST_SHELL; const d = dist2(x - S.center[0], z - S.center[1]); return d < S.from ? 0 : d > S.full + 52 ? 1 : smoothstep(S.from, S.full, d - 52 * clamp(0.5 + 1.1 * fbm(x / 62 + 2, z / 62, 3), 0, 1)); }
/** 발소리를 고르는 데 쓰는 땅의 종류. */
export function groundKind(x, z) {
  if (onPier(x, z)) return 'wood';
  survey(x, z, true); if (at.shore < 3.2) return at.edge < 0 ? 'gravel' : 'sand';
  if (at.edge < 0.1) return gravelly(x, z) > 0.5 ? 'gravel' : 'dirt';
  return at.wear > 0.55 ? 'dirt' : 'grass';
}
/** 길에서 자갈이 드러난 정도 0..1. 셰이더도 이 값을 받아 그린다. */
const gravelly = (x, z) => smoothstep(-0.12, 0.34, fbm(x / 7.5 + 40, z / 7.5, 2) + 0.35 * smoothstep(-1.1, 0.2, at.edge) - 0.3 * Math.exp(-(((at.lat - 0.72) / 0.3) ** 2)));

// ── 그물 ───────────────────────────────────────────────────────────────
const QUADS = 32, SIDE = QUADS + 1, ROOT = 8192, MAX_LEVEL = 10;
/** 자리마다 바라는 칸 크기(m)가 다른 네모 나무. 이웃한 잎의 단계 차이는 하나까지만 둔다. */
function quadtree(wanted, keep = () => true) {
  const leaves = new Map(); const key = (l, i, j) => l * 2 ** 40 + i * 2 ** 20 + j; const box = (l, i, j) => { const s = ROOT / 2 ** l; return { l, i, j, size: s, x: MAP.center[0] - ROOT / 2 + i * s, z: MAP.center[1] - ROOT / 2 + j * s }; };
  const split = (n, to) => { leaves.delete(key(n.l, n.i, n.j)); for (let k = 0; k < 4; k++) to.push(box(n.l + 1, n.i * 2 + (k & 1), n.j * 2 + (k >> 1))); };
  const stack = [box(0, 0, 0)];
  while (stack.length) { const n = stack.pop(); if (n.l < MAX_LEVEL && n.size / QUADS > wanted(n)) split(n, stack); else leaves.set(key(n.l, n.i, n.j), n); }
  const cover = (l, i, j) => { for (let k = l; k >= 0; k--) { const n = leaves.get(key(k, i >> (l - k), j >> (l - k))); if (n) return n; } return null; };
  const queue = [...leaves.values()].sort((a, b) => b.l - a.l);
  while (queue.length) {
    const n = queue.pop(); if (leaves.get(key(n.l, n.i, n.j)) !== n) continue; const top = 2 ** n.l;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = n.i + di, j = n.j + dj; if (i < 0 || j < 0 || i >= top || j >= top) continue; const m = cover(n.l, i, j); if (m && m.l < n.l - 1) { const kids = []; split(m, kids); for (const c of kids) { leaves.set(key(c.l, c.i, c.j), c); queue.push(c); } queue.push(n); } }
  }
  const out = []; for (const n of leaves.values()) if (keep(n)) { const top = 2 ** n.l; const coarse = (di, dj) => { const i = n.i + di, j = n.j + dj; if (i < 0 || j < 0 || i >= top || j >= top) return 0; const m = cover(n.l, i, j); return m && m.l < n.l ? 1 : 0; }; n.sides = coarse(-1, 0) | (coarse(1, 0) << 1) | (coarse(0, -1) << 2) | (coarse(0, 1) << 3); out.push(n); }
  return out;
}
/** 성긴 이웃과 맞닿은 변에서는 홀수 점을 짝수 점에 붙여 틈을 없앤다. */
const patterns = new Map();
function pattern(sides) {
  if (patterns.has(sides)) return patterns.get(sides); const o = [];
  const id = (i, j) => { if ((i === 0 && sides & 1) || (i === QUADS && sides & 2)) j &= ~1; if ((j === 0 && sides & 4) || (j === QUADS && sides & 8)) i &= ~1; return j * SIDE + i; };
  const tri = (a, b, c) => { if (a !== b && b !== c && a !== c) o.push(a, b, c); };
  for (let j = 0; j < QUADS; j++) for (let i = 0; i < QUADS; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1); if ((i + j) & 1) { tri(a, d, b); tri(b, d, c); } else { tri(a, c, b); tri(a, d, c); } }
  patterns.set(sides, o); return o;
}
/**
 * 네모 나무를 덩어리(Drawable)로 만든다. fill(node, f32, i16, base)이 꼭짓점을 채우고 높이 범위를 돌려준다.
 * 꼭짓점 크기는 stride 바이트이고 앞 12바이트가 위치다.
 */
export function buildPatches(world, { family, wanted, keep, stride, fill, group, draw, label }) {
  const clusters = new Map();
  for (const n of quadtree(wanted, keep)) { const up = Math.min(n.l, 2); const k = `${n.l}:${n.i >> up}:${n.j >> up}`; if (!clusters.has(k)) clusters.set(k, []); clusters.get(k).push(n); }
  const made = []; const count = SIDE * SIDE;
  for (const nodes of clusters.values()) {
    const buf = new ArrayBuffer(nodes.length * count * stride), f = new Float32Array(buf), s = new Int16Array(buf); let total = 0; for (const n of nodes) total += pattern(n.sides).length;
    const idx = new Uint32Array(total); let o = 0, lo = 1e9, hi = -1e9, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    nodes.forEach((n, k) => {
      const base = k * count; const [a, b] = fill(n, f, s, base); lo = Math.min(lo, a); hi = Math.max(hi, b); x0 = Math.min(x0, n.x); z0 = Math.min(z0, n.z); x1 = Math.max(x1, n.x + n.size); z1 = Math.max(z1, n.z + n.size);
      const p = pattern(n.sides); for (let q = 0; q < p.length; q++) idx[o++] = p[q] + base;
    });
    made.push(new Drawable({ family, vertex: [world.gpu.vertex(buf, label)], index: world.gpu.index(idx, label), indexCount: total, group, center: [(x0 + x1) / 2, (lo + hi) / 2, (z0 + z1) / 2], radius: Math.hypot(x1 - x0, hi - lo, z1 - z0) / 2 + 1, castShadow: false, label, ...draw }));
  }
  return made;
}

const PAD = SIDE + 2, gridH = new Float32Array(PAD * PAD);
const s16 = (v) => Math.round(clamp(v, -1, 1) * 32767);
/** 위치 12, 노멀·숲 8, 길섶 거리·길 가운데 거리·닳음·낙엽 8, 자갈 4 = 32바이트 */
function fillGround(n, f, s, base) {
  const step = n.size / QUADS; let lo = 1e9, hi = -1e9;
  for (let j = 0; j < PAD; j++) for (let i = 0; i < PAD; i++) {
    const x = n.x + (i - 1) * step, z = n.z + (j - 1) * step; const inner = i > 0 && j > 0 && i <= SIDE && j <= SIDE; const h = survey(x, z, inner); gridH[j * PAD + i] = h; if (!inner) continue;
    const v = base + (j - 1) * SIDE + i - 1, o = v * 8, q = v * 16; f[o] = x; f[o + 1] = h; f[o + 2] = z; if (h < lo) lo = h; if (h > hi) hi = h;
    s[q + 9] = s16(at.forest); s[q + 10] = s16(at.edge / 12); s[q + 11] = s16(at.lat / 12); s[q + 12] = s16(at.wear); s[q + 13] = s16(at.leaf); s[q + 14] = (at.edge < 3 ? Math.round(gravelly(x, z) * 255) : 0) | (at.forest > 0 ? Math.round(at.forest * shellShare(x, z) * 255) << 8 : 0);
  }
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const c = (j + 1) * PAD + i + 1; let nx = gridH[c - 1] - gridH[c + 1], nz = gridH[c - PAD] - gridH[c + PAD]; const ny = 2 * step, l = 1 / Math.hypot(nx, ny, nz); const q = (base + j * SIDE + i) * 16; s[q + 6] = s16(nx * l); s[q + 7] = s16(ny * l); s[q + 8] = s16(nz * l);
  }
  return [lo, hi + FOREST_SHELL.height];
}
/** 카메라는 마을을 벗어나지 않으므로, 칸 크기는 마을에서의 거리로 정한다. 길은 바퀴 자국이 보이게 가장 촘촘하다. */
function groundStep(n) {
  const cx = n.x + n.size / 2, cz = n.z + n.size / 2, r = n.size * 0.71; const dv = Math.max(0, villageDistance(cx, cz) - r); const far = 0.72 + dv * 0.02;
  if (n.size > 64) return n.size > 1024 ? 1 : far;
  if (dv > 0) return shoreDistance(cx, cz) + r < -26 ? Math.max(far, 4) : far;
  if (n.size > 16) return 0.25;
  findRoad(cx, cz); return road.edge < 8.6 || dist2(cx - PIER.x, cz - PIER.z0) < 15 ? 0.25 : 0.5;
}

/** 물과 먼 산 셰이더가 함께 쓰는 넓은 높이 지도(높이, 숲)와 설정. */
function landMap(world) {
  if (world.land) return world.land; const { gpu } = world; const N = MAP.res, cell = MAP.size / N; const data = new Uint16Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = MAP.center[0] - MAP.size / 2 + (i + 0.5) * cell, z = MAP.center[1] - MAP.size / 2 + (j + 0.5) * cell; const h = survey(x, z, true); const o = (j * N + i) * 2; data[o] = toHalf(h); data[o + 1] = at.forest > 0 ? toHalf(at.forest * shellShare(x, z)) : 0; }
  const tex = gpu.texture(N, N, 'rg16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, { label: 'landMap' });
  gpu.queue.writeTexture({ texture: tex }, data, { bytesPerRow: N * 4 }, [N, N]);
  const S = FOREST_SHELL; const info = gpu.uniform(new Float32Array([MAP.center[0], MAP.center[1], MAP.size, LAKE.level, S.center[0], S.center[1], S.from, S.full, S.height, PIER.x, PIER.z0, PIER.z1]), 'land');
  return (world.land = { tex, info });
}
const halfF = new Float32Array(1), halfU = new Uint32Array(halfF.buffer);
/** 16비트 실수로 바꾼다. */
export function toHalf(v) {
  halfF[0] = v; const b = halfU[0], s = (b >>> 16) & 0x8000; let e = ((b >>> 23) & 255) - 112; const m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff; if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) + 0x1000) >> 13; return (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}
export { landMap };

// ── 돌 ─────────────────────────────────────────────────────────────────
/** 울퉁불퉁한 돌 하나. 공을 여러 평면으로 깎아 모를 낸다. */
function stone(m, rnd, rows, cols) {
  const cuts = Array.from({ length: 11 }, () => { const n = norm([rnd.bell(), rnd.bell() * 0.8, rnd.bell()]); return [n, rnd.range(0.62, 0.95)]; }); const squash = [rnd.range(0.85, 1.15), rnd.range(0.5, 0.78), rnd.range(0.75, 1.05)];
  const P = (a, b) => { const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; let r = 1; for (const [n, k] of cuts) { const q = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (q > 1e-3) r = Math.min(r, k / q); } r *= 1 + 0.05 * noise(b * 2.2 + 9, a * 3); return [d[0] * r * squash[0], d[1] * r * squash[1], d[2] * r * squash[2]]; };
  m.use(MAT.rock); const base = m.count;
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const a = clamp((i / rows) * Math.PI, 0.02, Math.PI - 0.02), b = ((j % cols) / cols) * Math.PI * 2; const e = 0.12, p = P(a, b), q = P(a + e, b), r = P(a - e, b), s = P(a, b + e), t = P(a, b - e); let n = norm(cross([s[0] - t[0], s[1] - t[1], s[2] - t[2]], [q[0] - r[0], q[1] - r[1], q[2] - r[2]])); if (n[0] * p[0] + n[1] * p[1] + n[2] * p[2] < 0) n = [-n[0], -n[1], -n[2]]; m.vertex(p, n, [p[0], p[2]], undefined, p[1] < -0.2 ? 0.5 : 1); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j, b = a + cols + 1; m.tri(a, a + 1, b + 1); m.tri(a, b + 1, b); }
}
/** 길섶과 물가, 풀밭에 박힌 돌. */
function scatterStones(world, scene) {
  const rnd = new Random(77); const shapes = Array.from({ length: 5 }, (_, i) => { const big = i > 2; const m = new MeshBuilder(); stone(m, rnd.fork(i), big ? 12 : 7, big ? 18 : 10); return { m, big, spots: new Map() }; });
  const put = (x, z, size) => { const big = size > 0.16; const s = shapes[big ? rnd.int(3, 4) : rnd.int(0, 2)]; const y = survey(x, z, false) - size * rnd.range(0.12, 0.42); const q = quatMul(quatY(rnd.range(0, 6.28)), quatAxis([1, 0, 0], rnd.range(-0.25, 0.25))); const g = rnd.range(0.45, 0.85), warm = rnd.range(0.02, 0.18);
    const k = `${Math.floor(x / 32)}:${Math.floor(z / 32)}`; if (!s.spots.has(k)) s.spots.set(k, { inst: new Instances(), lo: [x, y, z], hi: [x, y, z] }); const c = s.spots.get(k); c.inst.add(mat4FromQuatPos(q, [x, y, z], size), [g * (1 + warm), g, g * (1 - warm)]); c.lo = c.lo.map((v, i) => Math.min(v, [x, y, z][i])); c.hi = c.hi.map((v, i) => Math.max(v, [x, y, z][i])); };
  for (const r of ROADS) for (let i = 0; i < r.points.length - 1; i++) {
    const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1]; const l = dist2(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l;
    for (let k = 0; k < l * 1.5; k++) { const t = rnd.next(), side = rnd.sign() * (r.width / 2 + rnd.bell() * 0.55 + 0.15), x = ax + (bx - ax) * t + nx * side, z = az + (bz - az) * t + nz * side; survey(x, z, true); if (at.wear < 0.5 && at.edge > -0.35 && dist2(x - SQUARE.center[0], z - SQUARE.center[1]) > SQUARE.radius - 0.5) put(x, z, 0.022 + 0.1 * rnd.next() ** 3.2); }
  }
  for (let i = 0; i < 2600; i++) { const x = rnd.range(-85, 125), z = rnd.range(86, 116); const d = shoreDistance(x, z); if (Math.abs(x - PIER.x) < 2.6 || d > 4.5 || d < -7) continue; const clump = noise(x * 0.16, z * 0.16 + 50); if (rnd.next() > 0.35 + clump) continue; put(x, z, clump > 0.45 && rnd.next() < 0.07 ? rnd.range(0.22, 0.62) : 0.025 + 0.16 * rnd.next() ** 3); }
  for (let i = 0; i < 1100; i++) { const x = rnd.range(-72, 82), z = rnd.range(-150, 92); survey(x, z, true); if (at.edge < 0.6 || at.wear > 0.3 || at.shore < 3) continue; if (rnd.next() > 0.3 + noise(x * 0.07 + 5, z * 0.07)) continue; put(x, z, rnd.next() < 0.05 ? rnd.range(0.2, 0.5) : 0.03 + 0.1 * rnd.next() ** 2.5); }
  for (const { m, big, spots } of shapes) {
    const shared = m.build(world, 'static', { label: '돌' });
    for (const c of spots.values()) { const inst = c.inst.upload(world.gpu, '돌 자리'); const center = c.lo.map((v, i) => (v + c.hi[i]) / 2);
      scene.drawables.add(new Drawable({ family: 'static', vertex: shared.vertex, index: shared.index, indexCount: shared.indexCount, group: world.renderer.group('static', { 0: inst.buffer, 1: world.materials.table }), instances: inst.count, center, radius: Math.hypot(...c.hi.map((v, i) => v - center[i])) + 1, maxDistance: big ? 220 : 55, maxCascade: big ? 2 : 1, label: '돌' })); }
  }
}

/** 땅과 먼 산을 만들어 장면에 올린다. */
export async function buildTerrain(world, scene) {
  const land = landMap(world);
  const group = world.renderer.group('terrain', { 0: land.tex, 1: land.info });
  const patches = buildPatches(world, { family: 'terrain', wanted: groundStep, stride: 32, fill: fillGround, group, label: '땅' });
  for (const d of patches) scene.drawables.add(d);
  scatterStones(world, scene);
  return { patches };
}
