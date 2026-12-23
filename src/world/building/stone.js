// 돌 일. 기초, 굴뚝, 디딤돌.
import { MAT } from '../../gpu/materials.js';
import { noise2 } from '../../core/random.js';
import { FACE } from './kit.js';

/** 돌 색 하나. 같은 산의 돌이라도 덩이마다 밝기와 빛깔이 다르다. */
export function stoneTint(R, st, k = 1) {
  const s = R.range(0.36, 0.64) * k, w = 0.012 + R.bell() * 0.034;
  return [st.stone[0] * s * 2 + w, st.stone[1] * s * 2 + w * 0.35, st.stone[2] * s * 2 - w * 0.7];
}
/** 상자의 네 벽을 앞, 오른쪽, 뒤, 왼쪽 차례로 벽의 틀에 놓고 fn(이름, 길이)를 부른다. */
export function around(k, { x0, x1, z0, z1 }, fn) {
  k.within([x0, 0, z1], [1, 0, 0], [0, 0, 1], () => fn('front', x1 - x0)); k.within([x1, 0, z1], [0, 0, -1], [1, 0, 0], () => fn('right', z1 - z0));
  k.within([x1, 0, z0], [-1, 0, 0], [0, 0, -1], () => fn('back', x1 - x0)); k.within([x0, 0, z0], [0, 0, 1], [-1, 0, 0], () => fn('left', z1 - z0));
}

/** 벽면을 막돌로 채운다. 줄마다 높이가 다르고 큰 돌 곁에는 작은 돌을 둘 쌓는다. floor(u)보다 낮은 돌은 빼고, holes는 비운다. */
export function rubble(k, u0, u1, y0, y1, z, st, o = {}) {
  const { R } = k, { size = 1, floor = null, holes = [], mossy = 0.3 } = o, seed = R.range(0, 200); let y = y1;
  while (y > y0 + 0.03) {
    let h = R.range(0.11, 0.30) * size; if (y - h < y0 + 0.09) h = y - y0;
    for (let u = u0 - R.range(0, 0.12); u < u1 - 0.04;) {
      let w = (h > 0.17 ? R.range(0.15, 0.46) : R.range(0.13, 0.34)) * size; if (u1 - u - w < 0.12) w = u1 - u; const a = Math.max(u, u0), cx = (a + u + w) / 2, wide = u + w - a, wob = 0.030 * noise2(cx * 1.4 + seed, y * 2) + 0.010 * R.bell(); u += w; if (wide < 0.07) continue;
      const cy = y - h / 2 + wob; if (holes.some((q) => cx + wide * 0.35 > q[0] && cx - wide * 0.35 < q[1] && cy > q[2] && cy < q[3])) continue; const low = floor ? floor(cx) : -Infinity; if (y < low - 0.05) continue;
      const damp = Math.max(0, 1 - (cy - (floor ? low : y0)) / 0.5), put = (x, v, ww, hh) => { const c = stoneTint(R, st, 1 - 0.28 * damp); k.use(MAT.slab, c, Math.max(0, mossy * (0.45 + 0.8 * noise2(x * 0.7 + seed, v)) + 0.30 * damp + R.range(-0.15, 0.05)), 0.78 + 0.22 * (1 - damp)); k.faceStone(x, v, ww - R.range(0.002, 0.014), hh * R.range(0.94, 1.05) - 0.006, z + R.range(-0.012, 0.016), { round: R.range(0.018, 0.042), oval: R.range(0.08, 0.30) }); };
      if (h > 0.2 && wide < 0.26 && R.next() < 0.35) { const e = h * R.range(0.4, 0.6); put(cx, y - e / 2 + wob, wide, e); put(cx, y - e - (h - e) / 2 + wob, wide, h - e); } else put(cx, cy, wide, h);
    }
    y -= h;
  }
}

/** 집 아래 돌 기초. top은 기초 윗면, ground(x, z)는 땅 높이다. 땅 아래 0.8m까지 내린다. */
export function foundation(k, box, top, ground, st, o = {}) {
  const out = o.out ?? 0.07, B = { x0: box.x0 - out, x1: box.x1 + out, z0: box.z0 - out, z1: box.z1 + out }; let low = Infinity; for (const x of [B.x0, 0, B.x1]) for (const z of [B.z0, 0, B.z1]) low = Math.min(low, ground(x, z));
  around(k, B, (face, L) => {
    const g = (u) => { const p = k.point([u, 0, 0]); return ground(p[0], p[2]); }; const shade = [0.34, 0.32, 0.295];
    k.use(MAT.plaster, shade, 0, 0.55); k.quad([0, low - 0.8, -0.032], [L, low - 0.8, -0.032], [L, top, -0.032], [0, top, -0.032]); k.use(MAT.plaster, [0.40, 0.37, 0.32], 0, 0.6); k.quad([0, top - 0.012, -0.02], [L, top - 0.012, -0.02], [L, top + 0.012, -0.34], [0, top + 0.012, -0.34]);
    rubble(k, 0.16, L - 0.16, low - 0.16, top, 0, st, { floor: g, size: o.size, mossy: o.mossy, holes: o.holes?.[face] });
  });
  // 모서리의 큰 돌
  for (const [x, z, sx, sz] of [[B.x0, B.z1, 1, -1], [B.x1, B.z1, -1, -1], [B.x1, B.z0, -1, 1], [B.x0, B.z0, 1, 1]]) {
    const { R } = k; let y = top, i = R.int(0, 1); while (y > low - 0.2) { const h = R.range(0.17, 0.29), l = R.range(0.19, 0.27), s = R.range(0.12, 0.16), hx = i & 1 ? l : s, hz = i & 1 ? s : l; i++; k.use(MAT.slab, stoneTint(R, st, 1.04), 0.12 + 0.25 * Math.max(0, 1 - (y - ground(x, z)) / 0.5)); k.block([x + sx * (hx - 0.022), y - h / 2, z + sz * (hz - 0.022)], [hx - 0.006, h / 2 - 0.007, hz - 0.006], (sx > 0 ? FACE.L : FACE.R) | (sz > 0 ? FACE.K : FACE.F) | FACE.T, { round: 0.032, irregular: 0.06 }); y -= h; }
  }
  return low;
}

/**
 * 돌을 쌓아 올린 굴뚝. size(y)가 높이마다의 반 너비와 반 깊이를 준다. 돌려주는 값은 연기가 나오는 자리다.
 */
export function chimney(k, x, z, y0, y1, size, st, o = {}) {
  const { R } = k; let y = y0, odd = 0;
  while (y < y1) {
    const h = Math.min(R.range(0.13, 0.23), Math.max(0.1, y1 - y)), [hw, hd] = size(y + h / 2), d = Math.min(0.12, hw * 0.4, hd * 0.4), cy = y + h / 2, up = Math.max(0, 1 - (y1 - y) / 0.9);
    k.use(MAT.plaster, [0.36, 0.33, 0.28], 0, 0.5); const e = 0.016; k.quad([x - hw + e, y, z + hd - e], [x + hw - e, y, z + hd - e], [x + hw - e, y + h, z + hd - e], [x - hw + e, y + h, z + hd - e]); k.quad([x + hw - e, y, z + hd - e], [x + hw - e, y, z - hd + e], [x + hw - e, y + h, z - hd + e], [x + hw - e, y + h, z + hd - e]); k.quad([x + hw - e, y, z - hd + e], [x - hw + e, y, z - hd + e], [x - hw + e, y + h, z - hd + e], [x + hw - e, y + h, z - hd + e]); k.quad([x - hw + e, y, z - hd + e], [x - hw + e, y, z + hd - e], [x - hw + e, y + h, z + hd - e], [x - hw + e, y + h, z - hd + e]);
    const lay = (a0, a1, put) => { for (let a = a0; a < a1 - 0.02;) { let w = R.range(0.2, 0.44); if (a1 - a - w < 0.13) w = a1 - a; const s = 1 - 0.45 * up * R.next(); k.use(MAT.slab, stoneTint(R, st, s), Math.max(0, 0.16 + R.range(-0.2, 0.16))); put((a + a + w) / 2, w / 2 - 0.006, a <= a0 + 1e-6, a + w >= a1 - 1e-6); a += w; } };
    const step = size(y + h * 1.6)[0] < hw - 0.005 || size(y + h * 1.6)[1] < hd - 0.005 || y + h >= y1 - 0.01 ? FACE.T : 0, long = odd++ & 1, ex = long ? 0 : d * 2; const jut = () => R.range(-0.010, 0.012), sty = { round: 0.030, irregular: 0.09 };
    for (const s of [1, -1]) {
      lay(-hw + ex, hw - ex, (a, w, l, r) => k.block([x + a, cy, z + s * (hd - d + jut())], [w, h / 2 - 0.006, d], (s > 0 ? FACE.F : FACE.K) | step | (l && long ? FACE.L : 0) | (r && long ? FACE.R : 0), sty));
      lay(-hd + (long ? d * 2 : 0), hd - (long ? d * 2 : 0), (a, w, l, r) => k.block([x + s * (hw - d + jut()), cy, z + a], [d, h / 2 - 0.006, w], (s > 0 ? FACE.R : FACE.L) | step | (l && !long ? FACE.K : 0) | (r && !long ? FACE.F : 0), sty));
    }
    y += h;
  }
  const [hw, hd] = size(y1); if (o.cap === false) return [x, y1 + 0.1, z];
  // 네 귀의 작은 돌 위에 얹은 넓은 덮개돌
  k.use(MAT.slab, [0.06, 0.055, 0.05], 0, 0.3); k.quad([x - hw, y1 + 0.004, z + hd], [x + hw, y1 + 0.004, z + hd], [x + hw, y1 + 0.004, z - hd], [x - hw, y1 + 0.004, z - hd]);
  for (const sx of [1, -1]) for (const sz of [1, -1]) { k.use(MAT.slab, stoneTint(R, st, 0.7)); k.block([x + sx * (hw - 0.09), y1 + 0.075, z + sz * (hd - 0.09)], [0.085, 0.085, 0.085]); }
  k.use(MAT.slab, stoneTint(R, st, 0.8), 0.34); k.block([x, y1 + 0.20, z], [hw + 0.05, 0.045, hd + 0.05], FACE.ALL, { round: 0.03, irregular: 0.08 }); return [x, y1 + 0.18, z];
}

/** 문 앞 디딤돌. 문턱(높이 top)에서 땅까지 내려간다. 돌려주는 값은 단마다 발 디딜 자리다. */
export function steps(k, x, z, top, ground, w, st) {
  const { R } = k; let y = top - R.range(0.02, 0.05), n = 0, zz = z; const treads = []; do {
    const d = R.range(0.30, 0.36), hw = w / 2 + n * 0.09, g = ground(x, zz + d / 2), split = R.range(-0.25, 0.25) * hw; const tint = () => k.use(MAT.slab, stoneTint(R, st, 1.12), 0.10 + n * 0.05);
    for (const [a, b] of [[-hw, split - 0.006], [split + 0.006, hw]]) { tint(); k.block([x + (a + b) / 2, y - 0.14 + R.range(-0.012, 0.012), zz + d / 2 - 0.03 + R.range(-0.015, 0.02)], [(b - a) / 2, 0.14, d / 2 + 0.05], FACE.ALL & ~(FACE.B | FACE.K), { round: 0.032, irregular: 0.045 }); }
    // 단 밑의 옆구리를 땅속까지 채운다. 앞은 다음 단이 가린다
    for (let v = y - 0.27, low = Math.min(ground(x - hw, zz + d / 2), ground(x + hw, zz + d / 2)) - 0.10; v > low;) { const h = R.range(0.15, 0.21); for (const s of [-1, 1]) { const w2 = hw * R.range(0.42, 0.49); k.use(MAT.slab, stoneTint(R, st, 1.02), 0.2, 0.8); k.block([x + s * (hw - w2 - R.range(0.015, 0.04)), v - h / 2 + 0.004, zz + d / 2 - 0.03], [w2, h / 2, d / 2 + 0.035], FACE.L | FACE.R | FACE.F, { round: 0.028, irregular: 0.05 }); } v -= h; }
    treads.push({ at: [x, zz + d / 2 - 0.03], half: [hw, d / 2 + 0.05], y }); zz += d; n++; if (y - 0.17 < g) break; y -= 0.17;
  } while (n < 7);
  return treads;
}
