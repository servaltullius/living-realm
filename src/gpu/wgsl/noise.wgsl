fn hash11(p: f32) -> f32 { var q = fract(p * 0.1031); q *= q + 33.33; q *= q + q; return fract(q); }
fn hash21(p: vec2f) -> f32 { var q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash22(p: vec2f) -> vec2f {
  var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn hash31(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn hash33(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn hashU(v: u32) -> u32 { var x = v; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }

/** 0..1 값 잡음(3차원). */
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3f(1, 0, 0)), u.x), mix(hash31(i + vec3f(0, 1, 0)), hash31(i + vec3f(1, 1, 0)), u.x), u.y),
    mix(mix(hash31(i + vec3f(0, 0, 1)), hash31(i + vec3f(1, 0, 1)), u.x), mix(hash31(i + vec3f(0, 1, 1)), hash31(i + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
fn fbm3(p0: vec3f, oct: i32) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5; var t = 0.0;
  for (var i = 0; i < oct; i++) { s += a * vnoise(p); t += a; a *= 0.5; p = p.yzx * 2.03 + vec3f(17.1, 3.7, 9.2); }
  return s / t;
}
/** 0..1 값 잡음(2차원). */
fn vnoise2(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1, 0)), u.x), mix(hash21(i + vec2f(0, 1)), hash21(i + vec2f(1, 1)), u.x), u.y);
}
fn fbm2(p0: vec2f, oct: i32) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5; var t = 0.0;
  for (var i = 0; i < oct; i++) { s += a * vnoise2(p); t += a; a *= 0.5; p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 11.3; }
  return s / t;
}
/** 세포 잡음. x 가장 가까운 거리, y 둘째와의 차, z 세포 번호. */
fn cell3(p: vec3f) -> vec3f {
  let i = floor(p); let f = p - i; var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec3f(f32(x), f32(y), f32(z)); let h = hash33(i + g); let r = g + h - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h.x; } else if (d < d2) { d2 = d; }
  } } }
  return vec3f(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
