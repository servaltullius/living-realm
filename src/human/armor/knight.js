// 주인공의 갑옷 한 벌. 몸의 겉면 위에 판과 천과 가죽을 얹는다.
// 길이는 cm, 자리는 쉬는 자세의 몸 좌표다. 왼쪽을 만들어 오른쪽에 비춘다.
import { Forge } from './forge.js';
import { spot } from './ornament.js';
import { bodyOf, cone, ellipsoid, JOINT, reach, slope, smin } from '../body.js';
import { skinWeights, BONE } from '../skeleton.js';
import { measured, sampled } from '../field.js';
import { SWORD, BAG } from '../belt.js';
import { noise2 } from '../../core/random.js';
import { add, clamp, cross, dot, lerp, mad, mul, norm, smoothstep, sub } from '../../core/math.js';

const RAD = Math.PI / 180, AXIS = -1.5; // 몸통을 둘러 잴 때의 축은 x=0, z=AXIS에 선 세로선이다
const NARROW = 0.10; // person.js가 여자의 어깨 관절을 이 비율만큼 안으로 당긴다. 팔뼈를 따르는 판은 그만큼 밖에 만들어 둔다
const crest = (x) => { const a = 0.5 + 0.5 * Math.sin(x); return a * a * (0.35 + 0.65 * a); };
const bump = (x, w) => Math.exp(-((x / w) ** 2));
const HEM = 0.55; // 가슴판의 아랫단이 허리뼈를 따르는 비율
const YOKE = 151; // 어깨 위 사슬이 목으로 올라가 깃 속에 숨는 높이
const TUNIC = 2, LEGS = 3, BOOTS = 5; // skinWeights의 부위 번호(extract.js의 PART)

/** 갑옷에 가려 보이지 않는 갈비뼈의 너비를 줄인 몸. 사슬과 판이 겹치는 두께만큼 통이 넓어 보이는 것을 덜어 준다. */
export function slimmed(shape) { const body = bodyOf(shape); return { ...body, torso: ([x, y, z]) => body.torso([x * (1 + 0.13 * smoothstep(114, 124, y) * smoothstep(145, 135, y)), y, z]) }; }
/** 목을 두른 깃의 축. 목처럼 위로 갈수록 앞으로 기운다. y는 높이(cm), 값은 z다. */
const throat = (y) => lerp(-2.0, 0, clamp((y - 148) / 7, 0, 1));
/** 선 깃이 따르는 뼈. 높이마다 목의 살과 같은 비율로 나눠 고개를 숙여도 살이 깃을 뚫지 않는다. */
const likeCollar = ([, y]) => { const chest = 1 - smoothstep(148, 157.5, y), head = smoothstep(151.5, 162, y); return [[BONE.chest, chest], [BONE.neck, Math.max(0, 1 - chest - head)], [BONE.head, head]]; };
/** 몸에 붙은 옷이 따르는 뼈. */
const likeTunic = (p) => skinWeights(p.map((v) => v / 100), TUNIC), likeLegs = (p) => skinWeights(p.map((v) => v / 100), LEGS), likeBoots = (p) => skinWeights(p.map((v) => v / 100), BOOTS);
/** 몸통에 두른 것이 따르는 뼈. 높이만 보므로 옆으로 뜬 띠가 팔을 따라가지 않는다. */
const likeWaist = ([, y]) => { const a = smoothstep(98.5, 109.5, y), b = smoothstep(111, 126, y); return [[BONE.hips, 1 - a], [BONE.spine, a * (1 - b)], [BONE.chest, a * b]]; };
/** 가슴판과 등판이 따르는 뼈. 아랫단으로 갈수록 허리뼈를 조금 따라, 허리가 가는 사람의 판은 가슴 밑에서 함께 좁아진다. */
const likePlate = ([, y]) => { const s = HEM * smoothstep(128, 117, y); return [[BONE.chest, 1 - s], [BONE.spine, s]]; };
/** 왼쪽 장화의 겉면까지의 거리. human_body.wgsl의 bootSDF에서 살에 붙는 장화(snug 1)를 주름과 띠 없이 옮긴 것이다. */
const bootOf = (leg) => { const A = JOINT.ankle, c = Math.cos(-0.10), s = Math.sin(-0.10); return (p) => {
  const x = p[0] - A[0], z = p[2] - A[2], q = [c * x + s * z, p[1], c * z - s * x]; let foot = ellipsoid(...q, 0, 4.3, -2.9, 3.55, 4.6, 4.6); foot = smin(foot, cone(q, [0, 8.2, -0.2], [0.25, 3.7, 10.2], 4.0, 3.1), 2.2); foot = smin(foot, ellipsoid(...q, 0.35, 3.2, 11.6, 4.75, 2.75, 5.2), 2.0); foot = smin(foot, ellipsoid(...q, 0.55, 3.0, 16.2, 3.9, 2.35, 4.0), 1.6);
  return smin(foot, smin(leg(p) - 0.5 - 0.35 * smoothstep(18, 30, p[1]), cone(p, A, [A[0], 22, A[2]], 3.7, 4.0), 2.0), 2.0);
}; };

export function forgeKnight(shape) {
  const m = new Forge(), body = slimmed(shape), { shoulder: S, elbow: E, wrist: W, knee: K, ankle: A } = JOINT;
  const upper = norm(sub(E, S)), lower = norm(sub(W, E)), L1 = Math.hypot(...sub(E, S)), L2 = Math.hypot(...sub(W, E));
  /** 몸통 둘레의 점. a는 앞에서 왼쪽으로 돈 각, y는 높이, gap은 살갗에서 뜬 거리다. */
  const round = (a, y, gap) => { const from = [0, y, AXIS], way = [Math.sin(a), 0, Math.cos(a)]; return mad(from, way, reach(body.torso, from, way, gap)); };
  const outward = (p) => slope(body.torso, p);

  // ── 받쳐 입은 옷 ───────────────────────────────────────────────────────
  /** 몸통을 두르는 천. 좌우 각과 위아래 높이를 준다. */
  const creased = (a, y) => { const n = noise2(a * 2.2 + 7, y * 0.16, 3) - 0.5; return 0.35 * crest(y * 0.95 + n * 5 + Math.sin(a * 2) * 1.4) * bump(y - 108, 9) + n * 0.3; }, FRONT = 0.70;
  const wrap = (a0, a1, y0, y1, gap, o) => m.sheet({ nu: o.nu ?? 40, nv: 24, at: (u, v) => { const a = lerp(a0, a1, u), y = lerp(y0, y1, v); return round(a, y, gap - 0.40 * smoothstep(o.under, o.under + 2, y) /* 판 밑에서는 살에 붙는다 */ + creased(a, y)); }, trim: o.trim ?? 0, shade: (u, v) => 0.55 + 0.45 * smoothstep(1, 0.86, v) * smoothstep(0, 0.12, v), tile: true });
  const HEM = 94.5, SEAM = 43 * RAD, BACK = 140 * RAD; m.use('wine', likeTunic); wrap(-SEAM, SEAM, HEM, 122.5, FRONT, { trim: 0.62, under: 120 }); wrap(BACK, 2 * Math.PI - BACK, HEM, 124, 0.65, { trim: 0.62, under: 121 }); const cloth = m.mark; m.use('navy'); wrap(SEAM, BACK, HEM, 122.5, 0.65, { nu: 44, under: 117.5 }); m.mirror(cloth);
  // 겨드랑이와 옆구리까지 덮는 사슬 옷, 목을 두른 사슬 깃과 어깨 위
  m.use('mail'); m.sheet({ nu: 96, nv: 20, loop: true, at: (u, v) => { const y = lerp(121.6, 143, v); return round(u * 2 * Math.PI, y, 0.55 - 0.3 * smoothstep(133, 127, y)); }, tile: true }); // 아랫단은 가슴판 속에서 끝난다. 더 내려오면 천의 주름과 겹쳐 얼룩진다
  const ring = (u) => (u - 0.5) * 2 * Math.PI, trunkTop = (x, z) => { let y = 158; for (let i = 0; i < 40; i++) { const p = [x, y, z], d = Math.min(body.torso(p), cone([Math.abs(x), y, z], [S[0] - 1.8, S[1], S[2]], E, 4.4, 3.4)) - 0.55; if (d < 0.02) break; y -= Math.max(d * 0.8, 0.02); } return y; };
  /** 깃 속에서 어깨와 가슴 위로 퍼지는 사슬. 몸 가운데에서 비스듬히 위로 잰 겉면이라 가파른 등에서도 몸에 붙는다. */
  const HEART = [0, 140, throat(YOKE)], frame = (p) => Math.min(body.torso(p), cone([Math.abs(p[0]), p[1], p[2]], [S[0] - 1.8, S[1], S[2]], E, 4.4, 3.4)), aim = (a, e) => [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const yoke = (u, v) => { const a = ring(u), low = Math.atan2(2.6, reach(frame, HEART, aim(a, 0.15), 0.55)), way = aim(a, lerp(Math.atan2(YOKE - HEART[1], 6.2), low, v)), on = reach(frame, HEART, way, 0.55), far = on - 1.05 * smoothstep(14.5, 17.5, Math.abs(on * way[0])); /* 어깨판 밑에서는 살에 붙는다 */ return mad(HEART, way, Math.min(far, (YOKE - HEART[1]) / way[1])); };
  m.sheet({ nu: 80, nv: 18, loop: true, at: (u, v) => yoke(1 - u, v), shade: (u, v) => lerp(0.75, 1, smoothstep(0, 0.3, v)), tile: true });
  const collarTop = (a) => 154.4 - 1.3 * Math.max(0, Math.cos(a)) + 0.9 * Math.max(0, -Math.cos(a)) - 5.2 * bump(a, 0.27), collarR = (a, v) => 6.45 - 0.45 * v + 0.55 * v * v * Math.max(0, Math.cos(a)); // 턱 밑까지 서고 앞은 V자로 트여 살짝 벌어진다
  m.use('mail', likeCollar); m.sheet({ nu: 96, nv: 18, at: (u, v) => { const a = lerp(3, 357, u) * RAD, b = Math.min(a, 2 * Math.PI - a), y0 = clamp(trunkTop(Math.sin(a) * 6.4, throat(0) + Math.cos(a) * 6.4) - 0.5, lerp(145.4, 143, smoothstep(-0.2, 0.5, Math.cos(a))), 146.4), y = lerp(y0, collarTop(b), v), r = collarR(b, v); return [Math.sin(a) * r, y, throat(y) + Math.cos(a) * r]; }, thick: 0.25, rim: 0.22, ends: [0, 1, 1, 1], tile: true });

  // ── 가슴판과 등판 ─────────────────────────────────────────────────────
  const plate = likePlate, side = [[0, 94, 117.0], [0.32, 92, 126.0], [0.58, 76, 133.0], [0.80, 67, 140.6], [1, 66, 147.4]]; // 옆선: 비율, 각(도), 높이
  const pick = (v, k) => { let i = 0; while (i < side.length - 2 && side[i + 1][0] < v) i++; const P = (q) => side[clamp(q, 0, side.length - 1)], t = clamp((v - P(i)[0]) / (P(i + 1)[0] - P(i)[0]), 0, 1), a = P(i)[k], b = P(i + 1)[k], ma = (P(i + 1)[k] - P(i - 1)[k]) / 2, mb = (P(i + 2)[k] - P(i)[k]) / 2, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb; };
  const cut = (u, v, low, high) => { const w = Math.abs(u), y = lerp(low(w), high(w), v); return [u * pick(v, 1) * RAD, y + w * (pick(v, 2) - lerp(pick(0, 2), pick(1, 2), v))]; };
  const hemFront = (w) => lerp(120.2, 117.0, smoothstep(0.35, 1, w)) - 3.6 * bump(w, 0.10) * 1 + 0.3 * bump(w - 0.42, 0.2), neckFront = (w) => lerp(144.0, 147.4, w ** 1.5), hemBack = (w) => lerp(121.2, 117.0, smoothstep(0.1, 1, w)), neckBack = (w) => lerp(143.2, 147.4, smoothstep(0.1, 0.8, w));
  const chestGap = (a, y) => 1.40 - 0.45 * smoothstep(0.7, 1.5, Math.abs(a)) * smoothstep(140, 132, y) + 0.45 * smoothstep(120.5, 116.5, y) + 0.45 * bump(a, 0.10) * smoothstep(118, 128, y) * smoothstep(146, 138, y); // 밑단이 바깥으로 젖고 가운데에 능선이 선다
  const etched = (a, y) => spot('breast', Math.abs(a) * 13.6, y - 116.2);
  m.use('steel', plate); m.sheet({ nu: 88, nv: 52, at: (u, v) => { const [a, y] = cut(u * 2 - 1, v, hemFront, neckFront); return round(a, y, chestGap(a, y)); }, rim: 0.26, rimMat: 'steel', trim: 0.75, uv: (u, v) => { const [a, y] = cut(u * 2 - 1, v, hemFront, neckFront); return etched(a, y); } });
  m.sheet({ nu: 72, nv: 44, at: (u, v) => { const [a, y] = cut(u * 2 - 1, v, hemBack, neckBack); return round(Math.PI + a, y, 1.35 - 0.4 * smoothstep(0.7, 1.5, Math.abs(a)) * smoothstep(140, 132, y) + 0.4 * smoothstep(121.5, 117, y) - 0.5 * bump(a, 0.16)); }, rim: 0.26, rimMat: 'steel', trim: 0.75 });
  // 가슴 위쪽을 덮는 판. 아랫변이 보석에서 양어깨로 V자로 오른다
  const vee = (w) => 130.6 + 10.4 * Math.pow(w, 0.86), wideV = (v) => lerp(68, 65.5, v) * RAD, yokeAt = (u, v) => { const s = u * 2 - 1, w = Math.abs(s); return [s * wideV(v), lerp(vee(w), neckFront(w * 0.98) + 0.25, v)]; };
  m.sheet({ nu: 80, nv: 30, at: (u, v) => { const [a, y] = yokeAt(u, v); return round(a, y, chestGap(a, y) + 0.34); }, rim: 0.22, rimMat: 'steel', trim: 0.55, uv: (u, v) => etched(...yokeAt(u, v)) });
  // 푸른 보석과 금테
  const gem = round(0, 134.2, 2.20), face = norm(add(outward(gem), [0, 0.1, 0.4])), gx = [1, 0, 0], gy = norm(cross(face, gx)); const diamond = (s) => { const q = s * 4, k = Math.floor(q) % 4, t = q - Math.floor(q), c = [[1.75, 0], [0, 3.1], [-1.75, 0], [0, -3.1]], a = c[k], b = c[(k + 1) % 4]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; };
  m.use('gem'); { const mid = m.point(mad(gem, face, 0.95), face), rows = [[0.55, 0.88], [1, 0.25], [1.02, -0.4]].map(([r, h]) => Array.from({ length: 25 }, (_, i) => { const [x, y] = diamond(i / 24); return { p: add(gem, add(add(mul(gx, x * r), mul(gy, y * r)), mul(face, h))), x, y }; })); const flat = (a, b, c) => { const n = norm(cross(sub(b, a), sub(c, a))); m.idx.push(...[a, b, c].map((p) => m.point(p, n, { edge: 0.4 }))); }; const table = rows[0].map(({ p }) => m.point(p, face)); for (let i = 0; i < 24; i++) { m.idx.push(mid, table[i], table[i + 1]); for (let r = 0; r < 2; r++) { const [a, b, c, d] = [rows[r][i].p, rows[r + 1][i].p, rows[r + 1][i + 1].p, rows[r][i + 1].p]; flat(a, b, c); flat(a, c, d); } } }
  m.use('gold'); m.tube(Array.from({ length: 48 }, (_, i) => { const [x, y] = diamond(i / 48); return add(gem, add(add(mul(gx, x * 1.10), mul(gy, y * 1.08)), mul(face, 0.02))); }), 0.30, { closed: true, normals: Array.from({ length: 48 }, () => face) });
  // 옆구리에서 앞판과 등판을 죄는 띠
  const buckled = m.mark, onPlate = (a, y, gap) => round(a, y, 1.40 - 0.45 * smoothstep(0.7, 1.5, Math.min(a, Math.PI - a)) + gap); { const path = Array.from({ length: 15 }, (_, i) => [lerp(66, 122, i / 14) * RAD, 121.6 + 0.4 * Math.sin(i / 4)]), at = path.map(([a, y]) => onPlate(a, y, 0.24)); m.use('strap'); m.strap(at, at.map(outward), (t) => 2.3 * Math.min(1, 0.35 + t * 9), 0.3); const b = onPlate(84 * RAD, 121.7, 0.62), n = outward(b), t = norm(cross([0, 1, 0], n)); m.use('gold').buckle(b, t, norm(cross(n, t)), 2.3, 3.1, 0.2); for (const a of [70, 116]) { const p = onPlate(a * RAD, 121.7, 0.54); m.stud(p, outward(p), 0.32); } } m.mirror(buckled);

  // 등에서 엇갈리는 띠. 하나가 다른 하나 위로 지난다
  for (const [way, lift] of [[1, 0], [-1, 0.34]]) { const path = Array.from({ length: 34 }, (_, i) => { const t = i / 33, a = (180 - way * lerp(84, -62, t)) * RAD; return round(a, 121.6 + 19.6 * t ** 0.92, 1.00 + 0.55 * smoothstep(0, 0.25, t) + lift * bump(t - 0.575, 0.14)); }), n = path.map(outward); m.use('strap', plate).strap(path, n, 2.5, 0.32); const e = 30; m.use('gold').stud(mad(path[2], n[2], 0.32), n[2], 0.32); m.stud(mad(path[e], n[e], 0.32), n[e], 0.32); }

  // ── 어깨판 ────────────────────────────────────────────────────────────
  const shoulders = m.mark, C = [16.9, 139.3, -1.1], out = norm([0.883, -0.469, 0]), up = [0.469, 0.883, 0], fore = [0, 0, 1], R = [9.9, 9.1, 10.1];
  /** 뼈 비중에 맞춰 미리 밖으로 옮겨 둔다. 팔뼈를 따르는 만큼 안으로 당겨지기 때문이다. */
  const hung = (w) => (p) => [p[0] + w * NARROW * S[0], p[1], p[2]], capW = hung(0.7), CAP = [['capL', 0.7], ['clavL', 0.1], ['chest', 0.2]]; // 둥근 판은 팔이 돈 각의 3분의 1쯤, 겹판은 아래로 갈수록 더 돈다. 둥근 판이 제자리에 남으면 달릴 때 겹판만 뒤로 빠져 어깨가 빠진 듯하다
  const spread = (u, v) => { const s = u * 2 - 1, e = lerp(lerp(-37, -12, s * s), 87, v) * RAD, a = s * lerp(116, 91, smoothstep(0, 1, v)) * RAD; return [a, e]; };
  const crown = [0.8, 0.6, 0]; // 판이 가장 부푸는 쪽. 목에서 팔로 비스듬히 흐르는 판이라 이쪽으로는 납작하다. 둥근 채로 두면 어깨에 공을 얹은 듯하다
  const dome = (a, e, k = 1) => { const c = Math.cos(e), d = add(add(mul(up, Math.cos(a) * c), mul(fore, Math.sin(a) * c)), mul(out, Math.sin(e))), p = [d[0] * R[0] * k, d[1] * R[1] * k, d[2] * R[2] * k], over = dot(p, crown) - 3.6; return mad(add(C, p), crown, -0.25 * (over + Math.hypot(over, 1.6))); };
  const lipOf = (u) => bump(Math.min(u, 1 - u) * 2, 0.10); // 아랫단이 살짝 젖는다
  m.use('steel', CAP); m.sheet({ nu: 64, nv: 48, at: (u, v) => { const [a, e] = spread(u, v); return capW(dome(a, e, 1 + 0.035 * lipOf(u) + 0.02 * bump(a, 0.14) * smoothstep(0.15, 0.6, v))); }, rim: 0.24, rimMat: 'steel', trim: 0.7, ends: [0, 1, 0, 1], uv: (u, v) => { const [a, e] = spread(u, v); return spot('cap', Math.abs(a) * Math.cos(e) * 10.4, (e / RAD + 37) / 124 * 22); }, shade: (u, v) => lerp(0.6, 1, smoothstep(0, 0.12, v)) });
  m.use('gold').stud(capW(dome(0, 90 * RAD, 1.03)), out, 1.15); m.use('steel'); // 앞뒤 가장자리가 모이는 자리를 덮는다
  { // 목 옆에 선 깃. 어깨 꼭대기에서 가장 높다
    const root = (u) => { const [a, e] = spread(u, 0.012); return capW(dome(a, e)); }, tall = (u) => 0.4 + 1.5 * Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 1.6); m.sheet({ nu: 56, nv: 8, at: (u, v) => { const [a] = spread(1 - u, 0), p = root(1 - u), rise = norm(add(add(mul(up, Math.cos(a)), mul(fore, Math.sin(a))), mul(out, -0.55 - 0.2 * v))); return mad(p, rise, v * tall(u)); }, thick: 0.22, rim: 0.2, rimMat: 'steel', trim: 0 });
  }
  const ARM0 = [S[0] * (1 - NARROW), S[1], S[2]], armOut = norm(cross(upper, fore)), armX = norm(mul(armOut, Math.sign(armOut[0]) || 1)), armZ = norm(cross(upper, armX)); // 팔 둘레의 두 방향: 바깥, 앞뒤
  for (const [i, [low, r, w]] of [[14.8, 8.5, 0.10], [18.3, 8.1, 0.50], [21.7, 7.6, 0.84]].entries()) {
    const shift = hung(1), half = (84 - i * 3) * RAD; m.use('steel', [['rollL', w], ['capL', 1 - w]]);
    m.sheet({ nu: 40, nv: 12, at: (u, v) => { const a = (1 - u * 2) * half, s = low - lerp(0, i ? 5.4 : 6.6, v) + 0.7 * bump(a, 0.16) - 0.6 * (a / half) ** 2, rr = r - (i ? 1.15 : 4.2) * v * v + 0.22 * bump(v, 0.12); const q = add(add(mad(ARM0, upper, s), mul(armX, Math.cos(a) * rr)), mul(fore, Math.sin(a) * rr * 0.88)); return shift(q); }, thick: 0.18, rim: 0.2, rimMat: 'steel', trim: 0.38, ends: [1, 1, 0, 1], shade: (u, v) => lerp(1, 0.35, smoothstep(0.35, 0.8, v)) });
    for (const s of [-1, 1]) { const a = s * half * 0.9, q = add(add(mad(ARM0, upper, low - 1.4), mul(armX, Math.cos(a) * (r + 0.1))), mul(fore, Math.sin(a) * (r + 0.1) * 0.88)); m.use('gold').stud(shift(q), norm(add(mul(armX, Math.cos(a)), mul(fore, Math.sin(a)))), 0.32); m.use('steel'); }
  }
  // 어깨를 넘어 가슴판과 등판을 잇는 가죽 띠
  m.use('strap', plate); { const over = (z) => [10.4, trunkTop(10.4, z) + 0.75, z], knots = [round(46 * RAD, 141.6, 2.20), round(50 * RAD, 146.4, 3.95), over(1.6), over(-1.2), over(-5.0), round(130 * RAD, 146.2, 2.5), round(134 * RAD, 141.8, 1.70)], path = []; for (let k = 0; k + 1 < knots.length; k++) { const P = (q) => knots[clamp(k + q, 0, knots.length - 1)]; for (let i = 0; i < 6; i++) { const t = i / 6; path.push(P(0).map((v, q) => v + 0.5 * t * (P(1)[q] - P(-1)[q] + t * (2 * P(-1)[q] - 5 * v + 4 * P(1)[q] - P(2)[q] + t * (3 * (v - P(1)[q]) + P(2)[q] - P(-1)[q]))))); } } path.push(knots.at(-1));
const front = outward(knots[0]), back = outward(knots.at(-1)), n = path.map((_, i) => { const k = i / 6, along = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])), top = smoothstep(0.7, 2.2, k) * smoothstep(5.3, 3.8, k), o = add(mul(k < 3 ? front : back, 1 - top), mul([0.2, 1, 0], top)); return norm(mad(o, along, -dot(o, along))); }); m.strap(path, n, (t) => 3.0 * Math.min(1, 0.5 + Math.min(t, 1 - t) * 14), 0.34);
    for (const i of [6, path.length - 7]) { const along = norm(sub(path[i + 1], path[i - 1])); m.use('gold').buckle(mad(path[i], n[i], 0.42), along, norm(cross(n[i], along)), 2.6, 3.7, 0.22); const e = i < 9 ? 1 : path.length - 2; m.stud(mad(path[e], n[e], 0.34), n[e], 0.34); } }
  m.mirror(shoulders);

  // ── 팔 ────────────────────────────────────────────────────────────────
  const arms = m.mark, reachArm = (c, d, gap) => reach(body.arm, c, d, gap, 14);
  /** 어깨에서 l만큼 내려온 팔 가운데와 그 둘레의 세 방향(바깥, 앞, 손 쪽). 팔꿈치에서는 부드럽게 꺾인다. */
  const limb = (l) => { const t = smoothstep(L1 - 5, L1 + 5, l), way = norm(upper.map((v, i) => lerp(v, lower[i], t))), c = l < L1 ? mad(S, upper, l) : mad(E, lower, l - L1), x = norm(mad([1, 0, 0], way, -way[0])), z = cross(x, way); return { c, x, z: z[2] < 0 ? mul(z, -1) : z, way }; };
  const onArm = (a, l, gap) => { const { c, x, z } = limb(l), d = add(mul(x, Math.cos(a)), mul(z, Math.sin(a))); return mad(c, d, reachArm(c, d, 0) + gap); };
  const sleeve = (l0, l1, gap, fold, o = {}) => m.sheet({ nu: 48, nv: o.nv ?? 30, loop: true, at: (u, v) => { const a = u * 2 * Math.PI, l = lerp(l0, l1, v); return onArm(a, l, gap + fold(a, l, v)); }, tile: true, shade: o.shade, rim: o.rim, rimMat: o.rimMat, ends: o.ends, thick: o.thick ?? 0 });
  const wave = (a, l, k) => crest(l * 1.05 + 1.5 * Math.sin(a - 0.4) + 5 * (noise2(a * 1.1, l * 0.12, k) - 0.5)) * 0.62 + (noise2(Math.cos(a) * 1.5 + 4, l * 0.3 + Math.sin(a), k + 3) - 0.5) * 0.7;
  m.use('mail', likeTunic); const pressed = (a, l) => smoothstep(16, 11, l) * smoothstep(-0.7, 0.1, Math.cos(a)); sleeve(3, 26.2, 0.6, (a, l, v) => 0.35 * wave(a, l, 11) * (1 - pressed(a, l)) - 0.45 * pressed(a, l) + 0.25 * smoothstep(0.75, 1, v), /* 어깨판에 눌린 쪽은 살에 붙는다 */ { nv: 36, thick: 0.15, shade: (u, v) => lerp(0.5, 1, smoothstep(0.1, 0.5, v)) });
  m.use('navy'); sleeve(23.6, 37.4, 0.75, (a, l, v) => (wave(a, l, 21) * 0.8 - 0.15) * smoothstep(25.4, 28.2, l) * smoothstep(35.2, 32.6, l) - 0.55 * smoothstep(27.4, 25.6, l) - 0.7 * smoothstep(33.0, 35.2, l) + 0.3 * bump(v - 0.5, 0.35) - 0.35 * bump(l - 29.8, 1.4), { nv: 40, shade: (u, v) => lerp(0.4, 1, smoothstep(0.1, 0.28, v)) * lerp(1, 0.6, smoothstep(0.85, 1, v)) });
  m.use('strap'); const band = (l, gap, wide) => { const n = 36, at = Array.from({ length: n }, (_, i) => onArm((i / n) * 2 * Math.PI, l, gap)), c = limb(l).c; m.strap(at, at.map((p) => { const w = limb(l).way, d = sub(p, c); return norm(mad(d, w, -dot(d, w))); }), wide, 0.3, { closed: true }); }; band(29.8, 1.15, 2.0); band(21.4, 1.15, 2.3);
  m.use('leather'); sleeve(35.2, L1 + L2 + 1.6, 0.5, (a, l, v) => 0.28 * wave(a, l * 1.5, 31) + 0.5 * bump(v, 0.05) + 0.25 * bump(v - 1, 0.04), { nv: 40, thick: 0.2, shade: (u, v) => lerp(0.7, 1, smoothstep(0, 0.1, v)) });
  // 팔뚝판과 손목판. 팔의 바깥쪽을 덮는다
  const bent = (w) => [['foreL', 1 - w], ['turnL', w]], shin = (l0, l1, half, gap, o) => m.sheet({ nu: 40, nv: o.nv ?? 40, at: (u, v) => { const s = u * 2 - 1, a = s * half * RAD * (o.taper ? lerp(1.05, 0.86, v) : 1) + 0.12, l = lerp(l0 - (o.peak ?? 0) * (1 - Math.abs(s)) + (o.dip ?? 0) * s * s, l1 + (o.tail ?? 0) * (1 - s * s), v); return onArm(a, l, gap(s, v, l)); }, thick: 0.2, rim: 0.22, rimMat: 'steel', trim: o.trim, uv: o.uv, shade: o.shade });
  m.use('steel', bent(0.42)); shin(37.4, 53.6, 84, (s, v) => 0.95 + 0.42 * bump(s, 0.10) + 0.65 * bump(v, 0.16) + 0.35 * bump(v - 1, 0.07) + 0.22 * bump(Math.abs(s) - 0.45, 0.1) * smoothstep(0.15, 0.4, v), { peak: 4.0, tail: 0.5, taper: true, trim: 0.62, uv: (u, v) => spot('arm', v * 20.2, Math.abs(u * 2 - 1) * 6.4) });
  m.use('steel', [['turnL', 0.6], ['handL', 0.4]]); shin(52.6, 57.6, 66, (s, v) => 0.85 + 1.7 * v + 0.2 * bump(s, 0.15), { nv: 14, tail: 0.8, trim: 0.4 });
  for (const l of [40.2, 50.6]) { const half = 72, n = 16, at = Array.from({ length: n + 1 }, (_, i) => onArm((180 + lerp(-half - 28, half + 28, i / n)) * RAD, l, 1.0)), c = limb(l); m.use('strap', bent(l > 45 ? 0.75 : 0.25)); m.strap(at, at.map((p) => norm(mad(sub(p, c.c), c.way, -dot(sub(p, c.c), c.way)))), 1.7, 0.28); const b = onArm(118 * RAD, l, 1.37), n1 = norm(sub(b, c.c)), t = norm(cross(c.way, n1)); m.use('gold').buckle(b, t, c.way, 1.9, 2.4, 0.17); }
  // 팔꿈치 싸개. 팔꿈치 뒤쪽 바깥을 덮는 둥근 판
  { const o = norm([0.62, 0.05, -0.78]), t = norm(mad(upper, o, -dot(upper, o))), s = cross(t, o), at = mad(E, o, 0.2); m.use('steel', [['elbowL', 1]]); m.sheet({ nu: 40, nv: 36, at: (u, v) => { const x = (u * 2 - 1) * 1.22, y = (v * 2 - 1) * 0.98, d = norm(add(add(mul(o, 1), mul(s, Math.tan(x * 0.86) * 0.86)), mul(t, Math.tan(y * 0.86) * 0.9))), ridge = 0.42 * bump(x, 0.08) * smoothstep(1, 0.4, Math.abs(y)) + 0.3 * bump(y, 0.07), flare = 0.55 * smoothstep(0.8, 1, Math.abs(v * 2 - 1)); return mad(at, d, 5.75 + ridge + flare); }, thick: 0.2, rim: 0.24, rimMat: 'steel', trim: 0.5 });
    for (const k of [1, -1]) { const d = norm(add(mul(o, 0.42), mul(s, k * 1.0))); m.use('steel').lathe(mad(at, d, 5.55), [t, d, cross(t, d)], [[1.75, -0.1], [1.72, 0.18], [1.2, 0.36], [0.6, 0.42], [0.001, 0.44]], 20); m.use('gold').stud(mad(at, d, 5.9), d, 0.42); } }
  m.mirror(arms);

  // ── 다리 ──────────────────────────────────────────────────────────────
  const legs = m.mark, legAxis = (y) => { const t = clamp((K[1] - y) / (K[1] - A[1]), 0, 1); return y > K[1] ? [lerp(K[0], 9.6, clamp((y - K[1]) / 42, 0, 1)), y, lerp(K[2], 0, clamp((y - K[1]) / 42, 0, 1))] : [lerp(K[0], A[0], t), y, lerp(K[2], A[2], t)]; }, onLeg = (a, y, gap) => { const c = legAxis(y), d = [Math.sin(a), 0, Math.cos(a)]; const p = mad(c, d, reach(body.leg, c, d, 0, 16) + gap); return [-smin(-p[0], -0.25, 1.2), p[1], p[2]]; }; // 살에서 gap만큼 뜬 자리를 곧장 찾으면 두 다리 사이에서 다른 다리까지 가 버려 각진 벽이 선다. 안쪽은 다른 다리로 넘어가지 않는다
  // 무릎을 덮는 둥근 판 밑에 겹판 두 장이 물려 있다. 한 장으로 빚으면 무릎을 접을 때 아래 자락이 정강이에서 떨어져 컵처럼 매달린다. 겹판은 양 끝이 옆 원판의 축에 모이고, 윗단이 위 판 밑으로 깊이 들어가야 끝까지 접어도 사이가 벌어지지 않는다
  const KNEE = [['kneeL', 1]], cup = (s, v, low = 45.6 + 0.9 * Math.abs(s), top = 56.8 - 4.4 * Math.abs(s)) => [s * 82 * RAD, lerp(low, top, v)];
  const cupGap = (a, y) => 1.05 + 1.5 * bump(y - 50.2, 6.2) * Math.cos(a * 0.9) ** 2 + 0.45 * bump(a, 0.09) + 1.5 * smoothstep(48, 41.5, y) + 0.45 * smoothstep(54, 57, y); m.use('steel', KNEE); m.sheet({ nu: 44, nv: 30, at: (u, v) => { const [a, y] = cup(u * 2 - 1, v); return onLeg(a, y, cupGap(a, y)); }, thick: 0.2, rim: 0.26, rimMat: 'steel', trim: 0 });
  for (const [w, low, rise, top, sink] of [[0.5, 42.4, 4.8, 52.0, 0.32], [1, 39.4, 7.4, 50.6, 0.64]]) { m.use('steel', w < 1 ? [['kneeL', 1 - w], ['shinL', w]] : [['shinL', 1]]); m.sheet({ nu: 40, nv: 22, at: (u, v) => { const s = (u * 2 - 1) * 0.97, [a, y] = cup(s, v, low + rise * Math.abs(s), top); return onLeg(a, y, cupGap(a, y) - sink); }, thick: 0.2, rim: 0.2, rimMat: 'steel', trim: 0 }); }
  m.use('steel', KNEE); m.sheet({ nu: 36, nv: 22, at: (u, v) => { const [a, y] = cup((u * 2 - 1) * 0.80, lerp(0.20, 0.83, v)); return onLeg(a, y, cupGap(a, y) + 0.30); }, rim: 0.2, rimMat: 'gold', trim: 0 });
  { const d = norm([1, 0, 0.12]), at = onLeg(84 * RAD, 50.6, 1.4), y = [0, 1, 0], z = cross(d, y); m.use('steel').lathe(at, [norm(z), d, y], [[2.0, -0.2], [2.35, 0.15], [2.0, 0.55], [1.1, 0.78], [0.001, 0.85]], 26, 1.5); m.use('gold').stud(mad(at, d, 0.8), d, 0.5); }
  { const at = Array.from({ length: 15 }, (_, i) => onLeg(lerp(78, 282, i / 14) * RAD, 50.8, 0.85)); m.use('strap', KNEE).strap(at, at.map((p) => norm([p[0] - K[0], 0, p[2] - K[2]])), 2.0, 0.28); }
  // 장화 목을 덮은 가죽 덮개와 띠
  const boots = bootOf(body.leg), boot = (y) => 0.60 + 0.35 * smoothstep(18, 30, y); m.use('leather', likeLegs); m.sheet({ nu: 64, nv: 18, loop: true, at: (u, v) => { const a = u * 2 * Math.PI, y = lerp(35.0, 42.6, v); return onLeg(a, y, boot(y) + 0.45 + 0.3 * v + 0.14 * (noise2(Math.cos(a) * 2 + 3, y * 0.3 + Math.sin(a), 5) - 0.5)); }, thick: 0.3, rim: 0.17, rimMat: 'leather', tile: true });
  const onBoot = (a, y, gap) => { const c = legAxis(y), d = [Math.sin(a), 0, Math.cos(a)]; return mad(c, d, reach(boots, c, d, gap, 14)); }, cinch = (y0, wide, on, tilt = 0) => { const n = 44, at = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, y = y0 + tilt * Math.cos(a); return on(a, y, 0); }); m.use('strap').strap(at, at.map((p) => { const c = legAxis(p[1]); return norm([p[0] - c[0], 0, p[2] - c[2]]); }), wide, 0.3, { closed: true }); const turn = 1.85, y = y0 + tilt * Math.cos(turn), b = on(turn, y, 0.42), n1 = norm([Math.sin(turn), 0, Math.cos(turn)]); m.use('gold').buckle(b, norm(cross([0, 1, 0], n1)), [0, 1, 0], 2.3, wide + 1.0, 0.2); }; cinch(33.6, 2.1, (a, y, gap) => onLeg(a, y, boot(y) + 0.22 + gap)); cinch(17.4, 2.1, (a, y, gap) => onBoot(a, y, 0.15 + gap), -0.5);
  { // 발등을 넘어 발목을 죄는 띠
    const n = 44, at = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, way = norm([Math.sin(a), 0.28 * Math.cos(a), Math.cos(a)]), from = [A[0], 12.6 + 0.28 * A[2], A[2]]; return mad(from, way, reach(boots, from, way, 0.12, 14)); }), c = [A[0], 12.6, A[2]], up = norm([0, 1, -0.28]), face = at.map((p) => { const d = sub(p, c); return norm(mad(d, up, -dot(d, up))); });
    m.use('strap', likeBoots).strap(at, face, 2.1, 0.3, { closed: true }); const k = 12; m.use('gold').buckle(mad(at[k], face[k], 0.42), norm(sub(at[k + 1], at[k - 1])), up, 2.3, 3.1, 0.2);
  }
  m.mirror(legs);

  belts(m, { round, outward, onCoat: (a, y, gap) => round(a, y, FRONT + creased(a, y) + gap) });
  return m;
}

// ── 허리띠와 허리에 찬 것 ─────────────────────────────────────────────────
/** 치마 위로 엇갈려 두른 두 띠. a는 앞에서 왼쪽으로 돈 각, high는 띠 한가운데의 높이, gap은 몸통에서 뜬 거리, wide는 너비(cm)다. */
const CROSSED = [
  { high: (a) => 100.9 - 3.9 * Math.sin(a) - 0.4 * Math.cos(a), gap: (a) => 2.95 + 0.7 * bump(Math.sin(a) - 1, 0.9), wide: 3.6 },
  { high: (a) => 101.1 + 3.2 * Math.sin(a) - 0.3 * Math.cos(a), gap: (a) => 2.45 + 0.6 * bump(Math.sin(a) + 1, 0.9), wide: 3.4 },
];
/** 치마를 꿰는 높이(cm). 두 띠 가운데 더 낮은 쪽의 아랫단에서 TUCK만큼 올라간 자리라, 치마는 띠 밑에서 나와 바로 늘어진다. */
const TUCK = 1.3;
export const tuckedAt = (a) => Math.min(...CROSSED.map((b) => b.high(a) - b.wide / 2)) + TUCK;
function belts(m, { round, outward, onCoat }) {
  const loop = (y, gap, n = 90) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return round(a, y(a), gap(a)); });
  const ringBelt = (y, gap, wide) => { const at = loop(y, gap); m.use('strap', likeWaist).strap(at, at.map((p) => { const n = outward(p); return norm([n[0], n[1] * 0.35, n[2]]); }), wide, 0.42, { closed: true }); };
  const top = (a) => 107.0 + 0.5 * Math.sin(a), out0 = () => 1.25, [{ high: cross1, gap: out1 }] = CROSSED; for (const b of [...CROSSED].reverse()) ringBelt(b.high, b.gap, b.wide); ringBelt(top, out0, 4.5);
  /** 띠의 겉면에 얹은 버클. 띠가 기운 쪽으로 함께 기운다. */
  const buckleAt = (a, y, gap, w, h, r) => { const on = (q) => round(q, y(q), gap(q) + 0.30 + r), b = on(a), t = norm(sub(on(a + 0.1), on(a - 0.1))), n = outward(b), flat = norm(mad([n[0], n[1] * 0.3, n[2]], t, -(n[0] * t[0] + n[1] * 0.3 * t[1] + n[2] * t[2]))); m.use('gold', likeWaist).buckle(b, t, norm(cross(flat, t)), w, h, r); };
  buckleAt(-0.02, top, out0, 6.2, 5.6, 0.40); buckleAt(0.62, cross1, out1, 4.2, 4.9, 0.32); for (const a of [0.36, 0.50, 0.64]) { const p = round(a, top(a), 1.68); m.use('gold').stud(p, outward(p), 0.26, 0.4); }
  { const at = Array.from({ length: 12 }, (_, i) => { const a = lerp(0.30, 0.92, i / 11); return round(a, top(a) - 0.1, 1.65); }); m.use('strap').strap(at, at.map(outward), (t) => 3.7 * Math.sqrt(1 - Math.max(0, (t - 0.82) / 0.185) ** 2) + 0.1, 0.3); } // 띠의 남은 끝
  // 가운데를 죄는 금빛 끈
  const lace = (y) => { for (const s of [1, -1]) { const path = []; for (let i = 0; i <= 26; i++) { const t = i / 26, q = t * 5.4, r = 0.95 * (1 - t * 0.62), x = 0.3 + 2.5 * Math.min(1, t * 2.4) - (t > 0.42 ? r * (1 - Math.cos(q - 2.27)) : 0), dy = t > 0.42 ? r * Math.sin(q - 2.27) : 0.35 * Math.sin(t * 7.4); path.push([s * x, y + dy]); } const at = path.map(([x, yy]) => { const a = Math.atan2(x, 11.4); return onCoat(a, yy, 0.2); }); m.use('cord', (p) => skinWeights(p.map((v) => v / 100), TUNIC)).tube(at, 0.24, { sides: 7 }); } const p = onCoat(0, y, 0.3); m.stud(p, outward(p), 0.45, 0.8); }; lace(116.6); lace(112.6);
  { const at = Array.from({ length: 10 }, (_, i) => onCoat(0, lerp(110.4, 119.2, i / 9), 0.12)); m.tube(at, 0.2, { sides: 6 }); }
  /** 물건의 끈. 물건(bone)의 자리 from에서 올라와 각 a의 띠 위(높이 over)를 넘어 안쪽으로 감긴다. 아래는 물건을, 위는 띠를 따른다. */
  const hang = (bone, from, a, under, over, gap, wide) => { const knots = [from, round(a, under, gap), round(a, over - 0.5, gap), round(a, over + 0.15, gap - 0.45), round(a, over - 0.4, gap - 1.5)], path = []; for (let k = 0; k + 1 < knots.length; k++) for (let i = 0; i < 5; i++) path.push(knots[k].map((v, q) => lerp(v, knots[k + 1][q], i / 5))); path.push(knots.at(-1)); const out = norm([Math.sin(a), 0, Math.cos(a)]), like = (p) => { const k = smoothstep(from[1], over - 1, p[1]); return [[BONE[bone], 1 - k], ...likeWaist(p).map(([b, w]) => [b, w * k])]; }; m.use('strap', like).strap(path, path.map((_, i) => (i < 13 ? out : i < 17 ? norm(add(out, [0, 1, 0])) : [0, 1, 0])), wide, 0.28); };
  sword(m); pouches(m, { hang, top, cross1 });
}

/** 왼 허리의 칼과 칼집. 뼈 sheath를 따른다. */
function sword(m) {
  const { hilt, way, length, flat, edge, axes } = SWORD, at = (s) => mad(hilt, way, s), bone = [['sheath', 1]];
  m.use('gold', bone).pillow(at(1.2), axes, [2.0, 2.5, 1.35], { power: 0.55, n: 12 }); m.use('steel').stud(mad(at(1.2), flat, 1.25), flat, 0.8, 0.6); m.stud(mad(at(1.2), flat, -1.25), mul(flat, -1), 0.8, 0.6);
  m.use('strap'); { const n = 60, P = Array.from({ length: n }, (_, i) => at(lerp(3.4, 17.6, i / (n - 1)))); m.tube(P, (i, t) => 1.12 + 0.30 * Math.sin(Math.PI * t) + 0.09 * Math.sin(i * 1.9), { sides: 12, normals: P.map(() => edge), flat: 1.25 }); } m.use('gold'); for (const s of [3.6, 10.6, 17.4]) m.lathe(at(s), axes, [[1.35, -0.35], [1.72, -0.12], [1.72, 0.12], [1.35, 0.35]], 16, 1.0);
  for (const s of [1, -1]) { const g = at(19.0), P = Array.from({ length: 16 }, (_, i) => { const t = i / 15; return add(add(g, mul(edge, s * t * 10.4)), mul(way, 2.6 * t * t)); }); m.tube(P, (i, t) => 1.05 - 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.38 * smoothstep(0.80, 0.97, t), { sides: 12, normals: P.map(() => flat), flat: 0.72 }); }
  m.pillow(at(19.2), axes, [2.7, 1.5, 1.55], { power: 0.6, n: 12 }); m.use('gem').stud(mad(at(19.2), flat, 1.45), flat, 0.9, 0.7);
  // 칼집. 납작한 마름모에 가까운 단면이 끝으로 가며 좁아진다
  const cover = (mat, s0, s1, grow, nv, o = {}) => { const swell = (v) => (o.wrap ? 0.02 + grow * Math.min(1, Math.min(v, 1 - v) * 7) : grow); m.use(mat); m.sheet({ nu: 28, nv, loop: true, at: (u, v) => { const a = u * 2 * Math.PI, s = lerp(s0, s1, v), t = (s - 20) / (length - 20), w = 3.0 * lerp(1, 0.70, t) * (t > 0.90 ? Math.sqrt(Math.max(0, 1 - ((t - 0.90) / 0.102) ** 2)) : 1) + swell(v), h = 1.25 * lerp(1, 0.75, t) * (t > 0.93 ? Math.sqrt(Math.max(0.02, 1 - ((t - 0.93) / 0.072) ** 2)) : 1) + swell(v), c = Math.cos(a), d = Math.sin(a); return add(add(at(s + (o.wave ? o.wave(a) : 0)), mul(edge, w * Math.sign(c) * Math.pow(Math.abs(c), 0.9))), mul(flat, h * Math.sign(d) * Math.pow(Math.abs(d), 0.75))); }, tile: true, rim: o.rim, rimMat: 'gold', trim: o.trim ?? 0 }); };
  cover('leather', 21.0, length, 0, 60); cover('gold', 20.4, 27.5, 0.22, 10, { rim: 0.2, wave: (a) => 1.6 * Math.cos(2 * a) }); cover('steel', length - 11, length + 0.1, 0.2, 16, { rim: 0.16, trim: 0.7, wave: (a) => (Math.cos(a) ** 2 - 0.5) * -1.2 }); for (const s of [31, 34.4]) cover('strap', s, s + 1.9, 0.26, 14, { wrap: true });
}

/** 오른 허리의 주머니와 앞쪽의 쇠 물병. 뼈 pouch와 flask를 따른다. */
function pouches(m, { hang, top, cross1 }) {
  const place = ({ at, angle }) => { const out = [Math.sin(angle), 0, Math.cos(angle)], x = cross([0, 1, 0], out); return { p: at, axes: [x, [0, 1, 0], out], out, x, angle }; };
  { const { p, axes, out, x, angle } = place(BAG.pouch), bone = [['pouch', 1]]; m.use('leather', bone).pillow(p, axes, [5.0, 5.6, 2.3], { power: 0.36, n: 18, shape: (u, v, w) => [u * (1 - 0.06 * v), v, w * (1 - 0.18 * v)] });
    m.sheet({ nu: 28, nv: 20, at: (u, v) => { const s = u * 2 - 1, low = lerp(-0.2, 1.0, Math.pow(Math.abs(s), 2.4)), t = lerp(low, 6.6, v), over = t > 5.1 ? (t - 5.1) / 1.5 : 0, q = over * Math.PI * 0.5; return add(add(add(p, mul(x, s * 5.2)), [0, Math.min(t, 5.1) + 0.75 * Math.sin(q), 0]), mul(out, 2.45 - 0.55 * Math.min(1, Math.abs(s) ** 4) - 0.18 * Math.max(0, t / 5) + 0.12 - 2.2 * (1 - Math.cos(q)))); }, thick: 0.25, rim: 0.15, rimMat: 'leather', trim: 0, tile: true });
    m.use('strap'); const at = Array.from({ length: 10 }, (_, i) => mad(add(p, [0, lerp(4.8, -3.0, i / 9), 0]), out, 2.55 + (i < 6 ? 0.12 : -0.12))); m.strap(at, at.map(() => out), (t) => 1.7 * (t > 0.85 ? Math.sqrt(1 - ((t - 0.85) / 0.152) ** 2) : 1) + 0.05, 0.26); m.use('gold').buckle(mad(add(p, [0, 0.4, 0]), out, 2.95), [0, 1, 0], x, 1.9, 2.5, 0.18);
    for (const s of [1, -1]) hang('pouch', mad(add(add(p, mul(x, s * 3.0)), [0, 4.2, 0]), out, -1.4), angle + s * 0.20, 104.6, top(angle) + 2.3, 3.3, 1.8); }
  { const { p, axes, angle } = place(BAG.flask), bone = [['flask', 1]]; m.use('steel', bone).lathe(p, axes, [...Array.from({ length: 19 }, (_, i) => { const q = lerp(-1.5, 1.12, i / 18); return [3.6 * Math.max(Math.cos(q), 0.0003), 3.6 * Math.sin(q)]; }), [1.24, 3.75], [1.12, 4.3], [1.1, 5.2], [1.35, 5.5], [1.35, 5.8], [1.05, 5.9]], 36); m.use('leather').lathe(add(p, [0, 5.6, 0]), axes, [[1.0, 0], [1.02, 1.0], [0.9, 1.35], [0.001, 1.45]], 14); m.use('gold'); for (const y of [4.3, 4.65, 5.0]) m.lathe(add(p, [0, y, 0]), axes, [[1.1, -0.18], [1.36, 0], [1.1, 0.18]], 18); m.lathe(p, axes, [[3.56, -0.42], [3.78, -0.3], [3.78, 0.3], [3.56, 0.42]], 36); hang('flask', mad(add(p, [0, 4.6, 0]), axes[2], -1.1), angle, cross1(angle) - 2.0, cross1(angle) + 2.0, 3.65, 1.4); }
}

/** 가슴과 등에 덧입은 것이 옷 위로 솟은 두께(cm)를 방향과 높이마다 재어 둔다. 목을 두른 깃은 overArmor가 따로 다루므로 뺀다. */
function thickness(verts, worn, at) {
  const A = 72, LOW = 116, H = 38, t = new Float32Array(A * H), chest = BONE.chest, cell = (p) => { const a = (Math.atan2(p[0], p[2] + 1) / (2 * Math.PI) + 1) * A; return [a % A, clamp(p[1] - LOW, 0, H - 1.001)]; };
  for (const { p, w } of verts) { if (p[1] < LOW || p[1] > LOW + H - 1 || w.reduce((t, [b, x]) => t + (b === chest || b === BONE.spine ? x : 0), 0) <= 0.5 || (p[1] > 146 && Math.hypot(p[0], p[2] - throat(p[1])) < 7.4)) continue; const [a, y] = cell(p), k = Math.floor(y) * A + Math.floor(a); t[k] = Math.max(t[k], worn.d(p.map((v, i) => v - at[i]))); }
  const near = (f) => { const was = t.slice(); for (let y = 0; y < H; y++) for (let a = 0; a < A; a++) { const list = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) list.push(was[clamp(y + j, 0, H - 1) * A + ((a + i + A) % A)]); t[y * A + a] = f(list); } }; near((l) => Math.max(...l)); near((l) => l.reduce((x, y) => x + y) / 9);
  return (p) => { const [a, y] = cell(p), i = Math.floor(a), j = Math.floor(y), u = a - i, v = y - j, g = (x, z) => t[z * A + (x % A)]; return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v); };
}

/** 머리칼이 파고들지 않을 갑옷의 겉면. verts는 빚은 갑옷, worn은 옷 입은 몸까지의 거리 { d(p) }이다. 자리는 머리(at) 기준 cm다. */
export function overArmor(verts, worn, at) {
  const S = JOINT.shoulder, thick = thickness(verts, worn, at), d = (q) => {
    const p = q.map((v, i) => v + at[i]), x = Math.abs(p[0]), s = [x, p[1], p[2]]; let far = worn.d(q) - thick(p); far = Math.min(far, Math.max(Math.hypot(p[0], p[2] - throat(p[1])) - 6.9, p[1] - 155.3)); // 목을 두른 사슬 깃
    far = Math.min(far, ellipsoid(x, p[1], p[2], 17.3, 139.3, -1.1, 10.8, 9.8, 11.3), Math.max(Math.hypot(p[1] - 139.4, p[2] + 1) - 12.2, Math.abs(x - 14.6) - 1.3)); // 어깨판과 목 쪽에 선 깃
    return Math.min(far, cone(s, [10.4, 150.0, 1.5], [10.4, 150.6, -6], 1.8, 1.8), cone(s, [8.2, 146, 5.6], [10.4, 150, 1.5], 1.6, 1.8), cone(s, [S[0] * (1 - NARROW), S[1], S[2]], JOINT.elbow, 8, 6)); // 어깨를 넘는 띠와 위팔
  };
  return sampled(measured(d));
}

/** 살이 갑옷 밖으로 나오지 않는 한계. 목을 두른 깃 안이거나 어깨와 가슴의 겉옷보다 안쪽이어야 한다. 자리는 머리(at) 기준 cm다. */
export function underArmor(shape, at) {
  const { torso } = slimmed(shape); return sampled(measured((q) => { const x = q[0] + at[0], y = q[1] + at[1], z = q[2] + at[2], r = Math.hypot(x, z - throat(y)); return Math.min(Math.max(torso([x, y, z]) + 0.2, y - YOKE + 0.7) + 1.4 * smoothstep(10, 6.5, r), r - 5.8); }));
}
