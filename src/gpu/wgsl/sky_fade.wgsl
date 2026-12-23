// 다 그린 구름 두 장 사이를 k만큼 옮겨 간 모습. 나누어 그리는 동안의 경계가 하늘에 드러나지 않게 한다.
struct Fade { k: f32 };
@group(0) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var before: texture_2d<f32>;
@group(0) @binding(2) var after: texture_2d<f32>;
@group(0) @binding(3) var<uniform> fade: Fade;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { textureStore(outTex, id.xy, mix(textureLoad(before, id.xy, 0), textureLoad(after, id.xy, 0), fade.k)); }
