// 굵직한 풀(고사리, 마른 꽃대, 갈대)처럼 그물로 만든 얇은 것. 바람에 흔들리고 빛이 비친다. 꼭짓점 색의 a가 바람을 타는 정도다.
//!include plant
struct Instance { m: mat3x4f, tint: vec4f, extra: vec4f }; // extra: x 바람 위상, z 바람 배율
struct Material { layer: u32, scale: f32, bump: f32, rough: f32, tint: vec4f, glow: vec4f, misc: vec4f }; // misc.w: 빛이 비치는 정도
@group(1) @binding(0) var<storage, read> inst: array<Instance>;
@group(1) @binding(1) var<storage, read> mats: array<Material>;
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) mat: u32, @builtin(instance_index) i: u32 };
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) mat: u32, @location(4) cur: vec4f, @location(5) prev: vec4f, @location(6) ao: f32 };
/** 바람에 밀린 만큼. 뿌리(flex 0)는 그대로 있고 끝으로 갈수록 크게 휘청인다. */
fn sway(p: vec3f, flex: f32, phase: f32, t: f32) -> vec3f {
  let gust = gustAt(p.xz, t); let slow = 0.5 + 0.5 * sin(t * 2.1 + phase * 6.28); let shiver = vec3f(sin(t * 6.3 + p.x * 9.0 + phase * 40.0), 0.6 * sin(t * 7.9 + p.z * 11.0), cos(t * 5.7 + p.y * 8.0));
  return (frame.wind.xyz * (0.05 + 0.13 * slow) + shiver * 0.010) * gust * flex;
}
@vertex fn vs(v: In) -> V2F {
  let I = inst[v.i]; var o: V2F; let base = vec4f(v.p, 1.0) * I.m; let f = v.c.a * I.extra.z; o.wp = base + sway(base, f, I.extra.x, frame.camPos.w); o.clip = frame.viewProj * vec4f(o.wp, 1.0);
  o.n = normalize(vec4f(v.n.xyz, 0.0) * I.m); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(base + sway(base, f, I.extra.x, frame.sunDir.w), 1.0); o.c = v.c.rgb * I.tint.rgb; o.mat = v.mat; o.ao = v.n.w; return o;
}
fn facing(i: V2F) -> vec3f { let n = normalize(i.n); return select(-n, n, dot(n, frame.camPos.xyz - i.wp) > 0.0); }
@fragment fn fsPre(i: V2F) -> Pre { return preOut(facing(i), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let m = mats[i.mat]; var s: Thin; s.pos = i.wp; s.n = facing(i); s.v = normalize(frame.camPos.xyz - i.wp); s.px = i.clip.xy; s.near = distance(frame.camPos.xyz, i.wp) < 30.0; s.ao = i.ao; s.rough = m.rough;
  s.albedo = m.tint.rgb * i.c * 2.0; s.through = pow(s.albedo, vec3f(0.88)) * vec3f(1.08, 0.98, 0.46) * m.misc.w; s.sun = plantSun(i.wp, i.clip.xy, 0.05); return vec4f(thinShade(s), 1.0);
}
