// 손과 몸의 살. 모공과 붉은 기, 손톱, 번진 빛을 다룬다. 얼굴은 face.wgsl이 그린다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { tone: vec4f, look: vec4f, eye: vec4f }; // tone 살색·거칠기, look: x 붉은 기 y 나이 z 때 w 사람마다 다른 수, eye: gaze.wgsl이 읽는다
@group(1) @binding(1) var<uniform> sk: Skin;
//!include skinning
//!include flesh
/** 손등에 나이가 새긴 높이(m). x 마디의 굵은 주름과 잔주름, y 손등에 도드라진 핏줄, z 마디 주름의 골(0~1). p는 쉬는 자세의 자리, back 손등 쪽, knob 손마디 가까이 */
fn agedH(p: vec3f, back: f32, knob: f32) -> vec3f {
  let s = sign(p.x); let u = dot(p, vec3f(0.342 * s, -0.940, 0.0)); let q = vec3f(p.x * s, u, p.z) + sk.look.w; // 팔은 쉬는 자세에서 20도 벌어져 있다. u는 손끝 쪽으로 간 거리
  let w = vnoise(q * vec3f(260.0, 130.0, 260.0)) * 2.6; let crease = exp(-sq(sin(u * 760.0 + w) / 0.42)) * knob * smoothstep(-0.1, 0.5, back); let crepe = vnoise(vec3f(q.x * 420.0, u * 1500.0 + w, q.z * 420.0));
  let a = abs(vnoise(vec3f(q.x * 20.0 + 3.0, u * 24.0, q.z * 105.0 + 1.6 * vnoise(q * 60.0) + 9.0 * s)) - 0.5) * 2.0; let vein = smoothstep(0.48, 0.0, a) * (1.0 - knob) * smoothstep(0.30, 0.75, back);
  return vec3f(crepe * 0.00013 - crease * 0.00042, vein * 0.00036, crease);
}
@vertex fn vs(v: In) -> V2F { return skinVertex(v); }
@fragment fn fsPre(i: V2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> Out {
  let n0 = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp); let rp = i.rp; let rn = normalize(i.rn); let px = i.clip.xy;
  let past = (0.5 - i.a.y) * 0.5; let soft = max(fwidth(past), 0.008); let nail = smoothstep(soft, -soft, past); let fold = exp(-sq(past / max(0.022, soft))) * min(1.0, 0.022 / soft); // a.y는 손톱 테두리까지의 거리다(cm). nail 손톱, fold 손톱을 두른 골
  // 잔결은 가까이서만 보인다. 멀면 거칠기로 바꾼다.
  let fw = length(fwidth(rp)); let det = saturate(1.3 - fw * 1000.0); var bump = vec3f(0.0); var pore = 0.5;
  if (det > 0.0) { let e = 0.00022; pore = poreH(rp); let g = vec3f(poreH(rp + vec3f(e, 0.0, 0.0)), poreH(rp + vec3f(0.0, e, 0.0)), poreH(rp + vec3f(0.0, 0.0, e))) - pore; bump = -(g - rn * dot(g, rn)) * 0.64 * det; }
  let old = smoothstep(0.35, 1.0, sk.look.y); let line = max(old, 0.6 * smoothstep(0.0, 0.3, sk.look.y)); let back = rn.x * sign(rp.x); let knob = smoothstep(0.16, 0.46, (i.a.x - 0.25) * 2.0) * smoothstep(0.08, 0.24, past); // 손마디는 뼈마디에서 잰 값이라 살갗에서는 0.5를 넘지 않는다. 마디 주름(line)은 젊어도 있고, 핏줄과 검버섯(old)은 나이 들어야 드러난다
  let seen = saturate(1.6 - fw * 420.0); var aged = vec3f(0.0);
  if (line * seen > 0.0) { let e = 0.0003; aged = agedH(rp, back, knob); let gx = (agedH(rp + vec3f(e, 0.0, 0.0), back, knob) - aged) / e; let gy = (agedH(rp + vec3f(0.0, e, 0.0), back, knob) - aged) / e; let gz = (agedH(rp + vec3f(0.0, 0.0, e), back, knob) - aged) / e;
    let g = vec3f(gx.x, gy.x, gz.x) * det * line + vec3f(gx.y, gy.y, gz.y) * old; bump -= (g - rn * dot(g, rn)) * seen; }
  let und = vec3f(vnoise(rp * 160.0), vnoise(rp * 160.0 + 31.0), vnoise(rp * 160.0 + 67.0)) - 0.5; let rnb = normalize(rn + bump + (und - rn * dot(und, rn)) * (0.05 + 0.07 * sk.look.y)); let n = normalize(toWorld(rnb, rn, n0));
  // 살색. 피가 비치는 곳은 붉다.
  let mott = fbm3(rp * 85.0, 4) - 0.5; let mott2 = fbm3(rp * 26.0 + 5.0, 3) - 0.5; var alb = sk.tone.rgb * (1.0 + 0.26 * mott + 0.20 * mott2); let red = saturate(i.a.x * sk.look.x + (mott * 0.45 + mott2 * 0.35) * sk.look.x);
  alb = mix(alb, alb * vec3f(1.12, 0.66, 0.60), red * 0.78); let dot0 = cell3(rp * 230.0 + 7.0); let fr = smoothstep(0.34, 0.10, dot0.x) * smoothstep(0.55, 1.0, dot0.z) * smoothstep(0.40, 0.62, vnoise(rp * 45.0 + 3.0)); alb *= 1.0 - fr * vec3f(0.07, 0.15, 0.20); alb *= 1.0 - (1.0 - pore) * det * vec3f(0.05, 0.09, 0.11); // 주근깨와 모공의 그늘
  let spot = cell3(rp * 120.0 + (vec3f(vnoise(rp * 420.0), vnoise(rp * 420.0 + 9.0), vnoise(rp * 420.0 + 17.0)) - 0.5) * 0.7 + 21.0 + sk.look.w); let blot = smoothstep(0.50, 0.12, spot.x + 0.5 * mott + 0.35 * (1.0 - spot.z)) * smoothstep(0.55, 0.85, spot.z) * smoothstep(0.0, 0.5, back); alb *= 1.0 - old * (blot * vec3f(0.30, 0.38, 0.42) + saturate(aged.y / 0.00036) * vec3f(0.13, 0.07, 0.02)) - line * aged.z * vec3f(0.16, 0.26, 0.30); // 검버섯, 비치는 핏줄, 마디 주름의 골
  let grime = smoothstep(0.52, 0.78, fbm3(rp * 34.0 + 11.0, 4)); alb *= 1.0 - grime * sk.look.z * vec3f(0.30, 0.36, 0.42);
  alb = mix(alb, min(alb * 1.24 + vec3f(0.035, 0.012, 0.010), vec3f(0.8)), nail * 0.8) * (1.0 - fold * vec3f(0.30, 0.46, 0.48));
  let screen = readAO(px); let ao = min(i.ao, screen.x); let oil = i.b.z + 0.05; let rough = clamp(sk.tone.w - 0.14 * oil + 0.10 * (1.0 - det) + 0.10 * line - 0.22 * nail, 0.2, 0.9);
  return flesh(Flesh(i.wp, n0, n, v, alb, rough, 0.028, ao, screen.y, i.b.x * 24.0, mix(0.75, 1.0, pore), 1.0, 1.0, px));
}
