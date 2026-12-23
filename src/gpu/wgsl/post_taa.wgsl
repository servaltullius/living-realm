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
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } let mx = vec2i(frame.res.xy) - 1; var best = 0.0; var bp = px; var m1 = vec3f(0.0); var m2 = vec3f(0.0); var cur = vec3f(0.0); var cw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(px + vec2i(x, y), vec2i(0), mx); let d = textureLoad(depthTex, q, 0); if (d > best) { best = d; bp = q; }
    let c = ycc(tm(min(textureLoad(curTex, q, 0).rgb, vec3f(400.0)))); m1 += c; m2 += c * c; let o = vec2f(f32(x), f32(y)) - frame.jitter.xy * vec2f(0.5, -0.5) * frame.res.xy; let w = exp(-dot(o, o) * 2.1); cur += c * w; cw += w; } }
  cur /= cw; m1 /= 9.0; m2 = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0))); let uv = (vec2f(px) + 0.5) * frame.res.zw; var vel = textureLoad(velTex, bp, 0).xy;
  if (best <= 0.0) { let w = worldFromDepth(uv, 1e-6); let r = normalize(w - frame.camPos.xyz) * 1e5; let a = frame.viewProjClean * vec4f(frame.camPos.xyz + r, 1.0); let b = frame.prevViewProj * vec4f(frame.camPos.xyz + r, 1.0); vel = (a.xy / a.w - b.xy / b.w) * vec2f(0.5, -0.5); }
  let puv = uv - vel; var o = cur; if (opt.x < 0.5 && all(puv > vec2f(0.0)) && all(puv < vec2f(1.0))) {
    var h = ycc(tm(catmull(puv))); let g = 1.15; let lo = m1 - m2 * g; let hi = m1 + m2 * g; let c = 0.5 * (lo + hi); let e = 0.5 * (hi - lo) + 1e-5; let d = h - c; let u = abs(d / e); let mxu = max(u.x, max(u.y, u.z)); if (mxu > 1.0) { h = c + d / mxu; }
    let speed = length(vel * frame.res.xy); o = mix(h, cur, mix(0.055, 0.16, saturate(speed / 24.0))); }
  textureStore(outTex, px, vec4f(max(itm(rgb(o)), vec3f(0.0)), 1.0));
}
