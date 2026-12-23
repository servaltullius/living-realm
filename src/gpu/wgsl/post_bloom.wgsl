@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var addTex: texture_2d<f32>;
fn s(uv: vec2f) -> vec3f { return min(textureSampleLevel(srcTex, samp, uv, 0.0).rgb, vec3f(300.0)); }
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2f(textureDimensions(outTex)); if (any(vec2f(id.xy) >= o)) { return; } let uv = (vec2f(id.xy) + 0.5) / o; let t = 1.0 / vec2f(textureDimensions(srcTex));
  var c = s(uv) * 0.125; c += (s(uv + t * vec2f(-1, -1)) + s(uv + t * vec2f(1, -1)) + s(uv + t * vec2f(-1, 1)) + s(uv + t * vec2f(1, 1))) * 0.125;
  c += (s(uv + t * vec2f(-2, 0)) + s(uv + t * vec2f(2, 0)) + s(uv + t * vec2f(0, 2)) + s(uv + t * vec2f(0, -2))) * 0.0625; c += (s(uv + t * vec2f(-2, -2)) + s(uv + t * vec2f(2, -2)) + s(uv + t * vec2f(-2, 2)) + s(uv + t * vec2f(2, 2))) * 0.03125;
  textureStore(outTex, id.xy, vec4f(c, 1.0));
}
@compute @workgroup_size(8, 8) fn up(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2f(textureDimensions(outTex)); if (any(vec2f(id.xy) >= o)) { return; } let uv = (vec2f(id.xy) + 0.5) / o; let t = 1.0 / vec2f(textureDimensions(srcTex)); var c = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let w = (2.0 - abs(f32(x))) * (2.0 - abs(f32(y))) / 16.0; c += s(uv + t * vec2f(f32(x), f32(y))) * w; } }
  textureStore(outTex, id.xy, vec4f(mix(textureSampleLevel(addTex, samp, uv, 0.0).rgb, c, 0.62), 1.0));
}
/** 화면 밝기의 대표값. 가운데를 조금 더 본다. */
@group(0) @binding(4) var<storage, read_write> expo: array<f32, 4>;
@group(0) @binding(5) var<uniform> opt: vec4f; // x 1프레임 비율, y 최소, z 최대, w 고정값(0이면 자동)
@compute @workgroup_size(1) fn meter() {
  var s0 = 0.0; var w0 = 0.0; for (var y = 0; y < 24; y++) { for (var x = 0; x < 32; x++) { let uv = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(32.0, 24.0); let w = exp(-dot(uv - vec2f(0.5, 0.55), uv - vec2f(0.5, 0.55)) * 5.0); s0 += log2(max(dot(s(uv), vec3f(0.2126, 0.7152, 0.0722)), 1e-4)) * w; w0 += w; } }
  let avg = exp2(s0 / w0); var goal = clamp(0.155 / avg, opt.y, opt.z); if (opt.w > 0.0) { goal = opt.w; } if (expo[0] <= 0.0 || opt.x >= 1.0) { expo[0] = goal; } else { expo[0] = exp2(mix(log2(expo[0]), log2(goal), opt.x)); } expo[1] = avg;
}
