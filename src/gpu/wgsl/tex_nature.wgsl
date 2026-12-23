// 땅과 나무의 무늬. 층 번호는 materials.js의 LAYER와 같다(20..31).
// h는 0..1에 고르게 퍼지게 만든다. 땅 셰이더가 h를 보고 위에 덮인 것(낙엽, 풀, 자갈)의 모양을 오려 낸다.
// 무늬마다 쓰는 재료(잡음, 세포, 돌, 풀잎, 잎, 나무)를 표에 적고 재료마다 한 곳에서만 계산한다.
// 함수마다 반복문을 따로 두면 셰이더를 준비하는 시간이 몇 배로 는다.
const NATURE = 20u;
const NOISES = array<vec4f, 77>( // xy 칸 수, z 겹 수, w 씨앗
  vec4f(3, 3, 4, 51), vec4f(14, 14, 5, 52), vec4f(120, 120, 3, 53), vec4f(), vec4f(), vec4f(), vec4f(), // 흙
  vec4f(7, 7, 5, 61), vec4f(150, 150, 2, 62), vec4f(90, 90, 1, 67), vec4f(), vec4f(), vec4f(), vec4f(), // 자갈
  vec4f(6, 6, 5, 81), vec4f(4, 4, 1, 82), vec4f(110, 110, 1, 84), vec4f(), vec4f(), vec4f(), vec4f(), // 풀
  vec4f(9, 9, 5, 71), vec4f(110, 110, 2, 73), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), // 낙엽
  vec4f(5, 3, 4, 151), vec4f(7, 4, 3, 152), vec4f(90, 9, 4, 155), vec4f(20, 12, 5, 156), vec4f(4, 3, 5, 157), vec4f(22, 4, 2, 158), vec4f(40, 9, 2, 159), // 참나무 껍질
  vec4f(9, 14, 5, 161), vec4f(3, 5, 4, 163), vec4f(4, 46, 4, 162), vec4f(40, 22, 4, 165), vec4f(), vec4f(), vec4f(), // 자작나무 껍질
  vec4f(4, 4, 4, 131), vec4f(4, 4, 4, 132), vec4f(8, 8, 7, 135), vec4f(7, 12, 5, 136), vec4f(330, 330, 1, 137), vec4f(5, 5, 4, 138), vec4f(3, 3, 6, 141), // 바위
  vec4f(5, 5, 5, 121), vec4f(420, 420, 1, 122), vec4f(200, 200, 1, 123), vec4f(3, 3, 1, 124), vec4f(), vec4f(), vec4f(), // 모래
  vec4f(8, 8, 5, 101), vec4f(110, 110, 1, 103), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), // 솔잎
  vec4f(200, 200, 3, 175), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), // 활엽수 우듬지
  vec4f(150, 150, 3, 183), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f()); // 침엽수 우듬지
const CELLS = array<vec4f, 9>( // xy 칸 수, z 휘는 정도, w 씨앗. 참나무, 자작나무, 바위 차례이며 0은 안 쓰는 칸이다
  vec4f(), vec4f(), vec4f(), vec4f(2, 6, 0.09, 164), vec4f(), vec4f(), vec4f(3, 5, 0.16, 133), vec4f(9, 14, 0.21, 134), vec4f(17, 17, 0.06, 139));
const STONES = array<vec4f, 44>( // x 칸 수, y 채움, zw 작은 것과 큰 것의 반지름(칸)
  vec4f(70, 0.8, 0.22, 0.5), vec4f(128, 0.9, 0.25, 0.5), vec4f(58, 0.20, 0.2, 0.45), vec4f(26, 0.22, 0.14, 0.40), vec4f(150, 0.95, 0.3, 0.52), vec4f(78, 0.9, 0.26, 0.5), vec4f(40, 0.56, 0.24, 0.5), vec4f(21, 0.30, 0.24, 0.48),
  vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(),
  vec4f(96, 0.42, 0.24, 0.48), vec4f(44, 0.40, 0.22, 0.46), vec4f(19, 0.26, 0.2, 0.46), vec4f(), vec4f(), vec4f(), vec4f(), vec4f(),
  vec4f(58, 1, 0.42, 0.62), vec4f(112, 1, 0.42, 0.62), vec4f(), vec4f(), vec4f(96, 1, 0.4, 0.6), vec4f(), vec4f(), vec4f());
const STRANDS = array<array<vec4f, 2>, 22>( // 칸 수, 겹 수, 길이, 굵기 / 휨, 벌어짐, 씨앗, 정해진 방향(음수면 자리마다 다름)
  array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(), // 흙, 자갈
  array<vec4f, 2>(vec4f(36, 7, 1.9, 0.042), vec4f(0.20, 6.2, 83, -1)), array<vec4f, 2>(vec4f(38, 9, 2.1, 0.036), vec4f(0.24, 4.2, 88, -1)), // 풀
  array<vec4f, 2>(vec4f(9, 3, 1.5, 0.028), vec4f(0.15, 6.0, 78, -1)), array<vec4f, 2>(), // 낙엽 밑 잔가지
  array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(vec4f(14, 4, 0.75, 0.034), vec4f(0.12, 0.10, 167, 0)), array<vec4f, 2>(), // 자작나무 숨구멍
  array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(vec4f(24, 12, 1.9, 0.026), vec4f(0.25, 6.2, 102, -1)), array<vec4f, 2>(vec4f(6, 2, 1.7, 0.030), vec4f(0.2, 6.2, 118, -1)), // 솔잎, 잔가지
  array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>(), array<vec4f, 2>());

fn rot2(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
/** 칸마다 돌을 하나씩 놓고 가장 높이 솟은 것을 고른다. x 높이, y 가장자리까지 0..1, zw 번호 */
fn pebbles(uv: vec2f, k0: vec4f, seed: f32) -> vec4f {
  let p = uv * k0.x; let i = floor(p); let f = p - i; var o = vec4f(0.0, 1.0, 0.0, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let c = pmod(i + g, vec2f(k0.x)) + vec2f(seed * 7.3, seed * 3.1); let k = hash22(c); let m = hash22(c + 57.3); if (m.x > k0.y) { continue; }
    let size = mix(k0.z, k0.w, m.y * m.y); var q = rot2(f - g - 0.5 - (k - 0.5) * 0.7, k.x * 19.0); q.y *= 1.15 + k.y * 0.6; let a = atan2(q.y, q.x);
    let r = length(q) / size * (1.0 + 0.11 * sin(a * 3.0 + k.x * 40.0) + 0.07 * sin(a * 5.0 + k.y * 40.0)); if (r >= 1.0) { continue; }
    let h = pow(1.0 - r * r * r, 0.62) * (0.5 + 0.5 * size / k0.w) * (0.92 + 0.16 * dot(q / size, vec2f(k.y - 0.5, m.x - 0.3))); if (h > o.x) { o = vec4f(h, r, hash22(c + 11.9)); }
  } }
  return o;
}
/** 풀잎처럼 길고 가는 것을 여러 겹 눕힌다. x 덮음, y 번호, z 색 번호, w 겹과 밑동에서 끝까지를 섞은 높이 */
fn strands(uv: vec2f, A: vec4f, B: vec4f) -> vec4f {
  let p = uv * A.x; let i = floor(p); let f = p - i; var o = vec4f(0.0); let lay = select(B.w, pn(uv, vec2f(5.0), B.z + 0.7) * 12.0, B.w < 0.0);
  for (var l = 0.0; l < A.y; l += 1.0) { let s = B.z + l * 1.37; for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let g = vec2f(f32(x), f32(y)); let c = pmod(i + g, vec2f(A.x)) + vec2f(s * 11.3, s * 4.7); let k = hash22(c); let m = hash22(c + 31.7); let a = lay + (k.x - 0.5) * B.y; let d = vec2f(cos(a), sin(a)); let b = f - g - k; let ln = A.z * (0.6 + 0.4 * m.x); let t = dot(b, d) / ln; if (t <= 0.0 || t >= 1.0) { continue; }
    let side = dot(b, vec2f(-d.y, d.x)) - (m.y - 0.5) * B.x * t * t * ln; let w = A.w * (0.7 + 0.6 * k.y) * select(4.0 * t * (1.0 - t), 1.0 - t * t, B.w < 0.0); if (abs(side) > w) { continue; }
    let h = (l + 0.8 * m.y) / A.y * 0.62 + 0.38 * t; if (h > o.w) { o = vec4f(1.0 - abs(side) / w * 0.35, m.x, k.y, h); }
  } } }
  return o;
}
/** 잎 하나의 모양. q.y는 잎자루(-1)에서 끝(1). x 안쪽이 양수, y 잎맥 */
fn leafShape(q: vec2f, kind: f32) -> vec2f {
  if (kind < 0.40) { // 단풍: 손바닥처럼 갈라진 다섯 갈래
    let p = q + vec2f(0.0, 0.30); let a = atan2(p.x, p.y); let r = length(p); let w = mix(1.12, 0.62, saturate(abs(a) / 2.2)); let lobe = pow(1.0 - 2.0 * abs(fract(a / 0.9607 + 0.5) - 0.5), 1.35); let tooth = 0.10 * abs(fract(a * 3.1 + 0.2) - 0.5);
    let R = select((0.47 + 0.62 * lobe) * w + tooth - 0.02, 0.26, abs(a) > 2.42); let near = a - round(a / 0.9607) * 0.9607; let stem = select(0.0, 1.0, abs(q.x) < 0.028 && q.y < -0.28 && q.y > -1.0);
    return vec2f(max(R - r, stem * 0.03), max(1.0 - smoothstep(0.0, 0.035, r * abs(sin(near))), stem));
  }
  let y = q.y; let x = abs(q.x); let oak = 0.46 * sqrt(max(1.0 - y * y, 0.0)) * (0.70 + 0.30 * cos(y * 14.5 + 1.2)) * (0.86 + 0.3 * y); let birch = 0.56 * pow(max(1.0 - y * y, 0.0), 0.8) * (1.0 - 0.28 * y) + 0.02 * abs(sin(y * 40.0)); let w = select(birch, oak, kind < 0.74);
  let side = abs(fract((y - x * 0.9) * 4.2) - 0.5); return vec2f(w - x, max(1.0 - smoothstep(0.0, 0.032, x), 0.55 * smoothstep(0.42, 0.5, side)));
}
fn leafColor(kind: f32, id: vec2f) -> vec3f {
  let maple = mix3(vec3f(0.215, 0.050, 0.022), vec3f(0.305, 0.115, 0.030), vec3f(0.330, 0.185, 0.045), id.x); let oak = mix3(vec3f(0.115, 0.062, 0.030), vec3f(0.215, 0.115, 0.045), vec3f(0.30, 0.175, 0.055), id.x); let birch = mix3(vec3f(0.40, 0.255, 0.050), vec3f(0.33, 0.215, 0.060), vec3f(0.16, 0.100, 0.042), id.x);
  return mix(select(select(birch, oak, kind < 0.74), maple, kind < 0.40), vec3f(0.088, 0.052, 0.030), smoothstep(0.30, 0.95, id.y) * 0.85); // 오래된 잎은 거무스름한 갈색으로 삭는다
}
struct Leaves { inside: f32, h: f32, c: vec3f, ao: f32, rank: f32 };
/** 잎을 top겹까지 위에서부터 살펴 맨 위에 보이는 잎을 찾는다. rank는 그 겹의 번호 */
fn leaves(uv0: vec2f, per: f32, top: i32, fillTop: f32, fill: f32, mottle: f32) -> Leaves {
  var o: Leaves; o.inside = -9.0; o.ao = 1.0;
  for (var l = top; l >= 0; l--) {
    let seed = 72.0 + f32(l) + per; let pr = per + f32(l % 3); let uv = uv0 + vec2f(0.173, 0.291) * f32(l); let p = uv * pr; let i = floor(p); let f = p - i; var pri = -1.0; var ao = 1.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let c = pmod(i + g, vec2f(pr)) + vec2f(seed * 13.7, seed * 5.9); let k = hash22(c); let m = hash22(c + 23.1); let e = hash22(c + 71.7); if (m.x > select(fill, fillTop, l == top)) { continue; }
      let size = mix(0.33, 0.54, m.y) * select(1.0, 0.65, k.y > 0.74); var q = rot2(f - g - 0.5 - (k - 0.5) * 0.85, k.x * 23.0) / size; q.x = q.x / (0.8 + 0.2 * e.y) + 0.10 * sin(q.y * 2.2 + e.x * 6.0); if (dot(q, q) > 1.7) { continue; }
      let s = leafShape(q, k.y); if (s.x <= 0.0) { ao = min(ao, mix(0.42, 1.0, smoothstep(0.0, 0.22, -s.x))); continue; } if (m.y <= pri) { continue; }
      pri = m.y; o.inside = s.x; o.rank = f32(l); o.h = saturate(0.42 + 0.30 * dot(q, vec2f(e.x - 0.5, e.y - 0.5)) + (e.x - 0.25) * 0.55 * q.x * q.x + (e.y - 0.4) * 0.45 * q.y * q.y - 0.10 * s.y); o.c = leafColor(k.y, e) * (0.80 + 0.20 * smoothstep(0.0, 0.10, s.x)) * (1.0 + 0.30 * s.y) * (0.82 + 0.36 * mottle);
    } }
    if (pri >= 0.0) { break; } o.ao = min(o.ao, ao);
  }
  return o;
}
/** 위에서 내려다본 나무들(한 변 96m). x 키, yzw 번호 */
fn crowns(uv: vec2f, per: f32, sharp: bool, seed: f32) -> vec4f {
  let p = uv * per; let i = floor(p); let f = p - i; var o = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let c = pmod(i + g, vec2f(per)) + seed * 9.1; let k = hash22(c); let m = hash22(c + 13.3); let q = f - g - 0.5 - (k - 0.5) * 0.8; let a = atan2(q.y, q.x); let size = mix(0.52, 0.86, m.x);
    let rs = length(q) / (size * 0.86) * (1.0 + 0.13 * sin(a * 7.0 + k.x * 30.0) + 0.08 * sin(a * 12.0 + k.y * 30.0)); let rr = length(q) / size * (1.0 + 0.10 * sin(a * 3.0 + k.x * 30.0) + 0.09 * sin(a * 5.0 + k.y * 30.0));
    let h = select((0.60 + 0.34 * m.y) * pow(max(1.0 - rr * rr, 0.0), 0.46), (0.62 + 0.38 * m.y) * max(1.0 - pow(rs, 0.86), 0.0) + 0.03 * sin(rs * 26.0) * step(rs, 1.0), sharp); if (h > o.x) { o = vec4f(h, m.x, hash22(c + 77.0)); }
  } }
  return o;
}

struct Stuff { n: array<f32, 7>, c: array<vec4f, 3>, p: array<vec4f, 4>, s: array<vec4f, 2>, leaf: Leaves, tree: vec4f };
fn stoneColor(id: vec2f) -> vec3f { return mix3(vec3f(0.135, 0.120, 0.100), vec3f(0.215, 0.190, 0.155), vec3f(0.165, 0.115, 0.078), id.x) * (0.62 + 0.62 * id.y); }
fn soilColor(n: f32, m: f32) -> vec3f { return mix(vec3f(0.062, 0.043, 0.028), vec3f(0.165, 0.118, 0.078), saturate(n * 0.75 + m * 0.35)); }
/** 바닥에 박힌 돌을 얹는다. */
fn setStone(t0: T, b: vec4f, h: f32, tone: f32, least: f32) -> T {
  var t = t0; if (b.x > least && h > t.h) { let k = smoothstep(least, least + 0.18, b.x); t.h = h; t.albedo = mix(t.albedo, stoneColor(b.zw) * tone, k); t.rough = mix(t.rough, 0.62 + 0.2 * b.w, k); t.ao = 0.45 + 0.55 * smoothstep(1.0, 0.65, b.y); } else if (b.y < 1.0) { t.ao *= 0.76; } return t;
}
fn setLeaf(t0: T, L: Leaves, h: f32) -> T { var t = t0; t.h = h; t.albedo = L.c; t.rough = 0.66; t.ao = 0.95; return t; }

fn dirt(m: Stuff) -> T {
  // 밟혀 다져진 납작한 판과 그 사이의 부스러기
  let pan = smoothstep(0.30, 0.66, m.n[1] + (m.n[0] - 0.5) * 0.35); let loose = max(m.p[0].x * 0.9, m.p[1].x * 0.55) * (1.0 - pan * 0.82); var t: T;
  t.h = 0.20 + 0.26 * m.n[0] + 0.20 * m.n[1] + 0.05 * m.n[2] + loose * 0.13; t.albedo = soilColor(0.16 + m.n[1] * 0.25 + m.n[2] * 0.34, m.n[0] * 0.8) * (0.93 + 0.14 * pan) * (0.88 + 0.24 * m.p[0].z * (1.0 - pan)); t.rough = 0.93 - 0.10 * pan; t.ao = 0.72 + 0.28 * saturate(pan + loose);
  let bed = t.h; t = setStone(t, m.p[2], bed - 0.03 + m.p[2].x * 0.17, 0.85 + 0.3 * m.n[2], 0.18); return setStone(t, m.p[3], bed - 0.02 + m.p[3].x * 0.30, 0.85 + 0.3 * m.n[2], 0.15);
}
fn gravel(m: Stuff) -> T {
  let bed = 0.05 + 0.13 * m.n[0]; var t: T; t.h = bed; t.albedo = soilColor(m.n[0], m.n[1]) * 0.8; t.rough = 0.95; t.ao = 0.45; let k = vec4f(0.20, 0.36, 0.56, 0.84);
  for (var i = 0; i < 4; i++) { t = setStone(t, m.p[i], bed * 0.5 + m.p[i].x * k[i], 0.80 + 0.26 * m.n[2] + 0.14 * m.n[1], 0.08); } return t;
}
fn turf(m: Stuff) -> T {
  let under = m.s[0]; let over = m.s[1]; let patchy = m.n[1]; var t: T; t.h = 0.04 + 0.12 * m.n[0]; t.albedo = mix(soilColor(m.n[0], 0.2) * 0.6, vec3f(0.030, 0.038, 0.014), smoothstep(0.35, 0.65, patchy)); t.rough = 0.95; t.ao = 0.42;
  if (under.x > 0.0) { let straw = smoothstep(0.42, 0.62, under.z); t.h = 0.12 + 0.42 * under.w; t.albedo = mix(vec3f(0.050, 0.060, 0.018), vec3f(0.155, 0.112, 0.050), straw) * (0.55 + 0.55 * under.w) * under.x; t.ao = 0.45 + 0.35 * under.w; t.rough = 0.85; }
  if (over.x > 0.0 && over.w > under.w * 0.55) { let straw = smoothstep(0.50, 0.66, over.z + (patchy - 0.5) * 0.5); let green = mix(vec3f(0.072, 0.098, 0.022), vec3f(0.125, 0.135, 0.034), over.y); t.h = 0.26 + 0.70 * over.w; t.albedo = mix(green, vec3f(0.265, 0.200, 0.092), straw) * (0.48 + 0.62 * over.w) * over.x; t.ao = 0.55 + 0.45 * over.w; t.rough = 0.74; }
  if (m.leaf.inside > 0.0 && over.w < 0.62) { t = setLeaf(t, m.leaf, 0.60 + 0.14 * m.leaf.h); } return t;
}
fn litter(m: Stuff) -> T {
  let L = m.leaf; let twig = m.s[0]; var t: T; t.h = 0.03 + 0.08 * m.n[0]; t.albedo = soilColor(m.n[0] * 0.6, 0.1) * 0.62; t.rough = 0.95; t.ao = 0.55;
  if (twig.x > 0.0) { t.h = 0.14 + 0.10 * twig.w; t.albedo = vec3f(0.085, 0.058, 0.040) * (0.7 + 0.6 * twig.z); t.ao = 0.7; } if (L.inside <= 0.0) { t.ao *= L.ao; return t; }
  let up = L.rank / 5.0; t.h = 0.13 + 0.725 * up + 0.17 * L.h; t.albedo = L.c * mix(0.52, 1.05, up); t.rough = 0.77 - 0.15 * up; t.ao = L.ao * (0.62 + 0.38 * up); return t;
}
fn needles(m: Stuff) -> T {
  let a = m.s[0]; let twig = m.s[1]; var t: T; t.h = 0.05 + 0.14 * m.n[0]; t.albedo = soilColor(m.n[0] * 0.5, 0.0) * 0.6; t.rough = 0.95; t.ao = 0.5;
  if (a.x > 0.0) { t.h = 0.14 + 0.72 * a.w; t.albedo = mix3(vec3f(0.092, 0.050, 0.025), vec3f(0.185, 0.095, 0.038), vec3f(0.225, 0.140, 0.062), a.z) * (0.5 + 0.55 * a.w) * a.x; t.rough = 0.78; t.ao = 0.5 + 0.5 * a.w; }
  if (twig.x > 0.0) { t.h = 0.80 + 0.12 * twig.x; t.albedo = vec3f(0.10, 0.075, 0.055) * twig.x; t.ao = 0.95; } if (m.leaf.inside > 0.0) { t = setLeaf(t, m.leaf, 0.86 + 0.12 * m.leaf.h); } return t;
}
fn sand(uv: vec2f, m: Stuff) -> T {
  let ripple = 0.5 + 0.5 * sin((uv.y * 11.0 + m.n[3] * 2.0) * 6.2831853); var t: T; t.h = 0.12 + 0.22 * m.n[0] + 0.07 * ripple * m.n[0] + 0.05 * m.n[1] + 0.03 * m.n[2]; t.rough = 0.93; t.ao = 0.85 + 0.15 * m.n[0];
  t.albedo = mix(vec3f(0.150, 0.115, 0.078), vec3f(0.300, 0.240, 0.165), saturate(m.n[0] * 0.7 + m.n[1] * 0.45)) * (0.82 + 0.3 * m.n[2]); let bed = t.h - 0.02; let k = vec3f(0.16, 0.30, 0.55); for (var i = 0; i < 3; i++) { t = setStone(t, m.p[i], bed + m.p[i].x * k[i], 0.92 + 0.2 * m.n[2], 0.12); } return t;
}
fn rock(m: Stuff) -> T {
  let big = m.c[0]; let mid = m.c[1]; let li = m.c[2]; let n = m.n[2]; let ridge = 1.0 - abs(m.n[3] * 2.0 - 1.0); let speck = m.n[4]; let crackA = smoothstep(0.0, 0.055, big.y); let crackB = smoothstep(0.0, 0.10, mid.y + n * 0.10 - 0.02); var t: T;
  t.h = (0.22 + 0.30 * big.z + 0.16 * mid.z + 0.20 * n + 0.14 * ridge) * (0.45 + 0.55 * crackA) * (0.80 + 0.20 * crackB); t.albedo = mix(vec3f(0.115, 0.108, 0.100), vec3f(0.235, 0.218, 0.192), saturate(n * 0.9 + (big.w - 0.5) * 0.5)) * (0.84 + 0.32 * speck); t.albedo = mix(t.albedo, vec3f(0.215, 0.155, 0.098), smoothstep(0.55, 0.8, m.n[5]) * 0.55);
  let lichen = smoothstep(0.34, 0.27, li.x + (n - 0.5) * 0.35) * step(0.60, li.z) * smoothstep(0.42, 0.55, m.n[0]); t.albedo = mix(t.albedo, mix(vec3f(0.31, 0.32, 0.25), vec3f(0.36, 0.25, 0.08), step(0.80, li.w)), lichen * 0.75);
  let moss = smoothstep(0.52, 0.72, m.n[6]) * (1.0 - 0.4 * crackA); t.albedo = mix(t.albedo, vec3f(0.050, 0.060, 0.018) * (0.7 + 0.6 * speck), moss * 0.8); t.h += moss * 0.05; t.rough = mix(0.82, 0.95, max(moss, lichen)); t.ao = (0.45 + 0.55 * crackA) * (0.65 + 0.35 * crackB); return t;
}
fn barkOak(m: Stuff) -> T {
  // 세로로 길게 터진 두꺼운 껍질. 구불거리는 골이 갈라졌다 만나고, 등성이는 가로금으로 토막 난다.
  let fiber = m.n[2]; let n = m.n[3]; let deep = smoothstep(0.0, 0.24, abs(m.n[5] * 2.0 - 1.0) + (n - 0.5) * 0.12); let fine = smoothstep(0.0, 0.26, abs(m.n[6] * 2.0 - 1.0) + (fiber - 0.5) * 0.08); let snap = smoothstep(0.0, 0.07, abs(n * 2.0 - 1.0) + 0.05 * (1.0 - deep)); let ridge = deep * (0.45 + 0.55 * fine); var t: T;
  t.h = ridge * (0.56 + 0.10 * snap) + 0.20 * fiber * (0.35 + 0.65 * deep) + 0.10 * n; let worn = saturate(fiber * 0.7 + n * 0.5 - 0.1);
  t.albedo = mix(vec3f(0.044, 0.035, 0.027) * (0.5 + fiber), mix(vec3f(0.092, 0.074, 0.058), vec3f(0.205, 0.180, 0.148), worn), smoothstep(0.10, 0.85, ridge)) * (0.82 + 0.18 * snap); let moss = smoothstep(0.52, 0.72, m.n[4] + 0.08 * deep); t.albedo = mix(t.albedo, vec3f(0.062, 0.074, 0.026) * (0.6 + 0.8 * n), moss * 0.5 * deep); t.rough = 0.92; t.ao = 0.32 + 0.68 * smoothstep(0.0, 0.7, ridge); return t;
}
fn barkBirch(m: Stuff) -> T {
  let n = m.n[0]; let tone = m.n[1]; let ring = m.n[2]; let rough = m.n[3]; var t: T; t.albedo = mix(vec3f(0.43, 0.375, 0.305), vec3f(0.62, 0.585, 0.525), saturate(ring * 0.7 + n * 0.5)) * (0.80 + 0.30 * tone); t.h = 0.56 + 0.12 * ring + 0.06 * n; t.rough = 0.62 + 0.2 * n; t.ao = 1.0;
  // 가로로 난 숨구멍, 종이처럼 들뜬 가장자리, 묵은 가지 자리의 검게 터진 껍질
  let hole = smoothstep(0.62, 0.80, m.s[0].x) * step(0.35, m.s[0].y); t.albedo = mix(t.albedo, vec3f(0.070, 0.052, 0.040), hole * 0.86); t.h += hole * 0.07; let c = m.c[0]; let scar = smoothstep(0.27, 0.19, c.x + (n - 0.5) * 0.34 + (rough - 0.5) * 0.12) * step(0.62, c.z); let lift = smoothstep(0.60, 0.68, ring) * smoothstep(0.45, 0.60, n) * (1.0 - scar);
  t.h += lift * 0.13; t.albedo = mix(t.albedo, vec3f(0.46, 0.30, 0.19), lift * 0.5); t.albedo = mix(t.albedo, vec3f(0.048, 0.038, 0.030) * (0.6 + 0.9 * rough), scar * 0.94); t.h = mix(t.h, 0.15 + 0.65 * rough, scar); t.ao = mix(t.ao, 0.45 + 0.55 * rough, scar); t.rough = mix(t.rough, 0.95, max(scar, hole)); return t;
}
// 먼 비탈을 덮는 우듬지. h가 나무 키다.
fn canopyLeaf(m: Stuff) -> T {
  let a = m.tree; let clump = m.p[0].x; let clump2 = m.p[1].x; var t: T; let body = smoothstep(0.02, 0.2, a.x); t.h = saturate(a.x * 0.86 + body * (0.13 * clump + 0.06 * clump2 - 0.05)); var c = mix3(vec3f(0.200, 0.138, 0.030), vec3f(0.195, 0.090, 0.024), vec3f(0.092, 0.084, 0.026), a.z); c = mix(c, vec3f(0.142, 0.042, 0.020), step(0.84, a.w)); c = mix(c, vec3f(0.115, 0.066, 0.030), step(a.w, 0.18));
  t.albedo = c * (0.55 + 0.45 * clump + 0.25 * clump2) * (0.7 + 0.6 * m.n[0]) * (0.35 + 0.65 * body); t.rough = 0.85; t.ao = (0.30 + 0.70 * smoothstep(0.1, 0.75, a.x)) * (0.70 + 0.30 * clump); return t;
}
fn canopyPine(m: Stuff) -> T {
  let a = m.tree; let tuft = m.p[0].x; var t: T; t.h = saturate(a.x + (0.07 * tuft + 0.04 * m.n[0]) * step(0.03, a.x)); t.albedo = mix3(vec3f(0.018, 0.030, 0.013), vec3f(0.026, 0.040, 0.015), vec3f(0.040, 0.047, 0.018), a.z) * (0.55 + 0.6 * tuft + 0.4 * m.n[0]); t.rough = 0.88; t.ao = 0.28 + 0.72 * smoothstep(0.05, 0.7, a.x); return t;
}
fn evalNature(l: u32, uv: vec2f) -> T {
  let L = i32(l - NATURE); var m: Stuff; var warp = vec2f(0.0);
  for (var k = 0; k < 7; k++) { let f = NOISES[L * 7 + k]; if (f.z < 1.0) { break; } m.n[k] = pfbm(uv + warp * select(0.0, 0.10, k == 2 || k == 3 || (k > 4 && l == 24u)), f.xy, i32(f.z), f.w); if (k == 1 && l >= 24u && l <= 26u) { warp = vec2f(m.n[0], m.n[1]) - 0.5; } }
  if (l >= 24u && l <= 26u) { for (var k = 0; k < 3; k++) { let f = CELLS[(L - 4) * 3 + k]; if (f.x < 1.0) { break; } m.c[k] = pcell(uv + warp * f.z, f.xy, 0.95, f.w); } }
  for (var k = 0; k < 4; k++) { let f = STONES[L * 4 + k]; if (f.x < 1.0) { break; } m.p[k] = pebbles(uv, f, f32(L * 4 + k) + 50.0); }
  for (var k = 0; k < 2; k++) { let f = STRANDS[L * 2 + k]; if (f[0].x < 1.0) { break; } m.s[k] = strands(uv, f[0], f[1]); }
  if (l == 22u || l == 23u || l == 28u) { let many = l == 23u; m.leaf = leaves(uv, 12.0, select(0, 5, many), select(0.05, 0.50, many), 0.93, select(m.n[1], m.n[2], l == 22u)); }
  if (l >= 29u) { m.tree = crowns(uv, select(17.0, 11.0, l == 29u), l == 30u, f32(l) * 6.0); }
  switch (l) {
    case 21u: { return gravel(m); } case 22u: { return turf(m); } case 23u: { return litter(m); } case 24u: { return barkOak(m); } case 25u: { return barkBirch(m); } case 26u: { return rock(m); }
    case 27u: { return sand(uv, m); } case 28u: { return needles(m); } case 29u: { return canopyLeaf(m); } case 30u: { return canopyPine(m); } default: { return dirt(m); }
  }
}
