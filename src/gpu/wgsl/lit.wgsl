// 빛 계산. 모든 재질 셰이더가 함께 쓴다.
//!include frame
//!include oct
struct Light {
  pos: vec4f,     // w 닿는 거리
  color: vec4f,   // w 빛나는 물체의 반지름
  dir: vec4f,     // w cos(바깥 각). -1이면 사방으로 퍼진다
  param: vec4f,   // x 그림자 번호(-1 없음), y cos(안쪽 각), z 그림자 치우침
  shadow: mat4x4f,
};
@group(0) @binding(1) var sampRepeat: sampler;
@group(0) @binding(2) var skySamp: sampler;
@group(0) @binding(3) var sampShadow: sampler_comparison;
@group(0) @binding(4) var shadowMap: texture_depth_2d_array;
@group(0) @binding(5) var matA: texture_2d_array<f32>;   // 색(제곱근 저장), 높이
@group(0) @binding(6) var matB: texture_2d_array<f32>;   // 노멀 xy, 거칠기, 틈 어둠
@group(0) @binding(7) var aoTex: texture_2d<f32>;        // x 틈 어둠, y 해 가까운 그림자
@group(0) @binding(8) var envTex: texture_2d<f32>;
@group(0) @binding(9) var<storage, read> lights: array<Light>;
@group(0) @binding(10) var<storage, read> envSH: array<vec4f, 9>;
@group(0) @binding(11) var lampShadow: texture_depth_2d_array;

fn shIrradiance(n: vec3f) -> vec3f {
  return max(vec3f(0.0), envSH[0].rgb * 0.282095 + 0.488603 * (envSH[1].rgb * n.y + envSH[2].rgb * n.z + envSH[3].rgb * n.x)
    + 1.092548 * (envSH[4].rgb * n.x * n.y + envSH[5].rgb * n.y * n.z + envSH[7].rgb * n.x * n.z)
    + envSH[6].rgb * 0.315392 * (3.0 * n.z * n.z - 1.0) + envSH[8].rgb * 0.546274 * (n.x * n.x - n.y * n.y));
}
fn envSpec(r: vec3f, rough: f32) -> vec3f { return textureSampleLevel(envTex, skySamp, octEncode(r), rough * 5.0).rgb; }
fn envBrdf(f0: vec3f, rough: f32, nv: f32) -> vec3f {
  let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw; return f0 * ab.x + ab.y;
}
fn vogel(i: f32, n: f32, phi: f32) -> vec2f { let r = sqrt((i + 0.5) / n); let t = i * 2.39996323 + phi; return r * vec2f(cos(t), sin(t)); }

/** 해의 겉보기 반지름(라디안). 그림자는 가리는 것까지의 거리에 이 값을 곱한 만큼 번진다. */
const SUN_RADIUS = 0.0047;
/** 그림자가 번지는 한계(m). 해가 낮아 잎에서 땅까지 수십 m를 가므로 끝까지 번지게 두면 잎과 가지가 얼룩으로 뭉개진다. */
const SOFTEST = 0.05;
/** 해 그림자. 가까운 물체의 그림자는 또렷하고 멀수록 번진다. */
fn sunShadow(p: vec3f, n: vec3f, px: vec2f) -> f32 { return sunShadowSoft(p, n, px, 0.9); }
/** least: 경계를 적어도 이만큼(그림자 지도의 칸) 흐린다. */
fn sunShadowSoft(p: vec3f, n: vec3f, px: vec2f, least: f32) -> f32 {
  let jit = ign(px); let phi = jit * 6.2831853;
  for (var c = 0u; c < 4u; c++) {
    let info = frame.cascadeInfo[c]; let q = p + n * info.y * 1.8; let s = frame.cascade[c] * vec4f(q, 1.0);
    let m = max(abs(s.x), abs(s.y)); if (m > 0.97 - 0.05 * jit || s.z <= 0.0 || s.z >= 1.0) { continue; }
    let uv = s.xy * vec2f(0.5, -0.5) + 0.5; let size = 2048.0; let bias = info.y * 1.2 / info.z;
    let search = clamp(0.10 / (info.x * 2.0), 1.5 / size, 0.02); var sum = 0.0; var cnt = 0.0;
    for (var i = 0; i < 8; i++) {
      let o = vogel(f32(i), 8.0, phi) * search; let d = textureLoad(shadowMap, vec2i((uv + o) * size), c, 0);
      if (d > s.z + bias) { sum += d; cnt += 1.0; }
    }
    if (cnt < 0.5 && least < 1.0) { return 1.0; }
    let dz = (sum / max(cnt, 1.0) - s.z) * info.z; let pen = clamp(min(dz * SUN_RADIUS, SOFTEST) / (info.x * 2.0), least / size, 0.012); var lit = 0.0; let N = 14;
    for (var i = 0; i < N; i++) { lit += textureSampleCompareLevel(shadowMap, sampShadow, uv + vogel(f32(i), f32(N), phi) * pen, c, s.z + bias); }
    return lit / f32(N);
  }
  return 1.0;
}
fn lampShadowAt(l: Light, p: vec3f, n: vec3f, px: vec2f) -> f32 {
  if (l.param.x < 0.0) { return 1.0; }
  let s = l.shadow * vec4f(p + n * 0.02, 1.0); if (s.w <= 0.0) { return 1.0; } let q = s.xyz / s.w; if (max(abs(q.x), abs(q.y)) > 1.0) { return 1.0; }
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5; let phi = ign(px) * 6.2831853; var lit = 0.0;
  for (var i = 0; i < 8; i++) { lit += textureSampleCompareLevel(lampShadow, sampShadow, uv + vogel(f32(i), 8.0, phi) * 0.006, u32(l.param.x), q.z * (1.0 + l.param.z) ); }
  return lit / 8.0;
}

struct Surf {
  pos: vec3f, n: vec3f, ng: vec3f, v: vec3f,
  albedo: vec3f, rough: f32, metal: f32, f0: f32, ao: f32,
  sheen: vec3f, trans: vec3f, // 뒤에서 비치는 빛의 색
  px: vec2f,
};
fn newSurf() -> Surf { var s: Surf; s.rough = 0.8; s.f0 = 0.04; s.ao = 1.0; s.albedo = vec3f(0.5); return s; }

fn distGGX(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = (nh * a2 - nh) * nh + 1.0; return a2 / (PI * d * d); }
fn visSmith(nv: f32, nl: f32, a: f32) -> f32 { let a2 = a * a; return 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-5); }
fn fresnel(f0: vec3f, vh: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); }
fn charlie(nh: f32, r: f32) -> f32 { let inv = 1.0 / max(r, 0.05); return (2.0 + inv) * pow(max(1.0 - nh * nh, 0.0), inv * 0.5) / (2.0 * PI); }

fn brdf(s: Surf, l: vec3f) -> vec3f {
  let nl = saturate(dot(s.n, l)); let back = saturate(-dot(s.n, l)); var c = s.trans * (back * 0.8 + 0.2) * saturate(dot(-s.v, l) * 0.5 + 0.7) / PI;
  if (nl > 0.0) {
    let h = normalize(l + s.v); let nv = max(dot(s.n, s.v), 1e-3); let nh = saturate(dot(s.n, h)); let vh = saturate(dot(s.v, h)); let a = max(s.rough * s.rough, 0.003);
    let f0 = mix(vec3f(s.f0), s.albedo, s.metal); let F = fresnel(f0, vh); let spec = F * distGGX(nh, a) * visSmith(nv, nl, a);
    let fd90 = 0.5 + 2.0 * vh * vh * s.rough; let dif = (1.0 + (fd90 - 1.0) * pow(1.0 - nl, 5.0)) * (1.0 + (fd90 - 1.0) * pow(1.0 - nv, 5.0));
    let sh = s.sheen * charlie(nh, 0.45) / (4.0 * (nl + nv - nl * nv) + 1e-4);
    c += (s.albedo * (1.0 - s.metal) * (1.0 - F) * dif / PI + spec + sh) * nl;
  }
  return c;
}
fn lampAtten(l: Light, d: f32) -> f32 { let w = saturate(1.0 - pow(d / l.pos.w, 4.0)); return w * w / (d * d + sq(l.color.w)); }

fn readAO(px: vec2f) -> vec2f { return textureLoad(aoTex, vec2i(px), 0).xy; }

fn shade(s: Surf) -> vec3f {
  let screen = readAO(s.px); let ao = min(s.ao, screen.x); let nv = max(dot(s.n, s.v), 1e-3);
  var c = vec3f(0.0); let sunL = frame.sunDir.xyz;
  if (dot(s.n, sunL) > 0.0 || dot(s.trans, vec3f(1.0)) > 0.0) {
    let sh = sunShadow(s.pos, s.ng, s.px) * screen.y; c += brdf(s, sunL) * frame.sunColor.rgb * sh;
  }
  let f0 = mix(vec3f(s.f0), s.albedo, s.metal); let dif = s.albedo * (1.0 - s.metal);
  // 여러 번 튄 빛까지 어림해 밝은 면의 틈이 새까매지지 않게 한다.
  let a = 2.0404 * dif - 0.3324; let b = -4.7951 * dif + 0.6417; let cc = 2.7552 * dif + 0.6903; let mao = max(vec3f(ao), ((ao * a + b) * ao + cc) * ao);
  c += dif * shIrradiance(s.n) * mao + s.trans * shIrradiance(-s.n) * ao * 0.6;
  c += s.sheen * shIrradiance(s.n) * ao * pow(1.0 - nv, 3.0) * 0.9;
  let r = reflect(-s.v, s.n); let so = saturate(pow(nv + ao, exp2(-16.0 * s.rough - 1.0)) - 1.0 + ao) * saturate(1.0 + dot(r, s.ng) * 2.0);
  c += envSpec(r, s.rough) * envBrdf(f0, s.rough, nv) * so;
  let n = u32(frame.misc.w);
  for (var i = 0u; i < n; i++) {
    let L = lights[i]; let d = L.pos.xyz - s.pos; let dd = length(d); if (dd > L.pos.w) { continue; } let l = d / dd;
    var att = lampAtten(L, dd); if (L.dir.w > -0.99) { att *= smoothstep(L.dir.w, L.param.y, dot(-l, L.dir.xyz)); }
    if (att * max(L.color.r, L.color.b) < 0.0004) { continue; }
    c += brdf(s, l) * L.color.rgb * att * lampShadowAt(L, s.pos, s.ng, s.px) * mix(1.0, ao, 0.6);
  }
  return c;
}

struct Tex { albedo: vec3f, height: f32, n: vec2f, rough: f32, ao: f32 };
fn texLayer(uv: vec2f, layer: u32) -> Tex {
  let a = textureSample(matA, sampRepeat, uv, layer); let b = textureSample(matB, sampRepeat, uv, layer);
  return Tex(a.rgb * a.rgb, a.a, b.xy * 2.0 - 1.0, b.z, b.w);
}
fn texGrad(uv: vec2f, layer: u32, dx: vec2f, dy: vec2f) -> Tex {
  let a = textureSampleGrad(matA, sampRepeat, uv, layer, dx, dy); let b = textureSampleGrad(matB, sampRepeat, uv, layer, dx, dy);
  return Tex(a.rgb * a.rgb, a.a, b.xy * 2.0 - 1.0, b.z, b.w);
}
/** 텍스처 좌표가 없는 면에 세 방향에서 비춰 입힌다. n은 q와 같은 좌표계의 노멀이고, 돌려주는 노멀도 그 좌표계다. */
struct Tri { t: Tex, n: vec3f };
fn triplanar(q: vec3f, n: vec3f, scale: f32, layer: u32, bump: f32) -> Tri {
  var w = pow(abs(n), vec3f(6.0)); w /= w.x + w.y + w.z; let p = q * scale; let dx = dpdx(p); let dy = dpdy(p);
  let tx = texGrad(p.zy, layer, dx.zy, dy.zy); let ty = texGrad(p.xz, layer, dx.xz, dy.xz); let tz = texGrad(p.xy, layer, dx.xy, dy.xy);
  var o: Tri; o.t.albedo = tx.albedo * w.x + ty.albedo * w.y + tz.albedo * w.z; o.t.height = tx.height * w.x + ty.height * w.y + tz.height * w.z;
  o.t.rough = tx.rough * w.x + ty.rough * w.y + tz.rough * w.z; o.t.ao = tx.ao * w.x + ty.ao * w.y + tz.ao * w.z;
  let d = vec3f(0.0, tx.n.y, tx.n.x) * w.x + vec3f(ty.n.x, 0.0, ty.n.y) * w.y + vec3f(tz.n.x, tz.n.y, 0.0) * w.z; o.n = normalize(n + d * bump); return o;
}
/** 텍스처 좌표의 기울기로 접선을 구해 노멀을 입힌다. t는 무늬의 u와 v가 커지는 쪽으로 기운 만큼이다. 화면의 y는 아래로 커지므로 det의 부호로 되돌리지 않으면 요철이 뒤집힌다. */
fn bumpUV(n: vec3f, p: vec3f, uv: vec2f, t: vec2f, bump: f32) -> vec3f { return bumpGrad(n, dpdx(p), dpdy(p), dpdx(uv), dpdy(uv), t, bump); }
/** 갈래마다 다른 무늬 자리를 쓸 때는 화소 사이의 차이를 미리 재어 넘긴다. */
fn bumpGrad(n: vec3f, dp1: vec3f, dp2: vec3f, d1: vec2f, d2: vec2f, t: vec2f, bump: f32) -> vec3f {
  let p2 = cross(dp2, n); let p1 = cross(n, dp1);
  let T = p2 * d1.x + p1 * d2.x; let B = p2 * d1.y + p1 * d2.y; let inv = sign(dot(dp1, p2)) * inverseSqrt(max(dot(T, T), dot(B, B)) + 1e-20);
  return normalize(n + (T * inv * t.x + B * inv * t.y) * bump);
}
fn motion(cur: vec4f, prev: vec4f) -> vec2f { return (cur.xy / cur.w - prev.xy / prev.w) * vec2f(0.5, -0.5); }
struct Pre { @location(0) normal: vec4f /* w: 화소보다 가는 올이면 0 */, @location(1) velocity: vec2f };
fn preOut(n: vec3f, cur: vec4f, prev: vec4f) -> Pre { var o: Pre; o.normal = vec4f(n * 0.5 + 0.5, 1.0); o.velocity = motion(cur, prev); return o; }
