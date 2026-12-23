// 살. 모공과 붉은 기, 짧은 수염 자국, 번진 빛을 다룬다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { tone: vec4f, look: vec4f, beard: vec4f, eye: vec4f, brow: vec4f }; // tone 살색·거칠기, look: x 붉은 기 y 나이 z 때 w 입술의 붉은 빛, beard: 수염 색·짙기, brow: x 올림 y 굵기(0이면 없음) z 얼굴 너비 w 바깥쪽이 올라간 정도
@group(1) @binding(1) var<uniform> sk: Skin;
//!include skinning
@vertex fn vs(v: In) -> V2F { return skinVertex(v); }
@fragment fn fsPre(i: V2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
struct Out { @location(0) c: vec4f, @location(1) sss: vec4f };
/** 살결의 높이. 작은 모공이 점점이 패고 그 사이를 잔주름이 얕게 가로지른다. p는 쉬는 자세(m)다. */
fn poreH(p: vec3f) -> f32 {
  let c = cell3(p * 780.0); let pit = 1.0 - exp(-sq(c.x / 0.26)); let q = p * 620.0; let w = vnoise(q * 0.5) * 2.0; let line = abs(sin(q.x * 0.9 + q.y * 1.1 + w)) * abs(sin(q.x * 1.0 - q.y * 0.8 + q.z + w * 1.3));
  return pit * (0.35 + 0.65 * vnoise(p * 210.0)) * 0.55 + sqrt(line) * 0.16 + vnoise(p * 1500.0) * 0.14;
}
const HEAD_AT = vec3f(0.0, 1.668, 0.014); // skeleton.js의 HEAD_AT
/** 눈썹이 난 자리. hair.js가 올을 심는 모양과 같다. 올이 화면의 점보다 가늘어지는 거리에서 대신 보인다. */
fn browAt(rp: vec3f) -> f32 {
  let c = (rp - HEAD_AT) * 100.0; if (c.z < 3.0) { return 0.0; } let t = (abs(c.x) - 1.0) / (5.15 * sk.brow.z - 1.0); let u = saturate(t); let arch = 1.28 + 0.62 * sin(min(1.0, u * 1.1) * 2.05) - 0.50 * smoothstep(0.62, 1.0, u) + sk.brow.x + sk.brow.w * (u - 0.45) + 0.06; let th = mix(0.36, 0.10, smoothstep(0.35, 1.0, u)) * mix(0.6, 1.0, smoothstep(0.0, 0.2, u)) * sk.brow.y + 0.05;
  return step(0.01, sk.brow.y) * smoothstep(1.25, 0.55, abs(c.y - arch) / th) * smoothstep(-0.06, 0.05, t) * smoothstep(1.08, 0.9, t);
}
@fragment fn fsMain(i: V2F) -> Out {
  let n0 = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp); let rp = i.rp; let rn = normalize(i.rn); let px = i.clip.xy; let lip = i.a.y; let isHead = i.rp.y > 1.36; let dist = length(frame.camPos.xyz - i.wp);
  // 잔결은 가까이서만 보인다. 멀면 거칠기로 바꾼다.
  let fw = length(fwidth(rp)); let det = saturate(1.3 - fw * 1000.0); var bump = vec3f(0.0); var pore = 0.5;
  if (det > 0.0) { let e = 0.00022; pore = poreH(rp); let g = vec3f(poreH(rp + vec3f(e, 0.0, 0.0)), poreH(rp + vec3f(0.0, e, 0.0)), poreH(rp + vec3f(0.0, 0.0, e))) - pore; bump = -(g - rn * dot(g, rn)) * mix(0.64, 0.18, lip) * det;
    if (lip > 0.01) { let q = rp * vec3f(1500.0, 260.0, 300.0) + fbm3(rp * 300.0, 2) * 2.0; let l0 = vnoise(q); let lx = vnoise(q + vec3f(0.35, 0.0, 0.0)) - l0; bump += vec3f(-lx, 0.0, 0.0) * 0.7 * lip * det; } }
  let und = vec3f(vnoise(rp * 160.0), vnoise(rp * 160.0 + 31.0), vnoise(rp * 160.0 + 67.0)) - 0.5; let rnb = normalize(rn + bump + (und - rn * dot(und, rn)) * (0.05 + 0.07 * sk.look.y)); let n = normalize(toWorld(rnb, rn, n0));
  let gapW = 0.052 * smoothstep(0.029, 0.012, abs(rp.x)) + 0.012; let gapD = abs(i.b.w - 0.5) * 1.2; let slit = select(0.0, smoothstep(0.25, 0.6, lip) * smoothstep(gapW + fw * 60.0, gapW * 0.35, gapD) * min(1.0, gapW / (fw * 60.0)), isHead && rp.y < HEAD_AT.y - 0.04); // 입술 사이의 틈(cm)
  // 살색. 피가 비치는 곳은 붉고, 눈가와 턱은 식는다.
  let mott = fbm3(rp * 85.0, 4) - 0.5; let mott2 = fbm3(rp * 26.0 + 5.0, 3) - 0.5; var alb = sk.tone.rgb * (1.0 + 0.26 * mott + 0.20 * mott2); let red = saturate(i.a.x * sk.look.x + (mott * 0.45 + mott2 * 0.35) * sk.look.x);
  alb = mix(alb, alb * vec3f(1.12, 0.66, 0.60), red * 0.78); alb *= mix(vec3f(1.0), vec3f(0.74, 0.60, 0.62), i.b.y * (0.55 + 0.35 * sk.look.y)); let dot0 = cell3(rp * 230.0 + 7.0); let fr = smoothstep(0.34, 0.10, dot0.x) * smoothstep(0.55, 1.0, dot0.z) * smoothstep(0.40, 0.62, vnoise(rp * 45.0 + 3.0)); alb *= 1.0 - fr * vec3f(0.07, 0.15, 0.20); alb *= 1.0 - (1.0 - pore) * det * (1.0 - lip) * vec3f(0.05, 0.09, 0.11); // 주근깨와 모공의 그늘
  alb = mix(alb, sk.tone.rgb * mix(vec3f(0.78, 0.53, 0.52), vec3f(0.70, 0.33, 0.39), sk.look.w) * (1.0 + 0.3 * mott), lip * mix(0.72, 0.88, sk.look.w)); if (isHead) { let away = smoothstep(0.0009, 0.0028, fw); alb = mix(alb, sk.beard.rgb * 0.5, saturate(i.b.w * mix(0.86, 1.7, away)) * step(HEAD_AT.y - 0.022, rp.y)); alb *= mix(vec3f(1.0), vec3f(0.26, 0.13, 0.12), slit); alb = mix(alb, sk.beard.rgb * 0.8 + sk.tone.rgb * 0.05, browAt(rp) * mix(0.18, 0.78, away)); } let grime = smoothstep(0.52, 0.78, fbm3(rp * 34.0 + 11.0, 4)); alb *= 1.0 - grime * sk.look.z * vec3f(0.30, 0.36, 0.42);
  var beardD = 0.0; if (isHead) { let d = i.a.z * sk.beard.w; let hair = cell3(rp * 1150.0 + 3.0); let dot1 = smoothstep(0.42, 0.16, hair.x); beardD = d * mix(0.42, dot1 * 0.95, det); alb = mix(alb, sk.beard.rgb * 0.8 + sk.tone.rgb * 0.10, beardD * 0.80); let sc = i.a.w; alb = mix(alb, sk.beard.rgb * 0.7 + alb * 0.14, sc * 0.82); } else { alb = mix(alb, min(alb * 1.24 + vec3f(0.035, 0.012, 0.010), vec3f(0.8)), i.a.y * 0.8); }
  // 빛
  let screen = readAO(px); let ao = min(i.ao, screen.x) * (1.0 - select(0.0, 0.55 * i.a.w, isHead)) * (1.0 - 0.7 * slit); let L = frame.sunDir.xyz; let sh = sunShadowSoft(i.wp + n0 * mix(0.007, 0.0008, saturate(dot(n0, L) * 3.0)), n0, px, 5.0) * screen.y; let oil = i.b.z + 0.05; let nv = max(dot(n, v), 1e-3); var rough = clamp(sk.tone.w - 0.14 * oil + 0.10 * (1.0 - det) + 0.12 * beardD - 0.09 * lip - select(0.0, 0.22 * i.a.y, !isHead), 0.2, 0.9); let f0 = 0.028;
  var dif = vec3f(0.0); var spec = vec3f(0.0); let nd = normalize(mix(n, n0, 0.35)); { let nl0 = dot(nd, L); let wrap = saturate((nl0 + 0.05) / 1.05); let sc = vec3f(sh); let nl = saturate(dot(n, L)); dif += frame.sunColor.rgb * (mix(vec3f(saturate(nl0)), vec3f(wrap), vec3f(0.85, 0.30, 0.22))) * sc / PI;
    if (nl > 0.0) { let h = normalize(L + v); let nh = saturate(dot(n, h)); let vh = saturate(dot(v, h)); let a1 = rough * rough; let a2 = a1 * 0.36; let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); spec += frame.sunColor.rgb * sh * nl * F * (0.86 * distGGX(nh, a1) * visSmith(nv, nl, a1) + 0.14 * distGGX(nh, a2) * visSmith(nv, nl, a2)); }
    // 귓바퀴와 콧방울처럼 얇은 살은 뒤에서 온 빛이 붉게 비친다.
    let thick = i.b.x * 24.0; let tr = exp(-thick * vec3f(0.46, 1.05, 1.45)); let tl = saturate(0.35 + dot(-n0, L)); dif += frame.sunColor.rgb * tr * tl * sunShadow(i.wp - n0 * 0.02 + L * 0.012, L, px) * 0.17; }
  let mao = mix(vec3f(ao), sqrt(vec3f(ao)) * vec3f(1.0, 0.86, 0.80) + vec3f(0.0), vec3f(0.6, 0.3, 0.25)); dif += shIrradiance(nd) * mao; let r = reflect(-v, n); let so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao) * saturate(1.0 + dot(r, n0) * 1.6); spec += envSpec(r, rough) * envBrdf(vec3f(f0), rough, nv) * so * mix(0.75, 1.0, pore);
  for (var k = 0u; k < u32(frame.misc.w); k++) { let l = lights[k]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp, n0, px); let nl0 = dot(nd, ld); dif += l.color.rgb * at * mix(vec3f(saturate(nl0)), vec3f(saturate((nl0 + 0.12) / 1.12)), vec3f(0.85, 0.3, 0.22)) / PI * mix(1.0, ao, 0.5); let nl = saturate(dot(n, ld)); if (nl > 0.0) { let h = normalize(ld + v); let a1 = rough * rough; let vh = saturate(dot(v, h)); spec += l.color.rgb * at * nl * (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0)) * distGGX(saturate(dot(n, h)), a1) * visSmith(nv, nl, a1); } }
  // 살 밑에서 번지는 몫은 따로 내보내 화면에서 번지게 한다. 결의 절반은 번진 뒤에 입힌다.
  var o: Out; o.c = vec4f(spec * (1.0 - 0.5 * beardD), 1.0); o.sss = vec4f(dif * alb, 1.0); return o;
}
