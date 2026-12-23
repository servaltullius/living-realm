// 집, 길가 물건처럼 움직이지 않는 것.
//!include lit
//!include noise
struct Instance { m: mat3x4f, tint: vec4f, extra: vec4f }; // extra: x 흔들림 위상, y 불빛 배율
struct Material { layer: u32, scale: f32, bump: f32, rough: f32, tint: vec4f, glow: vec4f, misc: vec4f }; // tint.a 금속, glow.a 결, misc: x f0, y 얼룩, z 세 방향 입힘
@group(1) @binding(0) var<storage, read> inst: array<Instance>;
@group(1) @binding(1) var<storage, read> mats: array<Material>;
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) mat: u32, @builtin(instance_index) i: u32 };
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) @interpolate(flat) mat: u32, @location(5) cur: vec4f, @location(6) prev: vec4f, @location(7) ao: f32, @location(8) @interpolate(flat) glow: f32 };
@vertex fn vs(v: In) -> V2F {
  let I = inst[v.i]; var o: V2F; o.wp = vec4f(v.p, 1.0) * I.m; o.n = normalize(vec4f(v.n.xyz, 0.0) * I.m); o.clip = frame.viewProj * vec4f(o.wp, 1.0);
  o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(o.wp, 1.0); o.uv = v.uv; o.c = vec4f(v.c.rgb * I.tint.rgb, v.c.a); o.mat = v.mat; o.ao = v.n.w; o.glow = I.extra.y; return o;
}
@fragment fn fsPre(i: V2F) -> Pre { return preOut(normalize(i.n), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let m = mats[i.mat]; var s = newSurf(); s.pos = i.wp; s.v = normalize(frame.camPos.xyz - i.wp); s.ng = normalize(i.n); s.px = i.clip.xy; var t: Tex; var n: vec3f;
  let uv = i.uv * m.scale; let dx = dpdx(uv); let dy = dpdy(uv); let dp1 = dpdx(i.wp); _ = dp1;
  if (m.misc.z > 0.5) { let r = triplanar(i.wp, s.ng, m.scale, m.layer, m.bump); t = r.t; n = r.n; } else { t = texGrad(uv, m.layer, dx, dy); n = bumpUV(s.ng, i.wp, uv, t.n, m.bump); }
  // 큰 얼룩을 섞어 같은 무늬가 되풀이되는 티를 지운다.
  let blot = fbm3(i.wp * 0.55, 3) * 0.65 + 0.35 * vnoise(i.wp * 2.7); let dirt = 1.0 + (blot - 0.5) * m.misc.y;
  s.albedo = clamp(t.albedo * m.tint.rgb * i.c.rgb * 2.0 * dirt, vec3f(0.0), vec3f(0.95)); s.n = n; s.rough = clamp(t.rough * m.rough, 0.06, 1.0); s.metal = m.tint.a; s.f0 = m.misc.x; s.ao = t.ao * i.ao;
  var c = shade(s); c += m.glow.rgb * i.glow * mix(1.0, t.albedo.g * 1.8, m.glow.a); return vec4f(c, 1.0);
}
