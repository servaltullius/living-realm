// 땅과 물이 함께 쓰는 넓은 높이 지도(x 높이 m, y 먼 숲의 껍질 0..1)와 먼 산의 그림자.
struct Land { map: vec4f, shell: vec4f, more: vec4f }; // map: 가운데 xz, 한 변, 물 높이. shell: 가운데 xz, 처음, 끝. more: x 나무 키, yzw 잔교 x, z 처음, z 끝
@group(1) @binding(0) var landTex: texture_2d<f32>;
@group(1) @binding(1) var<uniform> land: Land;
fn landAt(p: vec2f) -> vec2f { return textureSampleLevel(landTex, sampRepeat, (p - land.map.xy) / land.map.z + 0.5, 0.0).xy; }
/** 그림자 지도가 닿지 않는 먼 곳에서, 산이 해를 가리는지 높이 지도로 더듬는다. */
fn farShadow(p: vec3f, jit: f32) -> f32 {
  let d = frame.sunDir.xyz; let k = 1.0 / max(length(d.xz), 1e-3); let dir = d.xz * k; let rise = d.y * k; var open = 1.0; var t = 45.0 * (1.0 + 0.45 * jit);
  for (var i = 0; i < 9; i++) { let l = landAt(p.xz + dir * t); let gap = p.y + rise * t - l.x - l.y * land.more.x * 0.7; open = min(open, gap / (3.0 + t * 0.016) * 0.5 + 0.5); if (open <= 0.0) { return 0.0; } t *= 1.62; }
  return smoothstep(0.0, 1.0, open);
}
