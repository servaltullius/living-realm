// 살림집. 씨앗마다 색, 골조의 짜임, 창과 문의 자리, 굴뚝의 자리가 다르다.
import { Gable, deck, shingles, ridgeBoards, rafters, verges, thatch } from './roof.js';
import { around, foundation, chimney, steps } from './stone.js';
import { story, gable } from './walls.js';
import { MAT } from '../../gpu/materials.js';
import { norm } from '../../core/math.js';

const WOODS = [[0.35, 0.325, 0.27], [0.245, 0.215, 0.165], [0.48, 0.465, 0.405], [0.40, 0.335, 0.24], [0.32, 0.275, 0.20]];
const LIMES = [[0.52, 0.50, 0.46], [0.51, 0.44, 0.34], [0.49, 0.39, 0.30], [0.45, 0.43, 0.40], [0.53, 0.48, 0.40]];
const PAINTS = [[0.26, 0.36, 0.30], [0.42, 0.19, 0.13], [0.25, 0.32, 0.40], [0.38, 0.34, 0.27], [0.34, 0.38, 0.24]];

/** 집의 생김새. 재질의 색은 0.5가 원래 색이다. */
export function makeStyle(R, o = {}) {
  const wood = R.pick(WOODS), paint = R.pick(PAINTS), g = R.range(0.85, 1.12);
  return {
    wood, plaster: R.pick(LIMES), paint, stone: R.pick([[0.52, 0.49, 0.44], [0.54, 0.48, 0.40], [0.50, 0.48, 0.45]]), door: R.pick([[0.30, 0.23, 0.17], paint.map((c) => c * 0.9), [0.38, 0.33, 0.28]]), sash: wood.map((c) => c * 1.25), trim: [0.33, 0.305, 0.25], under: [0.29, 0.25, 0.19], boards: [0.39, 0.355, 0.285],
    roof: o.thatch ? [0.50 * g, 0.47 * g, 0.42 * g] : R.pick([[0.50, 0.48, 0.46], [0.52, 0.46, 0.40], [0.44, 0.44, 0.45]]), pattern: R.pick(['brace', 'curve', 'cross', 'stud', 'grid']), gable: R.next() < 0.45 ? 'boards' : 'frame', wear: R.range(0.30, 0.49), pane: R.next() < 0.6 ? 0 : 1, ...o.set,
  };
}

/** 너와나 짚으로 지붕 하나를 다 올린다. keep(x, y, z)가 거짓인 자리는 비우고, valley는 밑판까지 끊을 자리(다른 지붕과 만나는 골)다. */
export function cover(k, roof, st, kind, o = {}) {
  for (const side of o.sides ?? [1, -1]) { rafters(k, roof, side, st, { keep: o.keep, full: o.full }); deck(k, roof, side, st, o.valley); if (kind !== 'thatch') shingles(k, roof, side, st, { keep: o.keep, mossy: o.mossy }); }
  if (kind === 'thatch') thatch(k, roof, st, { mossy: o.mossy }); else ridgeBoards(k, roof, st, o.keep);
  verges(k, roof, st, o.ends ?? 3, { thatch: kind === 'thatch' });
}

/** 벽 길이를 칸으로 나누어 문과 창의 자리를 고른다. */
function openings(R, L, F, H, o) {
  const n = Math.max(1, Math.round((L - 0.5) / 1.85)), step = (L - 0.5) / n, at = (i) => 0.25 + step * (i + 0.5), list = [], door = o.door ? (R.next() < 0.5 ? Math.floor((n - 1) / 2) : Math.ceil((n - 1) / 2)) : -1;
  for (let i = 0; i < n; i++) {
    if (i === door) { list.push({ kind: 'door', c: at(i), y: F, w: R.range(0.94, 1.06), h: R.range(1.88, 1.98) }); continue; } if (R.next() > o.windows) continue;
    const w = R.pick([0.66, 0.78, 0.98, 1.04]), h = R.range(0.84, 1.06), sill = o.upper ? 0.80 : 0.92; list.push({ kind: 'window', c: at(i) + R.range(-0.08, 0.08), y: F + sill, w: Math.min(w, step - 0.5), h: Math.min(h, H - sill - 0.42), lit: R.next() < o.lit, shutters: R.next() < o.shutters ? (R.next() < 0.14 ? 'closed' : 'open') : null });
  }
  // 젖힌 덧창이 옆 창이나 문틀과 겹치면 달지 않는다
  const reach = (p) => (p.kind === 'door' ? 0.17 : p.shutters ? p.w / 2 + 0.05 : 0); list.sort((a, b) => a.c - b.c);
  for (let i = 1; i < list.length; i++) { const a = list[i - 1], b = list[i]; if (b.c - b.w / 2 - (a.c + a.w / 2) < reach(a) + reach(b)) (b.shutters ? b : a).shutters = null; }
  return list;
}

/** 불 켜진 창 하나로 새어 나오는 빛. 벽 안쪽에서 비스듬히 내려 비춰 땅과 처마 밑만 밝힌다. */
export function spill(out, w, power = 5, reach = 7) {
  const [x, y, z] = w.at, o = w.out; out.lights.push({ pos: [x - o[0] * 0.8, y + 0.25, z - o[2] * 0.8], dir: norm([o[0], -0.42, o[2]]), cosInner: 0.80, cosOuter: 0.22, radius: reach, color: [1, 0.50, 0.19], intensity: power, size: 0.25 });
}

export function house(k, b, ground, out) {
  const { R } = k, hw = b.w / 2, hd = b.d / 2, isThatch = b.roof === 'thatch', st = makeStyle(R, { thatch: isThatch }); let high = -Infinity; for (const x of [-hw, 0, hw]) for (const z of [-hd, 0, hd]) high = Math.max(high, ground(x, z));
  const F = high + R.range(0.36, 0.52), H1 = R.range(2.42, 2.55), H2 = R.range(2.22, 2.36), box = { x0: -hw, x1: hw, z0: -hd, z1: hd }, two = b.floors > 1, jet = two ? R.range(0.32, 0.42) : 0, shut = isThatch ? 0.55 : 0.75; foundation(k, box, F, ground, st, { mossy: 0.3 });
  const stackSide = R.sign(), outside = R.next() < 0.55, sideOps = (L, f, h, upper) => (R.next() < 0.7 && L > 4 ? openings(R, L, f, h, { windows: 0.45, lit: b.lit * 0.8, shutters: shut * 0.6, upper }) : []);
  const front = openings(R, b.w, F, H1, { door: true, windows: 0.92, lit: b.lit, shutters: shut }); if (!front.some((p) => p.lit) && b.lit > 0) { const w = front.find((p) => p.kind === 'window'); if (w) { w.lit = true; if (w.shutters === 'closed') w.shutters = 'open'; } }
  const chimneyWall = (s) => outside && s === stackSide; const blank = (s, list) => (chimneyWall(s) ? [] : list);
  story(k, box, F, F + H1, { front, back: openings(R, b.w, F, H1, { windows: 0.4, lit: b.lit * 0.6, shutters: shut }), right: blank(1, sideOps(b.d, F, H1)), left: blank(-1, sideOps(b.d, F, H1)) }, st, out, { foot: F });
  const door = front.find((p) => p.kind === 'door'); out.floors.push(...steps(k, door.c - hw, hd + 0.05, F, ground, door.w + 0.35, st));
  let top = F + H1, up = box;
  if (two) {
    up = { ...box, z1: hd + jet }; const y = top; jetty(k, box, jet, y, st); top = y + 0.24;
    const wins = (L, w) => openings(R, L, top, H2, { windows: w, lit: b.lit, shutters: shut, upper: true }); story(k, up, top, top + H2, { front: wins(b.w, 0.9), back: wins(b.w, 0.4), right: blank(1, wins(b.d + jet, 0.45)), left: blank(-1, wins(b.d + jet, 0.45)) }, { ...st, wear: st.wear * 0.85 }, out); top += H2; k.shield([0, (y + top) / 2, hd + jet / 2], [hw, (top - y) / 2, jet / 2]);
  }
  const depth = (up.z1 - up.z0) / 2, zc = (up.z1 + up.z0) / 2, roof = new Gable({ x0: -hw, x1: hw, zc, half: depth, wallY: top + 0.17, pitch: (isThatch ? R.range(49, 52) : R.range(46, 51)) * Math.PI / 180, over: isThatch ? 0.42 : R.range(0.42, 0.52), verge: isThatch ? 0.36 : R.range(0.34, 0.46), sag: R.range(0.07, 0.15), flare: isThatch ? 0.05 : R.range(0.08, 0.15), seed: b.seed });
  const atticLit = R.next() < b.lit * 0.6; around(k, up, (face, L) => { if (face !== 'left' && face !== 'right') return; const s = face === 'right' ? 1 : -1, line = (u) => { const p = k.point([u, 0, 0]); return roof.heightAt(p[0], p[2]) - 0.05; }; gable(k, L, top, line, st, out, { window: chimneyWall(s) ? null : { w: 0.52, h: 0.62, lit: atticLit && s > 0 } }); });
  // 굴뚝: 박공 바깥에 기대어 오르거나 지붕을 뚫고 나온다
  const cw = R.range(0.36, 0.42), cd = R.range(0.30, 0.36), peak = roof.ridgeY + (isThatch ? 1.15 : 0.75); let cx, cz, keep = null, low, size;
  if (outside) { cx = stackSide * (hw + 0.30); cz = zc + R.range(-0.15, 0.15); low = ground(cx, cz) - 0.5; const s1 = F + H1 - 0.35; size = (y) => { const t = Math.min(1, Math.max(0, (y - s1) / 0.75)); return [cd + 0.12 * (1 - t), cw + (0.86 - cw) * (1 - t)]; }; }
  else { cx = stackSide * hw * R.range(0.28, 0.46); cz = zc - R.range(0.15, 0.4); low = roof.heightAt(cx, cz) - 0.8; size = () => [cw, cd]; }
  keep = (x, y, z) => { const [a, c] = size(y); return Math.abs(x - cx) > a + 0.03 || Math.abs(z - cz) > c + 0.03; };
  const mouth = chimney(k, cx, cz, low, peak, size, st); if (b.smoke) out.chimneys.push(mouth); cover(k, roof, st, b.roof, { keep, mossy: isThatch ? 0.27 : R.range(0.2, 0.42) });
  if (!isThatch && !outside) flash(k, roof, cx, cz, size(roof.ridgeY - 0.5), st);
  const facing = out.windows.filter((w) => w.lit && w.out[2] > 0.9 && w.at[1] < F + 2.6).sort((a, c) => c.w - a.w); for (const w of facing.slice(0, b.w >= 10 ? 2 : 1)) spill(out, w);
  out.solids.push({ at: [0, 0], half: [hw + 0.1, hd + 0.1], height: roof.ridgeY }); if (outside) { const [a, c] = size(low); out.solids.push({ at: [cx, cz], half: [a, c], height: peak }); }
}

/** 두 층 사이. 앞은 위층이 내민 자리의 장선 끝과 밑널과 까치발, 나머지 면은 마루 도리다. */
export function jetty(k, box, out, y, st, gap = 0.52) {
  const { R } = k, { x0, x1, z1: z } = box, n = Math.round((x1 - x0) / gap), V = [0, 1, 0];
  around(k, box, (face, L) => { if (face === 'front') return; k.use(MAT.timber, st.wood, 0.04); k.hewn([-0.03, y + 0.12, -0.03], [L + 0.03, y + 0.12, -0.03], 0.27, 0.16, [0, 0, 1], { back: false, wane: 0.022 }); });
  k.use(MAT.planks, st.under, 0, 0.6); k.quad([x0, y + 0.22, z + out], [x0, y + 0.22, z - 0.05], [x1, y + 0.22, z - 0.05], [x1, y + 0.22, z + out]); k.quad([x0, y - 0.02, z - 0.03], [x1, y - 0.02, z - 0.03], [x1, y + 0.23, z - 0.03], [x0, y + 0.23, z - 0.03]);
  for (let i = 0; i <= n; i++) { const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n + R.range(-0.02, 0.02); k.use(MAT.timber, st.wood, 0, 0.85); k.hewn([x, y + 0.115, z - 0.06], [x, y + 0.115, z + out + R.range(0.03, 0.07)], 0.14, 0.19, V, { caps: 2, wane: 0.022, shade: 0.48 }); }
  for (const s of [0, 1]) { const x = s ? x1 - 0.12 : x0 + 0.12; k.use(MAT.timber, st.wood); k.hewn([x, y - 0.62, z - 0.02], [x, y + 0.03, z + out - 0.05], 0.13, 0.13, [0, 0, 1], { bend: 0, lift: -0.05, caps: 0, wane: 0.022 }); }
}
/** 굴뚝과 너와가 만나는 자리를 메운 회. */
export function flash(k, roof, cx, cz, [a, c], st) {
  const p = []; k.use(MAT.plaster, [0.33, 0.31, 0.28], 0.1, 0.7); for (const side of [1, -1]) { const z = cz + side * (c + 0.03); if ((z - roof.zc) * side < 0) continue; const y = roof.heightAt(cx, z); k.block([cx, y + 0.07, z], [a + 0.06, 0.06, 0.05], 63, { round: 0.03 }); p.push(y); }
  for (const s of [1, -1]) for (const z of [cz - c * 0.5, cz + c * 0.5]) { const down = z > roof.zc ? 1 : -1; k.within([cx + s * (a + 0.02), roof.heightAt(cx, z), z], [1, 0, 0], [0, -down * roof.s, roof.c], () => k.block([0, 0.045, 0], [0.045, 0.05, (c * 0.55) / roof.c], 63, { round: 0.03 })); }
}
