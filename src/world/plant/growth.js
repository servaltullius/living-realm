// 나무가 자라는 규칙. 줄기에서 잔가지까지 빛이 드는 빈 곳을 찾아 뻗고, 제 무게로 처지며, 굵기는 그 위에 달린 가지의 몫을 더해 정해진다.
import { clamp, lerp, smoothstep } from '../../core/math.js';

const RAD = Math.PI / 180;
/** 셰이더의 LEAF_EDGES, AUTUMN과 같은 차례다. */
export const KIND = { oak: 0, maple: 1, birch: 2, hazel: 3, pine: 4, spruce: 5 };

// bark는 껍질 색, grain은 껍질 무늬가 1m에 되풀이되는 횟수와 세로로 늘인 정도다. leaf.grow는 멀어질 때 잎을 키우는 배율이다. 단풍은 잎 모양이 네모를 꽉 채워 같은 크기라도 넓게 보이므로 덜 키우고, 우듬지 속의 어둠을 셈할 때는 그만큼 큰 잎으로 친다.
// 가지 단계마다: gap 어미 가지에서 돋는 간격(m), from 돋기 시작하는 자리(0..1), angle 어미 가지와 벌어지는 각(도, 밑동에서 끝으로), len 길이, seg 한 마디(m), wander 굽는 정도, up 위로 솟는 힘, sag 끝이 처지는 힘, flat 옆으로만 돋는 정도
// profile은 우듬지의 높이 비율(0 아래, 1 꼭대기)에 따른 너비 비율이다.
const oval = (peak, power) => (t) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - peak) / (t < peak ? peak + 0.35 : 1.03 - peak), power)), 1 / power);
export const SPECIES = {
  oak: {
    height: 12.8, girth: 0.36, radius: 6.1, base: 0.22, top: 0.70, lean: 0.03, kinks: 0.10, profile: oval(0.42, 2.2), roots: 7, moss: 1, layer: 24, grain: [1.9, 0.62], bark: [0.52, 0.50, 0.48],
    leaf: { size: 0.153, count: 30000 }, tips: 0.0032,
    limb: { count: 10, angle: [84, 24], seg: 0.50, wander: 0.30, up: 0.05, sag: 0.012, seek: 0.5 },
    tiers: [{ gap: 0.60, from: 0.22, angle: [66, 42], len: 0.44, seg: 0.36, wander: 0.34, up: 0.05, sag: 0.02, seek: 0.7 }, { gap: 0.29, from: 0.12, angle: [62, 40], len: [0.65, 1.2], seg: 0.22, wander: 0.34, up: 0.05, sag: 0.03, seek: 0.5 }, { gap: 0.20, from: 0.10, angle: [60, 38], len: [0.20, 0.44], seg: 0.14, wander: 0.22, up: 0.0, sag: 0.10, seek: 0 }],
  },
  maple: {
    height: 13.6, girth: 0.26, radius: 4.8, base: 0.17, top: 0.93, lean: 0.03, kinks: 0.06, profile: oval(0.34, 2.0), roots: 6, moss: 0.8, layer: 24, grain: [2.6, 0.50], bark: [0.60, 0.58, 0.56],
    leaf: { size: 0.106, grow: 0.757, count: 30000 }, tips: 0.003,
    limb: { count: 21, angle: [70, 24], seg: 0.45, wander: 0.27, up: 0.09, sag: 0.02, seek: 0.4 },
    tiers: [{ gap: 0.50, from: 0.20, angle: [52, 38], len: 0.42, seg: 0.34, wander: 0.22, up: 0.06, sag: 0.03, seek: 0.6 }, { gap: 0.27, from: 0.12, angle: [52, 38], len: [0.55, 1.05], seg: 0.22, wander: 0.24, up: 0.04, sag: 0.05, seek: 0.4 }, { gap: 0.22, from: 0.10, angle: [50, 38], len: [0.20, 0.42], seg: 0.14, wander: 0.2, up: 0, sag: 0.12, seek: 0 }],
  },
  birch: {
    height: 14.6, girth: 0.135, radius: 2.9, base: 0.24, top: 0.985, lean: 0.045, kinks: 0.07, profile: oval(0.30, 1.8), roots: 5, moss: 0.5, layer: 25, grain: [1.0, 1.0], bark: [0.50, 0.50, 0.50], darkTwig: [0.105, 0.075, 0.062],
    leaf: { size: 0.092, count: 30000 }, tips: 0.0022,
    limb: { count: 34, angle: [52, 26], seg: 0.36, wander: 0.16, up: 0.05, sag: 0.075, seek: 0.3 },
    tiers: [{ gap: 0.40, from: 0.18, angle: [48, 34], len: 0.42, seg: 0.28, wander: 0.18, up: 0.0, sag: 0.13, seek: 0.4 }, { gap: 0.26, from: 0.15, angle: [48, 30], len: [0.5, 1.15], seg: 0.20, wander: 0.18, up: 0, sag: 0.30, seek: 0.2 }, { gap: 0.21, from: 0.08, angle: [42, 30], len: [0.18, 0.42], seg: 0.13, wander: 0.16, up: 0, sag: 0.22, seek: 0 }],
  },
  pine: {
    height: 15.8, girth: 0.23, radius: 3.7, base: 0.42, top: 0.975, lean: 0.03, kinks: 0.07, profile: oval(0.46, 2.4), roots: 5, moss: 0.5, layer: 24, grain: [1.5, 0.75], bark: [0.50, 0.42, 0.36], barkHigh: [0.82, 0.50, 0.32], stubs: 9,
    leaf: { size: 0.140, count: 26000 }, tips: 0.0045, needles: true,
    limb: { count: 28, angle: [92, 40], seg: 0.38, wander: 0.24, up: 0.07, sag: 0.02, seek: 0.4, whorl: 4 },
    tiers: [{ gap: 0.40, from: 0.30, angle: [58, 40], len: 0.42, seg: 0.30, wander: 0.24, up: 0.08, sag: 0.0, seek: 0.6 }, { gap: 0.12, from: 0.18, angle: [55, 38], len: [0.30, 0.62], seg: 0.20, wander: 0.22, up: 0.12, sag: 0.0, seek: 0.4 }],
  },
  spruce: {
    height: 18.0, girth: 0.23, radius: 3.3, base: 0.10, top: 1.0, lean: 0.015, kinks: 0.02, profile: (t) => Math.pow(1 - t, 0.90) * smoothstep(-0.12, 0.10, t) + 0.015, roots: 5, moss: 0.6, layer: 24, grain: [2.8, 0.85], bark: [0.50, 0.42, 0.37],
    leaf: { size: 0.150, count: 30000 }, tips: 0.0035, needles: true,
    limb: { count: 120, angle: [106, 62], seg: 0.30, wander: 0.14, up: 0.05, sag: 0.05, seek: 0, whorl: 6 },
    tiers: [{ gap: 0.17, from: 0.10, angle: [62, 44], len: 0.36, seg: 0.20, wander: 0.20, up: 0.0, sag: 0.10, seek: 0, flat: 0.55 }, { gap: 0.13, from: 0.05, angle: [56, 38], len: [0.09, 0.26], seg: 0.10, wander: 0.18, up: 0, sag: 0.16, seek: 0, flat: 0.8 }],
  },
  hazel: {
    height: 3.5, girth: 0.05, radius: 1.9, base: 0.03, top: 0.12, lean: 0.1, kinks: 0.1, profile: () => 1, roots: 0, moss: 0.3, layer: 24, grain: [2.6, 0.5], bark: [0.56, 0.48, 0.40],
    leaf: { size: 0.070, count: 11000 }, tips: 0.0025,
    limb: { count: 9, angle: [44, 8], seg: 0.30, wander: 0.20, up: 0.03, sag: 0.055, seek: 0.6, reach: 3.3 },
    tiers: [{ gap: 0.26, from: 0.18, angle: [46, 34], len: 0.36, seg: 0.22, wander: 0.24, up: 0.03, sag: 0.05, seek: 0.6 }, { gap: 0.13, from: 0.10, angle: [50, 36], len: [0.20, 0.45], seg: 0.15, wander: 0.2, up: 0, sag: 0.12, seek: 0 }],
  },
};

// ── 가지의 뼈대 ─────────────────────────────────────────────────────────
// 모든 가지의 마디를 한 줄로 늘어놓는다. 가지는 돋은 차례(굵은 단계부터)대로 쌓인다.
const MAX_NODES = 60000, MAX_BRANCHES = 12000;
const NX = new Float32Array(MAX_NODES), NY = new Float32Array(MAX_NODES), NZ = new Float32Array(MAX_NODES), NF = new Float32Array(MAX_NODES), NR = new Float32Array(MAX_NODES), LOAD = new Float32Array(MAX_NODES);
const B0 = new Int32Array(MAX_BRANCHES), BN = new Int32Array(MAX_BRANCHES), BT = new Uint8Array(MAX_BRANCHES), BP = new Int32Array(MAX_BRANCHES), BH = new Float32Array(MAX_BRANCHES), BA = new Float32Array(MAX_BRANCHES);
let nodes = 0, branches = 0;

// 가지가 얼마나 들어찼는지 적는 칸. 새 가지는 덜 찬 쪽, 곧 빛이 드는 쪽으로 굽는다.
const GX = 24, GY = 28, CROWD = 0.8; const crowd = new Float32Array(GX * GX * GY);
const cell = (x, y, z) => clamp(Math.floor(x / CROWD) + GX / 2, 0, GX - 1) + GX * (clamp(Math.floor(z / CROWD) + GX / 2, 0, GX - 1) + GX * clamp(Math.floor(y / CROWD), 0, GY - 1));

/** 가지 하나를 뻗는다. 돌려주는 값은 가지 번호. */
function shoot(rnd, rule, tier, parent, x, y, z, dx, dy, dz, length, flex0, flex1, phase, age) {
  const n = Math.max(2, Math.round(length / rule.seg)), step = length / n; const b = branches++; B0[b] = nodes; BN[b] = n + 1; BT[b] = tier; BP[b] = parent; BH[b] = phase; BA[b] = age; let kx = 0, ky = 0, kz = 0;
  for (let i = 0; i <= n; i++) {
    NX[nodes] = x; NY[nodes] = y; NZ[nodes] = z; NF[nodes] = lerp(flex0, flex1, (i / n) ** 1.4); LOAD[nodes++] = 0; if (i === n) break; const w = rule.wander * Math.sqrt(step * 2);
    kx = kx * 0.45 + rnd.bell() * w; ky = ky * 0.45 + rnd.bell() * w * 0.8; kz = kz * 0.45 + rnd.bell() * w; dx += kx; dy += ky + rule.up * step * 2 - rule.sag * (i / n) * (1 + i / n); dz += kz;
    if (rule.seek) {
      const px = x + dx * 0.5, py = y + dy * 0.5, pz = z + dz * 0.5, k = rule.seek * 0.10;
      dx += k * (crowd[cell(px - CROWD, py, pz)] - crowd[cell(px + CROWD, py, pz)]); dz += k * (crowd[cell(px, py, pz - CROWD)] - crowd[cell(px, py, pz + CROWD)]); dy += k * 0.6 * (crowd[cell(px, py - CROWD, pz)] - crowd[cell(px, py + CROWD, pz)]);
    }
    const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz); dx *= l; dy *= l; dz *= l; x += dx * step; y += dy * step; z += dz * step; if (y < 0.25) { y = 0.25; dy = Math.abs(dy) * 0.4; } if (tier === 1 || tier === 2) crowd[cell(x, y, z)] += step * (tier === 1 ? 1.4 : 1);
  }
  return b;
}

/** 어미 가지에서 갈라져 나오는 방향. turn은 어미 가지를 도는 각, open은 벌어지는 각이다. */
const D = [0, 0, 0];
function fork(tx, ty, tz, turn, open, flat) {
  let ax = ty, ay = -tx, az = 0; if (Math.abs(tz) > 0.92) { ax = 0; ay = tz; az = -ty; } let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; if (flat) { ax = -tz; ay = 0; az = tx; l = Math.hypot(ax, az) || 1; ax /= l; az /= l; } const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
  const c = Math.cos(turn), s = Math.sin(turn), co = Math.cos(open), so = Math.sin(open); D[0] = tx * co + (ax * c + bx * s) * so; D[1] = ty * co + (ay * c + by * s) * so; D[2] = tz * co + (az * c + bz * s) * so;
}

/** 종(sp)의 버릇대로 뼈대를 세운다. grove가 참이면 숲에서 자라 아래 가지가 없고 우듬지가 좁다. */
function growSkeleton(sp, rnd, grove) {
  nodes = 0; branches = 0; crowd.fill(0); const H = sp.height * (grove ? 1.12 : 1) * rnd.range(0.94, 1.06), R = sp.radius * (grove ? 0.74 : 1), base = grove && sp.leaf.count > 7000 ? Math.max(sp.base + 0.16, 0.34) : sp.base;
  // 줄기
  const lean = rnd.range(0, 6.283), tilt = sp.lean * rnd.range(0.4, 1.4); const trunk = shoot(rnd, { seg: 0.5, wander: sp.kinks, up: 0.10, sag: 0, seek: 0 }, 0, -1, 0, -0.5, 0, Math.sin(lean) * tilt, 1, Math.cos(lean) * tilt, H * sp.top + 0.5, 0, 0.12, 0, 0); for (let i = 0; i < BN[trunk]; i++) if (i < 2) { NX[i] = 0; NZ[i] = 0; NY[i] = i * 0.5 - 0.5; }
  const T = BN[trunk], yTop = NY[T - 1]; const onTrunk = (y) => { let i = 0; while (i < T - 2 && NY[i + 1] < y) i++; return i; };
  // 큰 가지. 소나무와 가문비는 한 해에 한 층씩 돌려난다. 넓은잎나무는 볕이 덜 드는 쪽(poor)의 가지가 짧아 우듬지가 한쪽으로 치우친다.
  const L = sp.limb, first = H * base, poor = rnd.range(0, 6.283); let turn = rnd.range(0, 6.283); const total = L.count;
  for (let i = 0; i < total; i++) {
    let u = (i + rnd.range(0.1, 0.9)) / total; if (L.whorl) u = (Math.floor(i / L.whorl) + rnd.range(0.35, 0.65)) / Math.ceil(total / L.whorl); if (sp === SPECIES.oak) u = u ** 0.85; const y = lerp(first, yTop - 0.05, u), k = onTrunk(y), f = clamp((y - NY[k]) / (NY[k + 1] - NY[k]), 0, 1); const x = lerp(NX[k], NX[k + 1], f), z = lerp(NZ[k], NZ[k + 1], f);
    turn += L.whorl ? 6.283 / L.whorl + rnd.bell() * 0.35 : 2.3998 + rnd.bell() * 0.5; const open = lerp(L.angle[0], L.angle[1], u) * RAD * rnd.range(0.86, 1.12); const t = (y - first) / (H - first); let len = L.reach ? L.reach * rnd.range(0.7, 1.05) : (R * sp.profile(clamp(t + 0.10 * Math.cos(open), 0, 1))) / Math.max(Math.sin(open), 0.45) * rnd.range(0.78, 1.1); if (!L.whorl) len *= 1.06 - 0.34 * Math.max(0, Math.cos(turn - poor)); if (grove) len *= rnd.range(0.7, 1.05); len = clamp(len, 0.16, H - y + 1.2);
    const s = Math.sin(open); shoot(rnd, L, 1, k, x, y, z, Math.sin(turn) * s, Math.cos(open), Math.cos(turn) * s, len, 0.12 * (y / H) * 0.6, 0.42, rnd.next(), rnd.bell() * 0.5);
  }
  if (sp.stubs) for (let i = 0; i < sp.stubs; i++) { const y = lerp(1.6, first, rnd.next()), k = onTrunk(y), a = rnd.range(0, 6.283); shoot(rnd, { ...L, seek: 0, seg: 0.2 }, 9, k, NX[k], y, NZ[k], Math.sin(a), rnd.range(-0.15, 0.15), Math.cos(a), rnd.range(0.25, 1.1), 0, 0.06, 0, 0); }
  // 줄기 끝도 큰 가지처럼 잔가지를 낸다.
  let from = trunk, to = branches; const tiers = sp.tiers;
  for (let q = 0; q < tiers.length; q++) {
    const rule = tiers[q], last = q === tiers.length - 1; let spin = rnd.range(0, 6.283);
    for (let b = from; b < to; b++) {
      if (BT[b] === 9) continue; const n = BN[b] - 1, s = B0[b]; let len = 0; for (let i = 0; i < n; i++) len += Math.hypot(NX[s + i + 1] - NX[s + i], NY[s + i + 1] - NY[s + i], NZ[s + i + 1] - NZ[s + i]); const start = b === trunk ? Math.max(0.86, base) : rule.from; const own = b === trunk ? R * 0.55 : len, count = Math.max(b === trunk ? 6 : 1, Math.round((len * (1 - start)) / rule.gap));
      for (let i = 0; i <= count; i++) {
        const tip = i === count, u = tip ? 1 : start + (1 - start) * ((i + rnd.range(0.15, 0.85)) / count), g = Math.min(n - 1, Math.floor(u * n)), f = u * n - g, j = s + g; const tx = NX[j + 1] - NX[j], ty = NY[j + 1] - NY[j], tz = NZ[j + 1] - NZ[j], tl = 1 / (Math.hypot(tx, ty, tz) || 1);
        spin += rule.flat ? Math.PI : 2.3998 + rnd.bell() * 0.7; const open = tip ? rnd.range(0.05, 0.3) : lerp(rule.angle[0], rule.angle[1], u) * RAD * rnd.range(0.8, 1.2); fork(tx * tl, ty * tl, tz * tl, rule.flat ? spin + rnd.bell() * rule.flat : spin, open, rule.flat); if (!last && !rule.flat && D[1] < -0.45) { D[1] *= -0.3; }
        const l = (Array.isArray(rule.len) ? rnd.range(rule.len[0], rule.len[1]) : Math.max(0.16, own * rule.len * rnd.range(0.7, 1.25) * (1 - 0.62 * u) + 0.12)) * (tip ? 0.8 : 1);
        shoot(rnd, rule, q + 2, j, NX[j] + tx * f, NY[j] + ty * f, NZ[j] + tz * f, D[0], D[1], D[2], l, lerp(NF[j], NF[j + 1], f), Math.min(1, NF[s + n] + (last ? 0.35 : 0.22)), BH[b], BA[b] + rnd.bell() * (last ? 0.12 : 0.3)); if (branches > MAX_BRANCHES - 4 || nodes > MAX_NODES - 64) return { H, R, base, trunk, leafy: from };
      }
    }
    from = to; to = branches;
  }
  return { H, R, base, trunk, leafy: from };
}

/** 굵기: 끝에서 밑동으로 내려오며 달린 가지의 몫을 더한다. 밑동이 girth가 되게 맞춘다. */
function thicken(sp, girth) {
  const P = 2.35, tip = Math.pow(sp.tips, P);
  for (let b = branches - 1; b >= 0; b--) { const s = B0[b]; let a = tip * (BT[b] === 9 ? 12 : 1); for (let i = BN[b] - 1; i >= 0; i--) { a += LOAD[s + i] + tip * 0.25; LOAD[s + i] = a; } if (BP[b] >= 0) LOAD[BP[b]] += a; }
  const root = Math.pow(LOAD[Math.min(2, BN[0] - 2)], 1 / P), e = Math.log(girth / sp.tips) / Math.log(root / sp.tips); for (let i = 0; i < nodes; i++) NR[i] = sp.tips * Math.pow(Math.pow(LOAD[i], 1 / P) / sp.tips, e);
}

// ── 껍질 ───────────────────────────────────────────────────────────────
/** 껍질의 꼭짓점과 삼각형을 모으는 곳. 꼭짓점은 32바이트이고 셰이더의 Skin과 짝이다. */
export class Wood {
  constructor() { this.cap = 1 << 18; this.f = new Float32Array(this.cap * 8); this.u = new Uint32Array(this.f.buffer); this.count = 0; this.idx = new Uint32Array(1 << 20); this.n = 0; }
  put(x, y, z, nx, ny, nz, ao, u, v, flex, phase, r, g, b) {
    if (this.count === this.cap) { this.cap *= 2; const f = new Float32Array(this.cap * 8); f.set(this.f); this.f = f; this.u = new Uint32Array(f.buffer); }
    const o = this.count * 8, l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z; this.u[o + 3] = (Math.round(nx * l) & 255) | ((Math.round(ny * l) & 255) << 8) | ((Math.round(nz * l) & 255) << 16) | (Math.round(ao * 127) << 24);
    this.f[o + 4] = u; this.f[o + 5] = v; this.u[o + 6] = Math.round(clamp(flex, 0, 1) * 255) | (Math.round(phase * 255) << 8); this.u[o + 7] = Math.round(r * 255) | (Math.round(g * 255) << 8) | (Math.round(b * 255) << 16); return this.count++;
  }
  tri(a, b, c) { if (this.n + 3 > this.idx.length) { const i = new Uint32Array(this.idx.length * 2); i.set(this.idx); this.idx = i; } this.idx[this.n++] = a; this.idx[this.n++] = b; this.idx[this.n++] = c; }
}
/** 껍질 색. 굵기와 높이에 따라 달라진다. */
const tone = [0, 0, 0];
function barkTone(sp, r, y, H) {
  let c = sp.bark, k = 1; if (sp.barkHigh) { const t = smoothstep(0.22, 0.5, y / H); tone[0] = lerp(c[0], sp.barkHigh[0], t); tone[1] = lerp(c[1], sp.barkHigh[1], t); tone[2] = lerp(c[2], sp.barkHigh[2], t); c = tone; }
  if (sp.darkTwig) { const t = 1 - smoothstep(0.016, 0.042, r), d = sp.darkTwig, low = 1 - 0.6 * (1 - smoothstep(0.05, 1.1, y)); tone[0] = lerp(c[0] * low, d[0], t); tone[1] = lerp(c[1] * low, d[1], t); tone[2] = lerp(c[2] * low, d[2], t); return tone; }
  if (r < 0.012) k = 0.8; tone[0] = c[0] * k; tone[1] = c[1] * k; tone[2] = c[2] * k; return tone;
}
/** 마디 b의 [i0, i1]을 관으로 두른다. rings는 고리 수, sides는 모의 수. 무늬는 둘레에 꼭 맞게 정수 번 되풀이해 이음매가 없다. 굵은 가지는 돋은 자리에 고리를 더 두어 어미 가지 쪽으로 부풀린다. */
function wrap(wood, sp, b, sides, rings, H, i0 = 0, i1 = BN[b] - 1, swell = null, link = true) {
  const s = B0[b], round = NR[s + (i0 >> 0)] * 6.28318, turns = Math.max(1, Math.round(round * sp.grain[0])), rise = (turns / round) * sp.grain[1]; let ux = 0, uy = 0, uz = 0, v = (b * 0.37) % 1, along = 0, px = 0, py = 0, pz = 0; const first = wood.count, phase = BH[b], gap = (i1 - i0) / (rings - 1), host = link && BP[b] >= 0 && NR[s] > 0.012 ? NR[BP[b]] : 0; if (host) rings += 3;
  for (let i = 0; i < rings; i++) {
    const g = Math.min(i1, i0 + (host ? (i < 4 ? i / 4 : i - 3) : i) * gap), a = Math.min(BN[b] - 2, Math.floor(g)), f = g - a, j = s + a; let tx = NX[j + 1] - NX[j], ty = NY[j + 1] - NY[j], tz = NZ[j + 1] - NZ[j]; if (f < 0.3 && a > 0) { tx += NX[j] - NX[j - 1]; ty += NY[j] - NY[j - 1]; tz += NZ[j] - NZ[j - 1]; } let l = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1); tx *= l; ty *= l; tz *= l;
    if (!i) { if (Math.abs(ty) > 0.9) { ux = 0; uy = -tz; uz = ty; } else { ux = tz; uy = 0; uz = -tx; } } const d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= l; uy *= l; uz *= l; const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
    const x = NX[j] + (NX[j + 1] - NX[j]) * f, y = NY[j] + (NY[j + 1] - NY[j]) * f, z = NZ[j] + (NZ[j + 1] - NZ[j]) * f, r0 = NR[j] + (NR[j + 1] - NR[j]) * f, flex = NF[j] + (NF[j + 1] - NF[j]) * f; if (i) { const d = Math.hypot(x - px, y - py, z - pz); along += d; v += d * rise; } px = x; py = y; pz = z; const near = host && Math.exp(-((along / (host * 2.1)) ** 2)), r = r0 * (1 + (swell ? swell(y) : 0.75 * near)); const c = barkTone(sp, lerp(r0, host, near), y, H), cr = c[0], cg = c[1], cb = c[2], ao = clamp(0.62 + y * 0.12, 0, 1) * (1 - 0.4 * near);
    for (let q = 0; q <= sides; q++) { const h = q / sides, an = h * 6.28318, co = Math.cos(an), si = Math.sin(an); const nx = ux * co + wx * si, ny = uy * co + wy * si, nz = uz * co + wz * si; wood.put(x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, ao, h * turns, v, flex, phase, cr, cg, cb); }
  }
  if (link) for (let i = 0; i < rings - 1; i++) for (let q = 0; q < sides; q++) { const a = first + i * (sides + 1) + q, c = a + sides + 1; wood.tri(a, a + 1, c + 1); wood.tri(a, c + 1, c); }
}
/** 뿌리목이 벌어진 정도. */
const flare = (y) => 0.62 * Math.exp(-Math.max(0, y + 0.1) / 0.34) + 0.12 * Math.exp(-Math.max(0, y) / 1.3);
/** 가까이서 보는 줄기. 뿌리 쪽으로 골이 지고 옹이와 굴곡이 있다. 이어서 뿌리를 땅에 묻는다. */
function trunkAndRoots(wood, sp, rnd, H) {
  const T = BN[0], sides = 28, step = 0.2, rows = Math.max(8, Math.ceil((T - 1) * 0.5 / step)); const heads = Array.from({ length: sp.roots }, (_, i) => ({ a: ((i + rnd.range(0.2, 0.8)) / sp.roots) * 6.28318, k: rnd.range(0.6, 1.25) })); const P = new Float32Array((rows + 1) * (sides + 1) * 3), M = new Float32Array((rows + 1) * 5); const warp = rnd.range(0, 60);
  const at = (a, i) => { const p0 = Math.max(0, i - 1), p2 = Math.min(T - 1, i + 1), p3 = Math.min(T - 1, i + 2); return (f) => 0.5 * (2 * a[i] + (a[p2] - a[p0]) * f + (2 * a[p0] - 5 * a[i] + 4 * a[p2] - a[p3]) * f * f + (3 * a[i] - a[p0] - 3 * a[p2] + a[p3]) * f * f * f); };
  for (let j = 0; j <= rows; j++) {
    const g = (j / rows) * (T - 1), i = Math.min(T - 2, Math.floor(g)), f = g - i, x = at(NX, i)(f), y = at(NY, i)(f), z = at(NZ, i)(f), r = lerp(NR[i], NR[i + 1], f); M.set([x, y, z, r, lerp(NF[i], NF[i + 1], f)], j * 5); const low = flare(y), deep = 0.55 * Math.exp(-Math.max(0, y) / 1.1);
    for (let q = 0; q <= sides; q++) {
      const an = ((q % sides) / sides) * 6.28318; let lobe = 0; for (const h of heads) { let d = Math.abs(an - h.a) % 6.28318; if (d > Math.PI) d = 6.28318 - d; lobe = Math.max(lobe, h.k * Math.exp(-(((d * sp.roots) / 2.6) ** 2))); }
      const wavy = 0.045 * Math.sin(an * 3 + y * 1.1 + warp) + 0.035 * Math.sin(an * 5 - y * 1.9 + warp * 2) + 0.03 * Math.sin(y * 3.1 + an * 2 + warp * 3); const k = r * (1 + low * (0.30 + 1.15 * lobe) + deep * (lobe - 0.5) * 0.35 + wavy); const o = (j * (sides + 1) + q) * 3; P[o] = x + Math.cos(an) * k; P[o + 1] = y; P[o + 2] = z + Math.sin(an) * k;
    }
  }
  const first = wood.count, turns = Math.max(1, Math.round(NR[2] * 6.28318 * sp.grain[0])), rise = (turns / (NR[2] * 6.28318)) * sp.grain[1]; let v = 0;
  for (let j = 0; j <= rows; j++) {
    const m = j * 5, y = M[m + 1], r = M[m + 3]; if (j) v += Math.hypot(M[m] - M[m - 5], y - M[m - 4], M[m + 2] - M[m - 3]) * rise; const c = barkTone(sp, Math.max(r, 0.05), y, H), cr = c[0], cg = c[1], cb = c[2];
    for (let q = 0; q <= sides; q++) {
      const a = (j * (sides + 1) + ((q + 1) % sides)) * 3, b = (j * (sides + 1) + ((q + sides - 1) % sides)) * 3, c1 = (Math.min(rows, j + 1) * (sides + 1) + q) * 3, d = (Math.max(0, j - 1) * (sides + 1) + q) * 3; const ax = P[c1] - P[d], ay = P[c1 + 1] - P[d + 1], az = P[c1 + 2] - P[d + 2], bx = P[a] - P[b], by = P[a + 1] - P[b + 1], bz = P[a + 2] - P[b + 2]; const o = (j * (sides + 1) + q) * 3, h = q / sides;
      wood.put(P[o], P[o + 1], P[o + 2], ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, clamp(0.45 + y * 0.5, 0.3, 1), h * turns, v, M[m + 4], BH[0], cr, cg, cb);
    }
  }
  for (let j = 0; j < rows; j++) for (let q = 0; q < sides; q++) { const a = first + j * (sides + 1) + q, c = a + sides + 1; wood.tri(a, c + 1, a + 1); wood.tri(a, c, c + 1); }
  // 뿌리: 밑동의 골을 이어 밖으로 뻗다가 땅속으로 든다. 비탈에서도 뜨지 않게 끝을 깊이 묻는다.
  const girth = NR[1]; for (const h of heads) {
    const S = 12, len = girth * rnd.range(4.5, 9.0) * h.k, r0 = girth * 0.46 * h.k; let a = h.a, x = NX[1] + Math.cos(a) * girth * 1.05, z = NZ[1] + Math.sin(a) * girth * 1.05; const first2 = wood.count, ring = 8, c = barkTone(sp, 0.1, 0.2, H), cr = c[0], cg = c[1], cb = c[2];
    for (let i = 0; i <= S; i++) {
      const t = i / S; if (i) { a += rnd.bell() * 0.26; x += (Math.cos(a) * len) / S; z += (Math.sin(a) * len) / S; } const r = r0 * (1 - 0.80 * t) * (1 + 0.12 * Math.sin(i * 1.7 + warp)), y = r0 * 0.75 * (1 - t) ** 3 - r * 0.30 - 0.34 * t ** 3 + 0.022 * Math.sin(i * 1.3 + warp * 2), sx = -Math.sin(a), sz = Math.cos(a);
      for (let q = 0; q <= ring; q++) { const an = (q / ring) * 6.28318, co = Math.cos(an), si = Math.sin(an); wood.put(x + sx * co * r, y + si * r * 0.85, z + sz * co * r, sx * co, si, sz * co, 0.55 + 0.3 * Math.max(si, 0), (q / ring) * Math.max(1, Math.round(turns * 0.4)), t * len * rise, 0, 0, cr, cg, cb); }
    }
    for (let i = 0; i < S; i++) for (let q = 0; q < ring; q++) { const p = first2 + i * (ring + 1) + q, n = p + ring + 1; wood.tri(p, n + 1, p + 1); wood.tri(p, n, n + 1); }
  }
}

// ── 성긴 나무 ───────────────────────────────────────────────────────────
/** 멀리서 쓰는 나무는 모두 같은 짜임(관 COARSE.tubes개, 고리 rings, 모 sides)이라 한 번에 여러 종류를 그린다. */
export const COARSE = { tubes: 44, rings: 4, sides: 6, trunk: 3 };
function coarseWood(wood, sp, H) {
  const first = wood.count, T = BN[0] - 1; const cut = [0, 0.16, 0.5, 1]; for (let i = 0; i < COARSE.trunk; i++) wrap(wood, sp, 0, COARSE.sides, COARSE.rings, H, cut[i] * T, cut[i + 1] * T, flare, false);
  const big = []; for (let b = 1; b < branches; b++) if (BT[b] === 1 || BT[b] === 2) big.push(b); big.sort((p, q) => NR[B0[q]] * BN[q] - NR[B0[p]] * BN[p]);
  for (let i = 0; i < COARSE.tubes - COARSE.trunk; i++) wrap(wood, sp, big[Math.min(i, big.length - 1)], COARSE.sides, COARSE.rings, H, 0, undefined, null, false); return first;
}

// ── 잎 ────────────────────────────────────────────────────────────────
const VOX = 0.55, VX = 30, VY = 40; const dens = new Float32Array(VX * VX * VY), dark = new Float32Array(VX * VX * VY);
const vox = (x, y, z) => { const i = Math.floor(x / VOX) + VX / 2, j = Math.floor(y / VOX), k = Math.floor(z / VOX) + VX / 2; return i < 0 || k < 0 || j < 0 || i >= VX || k >= VX || j >= VY ? -1 : i + VX * (k + VX * j); };
/** 잔가지마다 잎을 단다. 앞쪽 번호일수록 바깥 잎이 많아, 앞에서부터 조금만 그려도 나무 모양이 남는다. */
function leaves(sp, rnd, S, grove) {
  const { size } = sp.leaf, count = sp.leaf.count * (grove ? 0.7 : 1), twigs = branches - S.leafy; const per = Math.min(17, count / twigs); // 숲의 나무는 우듬지가 좁은 만큼 잎도 적다
  const cap = Math.ceil(twigs * (per + 1)); const X = new Float32Array(cap), Y = new Float32Array(cap), Z = new Float32Array(cap), A = new Float32Array(cap * 3), U = new Float32Array(cap * 3), F = new Float32Array(cap), H = new Float32Array(cap), G = new Float32Array(cap); let n = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let b = S.leafy; b < branches; b++) {
    const s = B0[b], m = BN[b] - 1, c = Math.floor(per + rnd.next()); let turn = rnd.range(0, 6.283);
    for (let i = 0; i < c; i++) {
      const u = sp.needles ? (i + rnd.range(0.2, 1)) / c : 0.18 + 0.82 * ((i + rnd.next()) / c), g = Math.min(m - 1, Math.floor(u * m)), f = u * m - g, j = s + g; let tx = NX[j + 1] - NX[j], ty = NY[j + 1] - NY[j], tz = NZ[j + 1] - NZ[j]; const l = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1); tx *= l; ty *= l; tz *= l; const x = NX[j] + (NX[j + 1] - NX[j]) * f, y = NY[j] + (NY[j + 1] - NY[j]) * f, z = NZ[j] + (NZ[j + 1] - NZ[j]) * f; turn += 2.4 + rnd.bell() * 0.5;
      // 잎은 가지에서 옆으로 돋아 끝이 처지고, 앞면은 하늘과 바깥을 본다. 바늘잎은 가지를 따라 앞으로 눕는다.
      let sx = Math.cos(turn), sy = 0.25 * Math.sin(turn * 1.7), sz = Math.sin(turn); const out = Math.sqrt(x * x + z * z) || 1; let ax, ay, az, ux, uy, uz;
      if (sp.needles) { ax = tx + sx * 0.22; ay = ty + 0.10 + sy * 0.4; az = tz + sz * 0.22; ux = sx * 0.3; uy = 1; uz = sz * 0.3; } else { const droop = rnd.range(0.1, 0.95); ax = tx * 0.45 + sx * 0.8 + (x / out) * 0.2; ay = ty * 0.3 + sy - droop; az = tz * 0.45 + sz * 0.8 + (z / out) * 0.2; ux = (x / out) * 0.5 + rnd.bell() * 0.9; uy = 0.9 + rnd.bell() * 0.6; uz = (z / out) * 0.5 + rnd.bell() * 0.9; }
      const al = 1 / Math.sqrt(ax * ax + ay * ay + az * az); ax *= al; ay *= al; az *= al; const k = n * 3; A[k] = ax; A[k + 1] = ay; A[k + 2] = az; U[k] = ux; U[k + 1] = uy; U[k + 2] = uz; X[n] = x; Y[n] = y; Z[n] = z; F[n] = NF[j] + (NF[j + 1] - NF[j]) * f; H[n] = BH[b]; G[n] = BA[b]; if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z; if (x > hi[0]) hi[0] = x; if (y > hi[1]) hi[1] = y; if (z > hi[2]) hi[2] = z; n++;
    }
  }
  // 잎이 가린 정도: 칸마다 하늘과 바깥 쪽으로 잎의 두께를 잰다.
  dens.fill(0); dark.fill(-1); for (let i = 0; i < n; i++) { const v = vox(X[i], Y[i], Z[i]); if (v >= 0) dens[v] += 1; } const area = ((size / (sp.leaf.grow ?? 1)) ** 2 * (sp.needles ? 0.24 : 0.36)) / (VOX * VOX); const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, cy = lerp(lo[1], hi[1], 0.42), rx = Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2, ry = hi[1] - cy;
  const keys = new Float64Array(n), data = new Uint32Array(n * 4), half = new Uint16Array(data.buffer), small = new Uint8ClampedArray(data.buffer), E = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].map((e) => e || 1); const depth = new Float32Array(n), outer = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = vox(X[i], Y[i], Z[i]); if (v >= 0) { if (dark[v] < 0) { const x = X[i], y = Y[i], z = Z[i]; let ox = x - cx, oy = (y - cy) * 0.8, oz = z - cz; const l = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1); ox *= l; oy *= l; oz *= l; let up = 0, side = 0; for (let k = 1; k < 6; k++) { const a = vox(x, y + k * VOX, z), b = vox(x + ox * k * VOX, y + oy * k * VOX, z + oz * k * VOX); if (a >= 0) up += dens[a]; if (b >= 0) side += dens[b]; } dark[v] = (0.5 * dens[v] + 0.45 * up + 0.55 * side) * area; } depth[i] = dark[v]; }
    const ox = (X[i] - cx) / rx, oy = (Y[i] - cy) / (Y[i] > cy ? ry : cy - lo[1] + 0.1), oz = (Z[i] - cz) / rx; outer[i] = Math.min(1, Math.sqrt(ox * ox + oy * oy + oz * oz)); keys[i] = Math.floor(rnd.next() * (1.4 - outer[i]) * 700000) * 65536 + i;
  }
  keys.sort();
  for (let q = 0; q < n; q++) {
    const key = keys[q], i = key - Math.floor(key / 65536) * 65536, o = q * 8, c = q * 16, k = i * 3, ax = A[k], ay = A[k + 1], az = A[k + 2]; let ex, ey, ez; if (Math.abs(ay) > 0.98) { ex = 1; ey = 0; ez = 0; } else { const l = 1 / Math.sqrt(ax * ax + az * az); ex = -az * l; ey = 0; ez = ax * l; } const gx = ey * az - ez * ay, gy = ez * ax - ex * az, gz = ex * ay - ey * ax; const roll = Math.atan2(U[k] * ex + U[k + 1] * ey + U[k + 2] * ez, U[k] * gx + U[k + 1] * gy + U[k + 2] * gz);
    const l1 = 1 / (Math.abs(ax) + Math.abs(ay) + Math.abs(az)); let px = ax * l1, pz = az * l1; if (ay < 0) { const t = (1 - Math.abs(pz)) * (px >= 0 ? 1 : -1); pz = (1 - Math.abs(px)) * (pz >= 0 ? 1 : -1); px = t; }
    half[o] = ((X[i] - lo[0]) / E[0]) * 65535; half[o + 1] = ((Y[i] - lo[1]) / E[1]) * 65535; half[o + 2] = ((Z[i] - lo[2]) / E[2]) * 65535; small[c + 6] = rnd.next() * 255; small[c + 7] = (0.14 + 0.86 * Math.exp(-depth[i] * 0.55)) * 255; small[c + 8] = (px * 0.5 + 0.5) * 255; small[c + 9] = (pz * 0.5 + 0.5) * 255; small[c + 10] = (roll / 6.28318 + (roll < 0 ? 1 : 0)) * 255; small[c + 11] = F[i] * 255;
    // 바깥과 꼭대기부터 물들고, 가지마다 이르고 늦음이 있다.
    const age = 0.12 + 0.36 * outer[i] ** 2 + 0.26 * ((Y[i] - lo[1]) / E[1]) + G[i] * 0.55 + rnd.bell() * 0.12; small[c + 12] = H[i] * 255; small[c + 13] = ((age + 0.15) / 1.3) * 255; small[c + 14] = outer[i] * 255; small[c + 15] = rnd.next() * 255;
  }
  return { data, count: n, lo, ext: E, crown: [cx, cy, cz, rx], ry };
}

/**
 * 나무 모양 하나를 만든다. wood에 껍질을 이어 쌓고 잎과 치수를 돌려준다.
 * index는 이 모양의 삼각형이 wood.idx에서 시작하는 곳과 수다.
 */
export function growTree(name, rnd, wood, grove) {
  const sp = SPECIES[name], S = growSkeleton(sp, rnd, grove), girth = sp.girth * (grove ? 0.86 : 1); thicken(sp, girth); const start = wood.n;
  if (sp.roots) trunkAndRoots(wood, sp, rnd, S.H); else wrap(wood, sp, 0, 6, BN[0], S.H);
  for (let b = 1; b < branches; b++) { const n = BN[b], r = NR[B0[b]]; if (r < 0.007) wrap(wood, sp, b, 3, Math.max(2, Math.min(3, n)), S.H); else wrap(wood, sp, b, r > 0.07 ? 10 : r > 0.03 ? 7 : 5, r > 0.03 ? n : Math.max(3, Math.ceil(n * 0.75)), S.H); }
  const index = [start, wood.n - start], coarse = coarseWood(wood, sp, S.H), L = leaves(sp, rnd, S, grove); return { name, sp, kind: KIND[name], height: S.H, girth, index, coarse, leaves: L, twigs: branches - S.leafy, branches, nodes };
}
