// 피부 빛을 더하고, 하늘을 깔고, 공기(안개와 빛줄기)를 입힌다.
//!include frame
//!include oct
@group(0) @binding(1) var depthTex: texture_depth_2d;
@group(0) @binding(2) var hdrTex: texture_2d<f32>;
@group(0) @binding(3) var sssTex: texture_2d<f32>;
@group(0) @binding(4) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var skyTex: texture_2d<f32>;
@group(0) @binding(6) var cloudTex: texture_2d<f32>;
@group(0) @binding(7) var skySamp: sampler;
@group(0) @binding(8) var fogVol: texture_3d<f32>;
//!include skylook
//!include air
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } let uv = (vec2f(px) + 0.5) * frame.res.zw; let d = textureLoad(depthTex, px, 0); var c: vec3f;
  let far = worldFromDepth(uv, 1e-6); let rd = normalize(far - frame.camPos.xyz);
  if (d <= 0.0) {
    let s = skyFull(rd); c = s.rgb; let ca = dot(rd, frame.sunDir.xyz); let disc = smoothstep(0.999958, 0.999975, ca); c += frame.sunColor.rgb * (disc * 90.0 * s.a * s.a * s.a);
    c = applyAir(c, uv, 9000.0, rd, true);
  } else {
    c = textureLoad(hdrTex, px, 0).rgb + textureLoad(sssTex, px, 0).rgb; let p = worldFromDepth(uv, d); c = applyAir(c, uv, length(p - frame.camPos.xyz), rd, false);
  }
  textureStore(outTex, px, vec4f(c, 1.0));
}
