// 머리카락과 수염을 한 올씩 기른다. 살 그물에 적힌 밀도(a의 z 수염, w 머리털)를 뿌리 자리로 쓴다.
import { Random, noise2 } from '../core/random.js';
import { add, mul, sub, norm, dot, cross, lerp, clamp, smoothstep, mad } from '../core/math.js';
import { BONE, HEAD_AT, EYE } from './skeleton.js';

const cm = (p) => [(p[0] - HEAD_AT[0]) * 100, (p[1] - HEAD_AT[1]) * 100, (p[2] - HEAD_AT[2]) * 100];
const meters = (c) => [HEAD_AT[0] + c[0] / 100, HEAD_AT[1] + c[1] / 100, HEAD_AT[2] + c[2] / 100];
/** 밀도(채널 ch)에 비례해 살 그물 위의 자리를 고른다. */
function scatter(mesh, ch, count, rng) {
  const { data, indices } = mesh; const cum = new Float64Array(indices.length / 3); let sum = 0;
  const P = (i) => [data[i * 16], data[i * 16 + 1], data[i * 16 + 2]];
  for (let t = 0; t < cum.length; t++) {
    const [a, b, c] = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]]; const m = (data[a * 16 + 8 + ch] + data[b * 16 + 8 + ch] + data[c * 16 + 8 + ch]) / 3;
    if (m > 0.02) { const n = cross(sub(P(b), P(a)), sub(P(c), P(a))); sum += Math.hypot(...n) * m; } cum[t] = sum;
  }
  const out = []; if (!sum) return out;
  for (let k = 0; k < count; k++) {
    const x = ((k + rng.next()) / count) * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
    let u = rng.next(), v = rng.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const ids = [indices[lo * 3], indices[lo * 3 + 1], indices[lo * 3 + 2]], w = [1 - u - v, u, v];
    const at = (o) => ids.reduce((s, i, q) => s + data[i * 16 + o] * w[q], 0); out.push({ p: [at(0) / 100, at(1) / 100, at(2) / 100], n: norm([at(4), at(5), at(6)]), d: at(8 + ch) });
  }
  return out;
}

/**
 * 머리 모양. 머리칼은 머리 겉면을 따라 flow 쪽으로 흐르고, 겉면에서 lift만큼 떠 있다가 hang 아래로 내려가면 제 무게로 늘어진다.
 * 자리 c는 cm이고 원점은 두 눈 높이의 머리 한가운데다.
 */
const HAIRLINE = (x) => 6.05 - 0.075 * x * x; // 여자 얼굴의 이마선 높이. human_mesh.wgsl의 hl과 같다
const STYLES = {
  // 뒤로 넘긴 중간 길이 머리
  swept: {
    length: (c) => lerp(12.5, 7.0, smoothstep(3, -6, c[1])), lift: (c, t) => (0.5 + 1.7 * smoothstep(2, 8, c[1]) * smoothstep(-6, 5, c[2])) * Math.sin(Math.min(1, t * 1.6 + 0.12) * 1.75), hang: -4, stray: 0,
    flow: (c) => { const side = smoothstep(3.5, 7, Math.abs(c[0])), b = smoothstep(1, -7, c[2]); return [c[0] * lerp(0.035, 0.012, b) + 0.10, -lerp(0.05 + 0.50 * side, 1.4, b), -lerp(1, 0.22, b)]; },
  },
  // 짧게 친 머리
  short: {
    length: (c) => lerp(1.4, 3.6, smoothstep(1, 8, c[1])), lift: (c, t) => 0.25 + 0.9 * t * smoothstep(1, 8, c[1]), hang: -9, stray: 0,
    flow: (c) => { const top = smoothstep(4, 8, c[1]); return [c[0] * 0.03 + 0.25 * top, -lerp(0.8, 0.1, top), lerp(-0.5, 0.75, top)]; },
  },
  // 뒤로 당겨 목덜미 위에서 묶은 머리
  bun: {
    length: (c) => Math.hypot(c[0], c[1] - 1.5, c[2] + 11) * 1.18 + 1, lift: (c, t) => 0.30 + 0.45 * Math.sin(Math.min(1, t) * 3), hang: -99, stray: 0, down: 500, knot: [0, 1.2, -12.2],
    flow: (c) => sub([0, 1.2, -12.2], c),
  },
  // 옆 가르마에서 뒤로 넘겨 귀 뒤로 흘리고 등까지 기른 머리
  flowing: {
    length: (c) => 26.5 + (c[1] + 8) * 1.05 + 5 * smoothstep(0, 8, c[2]) + 7 * smoothstep(7.5, 0.5, Math.abs(c[0])) * smoothstep(4, -3, c[2]), uneven: [0.76, 1.10], gather: 0.045, hang: -2, // 등 가운데가 가장 길고, 다발마다 길이가 달라 끝단이 반듯하지 않다
    stray: 0, clear: true, down: 1100, wisps: 5,
    lift: (c, t, p) => 0.28 + (0.58 - 0.08 * smoothstep(3, 9, c[1])) * Math.sin(Math.min(1, t * 1.8) * 1.7) * lerp(0.40, 1, smoothstep(0, 4, Math.abs(p[0] - 1.3))) * lerp(1, 0.42, smoothstep(3.5, 7, Math.abs(p[0]))), // 옆머리는 관자놀이에 붙는다
    flow: (c) => { const line = 1.3 + 0.35 * Math.sin(c[2] * 1.4), s = c[0] > line ? 1 : -1, top = smoothstep(2.5, 8.5, c[1]), b = smoothstep(1.5, -5.5, c[2]), front = smoothstep(0, 4, c[2]), brow = smoothstep(2.0, 6.5, c[2]) * smoothstep(10.5, 5.6, c[1]), part = smoothstep(0, 0.8, Math.abs(c[0] - line)); const mix = (x, y, z, d) => [lerp(x, 0.04 * s, d), lerp(y, -1.35, d), lerp(z, -0.16, d)]; const w = Math.abs(c[0]), along = [s * 1.1, clamp((HAIRLINE(w) + 0.25 - c[1]) * 0.6, -0.1, 0.9) - 0.15 * w, -0.5]; const main = mix(s * lerp(0.20, lerp(0.10, 0.80, part), top), lerp(lerp(-0.98, -0.72, front), -0.05, top), lerp(lerp(-0.62, -0.80, front), -0.62, top), b); return main.map((v, i) => lerp(v, along[i], brow)); },
  },
  // 가운데서 갈라 어깨까지 내려온 머리
  long: {
    length: (c) => lerp(24, 31, smoothstep(0, 9, c[1])), lift: (c, t) => 0.35 + 0.95 * Math.sin(Math.min(1, t * 2.2) * 1.6), hang: 1, stray: 3,
    flow: (c) => { const s = Math.sign(c[0]) || 1; const top = smoothstep(4, 9.5, c[1]); return [s * lerp(0.15, 1.1, top), -lerp(1.2, 0.25, top), lerp(-0.35, -0.55, top)]; },
  },
};

/** body: { d(p), n(p) } 살과 옷 겉면까지의 거리와 바깥 방향(cm). hat 속에 든 뿌리에서는 기르지 않고, 자라다 hat에 닿은 올은 그 속으로 들어가 보이지 않는다. */
export function growHair(mesh, o, body, hat = null) {
  const rng = new Random(o.seed ?? 7); const S = STYLES[o.style]; const P = o.points ?? 16; const roots = scatter(mesh, 3, o.count, rng).filter((r) => !hat || hat.d(cm(r.p)) > 0.15); const seed = o.seed ?? 1; const press = hat ? 0.12 : 1, wave = (o.wave ?? 0.3) * (hat ? 0.4 : 1); // 모자 밑의 머리는 눌려 있다
  const grow = (root, lay, L, wild, stray) => {
    let p = root.c; const out = [p], calm = hat ? 0.3 : 1; let dir = root.n; const step = L / (P - 1); const a = noise2(p[0] * 0.45 + 9, p[2] * 0.45 + p[1] * 0.3, seed), b = noise2(p[0] * 0.45 + 40, p[2] * 0.45 - p[1] * 0.3, seed + 3); const side = Math.sign(p[0] + 0.7) || 1;
    for (let i = 1; i < P; i++) {
      if (hat && hat.d(p) < 0.6) { p = mad(p, hat.n(p), -0.35); out.push(p); continue; }
      const t = i / (P - 1); const n = body.n(p), d = body.d(p); let f = stray ? [side * lerp(0.9, 0.25, t), lerp(0.5, -1.4, smoothstep(0, 0.35, t)), 0.35] : S.flow(p);
      const free = stray ? 0 : smoothstep(S.hang + 2, S.hang - 3, p[1]); if (free > 0) f = [lerp(f[0], n[0] * 0.10, free), lerp(f[1], -1.5, free), lerp(f[2], n[2] * 0.10 - 0.10, free)]; if (free > 0) f[0] -= Math.sign(p[0]) * smoothstep(8, 12.5, Math.abs(p[0])) * 1.3; if (free > 0 && S.clear) f[0] += (p[0] < 0 ? -1 : 1) * smoothstep(6.8, 5.2, Math.abs(p[0])) * smoothstep(-3, 0, p[2]) * 1.1 * free; if (free > 0 && S.gather) f[0] -= p[0] * S.gather * smoothstep(-2, -7, p[2]) * free; // 어깨 위의 머리는 팔로 흘러내리지 않고, 볼 옆의 머리는 턱 밑으로 파고들지 않고, 등의 머리는 끝으로 갈수록 모인다
      const k = 1 / (Math.hypot(...f) || 1); f = [f[0] * k + a * wave + wild[0] * calm, f[1] * k + b * wave * 0.6 + wild[1] * calm, f[2] * k - a * b * wave + wild[2] * calm]; const fn = dot(f, n); f = norm(mad(f, n, -fn * (1 - free * 0.7)));
      const want = 0.12 + (stray ? 0.35 + 0.8 * Math.sin(t * 3.1) : S.lift(root.c, t, p) * lay) * press; const climb = clamp(((want - d) / step) * 0.55, -0.75, 0.95) * (1 - 0.8 * free * (d > want ? 1 : 0));
      dir = norm(add(mul(dir, i === 1 ? 0.35 : 0.55), mad(f, n, climb))); p = mad(p, dir, step); const deep = body.d(p), most = hat ? 0.22 : Infinity; if (deep < 0.1 || deep > most) p = mad(p, body.n(p), clamp(deep, 0.1, most) - deep); if (S.knot && !stray && Math.hypot(...sub(p, S.knot)) < 2.4) p = add(S.knot, mul(norm(sub(p, S.knot)), 2.4)); out.push(p);
    }
    return out;
  };
  const guides = []; const nc = Math.min(o.clumps ?? 420, roots.length);
  for (let i = 0; i < nc; i++) { const r = roots[Math.floor(((i + rng.next()) / nc) * roots.length)]; const root = { c: cm(r.p), n: r.n }; const lay = lerp(0.45, 1.1, rng.next()); guides.push({ c: root.c, lay, L: rng.range(...(S.uneven ?? [0.86, 1.08])), wild: [rng.bell() * 0.20, rng.bell() * 0.14, rng.bell() * 0.16], root }); }
  // 이마로 흘러내린 몇 가닥
  const front = guides.filter((g) => g.c[2] > 4 && g.c[1] > 4.5); for (let i = 0; i < (S.stray ?? 0) && front.length; i++) front.splice(Math.floor(rng.next() * front.length), 1)[0].stray = true;
  for (const g of guides) g.curve = grow(g.root, g.lay, S.length(g.c) * g.L * (g.stray ? 0.75 : 1), g.wild, g.stray);
  const curves = [];
  for (const r of roots) {
    const c = cm(r.p); let g = null, gd = 1e9; for (const q of guides) { const d = (q.c[0] - c[0]) ** 2 + (q.c[1] - c[1]) ** 2 + (q.c[2] - c[2]) ** 2; if (d < gd) { gd = d; g = q; } }
    const fly = rng.next() < 0.03 && c[2] < 2.5, own = rng.next(), stray = g.stray && gd < 0.16; const lay = fly ? g.lay * 1.35 : g.lay * lerp(0.15, 1.05, own); const cur = grow({ c, n: r.n }, lay, S.length(c) * g.L * lerp(0.80, 1.06, rng.next()) * (stray ? 0.75 : 1), g.wild.map((w) => w + rng.bell() * (fly ? 0.30 : 0.07)), stray);
    const tight = fly ? 0.15 : lerp(0.35, 0.80, rng.next()); const ph = rng.next() * 6.28, curl = o.curl ?? 0.10; const gs = g.stray === stray || stray;
    const pts = cur.map((p, i) => { const t = i / (P - 1); const k = gs ? tight * smoothstep(0.08, 0.9, t) : 0; const w = curl * t; const q = [0, 1, 2].map((x) => lerp(p[x], g.curve[i][x] + (c[x] - g.c[x]) * 0.45 * (1 - t), k)); const pt = [q[0] + Math.sin(ph + t * 7) * w, q[1] + Math.cos(ph * 1.7 + t * 6) * w * 0.7, q[2] + Math.sin(ph * 2.3 + t * 5) * w]; const d = i ? body.d(pt) : 1; return d < 0.1 ? mad(pt, body.n(pt), 0.1 - d) : pt; });
    const over = S.clear ? pts.findIndex(([x, y, z]) => (z > 3.5 && y < HAIRLINE(x) - 0.9 && y > -13 && Math.abs(x) < 5.6) || (z > -1.5 && y < -10 && y > -21 && Math.abs(x) < 4.6)) : -1; if (over >= 0 && over < 4) continue; // 얼굴이나 목 앞을 가로지르는 올은 그 앞에서 끝난다. 뿌리째 빼면 가르마가 벗어져 보인다
    curves.push({ pts: over < 0 ? pts : shorten(pts, over - 1), bone: BONE.head, width: (o.width ?? 0.00013) * rng.range(0.8, 1.2), depth: fly || stray ? 0 : clamp(0.95 - own * 1.05, 0, 1), taper: 0.35 });
  }
  const edge = S.down ? roots.map((r) => ({ c: cm(r.p), n: r.n })).filter(({ c }) => c[2] > 0.5 && c[1] - HAIRLINE(Math.abs(c[0])) < 0.9) : [];
  for (let i = 0; i < (edge.length && S.down); i++) { // 머리선의 잔머리. 짧고 가늘어 살과 머리칼의 경계를 흐린다
    const r = edge[Math.floor(rng.next() * edge.length)], q = mad(r.c, [0, -1, 0], rng.next() ** 2 * 0.65), n = body.n(q), c = mad(q, n, -body.d(q)); curves.push({ pts: grow({ c, n }, rng.range(0.1, 0.5), rng.range(1.1, 3.4), [rng.bell() * 0.45, rng.bell() * 0.35, rng.bell() * 0.2], false), bone: BONE.head, width: (o.width ?? 0.00013) * rng.range(0.35, 0.6), depth: 0, taper: 0.15 });
  }
  for (let i = 0; i < (S.wisps ?? 0) * 2; i++) { // 관자놀이에서 볼 옆으로 흘러내린 가닥
    const side = i % 2 ? 1 : -1, near = edge.filter(({ c }) => c[0] * side > 4.6 && c[2] > 1.2); if (!near.length) break; const from = near[Math.floor(rng.next() * near.length)], long = rng.range(9, 17), sway = rng.next() * 6.28, bend = rng.range(0.10, 0.26), out = rng.range(0.02, 0.12);
    for (const r of near.filter(({ c }) => Math.hypot(...sub(c, from.c)) < 0.75).slice(0, Math.round(rng.range(7, 16)))) {
      let p = r.c; const pts = [p], L = long * rng.range(0.7, 1.05), step = L / (P - 1), off = rng.bell() * 0.12; for (let k = 1; k < P; k++) { const t = k / (P - 1), n = body.n(p); const dir = norm([side * (out + 0.55 * Math.exp(-t * 9)) + Math.sin(sway + t * 5) * bend + off, -1, 0.16 * Math.exp(-t * 5) + Math.cos(sway + t * 4) * bend * 0.6 + off * 0.5]); p = mad(p, dir, step); const want = 0.12 + 0.35 * Math.min(1, t * 3), d = body.d(p); if (d < want) p = mad(p, n, want - d); pts.push(p); }
      curves.push({ pts, bone: BONE.head, width: (o.width ?? 0.00013) * rng.range(0.85, 1.15), depth: 0, taper: 0.4 });
    }
  }
  if (S.knot) for (let i = 0; i < 1500; i++) { // 묶은 머리채
    const ax = norm([rng.bell(), rng.bell() * 0.5 + 0.3, rng.bell()]), u = norm(cross(ax, [0.3, 1, 0.2])), v = cross(ax, u); const r = lerp(1.6, 2.5, Math.sqrt(rng.next())), a0 = rng.next() * 6.28, arc = rng.range(2, 4); const pts = []; for (let q = 0; q < P; q++) { const a = a0 + (arc * q) / (P - 1); pts.push(add(S.knot, add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r)))); } curves.push({ pts, bone: BONE.head, width: 0.00013, depth: clamp((2.5 - r) * 0.9, 0, 1), taper: 0.5 });
  }
  return pack(curves, P, rng);
}

/** 올을 last번째 점에서 끊고 점의 수는 그대로 둔다. */
function shorten(pts, last) {
  return pts.map((_, i) => { const t = (i / (pts.length - 1)) * last, k = Math.min(last - 1, Math.floor(t)); return pts[k].map((v, q) => lerp(v, pts[k + 1][q], t - k)); });
}

/** 수염, 눈썹, 속눈썹. 짧은 올은 다섯 점이면 넉넉하다. */
export function growFaceHair(mesh, o) {
  const rng = new Random((o.seed ?? 7) + 101); const P = 6; const curves = []; const E = EYE; const lashes = [];
  if (o.beard > 0) for (const r of scatter(mesh, 2, o.beard, rng)) {
    const c = cm(r.p); const side = Math.sign(c[0]) || 1; const mus = c[1] > -6.9 && Math.abs(c[0]) < 3 && c[2] > 7; const chin = smoothstep(-7.5, -10, c[1]) * smoothstep(3, 7, c[2]); let L = lerp(o.beardLength[0], o.beardLength[1], rng.next()) * lerp(0.62, 1.25, chin) * lerp(0.5, 1, smoothstep(0.1, 0.8, r.d)); if (mus) L *= 0.95; if (c[1] < -11) L *= 0.6;
    const f = mus ? norm([side * lerp(0.35, 1.0, Math.min(1, Math.abs(c[0]) / 1.4)), -0.75, 0.10]) : norm([c[0] * 0.04 - side * chin * 0.25, -1, lerp(-0.05, 0.42, chin)]); const j = [rng.bell() * 0.4, rng.bell() * 0.35, rng.bell() * 0.4]; let dir = norm(add(mul(r.n, 0.85), mul(f, 0.7))); let p = mad(c, r.n, -0.03); const pts = [p];
    for (let i = 1; i < P; i++) { dir = norm(add(add(dir, mul(f, 0.42)), mul(j, 0.22))); p = mad(p, dir, L / (P - 1)); const lift = dot(sub(p, c), r.n); if (lift < 0.05) p = mad(p, r.n, 0.05 - lift); pts.push(p); }
    curves.push({ pts, bone: BONE.head, width: 0.000105 * rng.range(0.8, 1.25), depth: rng.next() * 0.55, taper: 0.5, kind: 1 });
  }
  const project = nearest(mesh);
  for (const side of [1, -1]) {
    const k = side > 0 ? 'L' : 'R';
    for (let i = 0; i < (o.brow ?? 420); i++) { // 눈썹
      const t = Math.pow(rng.next(), 0.92); const arch = 1.28 + 0.62 * Math.sin(Math.min(1, t * 1.1) * 2.05) - 0.50 * smoothstep(0.62, 1, t) + (o.browLift ?? 0) + (o.browTilt ?? 0) * (t - 0.45); const th = lerp(0.36, 0.10, smoothstep(0.35, 1, t)) * lerp(0.6, 1, smoothstep(0, 0.2, t)) * (o.browThick ?? 1); const v = rng.next() * 2 - 1; const x = lerp(1.0, 5.15 * (o.wide ?? 1), t); const root = project([side * x, arch + v * th, lerp(9.2, 6.4, t * t)]); if (!root) continue;
      const dirB = norm([side * lerp(0.45, 1, smoothstep(0, 0.3, t)), lerp(lerp(0.95, 0.40, o.feminine ?? 0), -0.12, smoothstep(0, 0.4, t)) - v * 0.28, -0.25 * t]); const along = norm(mad(dirB, root.n, -dot(dirB, root.n))); let dir = norm(mad(along, root.n, 0.35)); let p = mad(root.c, root.n, -0.02); const pts = [p]; const L = rng.range(0.5, 0.95) * lerp(0.7, 1.05, Math.sin(t * Math.PI)); for (let q = 1; q < P; q++) { const skin = project(p) ?? root, flat = mad(along, skin.n, -dot(along, skin.n)); dir = norm(add(dir, mul(flat, 0.8))); p = mad(p, dir, L / (P - 1)); const lift = dot(sub(p, skin.c), skin.n); p = mad(p, skin.n, clamp(lift, 0.035, 0.09) - lift); pts.push(p); } // 올은 이마를 따라 눕는다
      curves.push({ pts, bone: BONE.head, width: 0.00009 * rng.range(0.8, 1.2), depth: 0.35, taper: 0.4, kind: 2 });
    }
    for (const up of [true, false]) for (let i = 0, n = Math.round((up ? 70 : 38) * (o.lash ?? 1)); i < n; i++) { // 속눈썹. 눈이 열린 자리는 human_head.wgsl의 lidCurve와 같다
      const t = lerp(0.10, 0.97, (i + rng.next() * 0.8) / n), dx = -1.52 + 3 * t, base = lerp(-0.20, 0.08 + 0.12 * (o.feminine ?? 0), t), oo = o.eyeOpen ?? 1; const f = (x, m, e) => 1 - Math.pow(Math.abs(x < m ? (m - x) / m : (x - m) / (1 - m)), e);
      const y = up ? base + 0.56 * oo * f(t, 0.42, 2.1) : base - lerp(0.46, 0.57, o.feminine ?? 0) * lerp(1, oo, 0.5) * f(t, 0.60, 2.2); const R = 1.22 + 0.15, z = E[2] + Math.sqrt(Math.max(0.05, R * R - dx * dx - y * y)); const out = norm([dx * 0.5 + (t - 0.42) * 0.7, up ? -0.05 : -0.42, 1]);
      const L = (up ? lerp(0.48, 0.74, smoothstep(0.1, 0.75, t)) : 0.34) * rng.range(0.75, 1.1) * (o.lash ?? 1); const pts = []; for (let q = 0; q < P; q++) { const s = q / (P - 1); pts.push([side * (E[0] + dx + out[0] * L * s + rng.bell() * 0.01), y + out[1] * L * s + (up ? 0.42 : -0.14) * L * s * s, z + out[2] * L * s * (1 - 0.25 * s)]); }
      lashes.push({ pts, bone: BONE[`${up ? 'lidUp' : 'lidLo'}${k}`], width: 0.00010 * Math.min(1.5, o.lash ?? 1), depth: 0.2, taper: 0.15 });
    }
  }
  return { face: pack(curves, P, rng), lashes: pack(lashes, P, rng) };
}
/** 살 그물에서 가장 가까운 꼭짓점을 찾는다(cm). */
function nearest(mesh) {
  const cell = 0.4, map = new Map(); const K = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`; const { data, count } = mesh;
  for (let i = 0; i < count; i++) { const c = cm([data[i * 16] / 100, data[i * 16 + 1] / 100, data[i * 16 + 2] / 100]); if (c[2] < 3 || c[1] < -1 || c[1] > 5) continue; const k = K(...c); if (!map.has(k)) map.set(k, []); map.get(k).push({ c, n: [data[i * 16 + 4], data[i * 16 + 5], data[i * 16 + 6]] }); }
  return (p) => { let best = null, bd = 9; for (let z = p[2] - 1.6; z <= p[2] + 1.6; z += cell) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const v of map.get(K(p[0] + x * cell, p[1] + y * cell, z)) ?? []) { const d = Math.hypot(v.c[0] - p[0], v.c[1] - p[1], (v.c[2] - p[2]) * 0.15); if (d < bd) { bd = d; best = v; } } return best && bd < 0.6 ? best : null; };
}
function pack(curves, P, rng) {
  const pts = new Float32Array(curves.length * P * 4), info = new Float32Array(curves.length * 4);
  curves.forEach((c, s) => { c.pts.forEach((p, i) => { const m = meters(p); const t = i / (P - 1); pts.set([m[0], m[1], m[2], lerp(1, c.taper, t * t)], (s * P + i) * 4); }); info.set([c.bone, c.width, rng.next(), c.depth], s * 4); });
  return { pts, info, points: P, strands: curves.length };
}
