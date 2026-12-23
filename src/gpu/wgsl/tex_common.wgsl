// 이어 붙여도 이음매가 없는 무늬를 만드는 도구. uv는 0..1이고 per는 한 변에 들어가는 칸 수다.
//!include noise
struct T { albedo: vec3f, h: f32, rough: f32, ao: f32 }; // h 0..1, albedo는 실제 밝기(선형)
fn pmod(a: vec2f, b: vec2f) -> vec2f { return a - b * floor(a / b); }
/** 이음매 없는 값 잡음, 0..1 */
fn pn(uv: vec2f, per: vec2f, seed: f32) -> f32 {
  let p = uv * per; let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let s = vec2f(seed * 17.13, seed * 9.71);
  let a = hash21(pmod(i, per) + s); let b = hash21(pmod(i + vec2f(1, 0), per) + s); let c = hash21(pmod(i + vec2f(0, 1), per) + s); let d = hash21(pmod(i + vec2f(1, 1), per) + s);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn pfbm(uv: vec2f, per: vec2f, oct: i32, seed: f32) -> f32 { var s = 0.0; var a = 0.5; var t = 0.0; var q = per; for (var i = 0; i < oct; i++) { s += a * pn(uv, q, seed + f32(i) * 3.7); t += a; a *= 0.5; q *= 2.0; } return s / t; }
/** 이음매 없는 세포. x 가장 가까운 거리, y 둘째와의 차, zw 세포 번호 두 개 */
fn pcell(uv: vec2f, per: vec2f, jit: f32, seed: f32) -> vec4f {
  let p = uv * per; let i = floor(p); let f = p - i; var d1 = 9.0; var d2 = 9.0; var id = vec2f(0.0); let s = vec2f(seed * 5.3, seed * 11.9);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let g = vec2f(f32(x), f32(y)); let c = pmod(i + g, per) + s; let h = hash22(c); let r = g + 0.5 + (h - 0.5) * jit - f; let d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = hash22(c + 41.7); } else if (d < d2) { d2 = d; } } }
  return vec4f(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
fn mix3(a: vec3f, b: vec3f, c: vec3f, t: f32) -> vec3f { return select(mix(b, c, t * 2.0 - 1.0), mix(a, b, t * 2.0), t < 0.5); }
