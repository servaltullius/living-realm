// 공기를 화면 모양의 칸으로 나누고 칸마다 햇살, 등불, 하늘빛을 받는 양을 구한다.
//!include frame
//!include noise
struct Light { pos: vec4f, color: vec4f, dir: vec4f, param: vec4f, shadow: mat4x4f };
@group(0) @binding(1) var skySamp: sampler;
@group(0) @binding(2) var sampShadow: sampler_comparison;
@group(0) @binding(3) var shadowMap: texture_depth_2d_array;
@group(0) @binding(4) var<storage, read> lights: array<Light>;
@group(0) @binding(5) var<storage, read> envSH: array<vec4f, 9>;
@group(0) @binding(6) var prevVol: texture_3d<f32>;
@group(0) @binding(7) var outVol: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var fogVol: texture_3d<f32>;
//!include fogspace
fn hgp(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
fn sliceZ(s: f32) -> f32 { return FOG_NEAR * pow(FOG_FAR / FOG_NEAR, s); }
@compute @workgroup_size(4, 4, 4) fn inject(@builtin(global_invocation_id) id: vec3u) {
  let dim = vec3f(textureDimensions(outVol)); let jz = fract(hash21(vec2f(id.xy)) + frame.misc.x * 0.61803399); let jx = fract(frame.misc.x * vec2f(0.7548777, 0.5698403)) ;
  let uvw = (vec3f(id) + vec3f(jx, jz)) / dim; let z = sliceZ(uvw.z); let t = frame.camFwd.w; let far = worldFromDepth(uvw.xy, 1e-6); let ray = normalize(far - frame.camPos.xyz); let p = frame.camPos.xyz + ray * (z / dot(ray, frame.camFwd.xyz)); _ = t;
  let n = vnoise(p * vec3f(0.07, 0.16, 0.07) + vec3f(frame.camPos.w * 0.05, 0.0, frame.camPos.w * 0.03)) * 0.65 + 0.35 * vnoise(p * 0.31 - vec3f(frame.camPos.w * 0.11, 0.0, 0.0)); let h = max(p.y, 0.0);
  let dens = frame.fog.x * exp(-h * frame.fog.y) * (0.35 + 1.3 * n) + frame.fog.z; var vis = 1.0;
  for (var c = 1u; c < 4u; c++) { let s = frame.cascade[c] * vec4f(p, 1.0); if (max(abs(s.x), abs(s.y)) < 0.96 && s.z > 0.0 && s.z < 1.0) { vis = textureSampleCompareLevel(shadowMap, sampShadow, s.xy * vec2f(0.5, -0.5) + 0.5, c, s.z + 0.0004); break; } }
  let ct = dot(ray, frame.sunDir.xyz); let ph = mix(hgp(ct, 0.72), hgp(ct, 0.1), 0.45); var L = frame.sunColor.rgb * vis * ph + envSH[0].rgb * 0.282095 * 0.9;
  for (var i = 0u; i < u32(frame.misc.w); i++) { let l = lights[i]; let d = l.pos.xyz - p; let dd = length(d); if (dd > l.pos.w) { continue; } var a = sq(saturate(1.0 - pow(dd / l.pos.w, 4.0))) / (dd * dd + 0.15); if (l.dir.w > -0.99) { a *= smoothstep(l.dir.w, l.param.y, dot(-d / dd, l.dir.xyz)); } L += l.color.rgb * a * 0.09; }
  var o = vec4f(L * dens, dens); let pc = frame.prevViewProj * vec4f(frame.camPos.xyz + ray * (sliceZ((f32(id.z) + 0.5) / dim.z) / dot(ray, frame.camFwd.xyz)), 1.0);
  let puv = pc.xy / pc.w * vec2f(0.5, -0.5) + 0.5; let ps = fogSlice(pc.w); if (all(puv > vec2f(0.0)) && all(puv < vec2f(1.0)) && ps < 1.0 && frame.misc.x > 2.0) { let h0 = textureSampleLevel(prevVol, skySamp, vec3f(puv, ps), 0.0); o = mix(h0, o, 0.07); }
  textureStore(outVol, id, o);
}
@compute @workgroup_size(8, 8) fn integrate(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(outVol); let uv = (vec2f(id.xy) + 0.5) / vec2f(dim.xy); let far = worldFromDepth(uv, 1e-6); let ray = normalize(far - frame.camPos.xyz); let k = 1.0 / dot(ray, frame.camFwd.xyz); var L = vec3f(0.0); var T = 1.0; var zp = 0.0;
  for (var s = 0u; s < dim.z; s++) { let z = sliceZ((f32(s) + 1.0) / f32(dim.z)); let dt = (z - zp) * k; zp = z; let v = textureLoad(prevVol, vec3u(id.xy, s), 0); let e = max(v.a, 1e-7); let ts = exp(-e * dt); L += T * v.rgb / e * (1.0 - ts); T *= ts; textureStore(outVol, vec3u(id.xy, s), vec4f(L, T)); }
}
