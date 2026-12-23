// 건물 무늬 한 층을 칠한다. PAINT는 tex_build의 함수 이름이고 층마다 파이프라인이 하나씩이다.
//!include tex_common
//!include tex_build
@group(0) @binding(0) var outA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var outB: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> prm: vec4f; // x 결의 깊이
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sz = vec2f(textureDimensions(outA)); let uv = (vec2f(id.xy) + 0.5) / sz; let e = 1.0 / sz.x; var h: array<f32, 5>; var t: T;
  var off = array<vec2f, 5>(vec2f(0.0), vec2f(1.0, 0.0), vec2f(-1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, -1.0));
  for (var i = 0; i < 5; i++) { let q = $PAINT(fract(uv + off[i] * e)); h[i] = q.h; if (i == 0) { t = q; } }
  let n = normalize(vec3f((h[2] - h[1]) * prm.x, (h[4] - h[3]) * prm.x, 1.0));
  textureStore(outA, id.xy, vec4f(sqrt(saturate(t.albedo)), saturate(t.h))); textureStore(outB, id.xy, vec4f(n.xy * 0.5 + 0.5, saturate(t.rough), saturate(t.ao)));
}
