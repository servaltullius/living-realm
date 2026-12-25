// 살. 모공과 붉은 기, 짧은 수염 자국, 번진 빛을 다룬다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { tone: vec4f, look: vec4f, beard: vec4f, eye: vec4f, brow: vec4f }; // tone 살색·거칠기, look: x 붉은 기 y 나이 z 때 w 입술의 붉은 빛, beard: 수염 색·짙기, brow: x 올림 y 굵기(0이면 없음) z 얼굴 너비 w 바깥쪽이 올라간 정도
@group(1) @binding(1) var<uniform> sk: Skin;
//!include skinning
//!include flesh
@vertex fn vs(v: In) -> V2F { return skinVertex(v); }
@fragment fn fsPre(i: V2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
const HEAD_AT = vec3f(0.0, 1.668, 0.014); // skeleton.js의 HEAD_AT
/** 눈썹이 난 자리. hair.js가 올을 심는 모양과 같다. 올이 화면의 점보다 가늘어지는 거리에서 대신 보인다. */
fn browAt(rp: vec3f) -> f32 {
  let c = (rp - HEAD_AT) * 100.0; if (c.z < 3.0) { return 0.0; } let t = (abs(c.x) - 1.0) / (5.15 * sk.brow.z - 1.0); let u = saturate(t); let arch = 1.28 + 0.62 * sin(min(1.0, u * 1.1) * 2.05) - 0.50 * smoothstep(0.62, 1.0, u) + sk.brow.x + sk.brow.w * (u - 0.45) + 0.06; let th = mix(0.36, 0.10, smoothstep(0.35, 1.0, u)) * mix(0.6, 1.0, smoothstep(0.0, 0.2, u)) * sk.brow.y + 0.05;
  return step(0.01, sk.brow.y) * smoothstep(1.25, 0.55, abs(c.y - arch) / th) * smoothstep(-0.06, 0.05, t) * smoothstep(1.08, 0.9, t);
}
@fragment fn fsMain(i: V2F) -> Out {
  let n0 = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp); let rp = i.rp; let rn = normalize(i.rn); let px = i.clip.xy; let isHead = i.rp.y > 1.36; let lip = select(0.0, i.a.y, isHead);
  let past = select(1.0, (0.5 - i.a.y) * 0.5, !isHead); let soft = max(fwidth(past), 0.008); let nail = smoothstep(soft, -soft, past); let fold = exp(-sq(past / max(0.022, soft))) * min(1.0, 0.022 / soft); // 손에서는 a.y가 손톱 테두리까지의 거리다(cm). nail 손톱, fold 손톱을 두른 골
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
  var beardD = 0.0; if (isHead) { let d = i.a.z * sk.beard.w; let hair = cell3(rp * 1150.0 + 3.0); let dot1 = smoothstep(0.42, 0.16, hair.x); beardD = d * mix(0.42, dot1 * 0.95, det); alb = mix(alb, sk.beard.rgb * 0.8 + sk.tone.rgb * 0.10, beardD * 0.80); let sc = i.a.w; alb = mix(alb, sk.beard.rgb * 0.7 + alb * 0.14, sc * 0.82); } else { alb = mix(alb, min(alb * 1.24 + vec3f(0.035, 0.012, 0.010), vec3f(0.8)), nail * 0.8) * (1.0 - fold * vec3f(0.30, 0.46, 0.48)); }
  let screen = readAO(px); let ao = min(i.ao, screen.x) * (1.0 - select(0.0, 0.55 * i.a.w, isHead)) * (1.0 - 0.7 * slit); let oil = i.b.z + 0.05; let rough = clamp(sk.tone.w - 0.14 * oil + 0.10 * (1.0 - det) + 0.12 * beardD - 0.09 * lip - 0.22 * nail, 0.2, 0.9);
  return flesh(Flesh(i.wp, n0, n, v, alb, rough, 0.028, ao, screen.y, i.b.x * 24.0, mix(0.75, 1.0, pore), 1.0 - 0.5 * beardD, 1.0, px));
}
