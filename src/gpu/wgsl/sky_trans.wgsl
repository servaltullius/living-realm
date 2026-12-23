//!include atmosphere
@group(0) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2f(textureDimensions(outTex)); let rm = transFromUV((vec2f(id.xy) + 0.5) / size);
  let ro = vec3f(0.0, rm.x, 0.0); let rd = vec3f(sqrt(max(0.0, 1.0 - rm.y * rm.y)), rm.y, 0.0);
  let t = raySphere(ro, rd, TOP_R).y; var od = vec3f(0.0); let n = 48;
  for (var i = 0; i < n; i++) { let p = ro + rd * t * (f32(i) + 0.5) / f32(n); od += medium(length(p) - GROUND_R).ext * t / f32(n); }
  textureStore(outTex, id.xy, vec4f(exp(-od), 1.0));
}
