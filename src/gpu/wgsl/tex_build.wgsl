// 건물과 물건의 무늬. 층 번호는 materials.js의 LAYER와 같다(8..19). 나무와 짚의 결은 v 방향이다.

/** 옹이를 비켜 흐르는 나뭇결. xy 휜 좌표, z 옹이, w 옹이 나이테 */
fn grain(uv: vec2f, knots: i32, r: f32, bow: f32, seed: f32) -> vec4f {
  var p = uv; p.x += (pfbm(uv, vec2f(3.0, 2.0), 2, seed) - 0.5) * bow; var k = 0.0; var ring = 0.5;
  for (var i = 0; i < knots; i++) {
    let c = hash22(vec2f(f32(i) * 7.31 + seed * 3.7, seed * 1.9 + 4.0)); var d = uv - c; d -= round(d); let s = r * (0.55 + 0.9 * hash11(f32(i) * 3.1 + seed));
    let e = length(d * vec2f(1.0, 0.42)) / s; let q = length(d * vec2f(1.0, 0.72)) / s; p.x -= d.x * 0.62 * exp(-e * e * 0.8);
    let w = smoothstep(0.62, 0.40, q); k = max(k, w); ring = mix(ring, 0.5 + 0.5 * sin(q * 46.0 + pn(uv, vec2f(40.0), seed) * 3.0), w);
  }
  return vec4f(p, k, ring);
}
/** 결을 따라 갈라진 금. cols 줄, segs 마디로 나누어 줄마다 하나씩 둔다. */
// 금의 끝에서 폭이 0이 되면 smoothstep이 0으로 나누어 칸을 가로지르는 줄이 생기므로 아래를 막는다
fn checks(p: vec2f, uv: vec2f, cols: f32, segs: f32, wide: f32, keep: f32, seed: f32) -> f32 {
  let x = p.x * cols; let ci = floor(x); let cm = pmod(vec2f(ci, 0.0), vec2f(cols)).x; let v = uv.y * segs + hash11(cm + seed * 7.0); let si = pmod(vec2f(floor(v), 0.0), vec2f(segs)).x; let sf = fract(v);
  let h = hash22(vec2f(cm * 1.7 + seed, si * 3.3 + seed)); let mid = 0.28 + 0.44 * h.x + (pn(uv, vec2f(cols, segs * 7.0), seed + 2.0) - 0.5) * 0.09;
  let w = wide * (0.35 + 0.65 * h.y) * pow(max(sin(sf * 3.14159), 0.002), 0.6); let there = step(h.y, keep); return there * smoothstep(w, w * 0.25, abs(x - ci - mid));
}

fn plaster(uv: vec2f) -> T { // 흙손으로 바르고 석회를 덧칠한 벽. 한 변 2m
  let wv = (vec2f(pfbm(uv, vec2f(5.0), 4, 41.0), pfbm(uv, vec2f(5.0), 4, 42.0)) - 0.5) * 0.12; let und = pfbm(uv, vec2f(5.0), 5, 43.0); let trowel = pfbm(uv + wv * 0.5, vec2f(13.0, 31.0), 5, 44.0); let sand = pn(uv, vec2f(440.0), 45.0) * 0.45 + pn(uv, vec2f(230.0), 46.0) * 0.35 + pn(uv, vec2f(115.0), 40.0) * 0.20;
  let c1 = pcell(uv + wv, vec2f(3.0), 0.95, 47.0); let gate = pfbm(uv, vec2f(3.0), 3, 49.0); let crack = smoothstep(0.0062, 0.0015, c1.y + (sand - 0.5) * 0.004) * smoothstep(0.52, 0.62, gate); let brush = pn(uv + wv * 0.3, vec2f(26.0, 190.0), 51.0);
  let flake = smoothstep(0.60, 0.635, pfbm(uv + wv * 0.3, vec2f(9.0), 7, 52.0)); let gouge = 0.6 * smoothstep(0.74, 0.86, pfbm(uv + wv, vec2f(22.0), 5, 48.0));
  var t: T; t.h = saturate(0.30 + 0.32 * und + 0.26 * trowel + 0.16 * (sand - 0.5) + 0.05 * brush - crack * 0.24 - gouge * 0.12 - flake * 0.055);
  let stain = pfbm(uv, vec2f(3.0, 2.0), 6, 53.0); let c = mix(vec3f(0.600, 0.555, 0.465), vec3f(0.485, 0.420, 0.320), smoothstep(0.36, 0.80, stain)); t.albedo = c * (0.78 + 0.26 * trowel + 0.20 * (sand - 0.5) + 0.08 * (brush - 0.5) + 0.14 * (und - 0.5));
  t.albedo = mix(t.albedo, vec3f(0.500, 0.440, 0.350) * (0.72 + 0.56 * sand), flake * 0.7) * (1.0 - 0.45 * crack) * (1.0 - 0.30 * gouge); t.rough = 0.94; t.ao = 1.0 - 0.45 * crack - 0.30 * gouge; return t;
}

fn timber(uv: vec2f) -> T { // 자귀로 깎아 오래 비바람을 맞은 참나무. 한 변 1.25m
  let g = grain(uv, 2, 0.026, 0.030, 61.0); let p = g.xy; let frag = pfbm(p, vec2f(26.0, 7.0), 4, 60.0);
  let f1 = pn(p, vec2f(74.0, 6.0), 62.0); let f2 = pn(p, vec2f(170.0, 13.0), 63.0); let f3 = pn(p, vec2f(390.0, 31.0), 64.0); let fib = f1 * 0.40 + f2 * 0.34 + f3 * 0.26; let ring = pn(p, vec2f(19.0, 2.0), 65.0); let deep = smoothstep(0.30, 0.12, fib + (frag - 0.5) * 0.35);
  let big = checks(p, uv, 8.0, 1.0, 0.020, 0.55, 67.0); let mid = checks(p, uv, 29.0, 2.0, 0.036, 0.50, 68.0); let hair = checks(p, uv, 71.0, 7.0, 0.13, 0.70, 69.0); let crack = max(big, max(mid * 0.52, hair * 0.26)) * (1.0 - g.z);
  let ax = uv.y * 8.0 + (pn(uv, vec2f(9.0, 8.0), 70.0) - 0.5) * 2.2; let adze = 0.5 + 0.5 * cos(ax * 6.28318); let facet = adze * smoothstep(0.35, 0.7, pfbm(uv, vec2f(4.0, 3.0), 3, 71.0));
  let weather = pfbm(p, vec2f(6.0, 4.0), 6, 72.0); var t: T; t.h = saturate(0.52 + 0.34 * (fib - 0.5) + 0.12 * (ring - 0.5) + 0.12 * (frag - 0.5) + 0.05 * facet + 0.08 * (weather - 0.5) + g.z * (0.06 * g.w + 0.05) - deep * 0.10 - crack * 0.36);
  var c = mix(vec3f(0.134, 0.106, 0.080), vec3f(0.262, 0.243, 0.214), smoothstep(0.28, 0.70, weather + (fib - 0.5) * 0.5)); c *= 0.42 + 0.88 * fib + 0.26 * frag; c = mix(c, vec3f(0.062, 0.043, 0.030) * (0.6 + 0.9 * g.w), g.z * 0.8);
  t.albedo = c * (1.0 - 0.74 * crack) * (1.0 - 0.45 * deep); t.rough = 0.88 + 0.08 * weather; t.ao = (1.0 - 0.58 * crack) * (1.0 - 0.3 * deep); return t;
}
fn board(uv: vec2f) -> T { // 켜서 비바람을 맞은 널. 한 변 1.25m
  let g = grain(uv, 3, 0.021, 0.026, 81.0); let p = g.xy; let frag = pfbm(p, vec2f(30.0, 5.0), 4, 80.0);
  let f1 = pn(p, vec2f(58.0, 5.0), 82.0); let f2 = pn(p, vec2f(150.0, 11.0), 83.0); let f3 = pn(p, vec2f(400.0, 33.0), 84.0); let fib = f1 * 0.36 + f2 * 0.36 + f3 * 0.28; let deep = smoothstep(0.32, 0.14, fib + (frag - 0.5) * 0.3);
  let mid = checks(p, uv, 13.0, 2.0, 0.026, 0.34, 87.0); let hair = checks(p, uv, 47.0, 6.0, 0.10, 0.24, 88.0) * smoothstep(0.42, 0.62, pn(uv, vec2f(7.0, 3.0), 93.0)); let crack = max(mid * 0.75, hair * 0.40) * (1.0 - g.z);
  // 켠 널의 나이테. 세로로 고른 높낮이가 바탕이라 곧게 흐르다가 군데군데 산 모양으로 휜다
  let growth = (pn(p, vec2f(9.0, 1.0), 94.0) + 0.34 * pn(p, vec2f(6.0, 2.0), 96.0) + 0.09 * pn(p, vec2f(19.0, 3.0), 95.0)) * 7.5; let late = pow(0.5 + 0.5 * sin(growth * 6.28318), 2.2); let saw = pn(uv, vec2f(5.0, 230.0), 89.0);
  let weather = pfbm(p, vec2f(8.0, 3.0), 6, 90.0); var t: T; t.h = saturate(0.55 + 0.20 * (fib - 0.5) + 0.07 * (late - 0.3) + 0.10 * (frag - 0.5) + 0.03 * (saw - 0.5) + g.z * 0.07 - deep * 0.08 - crack * 0.44);
  var c = mix(vec3f(0.190, 0.150, 0.110), vec3f(0.300, 0.280, 0.248), smoothstep(0.30, 0.68, weather + (fib - 0.5) * 0.4)); c *= (0.62 + 0.46 * fib + 0.26 * frag) * (1.05 - 0.24 * late); c = mix(c, vec3f(0.080, 0.055, 0.038) * (0.6 + 0.9 * g.w), g.z * 0.8);
  t.albedo = c * (1.0 - 0.84 * crack) * (1.0 - 0.38 * deep); t.rough = 0.90 + 0.06 * weather; t.ao = (1.0 - 0.7 * crack) * (1.0 - 0.25 * deep); return t;
}
fn planks(uv: vec2f) -> T { // 이어 붙인 널판. 한 변 1.67m에 여덟 장
  let n = 8.0; let x = uv.x * n; let id = floor(x); let f = x - id; let h = hash22(vec2f(id + 3.0, 91.0)); let b = board(fract(vec2f(uv.x + h.x, uv.y + h.y)));
  let edge = min(f, 1.0 - f) + (pn(uv, vec2f(n, 40.0), 92.0) - 0.5) * 0.02; let gap = smoothstep(0.030, 0.010, edge); let joint = abs(fract(uv.y + h.x) - 0.5); let cut = smoothstep(0.0030, 0.0012, joint);
  let nx = abs(abs(f - 0.5) - 0.28); let ny = abs(joint - 0.022); let nail = smoothstep(0.0036, 0.0022, length(vec2f(nx / n, ny))); let seam = max(gap, cut);
  var t = b; t.h = saturate(b.h * 0.72 + 0.16 * h.y - 0.10 * pow(abs(f - 0.5) * 2.0, 4.0)) * (1.0 - seam) - nail * 0.05; t.h = max(t.h, 0.0); t.albedo = b.albedo * (0.74 + 0.5 * h.y) * (1.0 - 0.88 * seam); t.albedo = mix(t.albedo, vec3f(0.035, 0.026, 0.022), nail);
  t.ao = b.ao * (1.0 - 0.8 * seam); return t;
}
fn endgrain(uv: vec2f) -> T { // 들보의 잘린 끝. 한 변 0.5m, 나무 고갱이는 한가운데
  let d = uv - 0.5; let r = length(d) * (1.0 + (pfbm(uv, vec2f(4.0), 4, 101.0) - 0.5) * 0.28); let a = atan2(d.y, d.x); let ring = 0.5 + 0.5 * sin(r * 330.0 + pn(uv, vec2f(20.0), 102.0) * 2.2); let spoke = a * 3.5014; let si = floor(spoke); let sf = abs(fract(spoke) - 0.5 + (pn(uv, vec2f(18.0), 103.0) - 0.5) * 0.12);
  let h = hash22(vec2f(pmod(vec2f(si, 0.0), vec2f(22.0)).x, 104.0)); let split = smoothstep(0.012, 0.004, sf * r) * smoothstep(0.55 * h.y, 0.55 * h.y - 0.06, r) * step(0.45, h.x); let ray = pn(vec2f(a / 6.28318 + 0.5, r), vec2f(150.0, 6.0), 105.0);
  let grit = pfbm(uv, vec2f(60.0), 3, 106.0); var t: T; t.h = saturate(0.6 + 0.10 * ring + 0.10 * grit + 0.06 * ray - split * 0.55); t.albedo = vec3f(0.180, 0.142, 0.104) * (0.60 + 0.32 * ring + 0.28 * ray + 0.30 * (grit - 0.5)) * (1.0 - 0.85 * split); t.rough = 0.93; t.ao = 1.0 - 0.7 * split; return t;
}
fn shingle(uv: vec2f) -> T { // 쪼개 만든 너와의 겉. 한 변 0.83m
  let g = grain(uv, 2, 0.028, 0.06, 111.0); let p = g.xy; let rib = pn(p, vec2f(26.0, 2.0), 112.0) * 0.30 + pn(p, vec2f(74.0, 3.0), 113.0) * 0.38 + pn(p, vec2f(190.0, 5.0), 114.0) * 0.32; let fib = pn(p, vec2f(380.0, 14.0), 115.0);
  let crack = max(checks(p, uv, 12.0, 3.0, 0.050, 0.45, 116.0), checks(p, uv, 47.0, 6.0, 0.11, 0.55, 117.0) * 0.5); let w = pfbm(uv, vec2f(5.0, 4.0), 5, 118.0); let li = pcell(uv + (vec2f(pn(uv, vec2f(30.0), 119.0), pn(uv, vec2f(30.0), 120.0)) - 0.5) * 0.03, vec2f(13.0), 0.95, 121.0);
  let lich = smoothstep(0.30, 0.16, li.x + (pn(uv, vec2f(120.0), 122.0) - 0.5) * 0.18) * step(0.80, li.z); var t: T; t.h = saturate(0.55 + 0.42 * (rib - 0.5) + 0.08 * (fib - 0.5) - crack * 0.42 + lich * 0.05);
  var c = mix(vec3f(0.150, 0.110, 0.076), vec3f(0.262, 0.243, 0.215), smoothstep(0.30, 0.64, w)); c *= 0.56 + 0.76 * rib + 0.2 * (fib - 0.5); c = mix(c, mix(vec3f(0.27, 0.285, 0.215), vec3f(0.30, 0.24, 0.085), step(0.6, li.w)), lich * 0.62);
  t.albedo = c * (1.0 - 0.8 * crack); t.rough = 0.90; t.ao = 1.0 - 0.6 * crack; return t;
}

/** 비스듬히 누운 짚 한 겹. 돌려주는 값은 높이, 굵기 안의 자리, 번호 둘. */
fn straws(uv: vec2f, cols: f32, skew: f32, segs: f32, seed: f32) -> vec4f {
  let c = uv.x * cols + uv.y * skew + (pn(uv, vec2f(5.0, 4.0), seed) - 0.5) * 5.0; let col = floor(c); let f = fract(c); let g = pmod(vec2f(col, 0.0), vec2f(16.0)).x; let a = uv.y * segs + hash11(g + seed * 3.0); let sg = floor(a);
  let q = floor(sg / segs); let id = vec2f(pmod(vec2f(col - skew * q, 0.0), vec2f(cols)).x, sg - segs * q); let h = hash22(id * vec2f(1.0, 3.7) + seed * 13.0); let along = a - sg;
  let body = sqrt(max(0.0, 1.0 - pow(abs(f - 0.5) * 2.1, 2.0))); let tip = smoothstep(0.0, 0.04, along) * smoothstep(1.0, 0.96, along); return vec4f(body * tip, along, h);
}
fn thatch(uv: vec2f) -> T { // 비바람을 맞은 갈대 지붕. 한 변 1.43m
  var h = 0.10; var tone = 0.35; var warm = 0.3; var ao = 0.45; let lay = array<vec3f, 5>(vec3f(224.0, 0.0, 4.0), vec3f(208.0, 16.0, 3.0), vec3f(240.0, -16.0, 4.0), vec3f(176.0, 32.0, 3.0), vec3f(192.0, -32.0, 5.0));
  let clump = pfbm(uv, vec2f(14.0, 4.0), 4, 131.0); var L = lay;
  for (var i = 0; i < 5; i++) {
    let s = straws(uv, L[i].x, L[i].y, L[i].z, 132.0 + f32(i) * 5.0); let keep = 0.42 + 0.13 * f32(i); let on = step(keep, s.z * 0.8 + clump * 0.35) * smoothstep(0.05, 0.35, s.x); let nh = 0.16 + 0.13 * f32(i) + 0.17 * s.x;
    if (i == 0) { h = 0.10 + 0.14 * s.x; tone = 0.26 + 0.40 * s.w * s.x; warm = s.z; ao = 0.42 + 0.3 * s.x; }
    else if (on > 0.0 && nh > h) { h = mix(h, nh, on); tone = mix(tone, 0.42 + 0.62 * s.w, on) * mix(1.0, 0.72 + 0.3 * s.x, on); warm = mix(warm, s.z, on); ao = mix(ao, saturate(0.72 + 0.09 * f32(i)), on); }
  }
  let w = pfbm(uv, vec2f(5.0, 3.0), 5, 133.0); var t: T; t.h = saturate(h * 0.86 + 0.22 * (clump - 0.3)); let c = mix(vec3f(0.225, 0.195, 0.150), vec3f(0.330, 0.245, 0.130), saturate(warm * 0.9 + (0.5 - w) * 0.9)); t.albedo = c * (0.34 + 0.92 * tone) * (0.72 + 0.5 * clump); t.rough = 0.90; t.ao = ao; return t;
}
fn thatchEnd(uv: vec2f) -> T { // 가지런히 자른 짚 끝. 한 변 0.6m
  let wv = (vec2f(pfbm(uv, vec2f(9.0), 3, 141.0), pfbm(uv, vec2f(9.0), 3, 142.0)) - 0.5) * 0.05; let c = pcell(uv + wv, vec2f(84.0), 0.9, 143.0); let r = 0.36 + 0.16 * c.w; let on = smoothstep(r, r - 0.12, c.x); let hole = smoothstep(r * 0.55, r * 0.30, c.x) * step(0.35, c.z);
  let lump = pfbm(uv, vec2f(8.0, 11.0), 4, 144.0); let deep = pn(uv, vec2f(84.0), 145.0); var t: T; t.h = saturate(on * (0.42 + 0.34 * c.z) - hole * 0.28 + 0.26 * lump); t.albedo = mix(vec3f(0.050, 0.037, 0.024), mix(vec3f(0.215, 0.178, 0.125), vec3f(0.345, 0.262, 0.145), c.w), on * (0.55 + 0.45 * deep)) * (0.55 + 0.75 * lump); t.albedo *= 1.0 - 0.72 * hole;
  t.rough = 0.94; t.ao = mix(0.35, 1.0, on) * (1.0 - 0.5 * hole); return t;
}

fn stoneSkin(uv: vec2f, seed: f32) -> vec4f { // rgb 색, w 높이. 깨진 면, 패인 자국, 바위옷
  let wv = (vec2f(pfbm(uv, vec2f(9.0), 4, seed), pfbm(uv, vec2f(9.0), 4, seed + 11.0)) - 0.5) * 0.10; let big = pfbm(uv + wv * 0.4, vec2f(7.0), 6, seed + 1.0); let fc = pcell(uv + wv, vec2f(13.0), 0.95, seed + 12.0); let fd = pcell(uv + wv * 0.6, vec2f(37.0), 0.95, seed + 13.0); let grit = pn(uv, vec2f(420.0), seed + 2.0) * 0.4 + pn(uv, vec2f(210.0), seed + 14.0) * 0.35 + pn(uv, vec2f(100.0), seed + 15.0) * 0.25; let pit = smoothstep(0.66, 0.80, pfbm(uv + wv * 0.3, vec2f(44.0), 3, seed + 3.0));
  let h = saturate(0.22 + 0.42 * big + 0.26 * fc.x + 0.13 * fd.x + 0.20 * (grit - 0.5) - 0.16 * pit); let tone = pfbm(uv + wv, vec2f(6.0), 6, seed + 4.0); let ln = pfbm(uv + wv, vec2f(12.0), 6, seed + 5.0); let lich = smoothstep(0.62, 0.68, ln) * smoothstep(0.30, 0.55, grit);
  var c = mix(vec3f(0.180, 0.166, 0.144), vec3f(0.315, 0.288, 0.240), smoothstep(0.28, 0.72, tone)) * (0.60 + 0.50 * big + 0.52 * (grit - 0.5) + 0.22 * fc.x); c = mix(c, vec3f(0.235, 0.170, 0.105), smoothstep(0.58, 0.82, pfbm(uv, vec2f(5.0), 5, seed + 9.0)) * 0.55); c = mix(c, mix(vec3f(0.37, 0.37, 0.31), vec3f(0.31, 0.235, 0.085), smoothstep(0.55, 0.62, pn(uv, vec2f(7.0), seed + 8.0))), lich * 0.5); return vec4f(c * (1.0 - 0.24 * pit), h);
}
fn slab(uv: vec2f) -> T { let s = stoneSkin(uv, 151.0); var t: T; t.albedo = s.rgb; t.h = s.w; t.rough = 0.88; t.ao = 0.80 + 0.20 * smoothstep(0.25, 0.6, s.w); return t; }
fn masonry(uv: vec2f) -> T { // 막돌을 줄 맞춰 쌓고 석회로 메운 벽. 한 변 1.8m
  let wv = (vec2f(pfbm(uv, vec2f(7.0), 3, 161.0), pfbm(uv, vec2f(7.0), 3, 162.0)) - 0.5) * 0.035; let c = pcell(uv + wv, vec2f(6.0, 10.0), 0.72, 163.0); let s = stoneSkin(fract(uv + c.zw), 151.0); let bed = pfbm(uv, vec2f(40.0), 4, 164.0); let e = c.y + (bed - 0.5) * 0.07; let on = smoothstep(0.045, 0.12, e); let dome = smoothstep(0.04, 0.34, e);
  let tint = mix(vec3f(0.86, 0.88, 0.95), vec3f(1.16, 1.04, 0.84), c.z) * (0.66 + 0.62 * c.w); let mortar = vec3f(0.375, 0.325, 0.250) * (0.62 + 0.62 * bed); var t: T; t.h = mix(0.16 + 0.16 * bed, 0.34 + 0.40 * dome + 0.24 * (s.w - 0.5) + 0.12 * c.w, on);
  t.albedo = mix(mortar, s.rgb * tint, on); t.rough = 0.91; t.ao = mix(0.52 + 0.2 * bed, 0.75 + 0.25 * dome, on); return t;
}
fn glass(uv: vec2f) -> T { // 손으로 불어 만든 유리. 물결과 기포, 때
  let w = pfbm(uv, vec2f(4.0, 6.0), 4, 171.0); let b = pcell(uv, vec2f(18.0), 0.9, 172.0); let bub = smoothstep(0.10, 0.04, b.x) * step(0.82, b.z); let dirt = pfbm(uv, vec2f(5.0), 5, 173.0); var t: T; t.h = saturate(w + bub * 0.15); t.albedo = vec3f(0.42 + 0.34 * w) * (0.70 + 0.5 * dirt) + bub * 0.1; t.rough = 0.35 + 0.35 * smoothstep(0.45, 0.8, dirt); t.ao = 1.0; return t;
}
fn rope(uv: vec2f) -> T { // 세 가닥으로 꼰 삼밧줄. 한 변 25cm
  let a = uv.y * 9.0 + uv.x * 3.0; let id = floor(a); let f = fract(a) - 0.5; let round = sqrt(max(0.0, 1.0 - f * f * 3.7)); let y = pn(uv + vec2f(0.0, f * 0.05), vec2f(60.0, 20.0), 181.0); let tw = fract(uv.x * 40.0 - uv.y * 24.0 + f * 1.5); let yarn = sqrt(max(0.0, 1.0 - pow(abs(tw - 0.5) * 1.9, 2.0))); let fuzz = pn(uv, vec2f(240.0, 160.0), 182.0);
  var t: T; t.h = saturate(round * 0.62 + yarn * 0.20 + 0.14 * (fuzz - 0.5)); t.albedo = vec3f(0.330, 0.245, 0.145) * (0.40 + 0.46 * round + 0.20 * yarn) * (0.78 + 0.4 * y) * (0.9 + 0.2 * hash11(pmod(vec2f(id, 0.0), vec2f(3.0)).x)); t.rough = 0.95; t.ao = mix(0.35, 1.0, round); return t;
}
// 여기 있는 함수는 build_paint가 층마다 따로 불러 칠한다. 모두 한 셰이더로 묶으면 컴파일이 9초로 늘어난다.
fn evalBuild(l: u32, uv: vec2f) -> T { var t: T; t.albedo = vec3f(0.5); t.h = 0.5; t.rough = 0.9; t.ao = 1.0; return t; }
