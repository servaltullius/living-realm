// 눈알. 투명한 각막 아래로 꺾여 보이는 홍채, 핏줄이 비치는 흰자, 젖은 반짝임.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { tone: vec4f, look: vec4f, beard: vec4f, eye: vec4f }; // eye: 홍채 색, 동공 반지름(cm)
@group(1) @binding(1) var<uniform> sk: Skin;
//!include skinning
struct E2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) e: vec3f, @location(3) lv: vec3f, @location(4) cur: vec4f, @location(5) prev: vec4f, @location(6) ll: vec3f, @location(7) @interpolate(flat) side: f32 };
@vertex fn vs(v: In) -> E2F {
  let nb = arrayLength(&bones) / 2u; let M = bones[v.j.x]; let P = bones[v.j.x + nb]; var o: E2F; o.wp = vec4f(v.p, 1.0) * M; o.n = normalize(vec4f(v.n.xyz, 0.0) * M); o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(vec4f(v.p, 1.0) * P, 1.0);
  o.e = v.a.xyz * 2.0 - 1.0; o.e = vec3f(v.uv, o.e.z); let R = mat3x3f(M[0].xyz, M[1].xyz, M[2].xyz); o.lv = R * (frame.camPos.xyz - o.wp); o.ll = R * frame.sunDir.xyz; o.side = sign(v.p.x); return o;
}
@fragment fn fsPre(i: E2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
@fragment fn fsMain(i: E2F) -> @location(0) vec4f {
  // e: 눈알 좌표(cm). 앞이 +z
  let v = normalize(frame.camPos.xyz - i.wp); let n = normalize(i.n); let lv = normalize(i.lv); let ll = normalize(i.ll); let r0 = length(i.e.xy); let IR = 0.625; let px = i.clip.xy; let screen = readAO(px); let z = sqrt(max(0.0, 1.488 - r0 * r0)); var nl = normalize(vec3f(i.e.xy, max(z, 0.05) + 0.0)); if (r0 < 0.66) { nl = normalize(vec3f(i.e.xy, sqrt(max(0.05, 0.60 - r0 * r0)))); }
  let rf = refract(-lv, nl, 1.0 / 1.336); let depth = 0.30 * (1.0 - sq(min(r0 / 0.66, 1.0))); let hit = i.e.xy + rf.xy / max(-rf.z, 0.25) * depth; let r = length(hit); let th = atan2(hit.y, hit.x); let pup = sk.eye.w; let k = saturate((r - pup) / (IR - pup));
  let fib = fbm3(vec3f(cos(th) * 14.0, sin(th) * 14.0, k * 1.5 + i.side), 4); let fib2 = vnoise(vec3f(cos(th) * 42.0, sin(th) * 42.0, k * 2.5)); let col = smoothstep(0.42, 0.22, k + (fib - 0.5) * 0.25); var iris = sk.eye.rgb * (0.45 + 1.15 * fib * fib2 * 1.7 + 0.10); iris = mix(iris, iris * vec3f(1.55, 1.12, 0.66), col * 0.75); iris *= mix(1.0, 0.16, smoothstep(0.76, 1.0, k)); iris *= smoothstep(-0.02, 0.07, k); let ca = dot(normalize(hit + 1e-4), -normalize(ll.xy + 1e-4)); let caust = 0.65 + 0.9 * saturate(ca) * smoothstep(0.1, 0.8, k);
  let vein = smoothstep(0.60, 0.74, fbm3(vec3f(i.e.xy * 5.0, i.side * 3.0), 5)) * smoothstep(0.62, 1.05, r0); var scl = mix(vec3f(0.62, 0.56, 0.51), vec3f(0.52, 0.27, 0.22), vein * 0.3 + 0.28 * smoothstep(0.72, 1.15, r0)); scl *= 0.70; let nook = smoothstep(0.84, 1.02, -i.e.x * i.side); scl = mix(scl, vec3f(0.50, 0.25, 0.21), 0.75 * nook); // 코 쪽 구석의 분홍 살
  let lim = smoothstep(IR - 0.075, IR + 0.080, r0); let away = smoothstep(0.06, 0.22, length(fwidth(i.e.xy))); var dcol = mix(iris * caust * mix(1.25, 0.8, away), scl * mix(1.0, 0.62, away), lim); dcol *= 1.0 - 0.32 * exp(-sq((r0 - IR) / 0.05)); // 멀어지면 속눈썹이 드리우는 그늘을 색으로 넣는다
  // 눈꺼풀이 드리우는 그늘. 위쪽이 더 어둡다.
  let lidShade = max(mix(0.40, 1.0, smoothstep(0.50, 0.02, i.e.y)) * mix(0.72, 1.0, smoothstep(-0.52, -0.25, i.e.y)) * mix(0.80, 1.0, smoothstep(1.2, 0.8, abs(i.e.x))), 0.7 * nook); let ao = min(screen.x + 0.35, 1.0) * lidShade; let sh = sunShadow(i.wp + n * 0.001, n, px) * screen.y; let L = frame.sunDir.xyz;
  let sn = normalize(mix(n, normalize(v + vec3f(0.0, 0.2, 0.0)), 0.15)); var c = dcol * (frame.sunColor.rgb * mix(sh, 1.0, 0.14 * lim) * saturate(dot(sn, L) * 0.9 + 0.1) / PI * lidShade + shIrradiance(sn) * ao);
  let nv = max(dot(n, v), 1e-3); let a = mix(0.045, 0.03, lim); let h = normalize(L + v); let F = 0.025 + 0.975 * pow(1.0 - saturate(dot(v, h)), 5.0); c += frame.sunColor.rgb * sh * saturate(dot(n, L)) * F * min(distGGX(saturate(dot(n, h)), a) * visSmith(nv, max(dot(n, L), 1e-3), a), 60.0) * mix(3.0, 1.0, lim);
  let rr = reflect(-v, n); c += envSpec(rr, mix(0.04, 0.16, lim)) * envBrdf(vec3f(0.025), 0.06, nv) * mix(0.35, 1.0, ao) * mix(mix(1.7, 1.0, lim), 0.4, away); // 각막에 비친 하늘과 해는 눈에 생기를 주므로 실제보다 조금 크고 세게 넣는다
  for (var k2 = 0u; k2 < u32(frame.misc.w); k2++) { let l = lights[k2]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp, n, px); let hh = normalize(ld + v); c += l.color.rgb * at * (dcol * saturate(dot(sn, ld)) / PI * lidShade + saturate(dot(n, ld)) * 0.03 * min(distGGX(saturate(dot(n, hh)), 0.012) * visSmith(nv, max(dot(n, ld), 1e-3), 0.012), 60.0)); }
  return vec4f(c, 1.0);
}
