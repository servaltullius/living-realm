// 피부 속에서 번진 빛. 붉은빛이 가장 멀리 번진다.
//!include frame
@group(0) @binding(1) var depthTex: texture_depth_2d;
@group(0) @binding(2) var srcTex: texture_2d<f32>;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> dir: vec4f;
/** 살이 빛을 번지게 하는 정도. 넓이가 다른 종 모양 여섯을 더한다. r은 mm다. */
fn profile(r: f32) -> vec3f {
  let r2 = r * r;
  // 붉은빛의 먼 몫이 크면 쌍꺼풀과 눈가처럼 가는 그늘에 붉은 금이 남는다. 그 몫을 가까이로 옮기고 푸른 쪽도 조금 번지게 한다
  return vec3f(0.273, 0.415, 0.529) / 0.080 * exp(-r2 / 0.0128) + vec3f(0.150, 0.296, 0.324) / 0.220 * exp(-r2 / 0.0968) + vec3f(0.208, 0.208, 0.110) / 0.432 * exp(-r2 / 0.374)
    + vec3f(0.183, 0.067, 0.037) / 0.753 * exp(-r2 / 1.134) + vec3f(0.166, 0.014, 0.0) / 1.411 * exp(-r2 / 3.98) + vec3f(0.020, 0.0, 0.0) / 2.722 * exp(-r2 / 14.82);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } let c = textureLoad(srcTex, px, 0); if (c.a <= 0.0) { textureStore(outTex, px, vec4f(0.0)); return; }
  let z = viewDepth(textureLoad(depthTex, px, 0)); let pxPerMm = frame.res.y / (2.0 * frame.camFwd.w * z) * 0.001; let R = 7.5; let n = 11; var s = vec3f(0.0); var w = vec3f(0.0);
  if (pxPerMm * R < 0.7) { textureStore(outTex, px, c); return; } let jit = ign(vec2f(px)) - 0.5;
  for (var i = -n; i <= n; i++) {
    let u = (f32(i) + jit * 0.8) / f32(n); let r = sign(u) * u * u * R; let q = clamp(px + vec2i(round(dir.xy * r * pxPerMm)), vec2i(0), vec2i(frame.res.xy) - 1); let t = textureLoad(srcTex, q, 0);
    let dz = abs(viewDepth(textureLoad(depthTex, q, 0)) - z) * 1000.0; let k = profile(sqrt(r * r + dz * dz * 0.6)) * (abs(u) * 2.0 + 0.06) * select(0.0, 1.0, t.a > 0.0); s += t.rgb * k; w += k;
  }
  textureStore(outTex, px, vec4f(mix(c.rgb, s / max(w, vec3f(1e-5)), min(c.a, 1.0)), c.a)); // a: 번진 빛을 받는 몫(0은 살이 아니다)
}
