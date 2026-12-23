// 땅. 가까운 곳은 흙·자갈·풀·낙엽을 높이로 겹치고, 먼 비탈은 우듬지 껍질 안에서 나무를 더듬어 찾는다.
//!include lit
//!include noise
//!include land
/** 먼 숲의 몫(0..1)에서 껍질의 높이 비율을 얻는다. 숲이 옅은 곳에도 다 큰 나무가 드문드문 서므로 껍질은 일찍 다 올라온다. */
fn lidOf(share: f32) -> f32 { return min(share * 3.0, 1.0); }
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) m: vec4f, @location(3) g: vec4f }; // n.w 숲, m: 길섶까지/12, 길 가운데까지/12, 닳음, 낙엽. g: 자갈, 먼 숲의 몫
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) m: vec4f, @location(3) cur: vec4f, @location(4) prev: vec4f, @location(5) f: vec3f }; // f: 숲, 껍질 높이 비율, 자갈
@vertex fn vs(v: In) -> V2F {
  var o: V2F; let shell = lidOf(v.g.y); o.wp = v.p + vec3f(0.0, shell * land.more.x, 0.0); o.n = normalize(v.n.xyz); o.m = v.m; o.f = vec3f(v.n.w, shell, v.g.x);
  o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(o.wp, 1.0); return o;
}

// ── 먼 숲 ──────────────────────────────────────────────────────────────
const CROWN_M = 96.0; // 우듬지 무늬 한 변의 실제 길이
struct Grove { warp: vec2f, pine: f32, lod: f32, bulk: f32, base: f32, lift: f32, face: f32, at: vec2f }; // bulk: 가지 뭉치가 튀어나온 정도(m). base, lift: 그물과 높이 지도의 땅 높이 차이와 껍질 높이 차이. pine: 침엽수가 많은 정도. at: 껍질에 닿은 자리. face: 가지 무늬를 비추는 두 벽 가운데 첫째를 마주 보는 정도
struct Leafage { h: f32, uvA: vec2f, uvB: vec2f, pick: f32 }; // pick 1이면 침엽수
/** 그 자리 땅의 높이(m), 숲 껍질의 높이(m), 숲의 몫 */
fn shellAt(q: vec2f) -> vec3f { let l = landAt(q); return vec3f(l.x, lidOf(l.y) * land.more.x, l.y); }
/** 껍질의 p에 닿은 시선이 쓸 숲의 성질. shell은 그 자리 그물의 껍질 높이(m) */
fn grove(p: vec3f, shell: f32, dist: f32) -> Grove {
  var g: Grove; g.warp = (vec2f(fbm2(p.xz * 0.0046, 2), fbm2(p.xz * 0.0046 + 71.0, 2)) - 0.5) * 34.0; g.pine = (fbm2(p.xz * 0.0052 + 9.0, 3) - 0.50) * 2.6 + smoothstep(90.0, 420.0, p.y) * 0.5 - 0.05;
  g.lod = max(log2(dist * 2.0 * frame.camFwd.w * frame.res.w * 1024.0 / CROWN_M) - 0.6, 0.0); g.bulk = 3.6 * (1.0 - smoothstep(300.0, 900.0, dist));
  let s = shellAt(p.xz); g.base = p.y - shell - s.x; g.lift = shell - s.y; g.at = p.xz; let ray = normalize(p.xz - frame.camPos.xz); g.face = smoothstep(0.25, 0.75, sq(dot(ray, vec2f(-0.6, 0.8)))); return g;
}
/** 그물과 어긋나지 않게 맞춘 껍질 높이. 들어온 자리에서 멀어지면 높이 지도의 값으로 돌아간다. */
fn shellFit(q: vec2f, s: f32, g: Grove) -> f32 { return max(s + g.lift * (1.0 - saturate(distance(q, g.at) / 40.0)), 0.0); }
/** 나무는 꼭대기만 솟고 그 아래는 이웃한 나무의 옆가지로 막혀 있다. */
fn leafage(q: vec2f, g: Grove) -> Leafage {
  var o: Leafage; let w = q + g.warp; let b = smoothstep(0.42, 0.58, 0.5 + (vnoise2(w / 14.0) - 0.5) * 0.95 + g.pine * 0.6); o.uvA = w / CROWN_M; o.uvB = vec2f(w.x * 0.78 - w.y * 0.62, w.x * 0.62 + w.y * 0.78) / CROWN_M; var a = 0.0; var c = 0.0;
  if (b < 0.95) { a = 0.40 + 0.52 * textureSampleLevel(matA, sampRepeat, o.uvA, 29, g.lod).a - b * 0.95; } if (b > 0.05) { c = 0.26 + 0.86 * textureSampleLevel(matA, sampRepeat, o.uvB, 30, g.lod).a - (1.0 - b) * 0.95; } o.h = max(max(a, c), 0.0); o.pick = select(0.0, 1.0, c > a); return o;
}
/** 그 자리 나무의 키(m). 숲이 옅은 곳에서는 몇 그루씩 무리 지어 드문드문 선다. shell은 껍질의 높이, share는 숲의 몫이다. */
fn treeTop(q: vec2f, shell: f32, share: f32, g: Grove) -> f32 {
  var top = leafage(q, g).h * shell; if (share < 0.97) { top *= sqrt(saturate((share * 1.6 - vnoise2((q + g.warp) / 13.0)) * 1.7)); } return top * smoothstep(1.0, 3.5, top);
}
/** 가지 뭉치의 무늬 자리. 서로 직각인 두 벽에 비춘 자리이며, 시선이 마주 보는 벽의 것을 쓴다. */
fn boughs(q: vec3f) -> vec4f { return vec4f(q.x * 0.8 + q.z * 0.6, q.y, q.z * 0.8 - q.x * 0.6, q.y + 7.0) / 21.0; }
fn boughAt(u: vec4f, g: Grove, lod: f32) -> f32 {
  var h = 0.0; if (g.face > 0.01) { h += g.face * textureSampleLevel(matA, sampRepeat, u.xy, 29, lod).a; } if (g.face < 0.99) { h += (1.0 - g.face) * textureSampleLevel(matA, sampRepeat, u.zw, 29, lod).a; } return h;
}
/** 우듬지 겉면까지 남은 높이(m). 위에서 본 키만 쓰면 옆면이 세로로 늘어지므로 가지 뭉치만큼 부풀리고 깎는다. */
fn canopyGap(q: vec3f, s: vec3f, g: Grove) -> f32 {
  let top = treeTop(q.xz, shellFit(q.xz, s.y, g), s.z, g); var gap = q.y - g.base - s.x - top;
  if (g.bulk > 0.01 && gap < 2.2) { gap += (0.46 - boughAt(boughs(q), g, g.lod + 2.2)) * g.bulk * saturate(top * 0.1); } return gap;
}
struct Hit { t: f32, seen: bool, ground: bool };
/** 껍질 겉면에서 시선을 따라 내려가며 우듬지나 땅에 닿는 곳을 찾는다. 능선 너머로 빠져나가면 하늘이다. */
fn seekCanopy(p: vec3f, rd: vec3f, top: f32, g: Grove, dist: f32, jit: f32) -> Hit {
  let at0 = p.y - top - g.base; var h: Hit; h.seen = true; let fall = max((landAt(p.xz + rd.xz * 24.0).x - at0) / 24.0 - rd.y, 0.02); let least = (0.45 + dist * 0.0015) * (0.75 + 0.5 * jit); var t = least * jit; var last = 0.0; var far = 0.0;
  // 남은 틈만큼만 나아간다. 우듬지의 옆면이 가팔라서, 틈이 좁아질수록 걸음도 짧아진다.
  let N = mix(20.0, 11.0, smoothstep(400.0, 1400.0, dist)); for (var i = 0.0; i < N; i += 1.0) {
    let q = p + rd * t; let s = shellAt(q.xz); let over = q.y - g.base - s.x; if (over > shellFit(q.xz, s.y, g) + 1.4 + dist * 0.008) { h.seen = false; h.t = t; return h; }
    let gap = canopyGap(q, s, g); if (gap < 0.0) {
      var a = last; var b = t; for (var k = 0; k < 3; k++) { let c = (a + b) * 0.5; if (canopyGap(p + rd * c, s, g) < 0.0) { b = c; } else { a = c; } }
      h.t = b; h.ground = over < 0.5; return h;
    }
    far = gap; last = t; t += max(gap / (fall + 1.4), least * (1.0 + i * 0.09));
  }
  // 걸음이 다한 곳이 우듬지에서 멀면 나무 사이의 빈터를 지나는 중이다. 성큼성큼 더 가서 건너편 나무나 땅에 닿게 한다.
  for (var i = 0; i < 9 && far > 1.5 + dist * 0.004; i++) {
    t += max(far * 0.8, least * 3.0); let q = p + rd * t; let s = shellAt(q.xz); let over = q.y - g.base - s.x; if (over > shellFit(q.xz, s.y, g) + 1.4 + dist * 0.008) { h.seen = false; break; } far = canopyGap(q, s, g); h.ground = over < 1.0;
  }
  h.t = t; return h;
}
fn canopyColor(p: vec3f, rd: vec3f, g: Grove, dist: f32, jit: f32) -> vec3f {
  let L = leafage(p.xz, g); let pine = L.pick > 0.5; let uv = select(L.uvA, L.uvB, pine); let layer = select(29, 30, pine); let a = textureSampleLevel(matA, sampRepeat, uv, layer, max(g.lod, 2.2)); let ta = textureSampleLevel(matB, sampRepeat, uv, layer, max(g.lod, 1.6)).w;
  let e = 0.30 + dist * 0.0011; let s = shellAt(p.xz); let g0 = canopyGap(p, s, g); let grad = vec3f(canopyGap(p + vec3f(e, 0.0, 0.0), s, g) - g0, canopyGap(p + vec3f(0.0, e, 0.0), s, g) - g0, canopyGap(p + vec3f(0.0, 0.0, e), s, g) - g0) / e;
  let near = 1.0 - smoothstep(350.0, 1100.0, dist); var clump = 0.5; var puff = vec3f(0.0); if (near > 0.0) { let u = boughs(p); clump = mix(0.5, smoothstep(0.14, 0.78, boughAt(u, g, g.lod + 1.2)), near); let t = (textureSampleLevel(matB, sampRepeat, u.xy, 29, g.lod + 1.2).xy - 0.5) * g.face; let r = (textureSampleLevel(matB, sampRepeat, u.zw, 29, g.lod + 1.2).xy - 0.5) * (1.0 - g.face); puff = vec3f(t.x * 0.8 - r.x * 0.6, t.y + r.y, t.x * 0.6 + r.x * 0.8) * 2.0 * near; }
  var alb = a.rgb * a.rgb; let hue = fbm2(p.xz * 0.011 + 3.0, 3); let hue2 = vnoise2(p.xz * 0.055); if (!pine) { alb *= mix(vec3f(1.06, 0.92, 0.86), vec3f(0.84, 1.20, 1.05), smoothstep(0.34, 0.60, hue)) * (0.80 + 0.40 * hue2); } alb *= 0.45 + 1.1 * clump; let leafy = 1.0 - smoothstep(140.0, 420.0, dist); if (leafy > 0.0) { alb *= mix(1.0, 0.45 + 1.1 * vnoise(p * vec3f(6.5, 7.5, 6.5)), leafy * 0.8); }
  let n = normalize(grad / (1.0 + 0.35 * length(grad)) + vec3f(0.0, 0.25, 0.0) + puff * 1.1 - rd * 0.2); let sun = frame.sunDir.xyz; var sh = 1.0;
  for (var i = 0; i < 3; i++) { let t = 2.2 * exp2(f32(i) * 1.35) * (0.7 + 0.6 * jit); let q = p + sun * t; let k = shellAt(q.xz); sh = min(sh, saturate(0.9 + (q.y - g.base - k.x - treeTop(q.xz, shellFit(q.xz, k.y, g), k.z, g)) * 0.32)); }
  sh *= farShadow(p, jit); let nl = saturate(dot(n, sun) * 0.82 + 0.18); let through = pow(saturate(dot(rd, sun)), 3.0) * 0.55 * (1.0 - 0.7 * L.pick); let ao = ta * mix(0.45, 1.0, smoothstep(0.40, 0.85, L.h)) * (0.55 + 0.9 * clump);
  return alb / PI * frame.sunColor.rgb * sh * (nl + through * vec3f(1.25, 1.0, 0.5)) + alb * shIrradiance(n) * ao;
}
/** 물이 깎은 등성이와 골. 큰 골 사이에 잔골이 갈라져 나온다. 0(골)..1(등성이) */
fn crease(p0: vec3f, oct: i32) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5; var t = 0.0; var w = 1.0;
  for (var i = 0; i < oct; i++) { let n = 1.0 - abs(vnoise(p) * 2.0 - 1.0); let r = n * n * w; s += a * r; t += a; w = saturate(0.35 + r); a *= 0.52; p = p.yzx * 2.07 + vec3f(17.1, 3.7, 9.2); }
  return s / t;
}
/** 나무가 없는 먼 비탈: 마른 풀밭, 높은 곳의 황무지, 바위, 첫눈 */
fn openSlope(p: vec3f, ng: vec3f, dist: f32, jit: f32) -> vec3f {
  // 무늬 한 장을 펴면 먼 산에서 격자가 보인다. 비탈을 따라 파인 골과 가로로 누운 지층을 공간의 잡음으로 만든다.
  let m = fbm2(p.xz * 0.013, 4); let bend = fbm3(p * 0.006, 3); let k = vec3f(0.0170, 0.0062, 0.0170); let w = p + (bend - 0.5) * 60.0; let e = max(1.0, dist * 0.0009); let oct = i32(mix(6.0, 4.0, smoothstep(700.0, 2600.0, dist))); let c0 = crease(w * k, oct); let slope = vec3f(c0 - crease((w + vec3f(e, 0.0, 0.0)) * k, oct), 0.0, c0 - crease((w + vec3f(0.0, 0.0, e)) * k, oct)) / e;
  let band = fbm3(vec3f(p.x * 0.007, p.y * 0.085 + bend * 7.0, p.z * 0.007), 4); let grit = fbm3(p * 0.19, 3); let high = smoothstep(330.0, 560.0, p.y + (m - 0.5) * 220.0); let crags = smoothstep(0.88, 0.70, ng.y); let n = normalize(ng + slope * mix(7.0, 24.0, crags) + vec3f(0.0, (band - 0.5) * 0.7 * crags, 0.0));
  let steep = smoothstep(0.86, 0.68, n.y + (band - 0.5) * 0.35 + (grit - 0.5) * 0.25);
  let grass = mix(mix(vec3f(0.070, 0.070, 0.022), vec3f(0.175, 0.128, 0.055), smoothstep(0.35, 0.65, m)), vec3f(0.092, 0.066, 0.040), high) * (0.60 + 0.80 * grit); let stoneC = mix(vec3f(0.092, 0.088, 0.085), vec3f(0.225, 0.212, 0.196), smoothstep(0.25, 0.75, band * 0.7 + grit * 0.3)) * (0.55 + 0.75 * smoothstep(0.05, 0.55, c0));
  let scrub = smoothstep(0.50, 0.62, vnoise2(p.xz * 0.31) * 0.55 + vnoise2(p.xz * 0.83 + 9.0) * 0.45 + (m - 0.5) * 0.5) * (1.0 - smoothstep(500.0, 1100.0, dist)) * (1.0 - high);
  var alb = mix(mix(grass, vec3f(0.050, 0.044, 0.016) * (0.6 + 0.8 * grit), scrub * 0.8), stoneC, steep); let snow = smoothstep(0.0, 70.0, p.y - 640.0 + (m - 0.5) * 170.0) * smoothstep(0.55, 0.72, n.y + (0.42 - c0) * 0.45 + (grit - 0.5) * 0.2); alb = mix(alb, vec3f(0.60, 0.62, 0.65), snow);
  let sh = farShadow(p + vec3f(0.0, 1.0, 0.0), jit); let ao = 0.45 + 0.55 * smoothstep(0.05, 0.45, c0); return alb / PI * frame.sunColor.rgb * sh * saturate(dot(n, frame.sunDir.xyz)) + alb * shIrradiance(n) * ao;
}

// ── 가까운 땅 ───────────────────────────────────────────────────────────
// 위에 덮이는 차례: 낙엽, 솔잎, 풀, 바위, 자갈, 모래, 흙
const COVERS = 7; const LAYER_ID = array<u32, 7>(23u, 28u, 22u, 26u, 21u, 27u, 20u);
const SCALE = array<f32, 7>(0.70, 0.62, 0.60, 0.40, 0.60, 0.50, 0.50);
const RAISE = array<f32, 7>(0.024, 0.016, 0.040, 0.060, 0.030, 0.020, 0.022); // 무늬 높이의 실제 크기(m)
const TURN = array<vec2f, 7>(vec2f(0.921, 0.389), vec2f(0.540, 0.841), vec2f(1.0, 0.0), vec2f(0.825, -0.565), vec2f(0.764, 0.645), vec2f(0.955, -0.296), vec2f(0.697, -0.717));
struct Ground { w: array<f32, 7>, wet: f32, puddle: f32, road: f32, tone: f32 };
fn turn(q: vec2f, r: vec2f) -> vec2f { return vec2f(q.x * r.x - q.y * r.y, q.x * r.y + q.y * r.x); }
fn groundOf(p: vec3f, ng: vec3f, m: vec4f, f: vec3f) -> Ground {
  let q = p.xz; let a = fbm2(q * 0.33 + 7.0, 3); let b = fbm2(q * 1.7 + 3.0, 3); let c = vnoise2(q * 6.3); let big = fbm2(q * 0.052 + 21.0, 3); let up = p.y - land.map.w; var o: Ground;
  let edge = m.x * 12.0 + (a - 0.5) * 1.7 + (b - 0.5) * 1.1 + (c - 0.5) * 0.28; let lat = m.y * 12.0; let rut = exp(-sq((lat - 0.72) / 0.23)); o.road = 1.0 - smoothstep(-0.60, 0.50, edge);
  let worn = smoothstep(0.36, 0.80, m.z + (b - 0.5) * 0.8 + (a - 0.5) * 0.4); let bare = max(o.road, worn); let mid = (1.0 - smoothstep(0.10, 0.45, lat)) * smoothstep(0.50, 0.62, a) * 0.55 * o.road; let shore = 1.0 - smoothstep(0.30, 0.78, up + (a - 0.5) * 0.7); let deep = smoothstep(-0.8, -3.0, up);
  let shade = f.x * mix(0.60, 1.0, f.y); let thin = smoothstep(0.55, 0.76, big + (b - 0.5) * 0.45) * 0.46; // 먼 숲이 서지 않은 자리에는 볕이 들어 풀이 섞인다
  o.w[2] = saturate(1.0 - bare * 1.12 + mid - thin) * (1.0 - shore) * (1.0 - 0.80 * smoothstep(0.35, 0.9, shade)) * (1.0 - 0.45 * m.w);
  o.w[0] = saturate((m.w * 1.15 + shade * 0.95) * (0.50 + 0.95 * a) + 0.21 * smoothstep(0.50, 0.66, fbm2(q * 0.8 + 60.0, 4)) + 0.34 * exp(-sq((edge - 0.45) / 0.55)) * smoothstep(0.40, 0.62, a)) * (1.0 - 0.62 * bare) * (1.0 - 0.75 * shore);
  o.w[1] = saturate(shade * 1.3 - 0.25) * smoothstep(0.50, 0.60, big + (b - 0.5) * 0.2) * (1.0 - bare); o.w[3] = 1.0 - smoothstep(0.62, 0.80, ng.y + (b - 0.5) * 0.25);
  o.w[4] = saturate(max(bare * saturate(f.z + (b - 0.5) * 0.7) * 0.92, shore * smoothstep(0.42, 0.62, a + (b - 0.5) * 0.5) * 0.95) + 0.10 * bare) * (1.0 - 0.45 * rut * o.road); o.w[5] = saturate(shore * 1.25) * (1.0 - deep * 0.5); o.w[6] = 1.0;
  o.wet = saturate(0.16 + 0.08 * o.road + (rut * 0.75 + 0.10) * o.road * smoothstep(0.36, 0.60, big + (a - 0.5) * 0.5) + 0.9 * (1.0 - smoothstep(0.03, 0.17, up)) + 0.22 * shade); o.puddle = o.road * exp(-sq((lat - 0.72 + (b - 0.5) * 0.5) / 0.30)) * smoothstep(0.60, 0.74, fbm2(q * 0.42 + 4.0, 2) + (b - 0.5) * 0.16) * (1.0 - shore); o.tone = big; return o;
}
/** 무늬가 되풀이되지 않게 자리마다 무늬를 옮겨 읽는다. xy와 zw는 이웃한 두 가지 옮김이다. */
struct Shift { a: vec2f, b: vec2f, k: f32 };
fn shiftAt(q: vec2f) -> Shift { let v = vnoise2(q * 0.37) * 7.0; let i = floor(v); var s: Shift; s.a = hash22(vec2f(i, 3.0)); s.b = hash22(vec2f(i + 1.0, 3.0)); s.k = smoothstep(0.42, 0.58, v - i); return s; }
fn cover(h: f32, w: f32, soft: f32) -> f32 { return saturate((h - 1.0 + w * (1.0 + soft)) / soft); }
fn heightOf(q: vec2f, g: Ground, off: vec2f, dx: vec2f, dy: vec2f, soft: f32) -> f32 {
  var left = 1.0; var H = 0.0;
  for (var i = 0; i < COVERS; i++) { let w = g.w[i]; if (w < 0.004) { continue; } let r = TURN[i]; let s = SCALE[i]; let h = textureSampleGrad(matA, sampRepeat, turn(q, r) * s + off, LAYER_ID[i], turn(dx, r) * s, turn(dy, r) * s).a; var a = 1.0; if (i < COVERS - 1) { a = cover(h, w, soft); } H += left * a * h * RAISE[i]; left *= 1.0 - a; if (left < 0.02) { break; } }
  return H;
}
/** 풀의 키 0..1. 포기마다 높낮이가 있고 그 안에 잎이 하나하나 선다. fine이 0이면 잎을 뭉뚱그린다. */
fn tuft(q: vec2f, fine: f32, lod: f32) -> f32 {
  let clump = 0.38 + 0.62 * smoothstep(0.22, 0.78, vnoise2(q * 1.5) * 0.6 + vnoise2(q * 4.3 + 7.0) * 0.4); var blade = 0.62; if (fine > 0.0) { blade = mix(blade, smoothstep(0.10, 0.85, textureSampleLevel(matA, sampRepeat, q * 0.83, 22, lod).a), fine); } return clump * blade;
}
struct Look { albedo: vec3f, n: vec2f, rough: f32, ao: f32, h: f32 };
fn lookAt(q: vec2f, g: Ground, sf: Shift, dx: vec2f, dy: vec2f, soft: f32) -> Look {
  var left = 1.0; var o: Look; let straw = smoothstep(0.38, 0.62, g.tone);
  for (var i = 0; i < COVERS; i++) {
    let w = g.w[i]; if (w < 0.004) { continue; } let r = TURN[i]; let s = SCALE[i]; let uv = turn(q, r) * s; let gx = turn(dx, r) * s; let gy = turn(dy, r) * s; var t: Tex;
    if (sf.k < 0.999) { t = texGrad(uv + sf.a, LAYER_ID[i], gx, gy); }
    if (sf.k > 0.001) { let u = texGrad(uv + sf.b, LAYER_ID[i], gx, gy); if (sf.k > 0.999) { t = u; } else { let k = saturate((sf.k * 2.0 - 1.0 + (u.height - t.height)) * 3.0 + 0.5); t.albedo = mix(t.albedo, u.albedo, k); t.height = mix(t.height, u.height, k); t.n = mix(t.n, u.n, k); t.rough = mix(t.rough, u.rough, k); t.ao = mix(t.ao, u.ao, k); } }
    var a = 1.0; if (i < COVERS - 1) { a = cover(t.height, w, soft); } if (i == 2) { t.albedo *= mix(vec3f(0.84, 1.10, 0.86), vec3f(1.12, 1.04, 0.80), straw); }
    let k = left * a; o.albedo += t.albedo * k; o.n += vec2f(t.n.x * r.x + t.n.y * r.y, -t.n.x * r.y + t.n.y * r.x) * k; o.rough += t.rough * k; o.ao += t.ao * k; o.h += t.height * RAISE[i] * k; left *= 1.0 - a; if (left < 0.01) { break; }
  }
  return o;
}
/** 해가 가려진 만큼 노멀을 해에서 돌려 직접 빛만 줄인다. shade()가 받는 값에는 그림자 칸이 없다. */
fn turnAway(n: vec3f, sh: f32) -> vec3f { let l = frame.sunDir.xyz; return normalize(n - l * (max(dot(n, l), 0.0) * (1.0 - sh))); }

@fragment fn fsPre(i: V2F) -> Pre {
  // 비탈을 마주 보면 시선이 껍질 밖으로 빠져나갈 수 없으므로, 스치듯 볼 때만 더듬는다.
  let ray = i.wp - frame.camPos.xyz; let dist = length(ray);
  if (i.f.y > 0.04 && dot(ray, normalize(i.n)) > -0.32 * dist) { let top = i.f.y * land.more.x; if (!seekCanopy(i.wp, ray / dist, top, grove(i.wp, top, dist), dist, ign(i.clip.xy)).seen) { discard; } }
  return preOut(normalize(i.n), i.cur, i.prev);
}
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let ng = normalize(i.n); let toCam = frame.camPos.xyz - i.wp; let dist = length(toCam); let v = toCam / dist; let jit = ign(i.clip.xy);
  if (i.f.y > 0.04) { let top = i.f.y * land.more.x; let g = grove(i.wp, top, dist); let h = seekCanopy(i.wp, -v, top, g, dist, jit); let p = i.wp - v * h.t; if (!h.ground) { return vec4f(canopyColor(p, -v, g, dist, jit), 1.0); } return vec4f(openSlope(p, ng, dist, jit) * mix(1.0, 0.6, smoothstep(0.04, 0.65, i.f.y)), 1.0); }
  if (distance(i.wp.xz, land.shell.xy) + (jit - 0.5) * 50.0 > land.shell.w) { return vec4f(openSlope(i.wp, ng, dist, jit), 1.0); }
  let q0 = i.wp.xz; let dx = dpdx(q0); let dy = dpdy(q0); let g = groundOf(i.wp, ng, i.m, i.f); let sf = shiftAt(q0); let lod = log2(max(length(dx), length(dy)) * 560.0 + 1e-6); let soft = mix(0.10, 1.0, smoothstep(0.5, 5.0, lod)); var q = q0; var sh = 1.0;
  let relief = 1.0 - smoothstep(9.0, 15.0, dist);
  if (relief > 0.0) {
    // 시선을 따라 내려가며 자갈과 잎의 겉면을 찾고, 거기서 해 쪽을 더듬어 잔그림자를 넣는다.
    let off = select(sf.a, sf.b, sf.k > 0.5); let topH = select(0.034, 0.044, g.w[2] > 0.01); let slide = v.xz / max(v.y, 0.16) * relief; let N = mix(16.0, 9.0, saturate(v.y * 1.6)); var z = topH; let dz = topH / N; z -= dz * jit; var prev = z; var hp = 0.0; var hc = 0.0;
    for (var k = 0.0; k < N; k += 1.0) { hc = heightOf(q0 + slide * (z - 0.018), g, off, dx, dy, soft); if (hc >= z) { break; } prev = z; hp = hc; z -= dz; }
    let e0 = prev - hp; let e1 = hc - z; let zz = select(z, mix(prev, z, saturate(e0 / max(e0 + e1, 1e-5))), prev > z); q = q0 + slide * (zz - 0.018); let l = frame.sunDir.xyz; let k = 1.0 / max(length(l.xz), 0.05); let dir = l.xz * k; let rise = max(l.y * k, 0.06); let reach = min((topH - zz) / rise, 0.20); var block = 0.0;
    for (var s = 0.0; s < 7.0; s += 1.0) { let t = reach * sq((s + 0.35 + 0.65 * jit) / 7.0) + 0.002; block = max(block, heightOf(q + dir * t, g, off, dx, dy, soft) - zz - 0.0012 - t * rise); }
    sh = 1.0 - saturate(block * 230.0) * relief;
  }
  let t = lookAt(q, g, sf, dx, dy, soft); var s = newSurf(); s.pos = i.wp; s.v = v; s.ng = ng; s.px = i.clip.xy; var n = normalize(ng + vec3f(t.n.x, 0.0, t.n.y)); let patchy = fbm2(q0 * 0.9 + 40.0, 3); s.albedo = t.albedo * (0.80 + 0.40 * patchy) * (0.84 + 0.32 * g.tone);
  // 납작한 무늬는 비스듬히 볼수록 눌려 모래결처럼 보인다. 멀리서는 풀포기의 키를 시선으로 짚어, 밑동은 어둡고 끝은 밝게 세운다.
  // 걸음이 포기 하나를 건너뛰면 세로줄이 생기므로, 눕혀 볼수록 키를 줄인다. 숲 바닥에서는 같은 방법으로 고사리와 떨기나무를 세운다.
  let bush = i.f.x + (jit - 0.5) * 0.4 > 0.5; let field = select(g.w[2] * smoothstep(4.0, 16.0, dist), i.f.x * smoothstep(22.0, 48.0, dist), bush) * (1.0 - smoothstep(0.5, 1.8, max(length(dx), length(dy))));
  if (field > 0.02) {
    let zoom = select(1.0, 0.36, bush); let fine = select(1.0 - smoothstep(28.0, 70.0, dist), 0.0, bush); let blur = max(log2(dist * 2.0 * frame.camFwd.w * frame.res.w * 850.0), 0.0); var H = field * select(0.30 * (0.35 + 0.9 * smoothstep(0.35, 0.66, g.tone)), 1.15 * smoothstep(0.30, 0.62, vnoise2(q0 * 0.11 + 17.0)) + 0.1, bush);
    let go = v.xz / max(v.y, 0.02); let N = i32(mix(12.0, 7.0, smoothstep(25.0, 80.0, dist))); H = min(H, f32(N) * 0.34 / (zoom * length(go) + 1e-3)); let dz = H / f32(N); var z = H - dz * jit; for (var k = 0; k < N; k++) { if (tuft((q0 + go * z) * zoom, fine, blur) * H >= z) { break; } z -= dz; } z = max(z, 0.0);
    let at = q0 + go * z; let l = frame.sunDir.xyz; let k = 1.0 / max(length(l.xz), 0.05); var block = 0.0; for (var i = 0; i < 3; i++) { let r = 0.16 * exp2(f32(i) * 1.3) * (0.7 + 0.6 * jit) / zoom; block = max(block, tuft((at + l.xz * k * r) * zoom, 0.0, 0.0) * H - z - r * l.y * k); } let dark = saturate(block * 9.0 * zoom) * field;
    if (bush) { s.albedo = mix(s.albedo, mix(mix(vec3f(0.150, 0.062, 0.018), vec3f(0.190, 0.130, 0.045), smoothstep(0.45, 0.70, vnoise2(at * 0.34 + 31.0))), vec3f(0.070, 0.082, 0.024), smoothstep(0.32, 0.54, vnoise2(at * 0.21 + 5.0))) * (0.5 + vnoise2(at * 3.1)), 0.75 * smoothstep(0.15, 0.6, H)); }
    let lean = vec2f(vnoise2(at * 8.0 * zoom + 40.0), vnoise2(at * 8.0 * zoom + 90.0)) - 0.5; n = normalize(mix(n, normalize(vec3f(lean.x * 2.4, 0.75, lean.y * 2.4)), saturate(field) * 0.8)); sh *= 1.0 - 0.7 * dark; let tip = saturate(z / (H * 0.75)); s.albedo *= mix(1.0, mix(0.55, 1.35, tip), field); s.trans = s.albedo * vec3f(0.95, 1.0, 0.45) * field * tip * (1.0 - 0.7 * dark);
  }
  s.rough = t.rough; s.ao = t.ao;
  // 젖은 흙은 어둡고 매끈하다. 바퀴 자국의 낮은 곳에는 물이 고인다.
  let damp = g.wet * (1.0 - 0.35 * smoothstep(0.010, 0.032, t.h)); s.albedo *= mix(vec3f(1.0), vec3f(0.50, 0.46, 0.43), damp); s.rough = mix(s.rough, 0.42, damp * 0.75); let pool = smoothstep(0.0, 0.0035, g.puddle * 0.0165 - t.h) * step(0.05, g.puddle); s.albedo *= 1.0 - 0.55 * pool; s.rough = mix(s.rough, 0.045, pool); n = normalize(mix(n, vec3f(0.0, 1.0, 0.0), pool)); s.ao = mix(s.ao, 1.0, pool); sh = mix(sh, 1.0, pool); s.f0 = mix(0.035, 0.02, pool);
  // 물에 잠긴 바닥은 물과 굴절률이 비슷해 번들거리지 않는다.
  let sunk = smoothstep(0.01, -0.03, i.wp.y - land.map.w); s.f0 *= 1.0 - 0.9 * sunk; s.rough = mix(s.rough, 0.9, sunk);
  if (distance(i.wp.xz, land.shell.xy) > 95.0) { sh *= farShadow(i.wp, jit); }
  s.n = turnAway(n, sh); return vec4f(shade(s), 1.0);
}
