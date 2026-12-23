// 건물. 꼭짓점 구성은 static과 같고, 색의 넷째 값을 낡은 정도(0..1)로 읽는다.
// 회벽은 낡은 만큼 겉칠이 벗겨져 초벽과 막돌이 드러나고, 돌과 나무와 지붕은 이끼가 낀다.
//!include lit
//!include noise
struct Instance { m: mat3x4f, tint: vec4f, extra: vec4f };
struct Material { layer: u32, scale: f32, bump: f32, rough: f32, tint: vec4f, glow: vec4f, misc: vec4f };
@group(1) @binding(0) var<storage, read> inst: array<Instance>;
@group(1) @binding(1) var<storage, read> mats: array<Material>;
const PLASTER = 8u; const MASONRY = 13u; const IRON = 3u; const THATCH = 12u;
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) mat: u32, @builtin(instance_index) i: u32 };
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) @interpolate(flat) mat: u32, @location(5) cur: vec4f, @location(6) prev: vec4f, @location(7) ao: f32 };
@vertex fn vs(v: In) -> V2F {
  let I = inst[v.i]; var o: V2F; o.wp = vec4f(v.p, 1.0) * I.m; o.n = normalize(vec4f(v.n.xyz, 0.0) * I.m); o.clip = frame.viewProj * vec4f(o.wp, 1.0);
  o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(o.wp, 1.0); o.uv = v.uv; o.c = vec4f(v.c.rgb * I.tint.rgb, v.c.a); o.mat = v.mat; o.ao = v.n.w; return o;
}
@fragment fn fsPre(i: V2F) -> Pre { return preOut(normalize(i.n), i.cur, i.prev); }

/** 높이(미터)의 화면 기울기로 노멀을 기울인다. 벗겨진 자리의 턱에 쓴다. */
fn stepNormal(n: vec3f, p: vec3f, h: f32) -> vec3f {
  let dx = dpdx(p); let dy = dpdy(p); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = (dpdx(h) * r1 + dpdy(h) * r2) * sign(det);
  return normalize(n * max(abs(det), 1e-9) - clamp(g, vec3f(-abs(det) * 1.6), vec3f(abs(det) * 1.6)));
}

@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let m = mats[i.mat]; var s = newSurf(); s.pos = i.wp; s.v = normalize(frame.camPos.xyz - i.wp); s.ng = normalize(i.n); s.px = i.clip.xy;
  let uv = i.uv * m.scale; let dx = dpdx(uv); let dy = dpdy(uv); var t = texGrad(uv, m.layer, dx, dy); var tint = m.tint.rgb * i.c.rgb * 2.0; let wear = i.c.a;
  let big = fbm3(i.wp * 0.62 + 3.1, 3); let mid = fbm3(i.wp * 2.9, 4); var lift = 0.0;
  if (m.layer == PLASTER) {
    let n = mid * 0.60 + big * 0.40 + (fbm3(i.wp * 19.0, 4) - 0.5) * 0.17 + (t.height - 0.5) * 0.08; let edge = wear + (n - 0.5) * 1.35 - 0.62;
    let a = smoothstep(-0.006, 0.010, edge); let b = smoothstep(0.128, 0.146, edge + (mid - 0.5) * 0.10);
    if (a > 0.0) {
      let k = 1.83; let r = texGrad(uv * k + 0.37, m.layer, dx * k, dy * k); let sc = vec3f(0.78, 0.675, 0.545) * (0.78 + 0.4 * vnoise(i.wp * vec3f(37.0, 61.0, 37.0)));
      t.albedo = mix(t.albedo, r.albedo * sc, a); t.n = mix(t.n, r.n * 1.9, a); t.ao = mix(t.ao, r.ao * 0.92, a); tint = mix(tint, vec3f(dot(tint, vec3f(0.34))), a * 0.55);
      if (b > 0.0) { let q = i.uv * 1.05 + 0.21; let e = dx / m.scale * 1.05; let f = dy / m.scale * 1.05; let w = texGrad(q, MASONRY, e, f); t.albedo = mix(t.albedo, w.albedo * vec3f(0.92, 0.80, 0.66), b); t.n = mix(t.n, w.n * 0.8, b); t.ao = mix(t.ao, w.ao * 0.8, b); t.rough = mix(t.rough, w.rough, b); }
      t.ao *= 1.0 - 0.45 * a * (1.0 - smoothstep(0.0, 0.05, edge)) - 0.45 * b * (1.0 - smoothstep(0.14, 0.20, edge)); lift = -0.006 * a - 0.016 * b;
    }
    // 빗물이 흘러내린 자국
    let run = vnoise2(vec2f(i.uv.x * 11.0, i.uv.y * 0.55 + 7.0)) * vnoise2(vec2f(i.uv.x * 37.0, i.uv.y * 0.9)); t.albedo *= mix(vec3f(1.0), vec3f(0.70, 0.66, 0.58), smoothstep(0.30, 0.62, run) * (0.25 + 0.9 * wear) * (1.0 - a * 0.6));
  } else if (wear > 0.004 && m.layer != IRON) {
    let up = saturate(s.ng.y * 0.6 + 0.55); let straw = m.layer == THATCH; // 짚 사이로 스민 이끼는 가장자리가 흐리다
    let k = smoothstep(select(0.0, -0.10, straw), select(0.16, 0.42, straw), wear * (0.55 + 0.6 * up) + (mid - 0.5) * 1.05 + (0.52 - t.height) * select(0.35, 1.0, straw) - 0.46); let fuzz = vnoise(i.wp * 95.0) * 0.6 + vnoise(i.wp * 41.0) * 0.4;
    let moss = mix(vec3f(0.030, 0.031, 0.012), vec3f(0.082, 0.074, 0.028), fuzz) * (0.8 + 0.5 * big); t.albedo = mix(t.albedo, moss / max(tint, vec3f(0.2)), k * 0.88); t.rough = mix(t.rough, 1.0, k); t.n *= 1.0 - 0.55 * k; lift = 0.004 * k * (0.5 + fuzz);
  }
  if (m.layer == IRON) { t.rough = max(t.rough, 0.58); } // 벼린 채 비바람을 맞은 쇠는 번들거리지 않는다
  s.n = bumpUV(s.ng, i.wp, uv, t.n, m.bump); if (lift != 0.0) { s.n = stepNormal(s.n, i.wp, lift); }
  let dirt = 1.0 + (big * 0.6 + mid * 0.4 - 0.5) * m.misc.y * 1.2;
  s.albedo = clamp(t.albedo * tint * dirt, vec3f(0.0), vec3f(0.9)); s.rough = clamp(t.rough * m.rough, 0.06, 1.0); s.metal = m.tint.a; s.f0 = m.misc.x; s.ao = t.ao * i.ao;
  var c = shade(s); c += m.glow.rgb * i.c.rgb * 2.0 * mix(1.0, t.albedo.g * 4.0, m.glow.a); return vec4f(c, 1.0);
}
