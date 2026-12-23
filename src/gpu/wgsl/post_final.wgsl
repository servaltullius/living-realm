// 마지막 화면. 노출, 필름 같은 색, 선명도, 비네트.
//!include frame
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<storage, read> expo: array<f32, 4>;
@group(0) @binding(5) var<uniform> look: vec4f; // x 어둡게(화면 전환), y 선명도, z 디버그
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { var o: V; let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }
// AgX(Troy Sobotka)의 다항식 어림.
fn agx(c0: vec3f) -> vec3f {
  let m = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  var v = m * c0; v = clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069)); v = (v + 12.47393) / (4.026069 + 12.47393); let x2 = v * v; let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
}
/** 필름의 대비와 채도. */
fn agxLook(v0: vec3f) -> vec3f { let v = pow(max(v0, vec3f(0.0)), vec3f(1.22)); let l = luma(v); return l + 1.20 * (v - l); }
/** 저녁 햇빛에 눈이 익은 만큼 색을 되돌린다. */
const BALANCE = vec3f(0.93, 1.0, 1.15);
fn agxEotf(v: vec3f) -> vec3f { let m = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116); return m * v; }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let t = frame.res.zw; let c0 = textureSampleLevel(hdrTex, samp, i.uv, 0.0).rgb; let e = expo[0];
  let a = textureSampleLevel(hdrTex, samp, i.uv + vec2f(t.x, 0.0), 0.0).rgb; let b = textureSampleLevel(hdrTex, samp, i.uv - vec2f(t.x, 0.0), 0.0).rgb; let c = textureSampleLevel(hdrTex, samp, i.uv + vec2f(0.0, t.y), 0.0).rgb; let d = textureSampleLevel(hdrTex, samp, i.uv - vec2f(0.0, t.y), 0.0).rgb;
  let mn = min(c0, min(min(a, b), min(c, d))); let mx = max(c0, max(max(a, b), max(c, d))); let sh = clamp(c0 + (c0 - (a + b + c + d) * 0.25) * look.y, mn, mx);
  var h = mix(sh, textureSampleLevel(bloomTex, samp, i.uv, 0.0).rgb, 0.055) * e * BALANCE; let q = i.uv - 0.5; h *= 1.0 - dot(q, q) * 0.42;
  var o = agxEotf(agxLook(agx(h))); o = clamp(o, vec3f(0.0), vec3f(1.0)); let g = fract(sin(dot(i.p.xy + frame.misc.x % 61.0, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5; o += g * 0.011 * (1.0 - luma(o) * 0.6); return vec4f(o * look.x, 1.0);
}
