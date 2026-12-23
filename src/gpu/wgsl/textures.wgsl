// 모든 무늬를 불러올 때 한 번 계산해 둔다. 색 한 장(제곱근 색, 높이)과 결 한 장(노멀, 거칠기, 틈 어둠).
//!include tex_common
//!include tex_body
//!include tex_build
//!include tex_nature
struct P { layer: u32, slope: f32, a: f32, b: f32 };
@group(0) @binding(0) var outA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var outB: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> prm: P;
@group(0) @binding(3) var srcT: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
fn ev(uv: vec2f) -> T { let u = fract(uv); if (prm.layer < 8u) { return evalBody(prm.layer, u); } if (prm.layer < 20u) { return evalBuild(prm.layer, u); } return evalNature(prm.layer, u); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sz = vec2f(textureDimensions(outA)); let uv = (vec2f(id.xy) + 0.5) / sz; let e = 1.0 / sz.x; 
  // ev를 여러 자리에서 부르면 무늬 함수가 그만큼 펼쳐져 준비가 몇 배 느려진다. 되풀이 안에서 한 번만 부른다.
  let side = array<vec2f, 5>(vec2f(0.0), vec2f(e, 0.0), vec2f(-e, 0.0), vec2f(0.0, e), vec2f(0.0, -e)); var h: array<f32, 5>; var t: T;
  for (var k = 0; k < 5; k++) { let r = ev(uv + side[k]); h[k] = r.h; if (k == 0) { t = r; } }
  let n = normalize(vec3f((h[2] - h[1]) * prm.slope, (h[4] - h[3]) * prm.slope, 1.0)); textureStore(outA, id.xy, vec4f(sqrt(saturate(t.albedo)), saturate(t.h))); textureStore(outB, id.xy, vec4f(n.xy * 0.5 + 0.5, saturate(t.rough), saturate(t.ao)));
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) id: vec3u) {
  let sz = vec2f(textureDimensions(outA)); textureStore(outA, id.xy, textureSampleLevel(srcT, samp, (vec2f(id.xy) + 0.5) / sz, 0.0));
}
