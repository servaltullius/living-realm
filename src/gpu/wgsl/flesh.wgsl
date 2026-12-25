// 살의 결과 살에 비치는 빛. 코드로 칠한 살(skin.wgsl)과 그림에서 읽은 살(face.wgsl)이 함께 쓴다.
struct Out { @location(0) c: vec4f, @location(1) sss: vec4f };
/** 살결의 높이. 작은 모공이 점점이 패고 그 사이를 잔주름이 얕게 가로지른다. p는 쉬는 자세(m)다. */
fn poreH(p: vec3f) -> f32 {
  let c = cell3(p * 780.0); let pit = 1.0 - exp(-sq(c.x / 0.26)); let q = p * 620.0; let w = vnoise(q * 0.5) * 2.0; let line = abs(sin(q.x * 0.9 + q.y * 1.1 + w)) * abs(sin(q.x * 1.0 - q.y * 0.8 + q.z + w * 1.3));
  return pit * (0.35 + 0.65 * vnoise(p * 210.0)) * 0.55 + sqrt(line) * 0.16 + vnoise(p * 1500.0) * 0.14;
}
/** 빛을 받을 살 한 점. n0 그물의 방향, n 잔결까지 넣은 방향, near 해 가까운 그림자, thick 살의 두께(mm), cavity 모공에 막히고 남은 하늘빛, gloss 겉에 도는 빛의 배율, glow 얇은 살에 비치는 빛의 배율 */
struct Flesh { wp: vec3f, n0: vec3f, n: vec3f, v: vec3f, alb: vec3f, rough: f32, f0: f32, ao: f32, near: f32, thick: f32, cavity: f32, gloss: f32, glow: f32, px: vec2f };
fn flesh(f: Flesh) -> Out {
  let n0 = f.n0; let n = f.n; let v = f.v; let rough = f.rough; let f0 = f.f0; let ao = f.ao; let px = f.px; let L = frame.sunDir.xyz; let nv = max(dot(n, v), 1e-3);
  let sh = sunShadowSoft(f.wp + n0 * mix(0.007, 0.0008, saturate(dot(n0, L) * 3.0)), n0, px, 5.0) * f.near;
  var dif = vec3f(0.0); var spec = vec3f(0.0); let nd = normalize(mix(n, n0, 0.35)); { let nl0 = dot(nd, L); let wrap = saturate((nl0 + 0.05) / 1.05); let sc = vec3f(sh); let nl = saturate(dot(n, L)); dif += frame.sunColor.rgb * (mix(vec3f(saturate(nl0)), vec3f(wrap), vec3f(0.35, 0.26, 0.22))) * sc / PI;
    if (nl > 0.0) { let h = normalize(L + v); let nh = saturate(dot(n, h)); let vh = saturate(dot(v, h)); let a1 = rough * rough; let a2 = a1 * 0.36; let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); spec += frame.sunColor.rgb * sh * nl * F * (0.86 * distGGX(nh, a1) * visSmith(nv, nl, a1) + 0.14 * distGGX(nh, a2) * visSmith(nv, nl, a2)); }
    // 귓바퀴와 콧방울처럼 얇은 살은 뒤에서 온 빛이 붉게 비친다.
    let thick = f.thick; let tr = exp(-thick * vec3f(0.46, 1.05, 1.45)); let tl = saturate(0.35 + dot(-n0, L)); dif += frame.sunColor.rgb * tr * tl * sunShadowSoft(f.wp - n0 * 0.02 + L * 0.012, L, px, 14.0) * 0.17 * f.glow; }
  let mao = mix(vec3f(ao), sqrt(vec3f(ao)) * vec3f(1.0, 0.86, 0.80) + vec3f(0.0), vec3f(0.6, 0.3, 0.25)); dif += shIrradiance(nd) * mao; let r = reflect(-v, n); let so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao) * saturate(1.0 + dot(r, n0) * 1.6); spec += envSpec(r, rough) * envBrdf(vec3f(f0), rough, nv) * so * f.cavity;
  for (var k = 0u; k < u32(frame.misc.w); k++) { let l = lights[k]; let d = l.pos.xyz - f.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, f.wp, n0, px); let nl0 = dot(nd, ld); dif += l.color.rgb * at * mix(vec3f(saturate(nl0)), vec3f(saturate((nl0 + 0.12) / 1.12)), vec3f(0.85, 0.3, 0.22)) / PI * mix(1.0, ao, 0.5); let nl = saturate(dot(n, ld)); if (nl > 0.0) { let h = normalize(ld + v); let a1 = rough * rough; let vh = saturate(dot(v, h)); spec += l.color.rgb * at * nl * (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0)) * distGGX(saturate(dot(n, h)), a1) * visSmith(nv, nl, a1); } }
  // 살 밑에서 번지는 몫은 따로 내보내 화면에서 번지게 한다. 결의 절반은 번진 뒤에 입힌다.
  var o: Out; o.c = vec4f(spec * f.gloss, 1.0); o.sss = vec4f(dif * f.alb, 1.0); return o;
}
