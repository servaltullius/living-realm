// 몸에 걸친 것. 재질 번호마다 천, 가죽, 쇠를 다르게 그린다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Cloth { color: vec4f, look: vec4f }; // color.a 무늬 층, look: x 무늬 크기(1/m) y 결 z 거칠기 배율 w 보풀
struct Wear { m: array<Cloth, 8>, dirt: vec4f }; // dirt: x 흙이 묻는 높이(m) y 세기 z 천의 색이 자리마다 달라지는 폭
@group(1) @binding(1) var<uniform> wear: Wear;
//!include skinning
@vertex fn vs(v: In) -> V2F { return skinVertex(v); }
@fragment fn fsPre(i: V2F, @builtin(front_facing) ff: bool) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } let n = normalize(i.n); return preOut(select(-n, n, ff), i.cur, i.prev); }
@fragment fn fsMain(i: V2F, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let C = wear.m[min(i.mid, 7u)]; let fs = select(-1.0, 1.0, ff); let n0 = normalize(i.n) * fs; let rn = normalize(i.rn) * fs; let layer = u32(C.color.a + 0.5); var s = newSurf(); s.pos = i.wp; s.v = normalize(frame.camPos.xyz - i.wp); s.ng = n0; s.px = i.clip.xy;
  let t = triplanar(i.rp, rn, C.look.x, layer, C.look.y);
  s.n = normalize(toWorld(t.n, rn, n0)); let big = fbm3(i.rp * 9.0, 4); let mid = fbm3(i.rp * 41.0 + 3.0, 3); let edge = i.a.y; let cav = i.a.z; let isMetal = layer == 3u; let isLeather = layer == 2u; let worn = select(wear.dirt.z, 0.6, isLeather || isMetal);
  var alb = t.t.albedo * C.color.rgb * 2.9 * (1.0 + worn * (big - 0.5)); var rough = t.t.rough * C.look.z;
  if (isLeather) { let w = smoothstep(0.50, 0.68, edge + (mid - 0.5) * 0.35); alb = mix(alb, alb * 1.75 + vec3f(0.018, 0.012, 0.007), w * 0.60); alb *= mix(1.0, 0.55, smoothstep(0.52, 0.85, cav)); rough = mix(rough, rough * 0.86, w); }
  else if (!isMetal) { let w = smoothstep(0.50, 0.72, edge + (mid - 0.5) * 0.3); alb *= mix(1.0, 1.24, w * 0.6); alb *= mix(1.0, 0.66, smoothstep(0.5, 0.9, cav)); s.sheen = alb * C.look.w; s.trans = alb * 0.10; }
  let mud = saturate((wear.dirt.x - i.rp.y) / wear.dirt.x + (mid - 0.5) * 0.9) * wear.dirt.y * step(i.rp.y, 0.75); alb = mix(alb, vec3f(0.105, 0.078, 0.052) * (0.7 + 0.6 * mid), mud); rough = mix(rough, 0.95, mud); let dust = smoothstep(0.5, 0.75, big) * 0.10; alb = mix(alb, vec3f(0.18, 0.15, 0.115), dust * select(1.0, 0.3, isMetal));
  s.albedo = alb; s.rough = clamp(rough, 0.12, 1.0); s.metal = select(0.0, 0.92 * (1.0 - mud), isMetal); s.ao = t.t.ao * i.ao; s.f0 = select(0.035, 0.045, isLeather); return vec4f(shade(s) + vec3f(9.0, 2.5, 0.42) * i.a.w * i.a.w * (0.6 + 0.8 * mid), 1.0); // a.w는 달궈진 쇠
}
