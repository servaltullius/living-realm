// 마을의 큰 나무와 둘레의 숲. 모양 스무남은 가지를 길러 두고 크기와 방향과 색을 바꾸어 세운다.
// 가까운 나무는 한 그루씩, 먼 나무는 칸으로 묶어 그린다. 거리마다 쓰는 잎의 수와 껍질의 촘촘함은 BANDS가 정한다.
import { Random } from '../core/random.js';
import { clamp, lerp, smoothstep, quatMul, quatY, quatAxis, quatRotate } from '../core/math.js';
import { Drawable } from '../gpu/renderer.js';
import { BUILDINGS, FENCES, LANTERNS, PROPS, SQUARE, TREES, nearestRoad, toBuilding } from './layout.js';
import { forestAt, shellShare, shoreDistance } from './terrain.js';
import { COARSE, SPECIES, Wood, growTree } from './plant/growth.js';
import { LEAF_TRIANGLES, repeat } from './plant/leafmesh.js';

/** 카메라가 갈 수 있는 곳의 끝: 길에서 떨어진 거리와 남쪽 끝(m). 이보다 먼 나무에는 가까운 모양을 준비하지 않는다. */
const REACH = 40, SOUTH = -118;
const SMALL = 16, BIG = 48; // 묶는 칸의 크기(m)
/** 잎의 거리별 그리기. grow는 거리 1m마다 잎이 커지는 정도, least는 처음부터 키우는 배율이다.
 * 그림자는 카메라 거리가 아니라 그림자 단계(cascade)로 나눈다. 해가 낮아 100m 밖의 나무도 발밑에 그림자를 던지므로, 가까운 땅을 맡은 단계에는 먼 나무도 제 크기의 잎으로 그리고 먼 땅을 맡은 단계에만 크고 성긴 잎을 쓴다. 단계 0~2의 to는 그 단계의 지도가 해 쪽으로 닿는 거리(renderer.js의 near)에 지도의 가운데까지를 더한 값이다. */
const GROW = 0.0046;
const LEAF_BANDS = [
  { from: 0, to: 7, per: 'tree', points: 38, grow: GROW }, { from: 7, to: 14, per: 'tree', points: 11, grow: GROW },
  { from: 14, to: 24, per: 'tree', points: 11, grow: GROW }, { from: 24, to: 38, per: 'tree', points: 11, grow: GROW },
  { from: 38, to: 62, per: 'tree', points: 4, grow: GROW }, { from: 62, to: 95, per: 'small', points: 4, grow: GROW }, { from: 95, to: 145, per: 'big', points: 4, grow: GROW }, { from: 145, to: 1e4, per: 'big', points: 4, grow: GROW },
  { from: 0, to: 24, per: 'tree', points: 11, shadow: [0, 1] }, { from: 24, to: 180, per: 'tree', points: 4, shadow: [0, 1] }, { from: 0, to: 265, per: 'tree', points: 4, least: 1.25, shadow: [2, 2] },
  { from: 0, to: 40, per: 'small', points: 4, grow: 0.008, least: 2.6, shadow: [3, 3] }, { from: 40, to: 90, per: 'small', points: 4, grow: 0.008, least: 2.6, shadow: [3, 3] }, { from: 90, to: 1e4, per: 'big', points: 4, grow: 0.008, least: 2.6, shadow: [3, 3] },
];
const BARK_BANDS = [
  { from: 0, to: 24, per: 'tree' }, { from: 24, to: 80, per: 'small', tubes: COARSE.tubes }, { from: 80, to: 1e4, per: 'big', tubes: 12 }, { from: 0, to: 180, per: 'tree', shadow: [0, 1] }, { from: 0, to: 265, per: 'small', tubes: COARSE.tubes, shadow: [2, 2] }, { from: 0, to: 70, per: 'small', tubes: 26, shadow: [3, 3] }, { from: 70, to: 1e4, per: 'big', tubes: 8, shadow: [3, 3] },
];
/** 기르는 모양: [종, 숲에서 자란 것인지, 몇 가지]. */
const FORMS = [['oak', false, 2], ['oak', true, 2], ['maple', false, 3], ['maple', true, 2], ['birch', false, 2], ['birch', true, 2], ['pine', false, 2], ['pine', true, 1], ['spruce', false, 2], ['spruce', true, 2], ['hazel', false, 3]];

// 먼 숲의 껍질(terrain.wgsl)과 같은 자리에 침엽수가 모이도록 셰이더의 잡음을 그대로 옮긴다.
const fract = (v) => v - Math.floor(v);
const hash = (x, y) => { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
const fbm = (x, y, n) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * vnoise(x, y); t += a; a *= 0.5; const nx = 1.6 * x - 1.2 * y + 11.3; y = 1.2 * x + 1.6 * y + 11.3; x = nx; } return s / t; };
const pineShare = (x, z) => smoothstep(0.30, 0.72, 0.47 + (fbm(x * 0.0052 + 9, z * 0.0052 + 9, 3) - 0.5) * 1.56);

/** 건물 벽까지의 거리(m). */
export function wallDistance(x, z) {
  let best = 99; for (const b of BUILDINGS) { if (Math.abs(x - b.at[0]) + Math.abs(z - b.at[1]) > 60) continue; const [lx, lz] = toBuilding(b, x, z); const qx = Math.abs(lx) - b.w / 2, qz = Math.abs(lz) - b.d / 2; const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); if (d < best) best = d; } return best;
}
const lineDistance = (line, x, z) => { let best = 99; for (let i = 0; i < line.length - 1; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], vx = bx - ax, vz = bz - az, t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1); best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t)); } return best; };

/** 나무를 세울 자리 [{ kind, grove, x, z, size, hue }]. 낙엽을 까는 쪽(grass.js)도 같은 자리를 본다. */
let planted = null;
export function treeSpots() { return (planted ??= plant(new Random(4107))); }
function plant(rnd) {
  const list = TREES.map((t) => ({ kind: t.kind, grove: false, x: t.at[0], z: t.at[1], size: t.size, hue: rnd.bell() * 0.12, hero: true }));
  const clear = (x, z, room) => { const r = nearestRoad(x, z); if (r.d - r.width / 2 < room || Math.hypot(x - SQUARE.center[0], z - SQUARE.center[1]) < SQUARE.radius + room || wallDistance(x, z) < room + 1 || shoreDistance(x, z) < 4) return false; for (const f of FENCES) if (lineDistance(f, x, z) < Math.min(room, 1.4)) return false; for (const p of [...PROPS, ...LANTERNS]) if (Math.hypot(x - p.at[0], z - p.at[1]) < room) return false; for (let i = 0; i < TREES.length; i++) if (Math.hypot(x - list[i].x, z - list[i].z) < room * 1.6) return false; return true; };
  const taken = new Map(), lone = (x, z, gap) => { const i = Math.floor(x / 4), j = Math.floor(z / 4); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of taken.get((i + a) * 4096 + j + b) ?? []) if (Math.hypot(t[0] - x, t[1] - z) < gap) return false; const k = i * 4096 + j; if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, z]); return true; };
  const broad = (x, z, edge) => { const r = rnd.next(), wet = 1 - smoothstep(10, 45, shoreDistance(x, z)); if (r < 0.20 + 0.30 * edge + 0.35 * wet) return 'birch'; return vnoise(x / 31 + 7, z / 31) + rnd.bell() * 0.22 > 0.5 ? 'maple' : 'oak'; };
  // 숲
  const S = 6.7; for (let j = -36; j <= 36; j++) for (let i = -36; i <= 36; i++) {
    const x = (i + (j & 1) * 0.5 + rnd.bell() * 0.42) * S, z = -20 + (j * 0.92 + rnd.bell() * 0.42) * S, r = rnd.next(), g = rnd.next(); const f = forestAt(x, z); if (f < 0.04 || r > f * 1.15 * (1 - shellShare(x, z)) || !clear(x, z, 4.2) || !lone(x, z, 3.6)) continue;
    const edge = 1 - smoothstep(0.35, 0.95, f), conifer = rnd.next() < pineShare(x, z); const kind = conifer ? (rnd.next() < 0.26 + 0.3 * edge ? 'pine' : 'spruce') : broad(x, z, edge); const young = g < 0.16; list.push({ kind, grove: rnd.next() > edge * 1.2 && !young, x, z, size: young ? rnd.range(0.36, 0.62) : rnd.range(0.68, 1.28), hue: (0.5 - fbm(x * 0.011 + 3, z * 0.011 + 3, 3)) * 1.0 + rnd.bell() * 0.36 });
  }
  // 숲 가장자리와 나무 밑의 떨기나무
  for (let j = -44; j <= 26; j++) for (let i = -30; i <= 30; i++) { const x = (i + rnd.bell() * 0.45) * 5, z = -20 + (j + rnd.bell() * 0.45) * 5, r = rnd.next(); const f = forestAt(x, z); if (f < 0.05 || r > 0.34 * (0.45 + 0.9 * smoothstep(0.9, 0.3, f)) * (0.4 + 1.2 * vnoise(x / 9, z / 9 + 4)) || remoteness(x, z) > 70 || !clear(x, z, 2.6) || !lone(x, z, 1.9)) continue; list.push({ kind: 'hazel', grove: false, x, z, size: rnd.range(0.55, 1.25), hue: rnd.bell() * 0.35 }); }
  // 마을 뒤편에 드문드문 선 나무와 덤불. 길가의 자리는 설계도에만 맡긴다.
  for (let j = -15; j <= 11; j++) for (let i = -6; i <= 6; i++) { const x = 3 + (i + rnd.bell() * 0.45) * 9.5, z = -20 + (j + rnd.bell() * 0.45) * 9.5, r = rnd.next(), k = rnd.next(), far = nearestRoad(x, z).d; if (forestAt(x, z) > 0.05 || far < 13 || r > 0.30 * smoothstep(13, 30, far) + 0.06 || !clear(x, z, 5)) continue; const bush = k < 0.5; list.push({ kind: bush ? 'hazel' : broad(x, z, 0.8), grove: false, x, z, size: bush ? rnd.range(0.6, 1.1) : rnd.range(0.5, 1.0), hue: rnd.bell() * 0.25 }); }
  return list;
}
/** 카메라가 가장 가까이 올 수 있는 거리의 아래 끝(m). */
const remoteness = (x, z) => Math.max(0, nearestRoad(x, z).d - REACH, SOUTH - z);

/** 모양들을 길러 그래픽 카드에 올린다. */
function raiseForms(world, rnd) {
  const wood = new Wood(), forms = []; for (const [name, grove, n] of FORMS) for (let i = 0; i < n; i++) forms.push(Object.assign(growTree(name, rnd.fork(forms.length * 7 + 3), wood, grove), { grove }));
  const total = forms.reduce((s, f) => s + f.leaves.count, 0), leaves = new Uint32Array(total * 4), table = new ArrayBuffer(forms.length * 96), tf = new Float32Array(table), tu = new Uint32Array(table); let at = 0;
  forms.forEach((f, i) => { const L = f.leaves, o = i * 24; leaves.set(L.data, at * 4); f.reach = Math.hypot(L.crown[3] * 1.15, Math.max(f.height - L.crown[1], L.crown[1]) + 0.6); tf.set([...L.lo, f.sp.leaf.size, ...L.ext, f.sp.leaf.grow ?? 1, ...L.crown, L.ry, f.sp.layer, f.sp.moss, f.girth], o); tu.set([at, L.count, f.kind, 0, f.coarse, 0, 0, 0], o + 16); at += L.count; });
  const { gpu } = world; return { forms, table: gpu.storage(new Uint8Array(table), '나무 모양'), leaves: gpu.storage(leaves, '나무 잎'), skins: gpu.storage(new Uint8Array(wood.f.buffer, 0, wood.count * 32), '나무 껍질'), index: gpu.index(wood.idx.subarray(0, wood.n), '나무 껍질') };
}
/** 잎과 성긴 껍질이 함께 쓰는 삼각형 번호. */
function sharedIndexes(gpu, most) {
  const out = {}; for (const [points, one] of Object.entries(LEAF_TRIANGLES)) out[points] = { buffer: gpu.index(repeat(one, +points, most), '잎'), per: one.length };
  const { tubes, rings, sides } = COARSE, tube = []; for (let t = 0; t < tubes; t++) for (let i = 0; i < rings - 1; i++) for (let q = 0; q < sides; q++) { const a = (t * rings + i) * (sides + 1) + q, c = a + sides + 1; tube.push(a, a + 1, c + 1, a, c + 1, c); }
  return Object.assign(out, { tube: gpu.index(new Uint32Array(tube), '성긴 껍질'), perTube: (rings - 1) * sides * 6 });
}

/** 나무와 숲을 세운다. 돌려주는 colliders는 걷는 사람이 부딪히는 줄기다. */
export async function buildTrees(world, scene, heightAt) {
  const { gpu, renderer } = world, rnd = new Random(2911); const made = raiseForms(world, rnd.fork(1)), { forms } = made; const spots = treeSpots(); const pickers = {}; forms.forEach((f, i) => { (pickers[`${f.name}${f.grove}`] ??= []).push(i); });
  const cellOf = (t, s) => (Math.floor(t.x / s) + 512) * 1024 + Math.floor(t.z / s) + 512; for (const t of spots) { t.big = cellOf(t, BIG); t.small = cellOf(t, SMALL); } spots.sort((a, b) => a.big - b.big || a.small - b.small);
  // 자리마다 모양을 고르고 돌리고 조금 기울인다
  const data = new ArrayBuffer(spots.length * 64), f = new Float32Array(data), u = new Uint32Array(data); const turns = {};
  spots.forEach((t, i) => {
    const choice = pickers[`${t.kind}${t.grove && SPECIES[t.kind].roots > 0}`] ?? pickers[`${t.kind}false`]; const n = (turns[t.kind] = (turns[t.kind] ?? 0) + 1); t.form = choice[n % choice.length]; const F = forms[t.form], tilt = t.hero ? 0.012 : 0.03; const q = quatMul(quatAxis([Math.cos(i * 2.4), 0, Math.sin(i * 2.4)], rnd.bell() * tilt), quatY(rnd.range(0, 6.283))); t.y = heightAt(t.x, t.z) - 0.04; t.remote = remoteness(t.x, t.z); t.leafy = F.sp.needles ? 1 : t.hero ? rnd.range(0.86, 1) : clamp(rnd.range(0.62, 1.12), 0, 1);
    const tall = rnd.range(0.88, 1.16), c = quatRotate(q, F.leaves.crown.map((v, a) => v * t.size * (a === 1 ? tall : 1))); t.mid = [t.x + c[0], t.y + c[1], t.z + c[2]]; t.reach = F.reach * t.size * Math.max(1, tall); t.crown = F.leaves.crown[3] * t.size * 0.75; f.set([t.x, t.y, t.z, t.size, ...q, t.hue, rnd.range(0.86, 1.14), rnd.next(), t.leafy], i * 16); u[i * 16 + 12] = t.form; f[i * 16 + 13] = tall;
  });
  const trees = gpu.storage(new Uint8Array(data), '나무 자리'); const most = Math.max(...forms.map((q) => q.leaves.count)), shared = sharedIndexes(gpu, most);
  const spans = { tree: spots.map((t, i) => [i, 1]), small: [], big: [] }; for (const k of ['small', 'big']) for (let i = 0; i < spots.length;) { let j = i; while (j < spots.length && spots[j][k] === spots[i][k] && spots[j].big === spots[i].big) j++; spans[k].push([i, j - i]); i = j; }
  // crown은 셰이더의 reachOf가 빼는 값이다. 한 그루씩 그리는 나무는 이 값으로 꼭 한 거리에만 걸리게 한다.
  const bound = ([i, n]) => { if (n === 1) return { center: spots[i].mid, radius: spots[i].reach, crown: spots[i].crown }; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = i; k < i + n; k++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], spots[k].mid[a] - spots[k].reach); hi[a] = Math.max(hi[a], spots[k].mid[a] + spots[k].reach); } const center = lo.map((v, a) => (v + hi[a]) / 2); let radius = 0; for (let k = i; k < i + n; k++) radius = Math.max(radius, Math.hypot(...spots[k].mid.map((v, a) => v - center[a])) + spots[k].reach); return { center, radius }; }; const bounds = Object.fromEntries(Object.entries(spans).map(([k, list]) => [k, list.map(bound)]));
  const near = ([i, n], limit) => { for (let k = i; k < i + n; k++) if (spots[k].remote - spots[k].reach < limit) return true; return false; };
  const uniform = (b, points) => gpu.uniform(new Float32Array([b.from, b.to, b.shadow ? 1 : 0, b.grow ?? 0, points, b.tubes ? 1 : 0, b.least ?? 1, 0]), '나무 거리');
  const add = (family, b, group, index, count, span, box, label, firstIndex = 0) => scene.drawables.add(new Drawable({ family, vertex: [], index, indexCount: count, firstIndex, group, instances: span[1], firstInstance: span[0], center: box.center, radius: box.radius, ...box.crown === undefined ? { minDistance: Math.max(0, b.from - box.radius), maxDistance: b.to } : { minDistance: b.from && b.from + box.crown - 0.05, maxDistance: b.to + box.crown - box.radius + 0.05 }, castShadow: !!b.shadow, ...b.shadow && { minCascade: b.shadow[0], maxCascade: b.shadow[1], sunOnly: true }, label }));
  for (const b of BARK_BANDS) { const group = renderer.group('bark', { 0: trees, 1: made.table, 2: made.skins, 3: uniform(b, 1) }); spans[b.per].forEach((s, k) => { if (!near(s, b.to)) return; const box = bounds[b.per][k]; if (b.tubes) add('bark', b, group, shared.tube, b.tubes * shared.perTube, s, box, '나무 껍질'); else { const [first, n] = forms[spots[s[0]].form].index; add('bark', b, group, made.index, n, s, box, '나무 껍질', first); } }); }
  for (const b of LEAF_BANDS) {
    const groups = {}, entries = (points) => (groups[points] ??= renderer.group('leaf', { 0: trees, 1: made.table, 2: made.leaves, 3: uniform(b, points) })), brush = b.from < 14 && !b.shadow ? 18 : 4; // 바늘잎은 화면 가까이서만 여섯 가닥을 다 그린다
    spans[b.per].forEach((s, k) => {
      if (!near(s, b.to)) return; let n = 0; for (let i = s[0]; i < s[0] + s[1]; i++) { const F = forms[spots[i].form], s0 = F.sp.leaf.size * spots[i].size, k2 = (s0 / Math.max(s0 * (b.least ?? 1), b.from * (b.grow ?? 0) * (F.sp.leaf.grow ?? 1))) ** 2 * lerp(1, 0.72, smoothstep(18, 60, b.from)); n = Math.max(n, Math.ceil(F.leaves.count * Math.min(1, k2 * spots[i].leafy * 1.14))); }
      const points = b.per === 'tree' && forms[spots[s[0]].form].sp.needles ? brush : b.points, mesh = shared[points]; add('leaf', b, entries(points), mesh?.buffer ?? null, n * (mesh?.per ?? points), s, bounds[b.per][k], '나뭇잎');
    });
  }
  return { colliders: spots.filter((t) => t.remote === 0).map((t) => ({ at: [t.x, t.z], r: t.kind === 'hazel' ? 0.4 * t.size : forms[t.form].girth * t.size * 1.2 + 0.04 })), count: spots.length, spots };
}
