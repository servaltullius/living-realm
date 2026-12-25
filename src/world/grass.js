// 풀과 낙엽과 고사리와 마른 풀대. 땅의 성질(높이, 빽빽함, 길이, 마른 정도, 낙엽)을 반 미터 칸의 표로 만들고,
// 풀잎과 낙엽은 grass.wgsl이 그 표를 보고 카메라 앞에만 심는다. 굵직한 풀은 herbs.js가 낱낱이 세운다.
import { Random, fbm2, noise2 } from '../core/random.js';
import { clamp, lerp, saturate, smoothstep } from '../core/math.js';
import { Drawable } from '../gpu/renderer.js';
import { BUILDINGS, FENCES, LANTERNS, PROPS, SQUARE, fromBuilding, nearestRoad } from './layout.js';
import { PIER, forestAt, shoreDistance } from './terrain.js';
import { treeSpots, wallDistance } from './trees.js';
import { plantHerbs } from './plant/herbs.js';
import { LEAF_TRIANGLES, repeat } from './plant/leafmesh.js';

/** 표가 덮는 땅. 플레이어가 갈 수 있는 곳에서 풀이 보이는 거리까지다. STEP은 천천히 변하는 값을 재는 간격(칸), VIEW는 풀이 보일 수 있는 길에서의 거리, FINE은 칸마다 따로 재는 거리(m)다. */
export const LAND = { x0: -160, z0: -160, cell: 0.5, w: 652, h: 532 }, STEP = 4, VIEW = 98, FINE = 45;
const LEAFY = { oak: 0, maple: 1, birch: 2, hazel: 3 };
/** 나무 아래 낙엽이 퍼지는 반지름(m, 크기 1일 때)과 짙기. */
const SHED = { oak: [6.6, 0.95], maple: [5.6, 1], birch: [4.6, 0.75], hazel: [2.4, 0.55] };

/** 풀잎의 거리별 그리기. points는 풀잎 하나의 꼭짓점 수, tile은 한 번에 그리는 네모칸의 크기(m). */
const SIDE = 6.5, BLADES = 22, FULL = 7, FADE = 1.1; // 1m에 놓는 포기 수, 포기 하나의 풀잎 수, 다 그리는 거리, 멀어지며 줄어드는 세기
const BLADE_BANDS = [
  { from: 0, to: 7, points: 9, tile: 2 }, { from: 7, to: 20, points: 5, tile: 4 }, { from: 20, to: 36, points: 3, tile: 6 }, { from: 36, to: 62, points: 3, tile: 8 },
];
const EYE = 1.6; // grass.wgsl이 거리를 잴 때 쓰는 눈높이
const LITTER = { side: 8, layers: 3, full: 9, fade: 1.25 }; // 1m에 놓는 자리 수, 한 자리에 겹치는 잎 수, 다 그리는 거리, 줄어드는 세기
const LITTER_BANDS = [{ from: 0, to: 8, points: 38, tile: 2 }, { from: 8, to: 16, points: 11, tile: 4 }, { from: 16, to: 22, points: 4, tile: 4 }, { from: 22, to: 42, points: 4, tile: 6 }];

/** 문 앞에서 길까지 밟아 다진 자리와의 거리(m). 디딤돌이 놓인 문간은 더 넓게 비운다. */
const doorways = BUILDINGS.map((b) => { const [ax, az] = fromBuilding(b, 0, b.d / 2), [sx, sz] = fromBuilding(b, 0, b.d / 2 + 0.6), [bx, bz] = nearestRoad(ax, az).at; return { ax, az, sx, sz, vx: bx - ax, vz: bz - az }; });
const doorDistance = (x, z) => { let best = 99; for (const p of doorways) { const t = saturate(((x - p.ax) * p.vx + (z - p.az) * p.vz) / (p.vx * p.vx + p.vz * p.vz)); best = Math.min(best, Math.hypot(x - p.ax - p.vx * t, z - p.az - p.vz * t), Math.hypot(x - p.sx, z - p.sz) - 0.75); } return best; };

/** 넓은 간격으로 잰 값을 칸마다 부드럽게 이어 주는 함수를 만든다. */
function coarseField(measure) {
  const w = LAND.w / STEP + 2, h = LAND.h / STEP + 2, v = new Float32Array(w * h), s = LAND.cell * STEP; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = measure(LAND.x0 + i * s, LAND.z0 + j * s);
  return (i, j) => { const x = i / STEP, z = j / STEP, a = Math.floor(x), b = Math.floor(z), f = x - a, g = z - b, o = b * w + a; return lerp(lerp(v[o], v[o + 1], f), lerp(v[o + w], v[o + w + 1], f), g); };
}
/** 나무마다 떨군 잎. 종류별로 쌓인 양을 돌려준다. */
function shedLeaves() {
  const w = LAND.w / STEP + 2, h = LAND.h / STEP + 2, s = LAND.cell * STEP, piles = Array.from({ length: 4 }, () => new Float32Array(w * h));
  for (const t of treeSpots()) {
    const shed = SHED[t.kind]; if (!shed) continue; const r = shed[0] * t.size, pile = piles[LEAFY[t.kind]], x = (t.x - LAND.x0) / s, z = (t.z - LAND.z0) / s, n = (r * 1.9) / s;
    for (let j = Math.max(0, Math.ceil(z - n)); j <= Math.min(h - 1, z + n); j++) for (let i = Math.max(0, Math.ceil(x - n)); i <= Math.min(w - 1, x + n); i++) pile[j * w + i] += shed[1] * Math.exp(-(((i - x) ** 2 + (j - z) ** 2) * s * s * 1.1) / (r * r));
  }
  return (i, j) => { const o = Math.round(j / STEP) * w + Math.round(i / STEP); return piles.map((p) => p[o]); };
}

/** 땅의 표. data는 칸마다 두 수(높이와 잎의 종류, 풀과 낙엽의 네 값)다. at(x, z)는 { grass, length, dry, litter, forest }를 돌려준다. */
function surveyGround(heightAt, floorAt) {
  const decked = (x, z) => [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]].some(([a, b]) => floorAt(x + a, z + b) > -Infinity); // 마루와 계단 밑에는 풀이 나지 않는다
  const { x0, z0, cell, w, h } = LAND, data = new Uint32Array(w * h * 2), bytes = new Uint8Array(data.buffer);
  const roadEdge = coarseField((x, z) => { const r = nearestRoad(x, z); return r.d - r.width / 2; }), forest = coarseField(forestAt), shore = coarseField(shoreDistance), high = coarseField(heightAt), wallFar = coarseField(wallDistance), shed = shedLeaves(), wide = coarseField((x, z) => fbm2(x / 17, z / 17, 3, 5)), parch = coarseField((x, z) => fbm2(x / 11, z / 11, 3, 9));
  // 울타리와 물건 둘레는 베지 않아 길게 자란다. 물건이 놓인 자리에는 나지 않는다.
  const kept = new Float32Array(w * h), bare = new Float32Array(w * h); const stamp = (map, x, z, r, v = 1) => { for (let j = Math.max(0, Math.floor((z - r - z0) / cell)); j <= Math.min(h - 1, (z + r - z0) / cell); j++) for (let i = Math.max(0, Math.floor((x - r - x0) / cell)); i <= Math.min(w - 1, (x + r - x0) / cell); i++) { const d = Math.hypot(x0 + (i + 0.5) * cell - x, z0 + (j + 0.5) * cell - z); map[j * w + i] = Math.max(map[j * w + i], v * (1 - smoothstep(r * 0.55, r, d))); } };
  for (const line of FENCES) for (let i = 0; i < line.length - 1; i++) { const [a, b] = [line[i], line[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2); for (let k = 0; k <= n; k++) stamp(kept, lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), 0.9); }
  for (const p of PROPS) { const r = { haystack: 2.4, cart: 1.5, table: 1.7, woodpile: 1.6, well: 1.7 }[p.kind] ?? 0.9; stamp(kept, ...p.at, r + 0.9, 0.9); stamp(bare, ...p.at, r); } for (const p of LANTERNS) if (p.kind === 'post') stamp(kept, ...p.at, 0.8);
  for (const t of treeSpots()) { const r = t.kind === 'hazel' ? 0.5 : 0.95 * t.size; stamp(bare, t.x, t.z, r, 0.85); if (t.hero) stamp(kept, t.x, t.z, r + 0.7, 0.8); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell, e = roadEdge(i, j); if (e > VIEW) continue;
    data[o * 2] = clamp(Math.round((((e < FINE ? heightAt(x, z) : high(i, j)) + 8) * 65535) / 96), 0, 65535); const like = o - (i & 1) - (j & 1) * w; if (e > FINE && like !== o && data[like * 2 + 1]) { data[o * 2] |= data[like * 2] & 0xff0000; data[o * 2 + 1] = data[like * 2 + 1]; continue; } // 먼 곳은 네 칸에 한 번만 잰다
    const s = shore(i, j), f = saturate(forest(i, j)), clump = fbm2(x / 3.4, z / 3.4, 2, 41), open = smoothstep(9, 22, e) * (1 - f);
    const yard = Math.hypot(x - SQUARE.center[0], z - SQUARE.center[1]) - SQUARE.radius, grain = noise2(x * 0.62, z * 0.62, 3), edge = Math.min(e, yard) + 0.30 * grain, wall = wallFar(i, j) < 11 ? wallDistance(x, z) : 11, door = wall < 9 ? doorDistance(x, z) : 9, patchy = wide(i, j);
    const base = wall < 2 ? smoothstep(0.12, 0.4, wall) * (1 - smoothstep(0.9, 2, wall)) * smoothstep(0.9, 1.6, door) : 0, long = Math.max(base, kept[o]);
    // 풀이 자라는 정도: 다져진 길에는 없고 길섶에서는 짧다
    let grow = smoothstep(-0.05, 0.75, edge) * smoothstep(0.55, 1.25, door) * smoothstep(0.05, 0.3, wall) * (1 - bare[o]) * (0.82 + 0.35 * patchy) * lerp(1, 0.42 + 0.45 * patchy, f) * smoothstep(1.6, 5.5, s) * (1 - lerp(0.45, 0.88, open) * smoothstep(0.12, 0.46, -clump - 0.2 * patchy)); grow = Math.max(grow, long * smoothstep(0.05, 0.3, wall) * (1 - bare[o]) * smoothstep(-0.1, 0.3, edge) * 0.95);
    if (wall < 9 && decked(x, z)) grow = 0;
    let length = lerp(0.095, 0.30 + 0.13 * patchy, smoothstep(0.2, 3.6, edge)) * lerp(1, 0.85, 1 - smoothstep(2, 9, Math.min(wall, 9))) * lerp(1, 0.75, f) * (0.70 - 0.15 * open + (0.95 + 0.25 * open) * smoothstep(-0.15, 0.62, clump + 0.55 * patchy)); length = Math.max(length, lerp(length, 0.40 + 0.1 * grain, long)); let dry = clamp(0.44 + 0.95 * parch(i, j) + 0.22 * clump + 0.12 * grain + 0.12 * f - 0.20 * long - 0.10 * (1 - smoothstep(2, 9, wall)), 0.05, 1);
    // 물가의 갈대. 잔교와 배 대는 곳은 비운다
    const reed = smoothstep(-2.4, -0.6, s) * (1 - smoothstep(1.2, 3.0, s)) * smoothstep(-0.10, 0.45, patchy + 0.65 * grain) * smoothstep(3.5, 7, Math.abs(x - PIER.x)); if (reed > 0.02) { grow = Math.max(grow, reed); length = lerp(length, 1.05 + 0.40 * grain + 0.35 * patchy, reed ** 1.6); dry = lerp(dry, 0.78 + 0.2 * grain, reed); }
    // 낙엽: 나무 아래에 깔리고, 길섶과 벽 밑에 바람이 몰아 놓는다
    const piles = shed(i, j), sum = piles[0] + piles[1] + piles[2] + piles[3], fall = 1 - Math.exp(-sum * 1.15), verge = Math.exp(-(((edge - 0.15) / 0.55) ** 2)); let litter = fall * lerp(0.15, 0.95, smoothstep(-1.2, 0.5, edge)) + verge * (0.08 + 0.45 * fall) + base * 0.35 * (0.4 + fall) + 0.045; litter *= smoothstep(0.3, 2.5, s) * smoothstep(-0.05, 0.1, wall);
    let pick = (((noise2(x * 3.7, z * 3.7, 11) * 0.5 + 0.5) * 7.31) % 1) * (sum + 0.04), kind = 1; for (let k = 0; k < 4; k++) { pick -= piles[k] + 0.01; if (pick <= 0) { kind = k; break; } }
    data[o * 2] |= kind << 16; const q = o * 8 + 4; bytes[q] = saturate(grow) * 255; bytes[q + 1] = saturate(length / 1.6) * 255; bytes[q + 2] = dry * 255; bytes[q + 3] = saturate(litter) * 255;
  }
  const at = (x, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); if (i < 0 || j < 0 || i >= w || j >= h) return null; const q = (j * w + i) * 8 + 4; return { grass: bytes[q] / 255, length: (bytes[q + 1] / 255) * 1.6, dry: bytes[q + 2] / 255, litter: bytes[q + 3] / 255, forest: saturate(forest(i, j)), edge: roadEdge(i, j), shore: shore(i, j), wall: wallFar(i, j) }; };
  return { data, at };
}

/** 네모칸마다 [가장 낮은 땅, 가장 높은 땅, 칸 밖으로 뻗는 거리]를 잰다. 아무것도 나지 않는 칸의 뻗는 거리는 -1이다. what: 0 풀, 1 낙엽
 * 표의 가장자리에 서면 표 밖도 보인다. 셰이더가 가장자리의 값을 이어 심으므로 보이는 거리(to)만큼 표 밖의 칸도 잰다. pad는 그렇게 덧댄 칸 수다. */
export function surveyLots(data, { tile, to }, what) {
  const { cell, w, h } = LAND, bytes = new Uint8Array(data.buffer), n = tile / cell, pad = Math.ceil(to / tile) + 1, across = Math.ceil(w / n) + 2 * pad, down = Math.ceil(h / n) + 2 * pad, box = new Float32Array(across * down * 3);
  for (let b = 0; b < down; b++) for (let a = 0; a < across; a++) {
    let lo = Infinity, hi = -Infinity, most = 0, long = 0; // 자리가 칸 밖으로 조금 흩어지므로 한 줄씩 더 넓게 본다
    const near = (v, end) => clamp(v, 0, end - 1), top = (b - pad) * n, left = (a - pad) * n;
    for (let j = near(top - 1, h); j <= near(top + n, h); j++) for (let i = near(left - 1, w); i <= near(left + n, w); i++) { const o = (j * w + i) * 2, y = (data[o] & 0xffff) * (96 / 65535) - 8, q = o * 4 + 4; lo = Math.min(lo, y); hi = Math.max(hi, y); most = Math.max(most, bytes[q + (what ? 3 : 0)]); long = Math.max(long, bytes[q + 1]); }
    box.set([lo, hi, !most ? -1 : what ? 0.5 : 0.4 + (long / 255) * 1.6 * 1.71 * 2.4], (b * across + a) * 3); // 1.71은 grass.wgsl의 blade가 풀잎마다 곱하는 길이의 최댓값, 2.4는 휘고 바람에 밀려 옆으로 눕는 정도다
  }
  return { across, down, pad, box };
}
/** 띠의 k번째 줄에서 제 거리 안에 있고 화면에 걸리는 칸들만 그리게 한다. 화면은 볼록하므로 걸리는 칸은 한 줄에서 늘 이어진다. */
export function aimRow(d, k, { from, to, tile }, { across, down, pad, box }, camera, planes) {
  const x0 = LAND.x0 - pad * tile, z0 = LAND.z0 - pad * tile, x = camera.position[0] - x0, z = camera.position[2] - z0, row = Math.floor((z - to) / tile) + k, half = tile / 2; let first = -1, last = -1; d.instances = 0;
  if (row < 0 || row >= down) return;
  for (let a = Math.max(0, Math.floor((x - to) / tile)), end = Math.min(across - 1, Math.floor((x + to) / tile)); a <= end; a++) {
    const o = (row * across + a) * 3, reach = box[o + 2]; if (reach < 0) continue;
    const dx = Math.abs((a + 0.5) * tile - x), dz = Math.abs((row + 0.5) * tile - z), e = half + 0.3; // 심는 자리는 칸 밖으로 0.3m까지 흩어진다
    if (Math.max(0, dx - e) ** 2 + Math.max(0, dz - e) ** 2 + EYE ** 2 >= to ** 2 || (dx + e) ** 2 + (dz + e) ** 2 + EYE ** 2 < from ** 2) continue;
    const cx = x0 + (a + 0.5) * tile, cz = z0 + (row + 0.5) * tile, cy = (box[o] + box[o + 1] + reach) / 2, ey = (box[o + 1] - box[o] + reach) / 2 + 0.3, ex = half + reach;
    if (planes.every((p) => p[0] * cx + p[1] * cy + p[2] * cz + p[3] + Math.abs(p[0]) * ex + Math.abs(p[1]) * ey + Math.abs(p[2]) * ex >= 0)) { if (first < 0) first = a; last = a; }
  }
  if (first >= 0) { d.firstInstance = row * across + first; d.instances = last - first + 1; }
}

/** 풀과 낙엽을 깐다. floorAt(x, z)는 건물이 깐 마루의 높이다(없으면 -Infinity). */
export async function buildGrass(world, scene, heightAt, floorAt = () => -Infinity) {
  const { gpu, renderer } = world, land = surveyGround(heightAt, floorAt), ground = gpu.storage(land.data, '땅의 표'); const { x0, z0, cell, w } = LAND;
  const strip = (points) => { const o = []; for (let i = 0; i + 2 < points; i++) o.push(...(i & 1 ? [i + 1, i, i + 2] : [i, i + 1, i + 2])); return o; };
  /** 거리 띠 하나를 그린다. what: 0 풀, 1 낙엽, 2 지는 잎. 멀어서 솎아 낸 층은 처음부터 그리지 않는다. */
  const lay = (what, b, side, layers, full, fade, one, label) => {
    const count = side * side * Math.ceil(layers * Math.min(1, (full / Math.max(b.from, 0.01)) ** fade)), prm = new ArrayBuffer(64), f = new Float32Array(prm), u = new Uint32Array(prm); const lots = what < 2 ? surveyLots(land.data, b, what) : null; f.set([x0, z0, cell, w, b.tile, lots?.across ?? 1, side, layers, b.from, b.to, full, fade]); u.set([what, b.points, lots?.pad ?? 0], 12);
    const draw = { family: 'grass', vertex: [], index: gpu.index(repeat(one, b.points, count), label), indexCount: count * one.length, group: renderer.group('grass', { 0: ground, 1: gpu.uniform(new Uint8Array(prm), label) }), castShadow: false, label };
    if (!lots) scene.drawables.add(new Drawable(draw)); else for (let k = 0, rows = Math.ceil((2 * b.to) / b.tile) + 2; k < rows; k++) scene.drawables.add(new Drawable({ ...draw, instances: 0, aim(camera, planes) { aimRow(this, k, b, lots, camera, planes); } }));
  };
  for (const b of [...BLADE_BANDS].reverse()) lay(0, b, b.tile * SIDE, BLADES, FULL, FADE, strip(b.points), '풀');
  for (const b of [...LITTER_BANDS].reverse()) lay(1, b, b.tile * LITTER.side, LITTER.layers, LITTER.full, LITTER.fade, LEAF_TRIANGLES[b.points], '낙엽');
  lay(2, { from: 0, to: 60, points: 11, tile: 44 }, 12, 1, 60, 1, LEAF_TRIANGLES[11], '지는 잎');
  plantHerbs(world, scene, land.at, heightAt, new Random(5521));
}
