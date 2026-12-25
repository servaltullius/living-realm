// 갑옷과 띠와 장식. 그물은 src/human/armor가 빚는다.
// 꼭짓점의 표식: a.x 재질 번호(forge.js의 STUFF), a.y 닳은 정도, b.x 판의 가장자리까지 거리(/2.55cm), b.y 가장자리에 두른 금띠의 폭(/2.55cm)
// 무늬 좌표: 쇠판은 새김 그림(armor/ornament.js)의 자리이고 새김이 없으면 -1, 천과 가죽과 사슬은 겉면을 따라 잰 길이(cm)다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Stuff { color: vec4f, look: vec4f }; // color.a 거칠기, look: x 무늬 층(-1이면 없음) y 무늬 크기(1/m) z 결 w 금속
struct Kit { m: array<Stuff, 9>, dirt: vec4f }; // dirt: x 흙이 묻는 높이(m) y 세기
@group(1) @binding(1) var<uniform> kit: Kit;
@group(1) @binding(2) var ornament: texture_2d<f32>; // 새긴 금, 높이, 둘레의 골
//!include skinning
struct P2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) rp: vec3f, @location(3) rn: vec3f, @location(4) marks: vec3f, @location(5) uv: vec2f, @location(6) cur: vec4f, @location(7) prev: vec4f, @location(8) ao: f32, @location(9) @interpolate(flat) mid: u32 };
@vertex fn vs(v: In) -> P2F { let o = skinVertex(v); return P2F(o.clip, o.wp, o.n, o.rp, o.rn, vec3f(v.a.y, v.b.x * 2.55, v.b.y * 2.55), v.uv, o.cur, o.prev, o.ao, o.mid); }
@fragment fn fsPre(i: P2F, @builtin(front_facing) ff: bool) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } let n = normalize(i.n); return preOut(select(-n, n, ff), i.cur, i.prev); }
const STEEL = 0u; const GOLD = 1u; const STRAP = 3u; const MAIL = 4u; const WINE = 5u; const NAVY = 6u; const GEM = 7u; const CORD = 8u;
@fragment fn fsMain(i: P2F, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let M = kit.m[min(i.mid, 8u)]; let fs = select(-1.0, 1.0, ff); let n0 = normalize(i.n) * fs; let rn = normalize(i.rn) * fs; var s = newSurf(); s.pos = i.wp; s.v = normalize(frame.camPos.xyz - i.wp); s.ng = n0; s.px = i.clip.xy; s.n = n0; let edge = i.marks.y; let trim = i.marks.z;
  let dx = dpdx(i.uv); let dy = dpdy(i.uv); let px = dpdx(i.wp); let py = dpdy(i.wp); let plain = M.look.x < 0.0; let T = triplanar(i.rp, rn, select(M.look.y, 5.0, plain), select(u32(max(M.look.x, 0.0) + 0.5), 3u, plain), M.look.z); let tilted = normalize(toWorld(T.n, rn, n0)); let t = T.t; let near = min(length(dx) + length(dy), 0.02); let big = fbm3(i.rp * 9.0, 4); let mid = fbm3(i.rp * 47.0 + 3.0, 3); let grime = smoothstep(0.42, 0.72, big + (mid - 0.5) * 0.5); var alb = M.color.rgb; var rough = M.color.a; var metal = M.look.w; var ao = i.ao; let worn = saturate(i.marks.x);
  if (i.mid == MAIL) { let k = 0.01 * M.look.y; let r = texGrad(i.uv * k, 5u, dx * k, dy * k); s.n = bumpGrad(n0, px, py, dx, dy, r.n, M.look.z); alb = r.albedo * M.color.rgb * 2.9 * (0.75 + 0.5 * big); metal = smoothstep(0.10, 0.45, r.height); ao *= r.ao; rough += 0.12 * grime; }
  else if (!plain) { // 가죽과 천
    s.n = tilted; alb = t.albedo * M.color.rgb * 2.9 * (0.66 + 0.68 * big); rough *= t.rough; ao *= t.ao; let cloth = i.mid == WINE || i.mid == NAVY;
    if (cloth) { let thread = smoothstep(trim + 0.05, trim - 0.05, edge) * smoothstep(0.10, 0.16, edge) * step(0.01, trim); alb = mix(alb, kit.m[CORD].color.rgb * (0.7 + 0.6 * mid), thread); rough = mix(rough, 0.55, thread); s.sheen = alb * 0.7; }
    else { let rub = smoothstep(0.42, 0.80, worn * exp(-edge / 0.22) + 0.45 * smoothstep(0.55, 0.8, big) + (mid - 0.5) * 0.4); alb = mix(alb, alb * 1.7 + vec3f(0.012, 0.007, 0.004), rub * 0.6); if (i.mid == STRAP) { let along = fract(i.uv.y / 0.42); let seam = abs(edge - 0.30); let stitch = smoothstep(0.055, 0.03, seam) * smoothstep(0.08, 0.16, along) * smoothstep(0.92, 0.84, along); let crease = exp(-sq(seam / 0.09)); alb = mix(alb * (1.0 - 0.35 * crease), vec3f(0.21, 0.145, 0.080), stitch * 0.75); ao *= 1.0 - 0.25 * crease; } }
  } else if (i.mid == GEM) { // 속이 비치는 것. 뒤쪽 면에서 되돌아오는 빛을 꺾인 방향의 하늘로 어림한다
    let deep = refract(-s.v, n0, 0.62); let back = envSpec(normalize(reflect(deep, n0) + vec3f(0.0, 0.15, 0.0)), 0.05); let lit = envSpec(normalize(vec3f(-deep.x, abs(deep.y) + 0.2, -deep.z)), 0.25); s.albedo = M.color.rgb * 0.4; s.rough = rough; s.f0 = 0.14; s.ao = ao; let core = pow(saturate(dot(n0, s.v)), 2.0); return vec4f(shade(s) + M.color.rgb * (back * 0.5 + lit * (0.35 + 0.65 * core)) * M.look.z, 1.0);
  } else { // 쇠와 금
    s.n = tilted; let hair = vnoise(i.rp * vec3f(2100.0, 160.0, 900.0)) * 0.5 + vnoise(i.rp * vec3f(300.0, 1900.0, 420.0) + 7.0) * 0.5; rough += (t.rough - 0.45) * 0.22 + (hair - 0.5) * 0.12 + 0.08 * grime; alb *= 0.80 + 0.34 * t.height - 0.10 * grime;
    if (i.mid == STEEL) {
      let au = kit.m[GOLD]; var gold = 0.0; var ditch = 0.0;
      if (i.uv.x >= 0.0) { let g = textureSampleGrad(ornament, skySamp, i.uv, dx, dy); let r = textureSampleGrad(ornament, skySamp, i.uv, dx, dy, vec2i(1, 0)); let u = textureSampleGrad(ornament, skySamp, i.uv, dx, dy, vec2i(0, 1)); let sharp = smoothstep(0.006, 0.0008, near); s.n = bumpGrad(s.n, px, py, dx, dy, vec2f(g.g - r.g, g.g - u.g) * sharp, 1.5); gold = g.r; ditch = g.b * (1.0 - g.r) + (1.0 - g.g) * g.r * 0.55; }
      if (trim > 0.01) { gold = max(gold, smoothstep(trim + 0.03, trim - 0.03, edge)); ditch = max(ditch, exp(-sq((edge - trim) / 0.045))); let line = exp(-sq((edge - trim - 0.16) / 0.035)); ditch = max(ditch, line * 0.8); }
      alb = mix(alb, au.color.rgb * (0.85 + 0.3 * mid), gold); rough = mix(rough, au.color.a + 0.14 * grime, gold); alb *= 1.0 - 0.78 * ditch; ao *= 1.0 - 0.5 * ditch; rough = mix(rough, 0.6, ditch * 0.7);
    }
    let polish = worn * exp(-edge / 0.18); alb = mix(alb, alb * 1.12, polish); rough = mix(rough, rough * 0.8, polish);
  }
  let mud = saturate((kit.dirt.x - i.rp.y) / kit.dirt.x + (mid - 0.5) * 0.9) * kit.dirt.y * step(i.rp.y, 0.75); alb = mix(alb, vec3f(0.105, 0.078, 0.052) * (0.7 + 0.6 * mid), mud); rough = mix(rough, 0.95, mud); metal *= 1.0 - mud;
  s.albedo = alb; s.rough = clamp(rough, 0.10, 1.0); s.metal = metal; s.ao = ao; s.f0 = 0.04; return vec4f(shade(s), 1.0);
}
