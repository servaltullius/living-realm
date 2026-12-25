// 지난 프레임을 겹쳐 계단과 자글거림을 없앤다.
//!include frame
@group(0) @binding(1) var curTex: texture_2d<f32>;
@group(0) @binding(2) var histTex: texture_2d<f32>;
@group(0) @binding(3) var velTex: texture_2d<f32>;
@group(0) @binding(4) var depthTex: texture_depth_2d;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<uniform> opt: vec4f; // x 처음부터 다시
fn ycc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn tm(c: vec3f) -> vec3f { return c / (1.0 + luma(c)); }
fn itm(c: vec3f) -> vec3f { return c / max(1.0 - luma(c), 1e-3); }
fn catmull(uv: vec2f) -> vec3f {
  let sp = uv * frame.res.xy; let t1 = floor(sp - 0.5) + 0.5; let f = sp - t1; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let p0 = (t1 - 1.0) * frame.res.zw; let p3 = (t1 + 2.0) * frame.res.zw; let p12 = (t1 + w2 / w12) * frame.res.zw; var r = vec3f(0.0);
  r += textureSampleLevel(histTex, samp, vec2f(p12.x, p0.y), 0.0).rgb * w12.x * w0.y; r += textureSampleLevel(histTex, samp, vec2f(p0.x, p12.y), 0.0).rgb * w0.x * w12.y; r += textureSampleLevel(histTex, samp, p12, 0.0).rgb * w12.x * w12.y; r += textureSampleLevel(histTex, samp, vec2f(p3.x, p12.y), 0.0).rgb * w3.x * w12.y; r += textureSampleLevel(histTex, samp, vec2f(p12.x, p3.y), 0.0).rgb * w12.x * w3.y;
  let w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y; return max(r / w, vec3f(0.0));
}
const SKY = 6e4;
/** 카메라 앞으로 잰 거리(m). 결과의 a에 담아 다음 장이 견준다. */
fn farOf(uv: vec2f, d: f32, old: bool) -> f32 { if (d <= 0.0) { return SKY; } let w = vec4f(worldFromDepth(uv, d), 1.0); return min(SKY, select(frame.viewProj * w, frame.prevViewProj * w, old).w); }
/** 지난 장에 더 가까운 것이 가리고 있던 자리인가(0..1). 둘레 여덟 곳에서 가까운 것이 지난 장보다 얼마나 줄었는지 센다. 가는 머리칼이나 가지는 두 장에 모두 있으므로 줄지 않는다. 지나간 것의 가장자리 두세 화소까지 걸러야 윤곽이 점선으로 남지 않는다. */
fn uncovered(puv: vec2f, px: vec2i, now: f32, d: f32) -> f32 {
  let p = vec2i(puv * frame.res.xy); let top = vec2i(frame.res.xy) - 1; var less = 0.0;
  for (var k = 0; k < 8; k++) { let o = array(vec2i(1, 0), vec2i(0, 1), vec2i(-1, 0), vec2i(0, -1), vec2i(3, 2), vec2i(-2, 3), vec2i(-3, -2), vec2i(2, -3))[k]; less += select(0.0, 1.0, textureLoad(histTex, clamp(p + o, vec2i(0), top), 0).a < 0.85 * now) - select(0.0, 1.0, textureLoad(depthTex, clamp(px + o, vec2i(0), top), 0) * 0.85 > max(d, 1e-7)); }
  return smoothstep(1.0, 3.0, less);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } let mx = vec2i(frame.res.xy) - 1; var best = 0.0; var bp = px; var m1 = vec3f(0.0); var m2 = vec3f(0.0); var cur = vec3f(0.0); var cw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(px + vec2i(x, y), vec2i(0), mx); let d = textureLoad(depthTex, q, 0); if (d > best) { best = d; bp = q; }
    let c = ycc(tm(min(textureLoad(curTex, q, 0).rgb, vec3f(400.0)))); m1 += c; m2 += c * c; let o = vec2f(f32(x), f32(y)) - frame.jitter.xy * vec2f(0.5, -0.5) * frame.res.xy; let w = exp(-dot(o, o) * 2.1); cur += c * w; cw += w; } }
  cur /= cw; m1 /= 9.0; m2 = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0))); let uv = (vec2f(px) + 0.5) * frame.res.zw; var vel = textureLoad(velTex, bp, 0).xy;
  if (best <= 0.0) { let w = worldFromDepth(uv, 1e-6); let r = normalize(w - frame.camPos.xyz) * 1e5; let a = frame.viewProjClean * vec4f(frame.camPos.xyz + r, 1.0); let b = frame.prevViewProj * vec4f(frame.camPos.xyz + r, 1.0); vel = (a.xy / a.w - b.xy / b.w) * vec2f(0.5, -0.5); }
  let puv = uv - vel; var o = cur; if (opt.x < 0.5 && all(puv > vec2f(0.0)) && all(puv < vec2f(1.0))) {
    var h = ycc(tm(catmull(puv))); let g = 1.15; let lo = m1 - m2 * g; let hi = m1 + m2 * g; let c = 0.5 * (lo + hi); let e = 0.5 * (hi - lo) + 1e-5; let d = h - c; let u = abs(d / e); let mxu = max(u.x, max(u.y, u.z)); if (mxu > 1.0) { h = c + d / mxu; }
    let speed = length(vel * frame.res.xy); let bare = uncovered(puv, px, farOf(uv, best, true), best); // 드러난 자리는 한 장뿐이라 자글거린다. 지난 색이 쌓일 때까지 둘레의 평균으로 채운다
    o = mix(h, mix(cur, m1, 0.7 * bare), max(mix(0.055, 0.16, saturate(speed / 24.0)), 0.8 * bare)); }
  textureStore(outTex, px, vec4f(max(itm(rgb(o)), vec3f(0.0)), farOf(uv, textureLoad(depthTex, px, 0), false)));
}
