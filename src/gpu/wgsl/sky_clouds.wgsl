// 노을을 받는 구름을 위쪽 반구 한 장에 그려 둔다. 여러 프레임에 나누어 그린다.
//!include atmosphere
//!include noise
//!include oct
struct Sky { sunDir: vec4f, sunColor: vec4f };
struct Slice { y0: u32, seed: f32, time: f32, coverage: f32 };
@group(0) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var transTex: texture_2d<f32>;
@group(0) @binding(2) var skyTex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> sky: Sky;
@group(0) @binding(5) var<uniform> slice: Slice;

fn skyAt(d: vec3f) -> vec3f {
  let el = asin(clamp(d.y, -1.0, 1.0)); let v = sign(el) * sqrt(abs(el) / (ATM_PI * 0.5));
  return textureSampleLevel(skyTex, samp, vec2f(fract(atan2(d.z, d.x) / (2.0 * ATM_PI)), v * 0.5 + 0.5), 0.0).rgb;
}
const BASE = 1.9; const THICK = 0.9;
fn density(p: vec3f, detail: bool) -> f32 {
  let h = saturate((p.y - BASE) / THICK); let q = p + vec3f(slice.time * 0.004, 0.0, slice.time * 0.0025) + slice.seed;
  // 길게 늘어진 층운과 뭉게구름 사이. 해 쪽으로 결이 흐른다.
  let w = fbm3(vec3f(q.x * 0.16, q.y * 0.3, q.z * 0.42), 4);
  let big = fbm3(vec3f(q.x * 0.05, 0.0, q.z * 0.11) + 4.0, 3);
  var d = w * 0.62 + big * 0.55 - (1.17 - slice.coverage) ;
  let shape = smoothstep(0.0, 0.22, h) * smoothstep(1.0, 0.35, h);
  d = d * 2.6 * shape;
  if (detail && d > 0.0) { d -= (1.0 - shape * 0.5) * 0.34 * fbm3(q * vec3f(1.6, 2.4, 2.6), 4); }
  return clamp(d, 0.0, 1.0) * 5.5;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2u(gid.x, gid.y + slice.y0); let size = vec2f(textureDimensions(outTex));
  if (f32(px.y) >= size.y) { return; }
  let rd = hemiDecode((vec2f(px) + 0.5) / size); if (rd.y < 0.012) { textureStore(outTex, px, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let sun = sky.sunDir.xyz; let R = 6360.0; let ro = vec3f(0.0, R, 0.0);
  let t0 = raySphere(ro, rd, R + BASE).y; let t1 = min(raySphere(ro, rd, R + BASE + THICK).y, t0 + 14.0);
  let N = 44; let dt = (t1 - t0) / f32(N); let c = dot(rd, sun);
  let ph = mix(phaseHG(c, 0.78), phaseHG(c, -0.15), 0.42) ; var L = vec3f(0.0); var T = 1.0; var depth = 0.0; var wsum = 0.0;
  let j = hash21(vec2f(px)); let amb = skyAt(vec3f(0.0, 1.0, 0.0)) * 1.1 + skyAt(normalize(vec3f(sun.x, 0.22, sun.z))) * 0.35;
  let up = vec3f(0.0, 1.0, 0.0);
  for (var i = 0; i < N; i++) {
    let t = t0 + (f32(i) + j) * dt; let wp = ro + rd * t; let p = vec3f(wp.x, length(wp) - R, wp.z); let d = density(p, true);
    if (d > 0.001) {
      var od = 0.0; var st = 0.09; var sp = p; for (var k = 0; k < 6; k++) { sp += sun * st; od += density(sp, k < 2) * st; st *= 1.6; }
      let sunT = textureSampleLevel(transTex, samp, transUV(GROUND_R + p.y, dot(up, sun)), 0.0).rgb * sky.sunColor.w;
      let bt = exp(-od * 1.1) + 0.42 * exp(-od * 0.28) + 0.12 * exp(-od * 0.07); let powder = 1.0 - 0.6 * exp(-d * 1.6);
      let S = (sunT * ph * bt * powder * 3.4 + amb * (0.35 + 0.65 * saturate((p.y - BASE) / THICK)) * 0.32) * d;
      let ts = exp(-d * dt * 1.25); L += T * (S - S * ts) / max(d, 1e-4) / 1.25; depth += T * (1.0 - ts) * t; wsum += T * (1.0 - ts); T *= ts; if (T < 0.01) { break; }
    }
  }
  // 먼 구름은 공기 빛에 묻힌다.
  let dist = depth / max(wsum, 1e-4); let haze = 1.0 - exp(-dist * 0.028); L = mix(L, skyAt(rd) * (1.0 - T), haze);
  let fade = smoothstep(0.012, 0.06, rd.y); textureStore(outTex, px, vec4f(L * fade, mix(1.0, T, fade)));
}
