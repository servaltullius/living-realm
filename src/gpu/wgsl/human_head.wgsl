// 얼굴과 머리. 단위는 cm, 원점은 두 눈 높이의 귀 자리 한가운데다. 앞이 +z, 왼쪽이 +x.
// 큰 덩어리는 높이마다의 단면 곡선으로, 살의 굴곡은 부드러운 언덕(mound)으로, 코·입술·눈꺼풀·귀는 따로 빚는다.
// prm[0] 얼굴 폭, 얼굴 길이, 코 크기, 턱 폭  prm[1] 눈썹뼈, 볼살, 입술, 눈 크기  prm[2] 나이, 귀, 콧대, 턱끝  prm[3] 여성스러움, 살집, 근육
const EYE = vec3f(3.15, 0.0, 7.0);   // skeleton.js의 EYE와 같다
const EYE_R = 1.22;
const LIP_Y = -7.32;                 // 두 입술이 만나는 높이
const LIP_W = 2.55;                  // 입꼬리까지의 폭

fn mound(p: vec3f, c: vec3f, r: vec3f) -> f32 { let q = (p - c) / r; return exp(-dot(q, q)); }
/** 높이 -13에서 3.5까지 1.5마다 적은 값 열둘을 매끈하게 잇는다. */
fn alongFace(y: f32, t: array<f32, 12>) -> f32 {
  var v = t; let x = clamp((y + 13.0) / 1.5, 0.0, 10.999); let i = i32(x); let f = x - f32(i);
  let a = v[max(i - 1, 0)]; let b = v[i]; let c = v[i + 1]; let d = v[min(i + 2, 11)];
  return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
}
/** 눈이 열린 자리. x는 위 눈꺼풀까지, y는 아래 눈꺼풀까지의 높이(cm). */
fn lidCurve(x: f32) -> vec2f {
  let t = saturate((x - (EYE.x - 1.52)) / 3.0); let base = mix(-0.20, 0.08 + 0.12 * prm[3].x, t); let o = prm[1].w; // 여자는 눈꼬리가 조금 더 올라간다
  // 위는 안쪽 5분의 2쯤에서, 아래는 바깥쪽에서 가장 많이 열린다. 양 끝에서는 만난다.
  let up = 1.0 - pow(abs(select((t - 0.42) / 0.58, (0.42 - t) / 0.42, t < 0.42)), 2.1); let lo = 1.0 - pow(abs(select((t - 0.60) / 0.40, (0.60 - t) / 0.60, t < 0.60)), 2.2);
  return vec2f(base + 0.56 * o * max(up, 0.0), base - mix(0.46, 0.57, prm[3].x) * mix(1.0, o, 0.5) * max(lo, 0.0));
}

fn earSDF(s: vec3f) -> f32 {
  // u 앞, v 위, w 바깥. 머리 옆면에서 25도쯤 벌어지고 뒤로 10도 눕는다.
  var e = (s - vec3f(7.0, -1.0, -0.9)) / prm[2].y; e = rotY(e, 0.44); e = rotX(e, -0.17); let u = e.z; let v = e.y; let w = e.x;
  let bowl = 0.10 * (u * u) + 0.03 * v * v;
  // 귀 판. 위가 넓고 아래가 좁은 달걀꼴
  let hw = 1.62 + 0.13 * v - 0.030 * v * v; let k = length(vec2f((u + 0.18) / max(hw, 0.4), (v - 0.10) / 2.95));
  var d = smax((k - 1.0) * 1.7, abs(w - bowl) - 0.17, 0.22);
  // 바깥 테두리(귓바퀴)
  var H = array<vec2f, 10>(vec2f(0.70, 0.10), vec2f(1.10, 0.95), vec2f(0.98, 2.05), vec2f(0.30, 2.80), vec2f(-0.62, 2.82), vec2f(-1.42, 2.15), vec2f(-1.80, 1.05), vec2f(-1.76, -0.15), vec2f(-1.42, -1.30), vec2f(-0.92, -2.25));
  var hx = 9.0; for (var i = 0; i < 9; i++) { let a = vec3f(H[i], 0.12 + 0.30 * sin(f32(i) / 9.0 * 3.0)); let b = vec3f(H[i + 1], 0.12 + 0.30 * sin(f32(i + 1) / 9.0 * 3.0)); let r = mix(0.17, 0.30, sin(saturate(f32(i) / 8.0) * 3.14)) ; hx = smin(hx, sdSeg(vec3f(u, v, w - bowl), a, b).x - r, 0.12); }
  d = smin(d, hx, 0.20);
  // 안쪽 테두리(대륜)와 그 위의 두 갈래
  let q = vec3f(u, v, w - bowl); var ah = sdSeg(q, vec3f(-0.75, 1.25, 0.18), vec3f(-1.00, 0.10, 0.26)).x - 0.27; ah = smin(ah, sdSeg(q, vec3f(-1.00, 0.10, 0.26), vec3f(-0.62, -1.15, 0.26)).x - 0.27, 0.2); ah = smin(ah, sdSeg(q, vec3f(-0.75, 1.25, 0.18), vec3f(0.35, 1.45, 0.04)).x - 0.17, 0.25); ah = smin(ah, sdSeg(q, vec3f(-0.75, 1.25, 0.18), vec3f(-0.45, 2.15, 0.04)).x - 0.18, 0.25); ah = smin(ah, sdSeg(q, vec3f(-0.62, -1.15, 0.26), vec3f(0.10, -1.50, 0.26)).x - 0.24, 0.2);
  d = smin(d, ah, 0.22);
  // 귓구멍 둘레의 오목한 곳, 앞의 작은 돌기, 귓불
  d = smax(d, -sdEll(q - vec3f(0.10, -0.30, 0.30), vec3f(0.72, 1.00, 0.42)), 0.18); d = smin(d, sdEll(q - vec3f(0.92, -0.45, 0.22), vec3f(0.26, 0.50, 0.30)), 0.22);
  d = smin(d, sdEll(q - vec3f(-0.05, -2.20, 0.08), vec3f(0.66, 0.60, 0.27)), 0.35);
  return d * prm[2].y;
}
fn noseSDF(c: vec3f, s: vec3f) -> f32 {
  let g = prm[3].x; let ns = prm[0].z; let nb = prm[2].z; let t = saturate((0.6 - c.y) / 4.6);
  // 콧등의 옆모습과 뺨에 닿는 자리. 둘을 잇는 비탈이 코의 옆면이다.
  let up = 0.25 * g; let ridge = 8.62 + 2.78 * t + 0.40 * nb * sin(saturate(t * 1.15) * 3.1416) * (1.0 - 0.4 * g) - 0.18 * g * t; let half = (mix(0.92, 1.72, smoothstep(0.0, 1.0, t)) + 0.30 * smoothstep(0.25, 0.0, t)) * mix(1.0, ns, 0.6); let foot = mix(7.55, 8.50, t);
  let nrm = normalize(vec2f(ridge - foot, half)); var n = dot(vec2f(s.x - half, c.z - foot), nrm); n = smax(n, c.z - ridge + 0.16, 0.42); n = smax(n, c.y - 1.6, 1.4); n = smax(n, dot(vec2f(c.y + 4.72 - up, c.z - 10.4), normalize(vec2f(-1.0, 0.42))), 0.5);
  // 코끝, 콧방울, 콧기둥
  n = smin(n, sdEll(s - vec3f(0.24 * ns * (1.0 - 0.45 * g), -4.02 + up, 10.42), vec3f(0.62, 0.60, 0.64) * ns), mix(0.80, 0.90, g));
  let al = rotY(s - vec3f(mix(1.02, 0.90, g) * ns, -4.36 + 0.6 * up, 9.46), -0.50); n = smin(n, sdEll(al, vec3f(0.42, 0.62 - 0.08 * g, 1.10) * ns), mix(0.50, 0.95, g));
  n = smin(n, sdSeg(c, vec3f(0.0, -4.42 + up, 10.55), vec3f(0.0, -5.15, 9.40)).x - 0.27, 0.36); return n;
}
fn neckSDF(c: vec3f, s: vec3f) -> f32 {
  let g = prm[3].x; let f = prm[3].y; let m = prm[3].z; var d = sdCone(c, vec3f(0.0, -5.0, -2.4), vec3f(0.0, -22.0, -4.6), 5.35 - g * 1.0 + f * 0.6, 6.2 - g * 1.3 + f * 0.6);
  d = smin(d, sdSeg(s, vec3f(6.0, -20.5, -6.4), vec3f(2.4, -7.0, -6.4)).x - mix(2.2, 1.4, saturate((s.y + 20.0) / 12.0)), 3.0);
  // 귀 뒤에서 빗장뼈 사이로 내려오는 힘줄, 울대, 목 아래 오목
  let scm = sdSeg(s, vec3f(5.5, -5.0, -2.2), vec3f(1.2, -21.0, 1.9)); d -= (0.30 + 0.20 * m - 0.22 * g) * exp(-sq(max(scm.x - 0.4, 0.0) / 1.1)) * smoothstep(0.0, 0.2, scm.y);
  d -= (0.62 - 0.55 * g) * mound(c, vec3f(0.0, -13.8, 3.2), vec3f(0.95, 1.5, 1.8)); d -= 0.2 * mound(c, vec3f(0.0, -16.2, 2.2), vec3f(1.6, 1.2, 2.0)); d += 0.8 * mound(c, vec3f(0.0, -21.0, 2.2), vec3f(1.3, 1.6, 2.0)); return d;
}
/** 눈·코·입을 뺀 얼굴의 바탕. */
fn faceBase(c: vec3f, s: vec3f) -> f32 {
  let g = prm[3].x; let age = prm[2].x; let fat = prm[1].y + prm[3].y; let br = prm[1].x; let jw = prm[0].w; let ch = prm[2].w; let y = c.y;
  var d = smin(sdEll(c - vec3f(0.0, 3.9, -1.3), vec3f(7.55, 7.7, 9.7)), sdEll(c - vec3f(0.0, 3.7, 2.1), vec3f(6.65, 5.9, 6.55)), 2.4); d = smin(d, sdEll(c - vec3f(0.0, -0.8, -4.4), vec3f(6.1, 5.8, 5.9)), 2.5);
  let front = alongFace(y, array<f32, 12>(5.2, 7.75, 8.85, 8.80, 9.20, 9.25, 8.90, 8.45, 8.10, 8.15, 8.55, 8.70)); let zc = alongFace(y, array<f32, 12>(3.2, 2.9, 2.3, 1.7, 1.3, 1.2, 1.2, 1.2, 1.2, 1.2, 1.2, 1.2));
  let wide = alongFace(y, array<f32, 12>(1.6, 2.85, 4.15, 5.10, 5.65, 6.00, 6.35, 6.65, 6.72, 6.68, 6.66, 6.80)) * mix(1.0, jw, smoothstep(-3.0, -7.5, y)) * (1.0 - 0.03 * g * smoothstep(-4.0, -10.0, y));
  let r = vec2f(wide, select(5.5, front - zc, c.z > zc)); let v = vec2f(c.x, c.z - zc); let k0 = length(v / r); let k1 = length(v / (r * r)); var f = k0 * (k0 - 1.0) / max(k1, 1e-4);
  f = smax(f, dot(vec2f(y + 11.55 + 0.25 * g, c.z - 7.2), vec2f(-0.863, -0.505)), 2.2); f = smax(f, y - 4.0, 3.0); d = smin(d, f, 2.2);
  // 뼈가 드러나는 곳
  d -= (0.30 + 0.34 * br) * (1.0 - 0.75 * g) * mound(s, vec3f(2.5, 1.75, 8.1), vec3f(2.1, 0.85, 2.2)); d -= (0.32 + 0.12 * br) * (1.0 - 0.4 * g) * mound(s, vec3f(4.75, 1.45, 6.6), vec3f(1.15, 1.0, 1.7)); d -= (0.26 + 0.16 * br) * (1.0 - 0.7 * g) * mound(c, vec3f(0.0, 1.75, 8.9), vec3f(1.15, 0.95, 1.6)); d -= 0.14 * mound(s, vec3f(2.5, 5.0, 7.6), vec3f(1.9, 1.6, 2.2));
  d += 0.55 * mound(s, vec3f(6.9, 2.4, 4.6), vec3f(2.0, 2.4, 2.4)); d -= 0.38 * (1.0 - 0.25 * g) * mound(s, vec3f(5.0, -2.05 - 0.35 * g, 6.2), vec3f(1.9 + 0.5 * g, 1.05 + 0.75 * g, 2.4 + 0.6 * g)); d -= 0.34 * (1.0 - 0.35 * g) * mound(s, vec3f(6.8, -1.5 - 0.3 * g, 2.8), vec3f(1.3 + 0.3 * g, 0.8 + 0.8 * g, 2.6)); d -= (0.30 * jw - 0.1 * g) * mound(s, vec3f(5.5, -6.4, 1.6), vec3f(1.6, 2.2, 2.2));
  // 위: 여자는 광대가 넓고 완만하다. 아래: 앞볼, 볼 아래 꺼짐, 눈 밑, 입 둘레, 턱끝
  d -= (0.26 + 0.35 * fat + 0.08 * g) * mound(s, vec3f(3.25 + 0.25 * g, -2.9, 7.9), vec3f(1.5 + 0.5 * g, 1.35 + 0.35 * g, 1.8 + 0.5 * g)); d += (0.42 - 0.75 * fat - 0.22 * g) * mound(s, vec3f(4.9, -5.3, 5.7), vec3f(1.6, 1.9, 2.4)); d += (0.12 * (1.0 - 0.7 * g) + 0.22 * age) * mound(s, vec3f(2.35, -1.55, 8.0), vec3f(1.15, 0.45, 1.6));
  d -= 0.30 * mound(c, vec3f(0.0, -7.2, 8.8), vec3f(2.7, 2.1, 3.0)); d += 0.28 * (1.0 - 0.55 * g) * mound(s, vec3f(LIP_W + 0.22, LIP_Y - 0.12, 8.2), vec3f(0.42, 0.62, 1.0)); d -= 0.16 * (1.0 - 0.75 * g) * mound(s, vec3f(3.35, LIP_Y + 0.1, 7.6), vec3f(0.6, 1.1, 1.2)); d += 0.34 * mound(c, vec3f(0.0, -9.10, 9.2), vec3f(1.9, 0.50, 1.6));
  d -= (0.22 + 0.42 * ch) * (1.0 - 0.4 * g) * mound(s, vec3f(0.62 * (1.0 - g), -10.4, 8.7), vec3f(1.15, 0.95, 1.8)); d += 0.10 * (1.0 - g) * mound(c, vec3f(0.0, -10.6, 9.3), vec3f(0.24, 0.6, 1.0)) * ch;
  // 팔자 주름은 코 옆에서 입꼬리 바깥으로 내려온다. 바깥쪽 살이 조금 더 나온다.
  let nl = sdSeg(vec3f(s.xy, 0.0), vec3f(1.95, -4.75, 0.0), vec3f(3.15, -7.5, 0.0)); let zf = smoothstep(6.0, 7.5, c.z); let sideOf = (s.x - 1.95) * 0.917 + (c.y + 4.75) * 0.40; let fade = smoothstep(0.0, 0.18, nl.y) * smoothstep(1.0, 0.7, nl.y); d += (0.07 + 0.20 * age) * exp(-sq(nl.x / 0.34)) * zf * (0.4 + 0.6 * fade); d -= (0.05 + 0.10 * age) * exp(-sq((sideOf - 0.55) / 0.5)) * zf * smoothstep(-4.0, -5.2, c.y) * smoothstep(-8.2, -7.0, c.y);
  // 눈구멍. 코 쪽 구석이 가장 깊다.
  d += 0.52 * mound(s, vec3f(1.62, 0.05, 8.0), vec3f(0.62, 0.95, 1.8)); d += 0.30 * mound(s, vec3f(3.1, 0.35, 7.9), vec3f(1.7, 0.62, 1.8)); d += 0.10 * mound(s, vec3f(4.0, -1.35, 7.3), vec3f(1.5, 0.6, 1.6)); return d;
}
/** 사람마다 다른 얼굴 폭과 길이, 입매를 본보기 얼굴의 자리로 되돌린다. 모양과 살색이 함께 이 자리를 쓴다. 눈알은 크기가 같으므로 눈 둘레는 그대로 둔다. */
fn faceSpace(c0: vec3f) -> vec3f {
  // 사람 얼굴은 좌우가 꼭 같지 않다. 아주 조금 비튼다.
  var c = c0; let g = prm[3].x; let fz = smoothstep(4.0, 9.0, c.z); c.x += 0.05 * sin(c.y * 0.42 + 1.0) * fz; c.y += 0.012 * c.x * fz; let far = smoothstep(1.7, 4.2, length(vec3f(abs(c0.x), c0.yz) - EYE));
  c.y = mix(c.y, c.y / prm[0].y, smoothstep(2.0, -4.0, c.y) * far); c.x /= mix(1.0, prm[0].x, smoothstep(5.0, 0.0, c.y) * far);
  c.y -= 0.50 * g * smoothstep(-4.9, -6.3, c.y); let sx = sq(c.x / LIP_W); c.y -= prm[3].w * 1.12 * sx / (1.0 + 0.12 * sx * sx) * exp(-sq((c.y - LIP_Y) / 1.3)) * fz; return c; // 여자는 인중이 짧다. 입꼬리는 조금 올라간다
}
fn headSDF(c0: vec3f) -> f32 {
  let c = faceSpace(c0); let s = vec3f(abs(c.x), c.y, c.z); let g = prm[3].x; let age = prm[2].x;
  var d = faceBase(c, s); d += (vnoise(c * 0.8 + 4.0) - 0.5) * 0.07 * (1.0 - 0.8 * g); let ns = prm[0].z; let up = 0.15 * g;
  if (c.z > 5.0) {
    d = smin(d, noseSDF(c, s), 0.50);
    // 콧방울 위의 골과 콧구멍
    let ag = length((s - vec3f(1.10 * ns, -4.42 + up, 9.45)) / vec3f(0.64 * ns, 0.82, 1.50)); d += (0.07 - 0.045 * g) * exp(-sq((ag - 1.0) / 0.15)) * smoothstep(0.85, 1.35, s.x + 0.5 * (c.y + 4.4)) * smoothstep(-5.0, -4.3, c.y);
    d = smax(d, -sdEll(rotY(rotX(s - vec3f(0.58 * ns, -5.00 + up, 9.86), 0.45), -0.36), vec3f(0.25, 0.42, 0.62) * ns), 0.22);
    d += 0.13 * exp(-sq(c.x / 0.30)) * smoothstep(-5.0, -5.5, c.y) * smoothstep(-6.75, -6.2, c.y); d -= 0.05 * exp(-sq((s.x - 0.52) / 0.26)) * smoothstep(-5.0, -5.6, c.y) * smoothstep(-7.0, -6.4, c.y); // 인중
    // 입술
    let lf = prm[1].z; var ul = sdCone(s, vec3f(0.0, LIP_Y + 0.33, 9.36), vec3f(0.62, LIP_Y + 0.42, 9.26), (0.30 + 0.05 * g) * lf, (0.32 + 0.06 * g) * lf); ul = smin(ul, sdCone(s, vec3f(0.62, LIP_Y + 0.42, 9.26), vec3f(1.65, LIP_Y + 0.18, 8.70), 0.32 * lf, 0.21 * lf), 0.2); ul = smin(ul, sdCone(s, vec3f(1.65, LIP_Y + 0.18, 8.70), vec3f(LIP_W, LIP_Y - 0.03, 7.95), 0.21 * lf, 0.07), 0.2);
    var ll = sdCone(s, vec3f(0.0, LIP_Y - 0.46, 9.14), vec3f(0.85, LIP_Y - 0.43, 8.98), 0.44 * lf, 0.41 * lf); ll = smin(ll, sdCone(s, vec3f(0.85, LIP_Y - 0.43, 8.98), vec3f(1.80, LIP_Y - 0.20, 8.45), 0.41 * lf, 0.22 * lf), 0.2); ll = smin(ll, sdCone(s, vec3f(1.80, LIP_Y - 0.20, 8.45), vec3f(LIP_W, LIP_Y - 0.03, 7.95), 0.22 * lf, 0.07), 0.2);
    let du = smin(d, ul, 0.36); let dl = smin(d, ll, 0.40); let seam = LIP_Y - 0.06 * cos(s.x * 1.7) + 0.015 * s.x; d = smin(select(dl, du, c.y > seam), min(du, dl), 0.05); // 입술 사이의 틈은 그물보다 가늘어 살결에서 선으로 그린다(human_mesh.wgsl의 b.w)
    // 눈꺼풀. 눈알을 덮는 얇은 껍질을 붙이고 눈이 열린 자리를 튼다. 위는 살이 접혀 쌍꺼풀 선이 생긴다.
    let ep = s - EYE; let le = length(ep); let cv = lidCurve(s.x); d -= (0.27 + 0.16 * age) * (1.0 - 0.5 * g) * mound(s, vec3f(3.65, 1.02, 7.9), vec3f(1.35, 0.42, 1.3)); d = smin(d, le - (EYE_R + 0.20), mix(0.75 + 0.55 * g, 0.24, smoothstep(-0.3, 0.45, s.y - 0.05 * abs(ep.x)))); d -= 0.10 * age * mound(s, vec3f(3.0, -1.12, 8.0), vec3f(1.1, 0.30, 1.0));
    let open = smax(s.y - cv.x, cv.y - s.y, 0.03); let inX = max(EYE.x - 1.54 - s.x, s.x - (EYE.x + 1.50)); d = smax(d, -max(max(open, inX), EYE.z - s.z), 0.06); d = max(d, -(le - (EYE_R + 0.012)));
    d = smin(d, length((s - vec3f(EYE.x - 1.34, -0.17, 7.56)) * vec3f(1.0, 1.2, 1.0)) - 0.25, 0.10); // 눈물 언덕. 눈알과 눈구석 사이를 메운다
  }
  if (s.x > 4.0) { d = smin(d, earSDF(s), 0.30); } d = smin(d, neckSDF(c, s), 1.5);
  // 나이 든 이마와 눈가의 주름
  if (age > 0.05) { let fw = smoothstep(2.6, 3.4, c.y) * smoothstep(7.0, 5.6, c.y) * smoothstep(5.0, 3.0, s.x) * smoothstep(5.0, 7.0, c.z); d += fw * age * 0.040 * pow(0.5 + 0.5 * sin(c.y * 6.0 + 0.5 * sin(c.x * 1.1) + 1.1 * sin(c.x * 0.35)), 5.0);
    let cf = smoothstep(4.7, 5.1, s.x) * smoothstep(6.4, 5.5, s.x) * smoothstep(1.2, 0.5, abs(s.y + 0.1)); d += cf * age * 0.030 * pow(0.5 + 0.5 * sin(atan2(s.y + 0.1, s.x - 4.0) * 13.0), 4.0);
    d += age * 0.10 * exp(-sq((s.x - 0.62 - 0.12 * (c.y - 1.6)) / 0.13)) * smoothstep(0.7, 1.2, c.y) * smoothstep(2.7, 1.9, c.y) * smoothstep(6.0, 7.5, c.z); }
  return d;
}
