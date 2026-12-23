// 지금 해 높이에서 하늘이 어느 방향으로 얼마나 밝은지.
//!include atmosphere
struct Sky { sunDir: vec4f, sunColor: vec4f };
@group(0) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var transTex: texture_2d<f32>;
@group(0) @binding(2) var multiTex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> sky: Sky;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(outTex));
  let az = uv.x * 2.0 * ATM_PI; let v = uv.y * 2.0 - 1.0; let el = sign(v) * v * v * ATM_PI * 0.5;
  let rd = vec3f(cos(az) * cos(el), sin(el), sin(az) * cos(el)); let ro = vec3f(0.0, GROUND_R + 0.35, 0.0); let sun = sky.sunDir.xyz;
  let g = raySphere(ro, rd, GROUND_R); var t = raySphere(ro, rd, TOP_R).y; if (g.x > 0.0) { t = g.x; }
  let c = dot(rd, sun); let pr = phaseR(c); let pm = phaseM(c); var L = vec3f(0.0); var T = vec3f(1.0); let N = 40; var tp = 0.0;
  for (var i = 0; i < N; i++) {
    let s = (f32(i) + 1.0) / f32(N); let te = t * s * s; let dt = te - tp; let p = ro + rd * (tp + dt * 0.5); tp = te;
    let h = length(p); let md = medium(h - GROUND_R); let sm = dot(p / h, sun); let sh = select(1.0, 0.0, raySphere(p, sun, GROUND_R).x > 0.0);
    let st = textureSampleLevel(transTex, samp, transUV(h, sm), 0.0).rgb * sh;
    let ms = textureSampleLevel(multiTex, samp, vec2f(sm * 0.5 + 0.5, saturate((h - GROUND_R) / (TOP_R - GROUND_R))), 0.0).rgb;
    let S = md.scaR * (pr * st + ms) + md.scaM * (pm * st + ms); let ts = exp(-md.ext * dt);
    L += T * (S - S * ts) / md.ext; T *= ts;
  }
  textureStore(outTex, id.xy, vec4f(L * sky.sunColor.w, 1.0));
}
