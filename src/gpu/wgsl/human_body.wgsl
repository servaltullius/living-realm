// 목 아래의 몸, 손, 옷. 단위는 cm, 원점은 두 발 사이 땅이다. 팔을 20도 벌린 자세에서 만든다.
// 관절 자리 J는 skeleton.js가 넘겨준다(왼쪽 몸). s는 좌우를 접은 자리, side는 원래 쪽이다.
fn shoulderJ() -> vec3f { return J[0].xyz; }
fn elbowJ() -> vec3f { return J[1].xyz; }
fn wristJ() -> vec3f { return J[2].xyz; }
fn hipJ() -> vec3f { return J[3].xyz; }
fn kneeJ() -> vec3f { return J[4].xyz; }
fn ankleJ() -> vec3f { return J[5].xyz; }

// 한 사람만의 맨몸 치수. 차례는 body.js의 FORM과 같다. a: 갈비, 배, 가슴, 엉덩이  b: 엉덩이가 처진 길이, 허벅지, 종아리
fn torsoSDF(p: vec3f, s: vec3f) -> f32 {
  let g = prm[3].x; let f = prm[3].y; let m = prm[3].z; let a = prm[7]; let b = prm[8];
  var d = sdEll(p - vec3f(0.0, 126.0, -0.8), vec3f(15.6 - 1.9 * g, 19.0, 11.4 - 1.2 * g + a.x)); d = smin(d, sdEll(p - vec3f(0.0, 107.5, 0.4 + f * 1.8), vec3f(13.8 - 2.4 * g + f * 3.2, 14.0, 10.0 - 1.4 * g + f * 4.6 + a.y)), 6.0);
  d = smin(d, sdEll(p - vec3f(0.0, 95.5, -0.4), vec3f(16.0 + 1.0 * g + f * 1.6, 10.5, 11.0 + f * 1.5)), 6.0); d = smin(d, sdEll(s - vec3f(7.2, 92.0 - b.x, -5.5), vec3f(8.2, 8.6, 7.2) + a.w), 4.0);
  d = smin(d, sdEll(s - vec3f(7.2, 132.0 - 3.0 * g - prm[9].x, 5.4 + 1.3 * g + a.z), vec3f(8.0 - g, 6.6, 4.3 + 0.9 * g)), 5.5); d = smin(d, sdCone(s, vec3f(2.5, 149.8, -4.0), vec3f(16.0 - 1.6 * g, 143.3 - 1.1 * g, -2.2), 3.7 - 0.5 * g, 4.4 - 0.9 * g), 4.5);
  if (b.w > 0.0) { d = smin(d, sdEll(s - vec3f(5.5, 137.0, -4.0 - b.w), vec3f(7.5, 10.0, 5.0)), 5.0); }
  if (prm[9].y > 0.0) { d = smin(d, sdEll(p - vec3f(0.0, 141.0, prm[9].y - 4.0), vec3f(15.0, 8.5, 6.5)), 4.0); }
  d = smin(d, sdEll(s - vec3f(11.4 - 1.4 * g, 128.0, -4.5), vec3f(5.2, 12.0, 6.2)), 4.0); return d - m * 0.4;
}
fn armSDF(s: vec3f) -> f32 {
  let S = shoulderJ(); let E = elbowJ(); let W = wristJ(); let g = prm[3].x; let m = prm[3].z; let k = 1.0 - 0.17 * g + 0.10 * m; let low = 1.7 * (1.0 - g); // 남자의 어깨는 목에서 흘러내린 선보다 솟지 않는다
  var d = sdEll(rotZ(s - (S + vec3f(0.5, -2.8 - low, 0.0)), -0.30), vec3f(5.0, 6.9, 5.5) * k); d = smin(d, sdCone(s, S - vec3f(0.0, low, 0.0), E, 4.9 * k, 3.9 * k), 2.5); d = smin(d, sdEll(rotZ(s - mix(S, E, 0.56) - vec3f(0.0, 0.0, 1.0), -0.36), vec3f(4.3, 8.4, 4.4) * k), 2.5);
  let A = mix(E, W, 0.24); d = smin(d, sdCone(s, E, A, 3.9 * k, 4.15 * k), 2.0); d = smin(d, sdCone(s, A, W, 4.15 * k, 2.55 * k), 2.5); return d;
}
fn legSDF(s: vec3f) -> f32 {
  let H = hipJ(); let K = kneeJ(); let A = ankleJ(); let f = prm[3].y; let b = prm[8]; var d = sdCone(s, H + vec3f(0.4, -3.0, 0.0), K, 8.5 + f, 5.7); d = smin(d, sdEll(s - mix(H, K, 0.42) - vec3f(0.3 + b.y, 0.0, 1.6), vec3f(7.4, 16.0, 7.0)), 4.0);
  d = smin(d, sdCone(s, K, A, 5.3, 3.7), 2.5); d = smin(d, sdEll(s - mix(K, A, 0.30) - vec3f(0.2, 0.0, -2.0), vec3f(5.3 + b.z, 11.0, 5.2 + b.z)), 3.5); return d;
}

// ── 손 ────────────────────────────────────────────────────────────────
/** 손목을 원점으로 한 손 좌표. x 엄지 쪽, y 손끝 쪽, z 손바닥 쪽 */
fn handLocal(s: vec3f) -> vec3f { let q = s - wristJ(); return vec3f(dot(q, J[6].xyz), dot(q, J[7].xyz), dot(q, J[8].xyz)); }
fn fingerSDF(h: vec3f, i: i32) -> vec2f { // x 거리, y 손톱
  let a = J[9 + i * 4].xyz; let b = J[10 + i * 4].xyz; let c = J[11 + i * 4].xyz; let e = J[12 + i * 4].xyz; let r = J[9 + i * 4].w; var d = sdCone(h, a, b, r * 1.10, r * 0.98); d = smin(d, sdCone(h, b, c, r * 0.97, r * 0.90), 0.16); d = smin(d, sdCone(h, c, e, r * 0.90, r * 0.72), 0.14);
  let up = normalize(cross(cross(e - c, vec3f(0.0, 0.0, 1.0)), e - c)); // 손등 쪽의 반대
  let nb = select(vec3f(0.0, 0.0, -1.0), normalize(vec3f(0.66, 0.25, -0.71)), i == 0); let nd = normalize(nb - normalize(e - c) * dot(nb, normalize(e - c))); _ = up;
  d = smin(d, length(h - b - nd * r * 0.32) - r * 0.80, 0.25); d = smin(d, length(h - c - nd * r * 0.25) - r * 0.74, 0.2);
  for (var k = 0; k < 2; k++) { let j = select(c, b, k == 0); let ax = normalize(e - a); let t = dot(h - j, ax); d += 0.022 * exp(-t * t * 26.0) * (0.5 + 0.5 * cos(t * 21.0)) * smoothstep(0.0, 0.3, dot(h - j, nd)); }
  // 손톱은 살에 얹힌 얇은 판이다. 둘레를 가는 골로 파내면 그물의 한 칸(1.3mm)보다 가늘어 찢어진 구멍이 되므로, 모양은 살짝 도드라지게만 하고 테두리는 skin.wgsl이 y로 그린다
  let q = h - mix(c, e, 0.80); let ax = normalize(e - c); let sx = normalize(cross(ax, nd)); let o = abs(vec2f(dot(q, sx), dot(q, ax))) - vec2f(r * 0.56, r * 0.68) + r * 0.34; let nail = max(length(max(o, vec2f(0.0))) + min(max(o.x, o.y), 0.0) - r * 0.34, -dot(q, nd)); return vec2f(d - 0.035 * smoothstep(0.08, -0.08, nail), nail);
}
fn handSDF(s: vec3f) -> vec2f {
  let h = handLocal(s); let k = 1.0 - 0.13 * prm[3].x; var d = sdEll(h - vec3f(-0.1, 5.2, 0.15), vec3f(4.1 * k, 5.3, 1.45)); d = smin(d, sdCone(h, vec3f(0.0, -1.5, 0.0), vec3f(0.0, 2.6, 0.0), 2.35 * k, 2.35 * k), 1.6); d = smin(d, sdEll(rotZ(h - vec3f(2.3, 3.4, 0.9), 0.5), vec3f(1.55, 2.9, 1.45)), 1.1); d = smin(d, sdEll(h - vec3f(-2.4, 4.0, 0.8), vec3f(1.45, 3.5, 1.25)), 1.0);
  for (var i = 1; i < 5; i++) { d = smin(d, sdCone(h, vec3f(J[9 + i * 4].x * 0.35, 1.6, -0.55), J[9 + i * 4].xyz + vec3f(0.0, -0.3, -0.15), 0.62, 0.78), 0.7); d = smin(d, sdCone(h, vec3f(J[9 + i * 4].x * 0.3, 1.0, -1.18), J[9 + i * 4].xyz + vec3f(0.0, -0.4, -0.62), 0.12, 0.13), 0.35); }
  var nail = 9.0; for (var i = 0; i < 5; i++) { let f = fingerSDF(h, i); d = smin(d, f.x, select(0.34, 0.9, i == 0) * smoothstep(1.4, 0.0, length(h - J[9 + i * 4].xyz) - J[9 + i * 4].w * 1.6) + 0.02); nail = min(nail, f.y); }
  let A = normalize(elbowJ() - wristJ()); d = smin(d, sdCone(s, wristJ() + A * 1.0, wristJ() + A * 9.0, 2.45 * k, 3.1 * k), 1.6); let bare = prm[4].y - 6.0; if (bare > 3.0) { d = smin(d, max(armSDF(s) + 0.15, dot(s - wristJ(), A) - bare - 9.0), 1.2); } // 걷어 올린 소매 밖으로 나온 팔뚝
  return vec2f(d, nail);
}

/** 손가락 끝이 트인 가죽 장갑. 가운데 마디에서 잘리고 잘린 단이 도톰하다. 4 짙은 가죽 */
fn gloveSDF(s: vec3f) -> G {
  let h = handLocal(s); let d = handSDF(s).x; var near = 99.0; var cut = -9.0;
  for (var i = 0; i < 5; i++) { let a = J[9 + i * 4].xyz; let b = J[10 + i * 4].xyz; let c = J[11 + i * 4].xyz; let r = J[9 + i * 4].w; let f = min(sdCone(h, a, b, r, r), sdCone(h, b, c, r, r)); if (f < near) { near = f; let end = select(mix(b, c, 0.18), mix(b, c, 0.45), i == 0); cut = dot(h - end, normalize(c - b)); } }
  if (sdEll(h - vec3f(-0.1, 5.2, 0.15), vec3f(4.1, 5.3, 1.45)) < near) { cut = -9.0; } /* 손바닥은 곁을 지나는 엄지 때문에 트이지 않는다 */ let A = normalize(elbowJ() - wristJ()); let hem = exp(-sq((cut + 0.16) / 0.13)); let knuckle = vnoise(h * 1.7 + 4.0) - 0.5; return G(max(d - 0.15 - 0.07 * hem - 0.05 * knuckle, max(cut, dot(s - wristJ(), A) - 5.5)), 4.0);
}

// ── 맨몸 ──────────────────────────────────────────────────────────────
// 옷 밑의 뼈대로 쓰는 armSDF와 legSDF는 마디마다 이음매가 도톰하다. 살이 그대로 보일 때는 굵기가 매끈하게 이어지는 이 셋을 쓴다.
/** 맨팔. 축에서 잰 굵기를 어깨에서 손목까지 이어 준다. */
fn bareArmSDF(s: vec3f) -> f32 {
  let S = shoulderJ(); let E = elbowJ(); let W = wristJ(); let g = prm[3].x; let k = (1.0 + 0.10 * prm[3].z) * (1.2 - 0.2 * g); let u = sdSeg(s, S, E); let t = sdSeg(s, E, W);
  let up = u.x - k * (mix(4.35, 3.40, smoothstep(0.0, 1.0, u.y)) + 0.28 * exp(-sq((u.y - 0.50) / 0.24))); let to = (1.0 - t.y) * length(W - E); let cuff = (2.45 + 0.081 * (to - 1.0)) * (1.0 - 0.13 * g) - 0.05; // 손목에서 6cm까지는 손 그물의 팔뚝(handSDF) 바로 밑에 숨고, 거기서부터 천천히 제 굵기가 되어 이음매가 턱지지 않는다
  let low = t.x - mix(cuff, k * (mix(3.40, 2.30, smoothstep(0.12, 1.0, t.y)) + 0.52 * exp(-sq((t.y - 0.22) / 0.17))), smoothstep(6.0, 12.5, to));
  var d = smin(up, low, 0.7); d = smin(d, sdEll(rotZ(s - (S + vec3f(0.3, -3.2, 0.0)), -0.30), vec3f(4.3, 6.4, 4.7) * k), 2.0); return smin(d, sdEll(s - E - vec3f(0.3, 0.2, -2.3), vec3f(1.5, 2.0, 1.5)), 1.6);
}
/** 맨다리. 무릎에서 가늘어졌다가 종아리에서 다시 굵어진다. */
fn bareLegSDF(s: vec3f) -> f32 {
  let H = hipJ(); let K = kneeJ(); let A = ankleJ(); let f = prm[3].y; let b = prm[8]; var d = sdCone(s, H + vec3f(0.4, -3.0, 0.0), K, 8.5 + f, 5.35); d = smin(d, sdEll(s - mix(H, K, 0.42) - vec3f(0.3 + b.y, 0.0, 1.6), vec3f(7.4, 16.0, 7.0)), 4.0);
  d = smin(d, smin(sdCone(s, K, A, 5.05, 3.3), sdEll(s - mix(K, A, 0.30) - vec3f(0.2, 0.0, -2.0), vec3f(5.2 + b.z, 11.5, 5.1 + b.z)), 3.0), 1.2); return smin(d, sdEll(s - K - vec3f(0.0, 0.8, 3.4), vec3f(2.8, 3.4, 2.4)), 2.4); // 무릎뼈
}
/** 맨발. 원점은 발목 바로 밑 땅이고 z가 발끝 쪽, x의 음수가 다른 발 쪽이다. */
fn bareFootSDF(s: vec3f) -> f32 {
  let A = ankleJ(); let q = rotY(s - vec3f(A.x, 0.0, A.z), -0.10);
  var d = sdCone(q, vec3f(0.0, 8.6, -0.6), vec3f(0.0, 3.3, -2.5), 3.1, 3.25); d = smin(d, sdCone(q, vec3f(0.0, 3.1, -2.2), vec3f(0.3, 2.3, 9.5), 3.0, 2.2), 1.6); d = smin(d, sdCone(q, vec3f(0.0, 8.2, 0.4), vec3f(-0.4, 3.0, 9.8), 3.1, 2.2), 2.4); d = smin(d, sdEll(q - vec3f(0.5, 2.0, 10.8), vec3f(4.1, 1.9, 4.2)), 2.0); d = smin(d, min(length(q - vec3f(-2.7, 8.4, 0.0)), length(q - vec3f(2.7, 7.6, -0.8))) - 0.95, 1.3); // 복사뼈
  var toes = smin(sdCone(q, vec3f(-1.9, 1.9, 13.0), vec3f(-2.1, 1.9, 16.2), 1.35, 1.25), sdCone(q, vec3f(-2.1, 1.9, 16.2), vec3f(-2.0, 1.45, 18.4), 1.25, 1.10), 0.4);
  for (var i = 0; i < 4; i++) { let k = f32(i); let root = vec3f(0.25 + 1.30 * k, 2.1 - 0.12 * k, 13.4 - 0.30 * k - 0.30 * k * k); let r = 0.86 - 0.06 * k; let mid = root + vec3f(0.05 * k, 0.10, 2.7 - 0.25 * k); toes = smin(toes, smin(sdCone(q, root, mid, r, r * 0.92), sdCone(q, mid, mid + vec3f(0.0, -0.85, 1.6 - 0.15 * k), r * 0.92, r * 0.86), 0.3), 0.12); }
  d = smin(d, toes, 0.8); return smax(d, 0.15 - s.y, 0.5);
}
/** 속옷의 목선. 양수면 목과 가슴 위가 드러난 안쪽이다. 얼굴 그물의 살이 끝나는 자리(앞 141cm, 뒤 147cm)보다 높아야 그 끝이 천 밑에 숨는다. body.js의 neckline과 같은 셈이다. */
fn neckline(p: vec3f) -> f32 { return smin(dot(p - vec3f(0.0, 145.4, 0.0), vec3f(0.0, 0.963, 0.270)), 12.2 + 2.0 * max(p.y - 150.0, 0.0) - length(p.xz - vec2f(0.0, -1.0)), 5.0); }
/** 속옷의 팔 구멍. 양수면 어깨와 겨드랑이가 드러난 안쪽이다. */
fn armhole(s: vec3f) -> f32 { return 7.4 - 7.4 * length((s.xy - vec2f(20.4, 142.0)) / vec2f(7.4, 10.5)); }
/** 옷 없는 몸의 살갗. 손과 목은 저마다 따로 빚으므로 손목과 목선에서 그 그물 속으로 들어간다. 속옷에 가린 살은 얇게 깎아서 다리를 벌리거나 허리를 돌려도 천 밖으로 비치지 않게 한다. */
fn bareSDF(p: vec3f, s: vec3f) -> f32 {
  let W = wristJ(); let to = dot(s - W, normalize(elbowJ() - W)); let arm = max(bareArmSDF(s), 3.0 - to); var leg = bareLegSDF(s); if (s.y < 28.0) { leg = smin(leg, bareFootSDF(s), 2.2); }
  let hid = 0.9 * smoothstep(69.5, 72.5, p.y) * smoothstep(-1.0, -3.0, max(neckline(p), armhole(s))); let trunk = max(torsoSDF(p, s) + 0.7 * smoothstep(-0.6, 0.6, neckline(p)), p.y - 151.0); return smin(smin(trunk + hid, arm, 4.0 * clamp((p.y - 126.0) / 14.0, 0.2, 1.0)), leg + hid, 3.0);
}
/** 갑옷과 옷 밑에 늘 입는 짧은 바지. 2 바지 */
fn shortsSDF(p: vec3f, s: vec3f) -> G {
  let hem = 68.0 + 0.6 * sin(atan2(s.x - 9.0, p.z)); let n = vnoise(p * vec3f(0.16, 0.10, 0.16) + 40.0) - 0.5; let d = smin(bareLegSDF(s), max(torsoSDF(p, s), p.y - 103.0), 3.0) - 0.32 - 0.12 * n - 0.10 * exp(-sq((p.y - hem - 0.8) / 0.5)); return G(smax(max(d, p.y - 100.5), hem - p.y, 0.3), 2.0);
}

// ── 천의 주름 ───────────────────────────────────────────────────────────
/** 둥근 등과 좁은 골을 가진 주름 한 줄기. 0..1 */
fn crest(x: f32) -> f32 { let a = 0.5 + 0.5 * sin(x); return a * a * (0.35 + 0.65 * a); }
fn legFold(p: vec3f, s: vec3f, side: f32) -> f32 {
  let K = kneeJ(); let A = ankleJ(); let top = prm[4].x; let t = s.y; let ax = mix(K, A, saturate((K.y - t) / (K.y - A.y))); let th = atan2(s.x - ax.x, s.z - ax.z); let n = vnoise(vec3f(th * 0.9, t * 0.10, side * 7.0 + 3.0)) * 2.0 - 1.0; let n2 = vnoise(vec3f(th * 1.7, t * 0.21, side * 5.0 + 9.0)) * 2.0 - 1.0;
  let back = 0.5 - 0.5 * cos(th); let kz = exp(-sq((t - K.y + 1.0) / 6.5)); let bt = smoothstep(top + 14.0, top + 2.5, t); let hem = smoothstep(top + 6.0, top, t);
  var f = crest(t * 0.95 + 1.6 * sin(th + side) + n * 3.4) * 0.95 * kz * (0.35 + 0.9 * back); f += crest(t * 0.72 + 1.3 * sin(th * 2.0 + side * 2.0) + n * 4.2) * 0.95 * bt; f += crest(th * 2.6 + t * 0.10 + n * 3.2) * 0.42 * (1.0 - kz * 0.7); f += n2 * 0.22; return f + hem * 0.2;
}
fn sleeveFold(s: vec3f, side: f32) -> vec3f { // x 부풂, y 어깨부터의 길이, z 둘레 각
  let S = shoulderJ(); let E = elbowJ(); let W = wristJ(); let u = sdSeg(s, S, E); let f = sdSeg(s, E, W); let L1 = length(E - S); let upper = u.x < f.x; let l = select(L1 + f.y * length(W - E), u.y * L1, upper); let c = select(mix(E, W, f.y), mix(S, E, u.y), upper); let ax = select(normalize(W - E), normalize(E - S), upper); let q = s - c; let bx = normalize(cross(ax, vec3f(0.0, 0.0, 1.0))); let th = atan2(dot(q, bx), q.z);
  let n = vnoise(vec3f(th * 0.9 + 4.0, l * 0.11, side * 6.0 + 21.0)) * 2.0 - 1.0; let n2 = vnoise(vec3f(th * 1.8, l * 0.24, side * 4.0 + 33.0)) * 2.0 - 1.0; let front = 0.5 + 0.5 * cos(th - 0.3); let el = exp(-sq((l - L1 + 0.5) / 6.0)); let ga = smoothstep(L1 + 5.0, L1 + 13.0, l);
  var d = crest(l * 1.02 + 1.7 * sin(th - 0.4 + side) + n * 3.0) * 0.82 * el * (0.30 + 0.9 * front); d += crest(l * 1.18 + 1.2 * sin(th * 2.0 + side) + n * 3.6) * 0.78 * ga; d += crest(th * 2.2 - l * 0.16 + n * 3.0 + side) * 0.46 * smoothstep(2.0, 10.0, l) * (1.0 - el * 0.8) * (1.0 - ga * 0.7); d += n2 * 0.2 ; return vec3f(d, l, th);
}
// ── 옷 ────────────────────────────────────────────────────────────────
struct G { d: f32, m: f32 }; // 거리와 재질 번호
fn gmin(a: G, b: G) -> G { if (b.d < a.d) { return b; } return a; }
fn hollow(d: f32, t: f32) -> f32 { return max(d, -(d + t)); }

/** 조끼 없이 입은 윗도리의 주름. 허리띠 위로 불룩하게 넘치고, 띠에서 위로 주름이 서며, 겨드랑이에서 가슴과 등으로 당겨진다. */
fn shirtFold(p: vec3f, s: vec3f, n: f32) -> f32 {
  let th = atan2(p.x, p.z); let up = p.y - 103.0; let m = vnoise(vec3f(th * 2.2, p.y * 0.09, 17.0)) * 2.0 - 1.0; var f = 1.15 * exp(-sq((up - 4.0) / 3.4)); let tall = 7.0 + 7.0 * vnoise(vec3f(th * 3.1, 2.0, 5.0));
  f += crest(th * 8.5 + m * 2.4 + up * 0.03) * 1.25 * smoothstep(0.0, 2.5, up) * (1.0 - smoothstep(tall * 0.4, tall * 1.7, up)); let a = s.xy - vec2f(18.5, 131.0); let r = length(a);
  f += crest(atan2(a.y, -a.x) * 4.6 + m * 1.5 + r * 0.06) * 1.15 * smoothstep(1.5, 5.0, r) * (1.0 - smoothstep(7.0, 17.0, r)); f += crest(p.y * 0.34 + s.x * 0.22 * sign(p.x) + m * 3.4 + n * 2.0) * 0.70 * smoothstep(8.0, 14.0, up) * smoothstep(146.0, 136.0, p.y); return f;
}
/** 겉옷 저고리와 속옷 깃. 0 모직 1 아마포 */
fn tunicSDF(p: vec3f, s: vec3f, side: f32) -> G {
  let sf = sleeveFold(s, side); let L1 = length(elbowJ() - shoulderJ()); let L2 = length(wristJ() - elbowJ()); let l = sf.y; let end = L1 + L2 - prm[4].y; let loose = mix(0.55, 1.35, smoothstep(L1 - 4.0, end - 4.0, l)) - 1.35 * smoothstep(end - 5.5, end - 0.5, l);
  var arm = armSDF(s) - 0.35 - loose - sf.x; arm = max(arm, l - end - 0.4); let n = vnoise(p * vec3f(0.12, 0.05, 0.12) + 5.0) - 0.5; var body = torsoSDF(p, s) - 1.05 - n * 1.2; if (prm[5].x < 0.5) { body -= shirtFold(p, s, n); } body = smax(body, 96.5 - p.y, 1.0);
  var d = smin(body, arm, mix(0.9, 4.0, smoothstep(126.0, 140.0, p.y))); let wide = prm[3].x; let neck = 145.4 - (p.z + 3.0) * mix(0.36, 0.50, wide) - wide * 1.2; let open = p.y - neck - mix(0.005, 0.022, wide) * s.x * s.x - 3.2 * smoothstep(4.0, 9.5, s.x) * (1.0 - wide); d = max(d, open); if (open > -4.0 && s.x < 11.0) { d = max(d, -(d + 0.8)); }
  var g = G(d, select(0.0, 1.0, wide > 0.5 && open > -1.5)); if (wide > 0.5) { let hem = max(abs(open + 0.5 + 0.06 * crest(atan2(p.x, p.z) * 26.0)) - 0.42, abs(d + 0.25) - 0.42 - 0.12 * crest(atan2(p.x, p.z) * 26.0)); return gmin(g, G(hem, 1.0)); } // 속옷 깃. 앞이 트여 있다
  let nc = p - vec3f(0.0, 148.0, -3.2); let e = (p.y - 145.0); let rad = length(vec2f(nc.x, nc.z * 0.98)) - (6.9 - e * 0.10 + 0.35 * crest(atan2(nc.x, nc.z) * 5.0 + e * 0.5) * 0.4); let slit = 0.25 + saturate((p.y - 139.0) * 0.12) * 1.35; var col = max(abs(rad) - 0.46, abs(p.y - 146.6 + (p.z + 3.0) * 0.17) - 3.2); if (p.z > 0.0) { col = smax(col, slit - s.x, 0.2); }
  let chest = max(max(torsoSDF(p, s) - 0.55 - 0.3 * crest(p.x * 1.2 + p.y * 0.2), p.y - 146.0 - (p.z + 3.0) * -0.30), max(128.0 - p.y, s.x - 7.5)); return gmin(g, G(min(col, chest), 1.0));
}
/** 갑옷(armor/knight.js)의 무릎판과 그 띠가 바지를 누르는 정도. 0..1. 부푼 채로 두면 주름이 판을 뚫고 나온다. */
fn kneePress(s: vec3f) -> f32 {
  let K = kneeJ(); let th = atan2(s.x - K.x, s.z - K.z); let plate = smoothstep(-0.30, 0.12, cos(th)) * smoothstep(37.0, 40.0, s.y) * smoothstep(60.0, 56.5, s.y); let strap = smoothstep(3.0, 1.3, abs(s.y - 50.8)); return prm[4].z * max(plate, strap);
}
fn trouserSDF(p: vec3f, s: vec3f, side: f32) -> G {
  let top = prm[4].x; let snug = prm[4].w; /* 1이면 바지와 장화가 살에 붙는다 */ let bl = smoothstep(top + 16.0, top + 4.0, s.y) * (1.25 - 1.05 * snug) - smoothstep(top + 2.5, top - 1.5, s.y) * 1.6; let flat = 1.0 - 0.92 * kneePress(s); var d = legSDF(s) - 0.75 + 0.45 * snug - min(bl, bl * flat) - legFold(p, s, side) * flat * (1.0 - 0.6 * snug); d = smin(d, max(torsoSDF(p, s) - 0.7 + 0.4 * snug, p.y - 101.0), 3.0); d = max(d, top - 3.5 - s.y); return G(d, 2.0);
}
fn bootSDF(p: vec3f, s: vec3f, side: f32) -> G {
  let A = ankleJ(); let top = prm[4].x; let snug = prm[4].w; let q0 = s - vec3f(A.x, 0.0, A.z); let q = rotY(q0, -0.10); // 발끝이 조금 벌어진다
  var foot = sdEll(q - vec3f(0.0, 4.3, -2.9), vec3f(3.55, 4.6, 4.6)); foot = smin(foot, sdCone(q, vec3f(0.0, 8.2, -0.2), vec3f(0.25, 3.7, 10.2), 4.0, 3.1), 2.2); foot = smin(foot, sdEll(q - vec3f(0.35, 3.2, 11.6), vec3f(4.75, 2.75, 5.2)), 2.0); foot = smin(foot, sdEll(q - vec3f(0.55, 3.0, 16.2), vec3f(3.9, 2.35, 4.0)), 1.6);
  let ank = exp(-sq((s.y - 11.5) / 4.0)); let th = atan2(q.x, q.z); let nn = vnoise(vec3f(th, s.y * 0.2, side * 3.0 + 60.0)); var sh = legSDF(s) - 0.85 + 0.35 * snug - (0.9 - 0.55 * snug) * smoothstep(18.0, 30.0, s.y); sh = max(sh, s.y - top); sh = smin(sh, max(sdCone(s, A, vec3f(A.x, 22.0, A.z), 4.7 - snug, 5.0 - snug), s.y - top), 2.0);
  var up = smin(foot, sh, 3.0 - snug) - crest(s.y * 1.15 + 1.0 * cos(th) + nn * 3.2) * 0.42 * ank - 0.12 * (vnoise(p * 0.35 + 70.0) - 0.5); let sole2d = smin(length((q.xz - vec2f(0.0, -2.9)) / vec2f(3.9, 4.9)) - 1.0, length((q.xz - vec2f(0.45, 12.0)) / vec2f(5.1, 8.6)) - 1.0, 0.5) * 3.9; let waist = sole2d; up = smax(up, 1.1 - s.y, 0.5);
  var sole = smax(waist - 0.28, abs(s.y - 0.95) - 0.55, 0.25); sole = min(sole, smax(max(length((q.xz - vec2f(0.0, -3.0)) / vec2f(3.75, 4.4)) * 3.75 - 3.75, q.z - 0.6), abs(s.y - 0.6) - 0.62, 0.2)); var g = gmin(G(up, 3.0), G(sole, 4.0));
  if (prm[4].z > 0.5) { return g; } // 덮개와 띠를 갑옷(armor/knight.js)이 따로 빚는다
  let shaft = legSDF(s); let cuff = max(max(shaft - 2.24 - 0.25 * nn, 1.35 - shaft), abs(s.y - top + 3.2) - 3.4 - 0.5 * cos(th)); g = gmin(g, G(cuff, 4.0)); // 접은 목
  let skin = smin(foot, sh, 3.0); let st = max(max(skin - 0.66, -0.4 - skin), abs(dot(s - vec3f(0.0, 12.6, 0.0), normalize(vec3f(0.0, 1.0, -0.28)))) - 1.05); g = gmin(g, G(st, 4.0)); let bk = q - vec3f(4.9, 12.6, 0.6); let ring = max(sdBox(bk, vec3f(0.25, 1.35, 1.15), 0.15), -sdBox(bk, vec3f(1.0, 0.85, 0.65), 0.1)); return gmin(g, G(ring, 5.0));
}
/** 가죽 조끼, 허리띠, 팔토시, 주머니. 3 가죽 4 짙은 가죽 5 쇠. 치마를 입으면 조끼 밑단을 허리띠 안에 넣고, 작은 주머니를 골반 뒤쪽에 찬다. 앞이나 옆에 차면 들린 허벅지에 밀리고 팔에 걸린다. */
fn gearSDF(p: vec3f, s: vec3f, side: f32) -> G {
  let skirted = prm[6].y > 0.5; let b = torsoSDF(p, s); let n = vnoise(p * vec3f(0.10, 0.16, 0.10) + 80.0) - 0.5; let waistF = exp(-sq((p.y - 103.0) / 6.0)); var j = b - 2.15 - n * 0.7 - 0.5 * crest(p.y * 0.85 + n * 5.0 + s.x * 0.12) * waistF * smoothstep(3.0, 9.0, s.x) - 1.1 * smoothstep(99.0, 93.0, p.y);
  let fr2 = cos(p.x * 0.22); let S = shoulderJ(); let ah = length((s - (S + vec3f(1.6, -2.6, 0.4))) * vec3f(1.0, 0.80, 0.86)) - 7.3; j = smax(j, -max(ah, 12.0 - s.x), 0.5); let vz = saturate((p.z - 2.0) * 0.2); let neck = 145.6 - (p.z + 3.0) * 0.30 - vz * max(0.0, 9.5 - s.x * 2.6); j = smax(j, p.y - neck, 0.9); j = smax(j, select(92.6 + 1.0 * fr2, 100.4 + 0.08 * p.z, skirted) - p.y, 0.4); let front = select(9.0, abs(p.x) - 0.32 - saturate((100.0 - p.y) * 0.14) * 1.8, p.z > 0.0); j = smax(j, -front, 0.9); let side2 = select(9.0, abs(p.z + 1.0) - saturate((99.0 - p.y) * 0.16) * 1.3, s.x > 9.0); j = smax(j, -side2, 0.3); j = max(j, -(j + 0.55));
  // 가장자리의 덧댄 띠와 박음질
  var g = G(j, 3.0); let hemB = abs(p.y - 94.0 - 1.0 * fr2) - 0.8; let trim = max(b - 2.45 - n * 0.7 - 1.1 * smoothstep(99.0, 93.0, p.y), max(hemB, max(-front, -side2))); if (!skirted) { g = gmin(g, G(max(trim, -(trim + 0.7)), 4.0)); }
  if (prm[5].x < 0.5) { g = G(99.0, 3.0); }
  if (prm[5].x > 0.5) { for (var i = 0; i < 5; i++) { let y = 107.0 + f32(i) * 5.2; let q = p - vec3f(0.0, y, 0.0); let z = b - 2.5; let bar = max(sdBox(vec3f(q.x, q.y - 0.12 * q.x, 0.0), vec3f(1.55, 0.26, 1.0), 0.2), abs(z) - 0.30); if (p.z > 0.0) { g = gmin(g, G(bar, 4.0)); let kn = length(vec3f(s.x - 1.55, q.y, z - 0.1)) - 0.42; g = gmin(g, G(kn, 5.0)); } } }
  // 허리띠
  let by = p.y - 101.2 - 0.16 * p.z * 0.5; let bt = smax(max(b - 3.24 - 0.3 * n, 2.3 - b), abs(by) - 2.25, 0.12); /* 안쪽은 옷에 묻히게 두껍다. 얇으면 그물이 놓쳐 구멍이 난다 */ g = gmin(g, G(bt, 4.0)); let bz = b - 3.55; if (p.z > 0.0) { let q = vec3f(p.x - 0.3, by, bz); let fr = max(sdBox(q, vec3f(2.9, 2.75, 0.24), 0.2), -sdBox(q, vec3f(2.15, 2.0, 2.0), 0.2)); g = gmin(g, G(min(fr, sdBox(q - vec3f(0.6, 0.0, 0.15), vec3f(2.3, 0.22, 0.18), 0.12)), 5.0)); let tail = max(max(b - 3.75, 2.6 - b), sdBox(vec3f(p.x + 7.0, by + 0.05 * (p.x + 3.0), 0.0), vec3f(4.6, 1.9, 1.0), 0.3)); g = gmin(g, G(tail, 4.0)); }
  // 주머니와 칼집
  if (prm[5].z > 0.5) { var pq = rotY(p - vec3f(-17.8, 94.0, 6.4), 1.05); let small = select(1.0, 0.78, skirted); if (skirted) { pq = rotX(rotY(p - vec3f(-19.5, 99.5, -8.4), 2.1), 0.30) / small; } var pouch = sdBox(pq - vec3f(0.0, 0.0, 0.0), vec3f(4.3, 5.0, 1.7), 1.5); pouch = smin(pouch, sdEll(pq - vec3f(0.0, -1.4, 0.4), vec3f(4.7, 4.2, 2.5)), 1.0); g = gmin(g, G(pouch * small, 3.0)); let flap = max(sdBox(pq - vec3f(0.0, 2.2, 0.35), vec3f(4.7, 3.6 - 0.12 * pq.x * pq.x, 2.25), 1.2), -sdBox(pq - vec3f(0.0, 1.2, -0.2), vec3f(4.35, 4.0, 1.95), 1.0)); g = gmin(g, G(flap * small, 4.0)); g = gmin(g, G((length((pq - vec3f(0.0, -0.9, 2.75)) * vec3f(1.0, 1.0, 1.4)) - 0.55) * small, 5.0));
  let kq = rotX(rotZ(p - vec3f(22.5, 88.0, 1.0), -0.10), -0.26); // 자루가 앞으로 기울어야 망토를 찌르지 않고, 허리 쪽으로 누워야 팔에 걸리지 않는다
   let kn = sdBox(kq - vec3f(0.0, -2.0, 0.0), vec3f(0.95, 9.5, 1.9 - 0.06 * (4.0 - kq.y)), 0.8); g = gmin(g, G(kn, 4.0)); g = gmin(g, G(sdCone(kq, vec3f(0.0, 8.6, 0.0), vec3f(0.0, 18.0, 0.0), 1.15, 1.3) + 0.12 * crest(kq.y * 5.0), 3.0)); g = gmin(g, G(sdBox(kq - vec3f(0.0, 8.0, 0.0), vec3f(1.1, 0.45, 2.5), 0.3), 5.0)); g = gmin(g, G(length(kq - vec3f(0.0, 18.8, 0.0)) - 1.5, 5.0)); }
  // 팔토시
  if (prm[5].y < 0.5) { return g; }
  let E = elbowJ(); let W = wristJ(); let f = sdSeg(s, E, W); let L2 = length(W - E); let l = f.y * L2; let a0 = L2 - prm[4].y - 1.5; let ar = armSDF(s) - 0.85 - 0.12 * n; var br = max(ar, max(a0 - l, dot(s - W, normalize(W - E)) - 0.4)); br = max(br, -(ar + 0.85)); g = gmin(g, G(br, 3.0));
  for (var i = 0; i < 2; i++) { let c = mix(a0 + 1.6, L2 - 2.0, f32(i)); g = gmin(g, G(max(max(ar - 0.38, -0.4 - ar), abs(l - c) - 0.62), 4.0)); } return g;
}
/** 어깨에 걸친 망토의 윗단. 가슴 앞 두 여밈쇠에서 어깨를 넘어가고, 등 위에서는 주름 잡힌 단이 망토가 꿰인 자리를 덮는다. 6 망토 천 5 쇠 */
fn collarSDF(p: vec3f, s: vec3f) -> G {
  let b = torsoSDF(p, s) - 2.2; let n = vnoise(p * vec3f(0.22, 0.3, 0.22) + 40.0) - 0.5; let k = 1.0 - 0.10 * (1.0 - prm[3].x); let q0 = vec3f(s.x * k, s.yz);
  let front = sdSeg(vec3f(s.xy, 0.0), vec3f(7.6, 141.0, 0.0), vec3f(11.4, 149.5, 0.0)); let over = max(abs(s.x - 12.0) - 2.2, -p.z - 6.0); let flap = select(over, smin(front.x - mix(0.9, 2.6, front.y), max(over, 146.0 - p.y), 1.0), p.z > -1.0); let pleat = crest(s.x * 1.25 + 0.35 * p.y + n * 3.0);
  var d = length(max(vec2f(abs(b - 0.45) - 0.12, flap), vec2f(0.0))) + min(max(abs(b - 0.45) - 0.12, flap), 0.0) - 0.42 - 0.26 * pleat; d = max(d, 134.0 - p.y);
  var roll = sdSeg(q0, vec3f(0.0, 149.0, -13.4), vec3f(6.0, 149.1, -11.2)).x; roll = smin(roll, sdSeg(q0, vec3f(6.0, 149.1, -11.2), vec3f(11.1, 148.7, -6.6)).x, 0.6); roll = smin(roll, sdSeg(q0, vec3f(11.1, 148.7, -6.6), vec3f(15.0, 146.4, -3.6)).x, 0.6); d = smin(d, roll - 0.72 - 0.20 * crest(p.x * 2.3 + n * 2.0), 0.7); var g = G(d, 6.0);
  if (p.z > 0.0) { let q = vec2f(length(s.xy - vec2f(7.6, 141.0)), b - 1.35); let disc = max(q.x - 1.25, abs(q.y) - 0.24) - 0.10; let rim = length(vec2f(q.x - 1.12, q.y - 0.22)) - 0.22; let boss = length(vec2f(q.x, (q.y - 0.2) * 1.3)) - 0.48; g = gmin(g, G(min(disc, min(rim, boss)), 5.0)); let sag = 141.0 - 2.2 * (1.0 - sq(p.x / 7.6)); let link = length(vec2f(p.y - sag, b - 1.1)) - 0.20 - 0.08 * sin(p.x * 7.0); g = gmin(g, G(max(link, s.x - 7.4), 5.0)); } return g;
}
/** 벗어서 뒤로 늘어뜨린 두건. 목을 두르는 두툼한 가장자리와 등에 얹힌 자루로 되어 있다. 6 망토 천 */
fn cowlSDF(p: vec3f, s: vec3f, side: f32) -> G {
  if (prm[5].w < 0.5) { return collarSDF(p, s); }
  let c = p - vec3f(0.0, 150.0, -3.6); let th = atan2(c.x, c.z); let fr = 0.5 + 0.5 * cos(th); let bk = 1.0 - fr; let n = vnoise(vec3f(cos(th) * 1.3 + 2.0, sin(th) * 1.3, 4.0)) * 2.0 - 1.0; let n2 = vnoise(vec3f(cos(th) * 2.6, sin(th) * 2.6 + 7.0, c.y * 0.22)) * 2.0 - 1.0; let r = length(c.xz);
  // 목에서 어깨로 비스듬히 덮는 두툼한 깃. 비탈을 따라 굵은 주름이 겹친다
  let q = vec2f(r - 7.3 - 0.8 * bk - 0.3 * n, c.y - 2.6 * bk * bk + 4.6 * fr * fr - 0.5 * n2); let lean = mix(0.98, 0.72, bk) + 0.10 * n; let u = cos(lean) * q.x - sin(lean) * q.y; let v = sin(lean) * q.x + cos(lean) * q.y; let len = 8.6 + 0.7 * n + 1.0 * bk;
  let ridge = crest(u * 1.18 + 0.9 * sin(th * 2.0 + 1.0) + n * 2.4 + 1.2) * 1.15 * smoothstep(-0.5, 1.5, u) * smoothstep(len, len - 3.0, u) + 0.25 * crest(th * 5.0 + n * 4.0); let e = abs(vec2f(u - len * 0.5, v - 0.2)) - vec2f(len * 0.5 - 1.0, 0.15); var d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0) - 1.05 - ridge;
  let h = p - vec3f(0.0, 137.5, -14.2); let sag = h.y + 0.050 * h.x * h.x; // 두건 자루의 주름은 가운데가 처진 활 모양이다
  var bag = sdEll(rotX(h - vec3f(0.0, 3.0, 0.4), 0.24), vec3f(10.4, 8.6, 3.9)); bag = smin(bag, sdEll(rotX(h - vec3f(0.6, -5.5, -0.3), 0.18), vec3f(5.8, 8.6, 3.2)), 4.5); bag -= 0.75 * crest(sag * 0.78 + n2 * 1.2) * smoothstep(11.0, 5.0, abs(h.x)) + 0.35 * crest(h.x * 0.8 + n2 * 2.0); d = smin(d, bag, 1.4);
  let groove = sdEll(p - vec3f(0.0, 147.0, -15.2), vec3f(6.6, 2.6, 1.7)); d = smax(d, -groove, 1.2); return G(d, 6.0);
}

/** 머리에 쓴 것. 1 펠트 모자 2 챙 넓은 모자 3 머릿수건. 속이 차 있어 그 안의 머리칼은 심지 않는다. 7 모자 천 */
fn hatSDF(c: vec3f, band: bool) -> G { // band면 모자에 두른 띠만 잰다. 한 그물로 뽑으면 재질의 경계가 톱니가 된다
  let kind = prm[6].x; let s = vec3f(abs(c.x), c.y, c.z); let th = atan2(c.x, c.z); let n = vnoise(c * 0.35 + 90.0) - 0.5; let n2 = vnoise(c * 0.9 + 70.0) - 0.5;
  let line = c.y - 4.6 + 0.26 * (7.0 - c.z) + 0.02 * s.x * s.x; // 모자가 앉는 비스듬한 면
  if (kind < 1.5) { var d = sdEll(c - vec3f(0.3, 5.6, -2.2), vec3f(8.7, 8.0, 10.6)) - n * 0.9 - 0.45 * crest(c.y * 0.9 + n * 6.0 + th * 0.6) * smoothstep(6.0, 9.0, c.y); d = smax(d, -line, 0.6); let roll = abs(sdEll(c - vec3f(0.0, 4.6, -1.7), vec3f(8.8, 9.4, 10.7)) - 0.25) - 0.62; d = smin(d, max(roll, abs(line - 1.3) - 1.5) - 0.25, 0.5); return G(d, 7.0); }
  if (kind < 2.5) { // 챙은 앞뒤가 처지고 뒤통수에서는 살짝 들린다. 띠는 모자통의 겉을 그대로 따라 두른다
    let crown = sdEll(c - vec3f(0.0, 6.0, -1.8), vec3f(8.5, 9.6, 10.2)) - n * 0.7; var d = smax(crown, c.y - 13.4 + 0.12 * c.z + 1.6 * exp(-sq(c.x / 2.6)), 1.8); d = smax(d, -line, 0.6);
    let r = length(vec2f(c.x * 1.06, c.z + 1.6)); let droop = 0.018 * sq(max(r - 9.0, 0.0)) * (0.7 + 0.5 * cos(2.0 * th)) * mix(1.0, -0.6, smoothstep(-0.2, -0.95, cos(th))); let wave = 0.5 * sin(th * 2.0 + 1.0) * smoothstep(9.0, 17.0, r) + 0.22 * sin(th * 7.0 + 2.0 * n) * smoothstep(12.0, 17.0, r);
    if (band) { return G(smax(smax(crown - 0.55, abs(line - 1.75) - 1.05, 0.3), -0.8 - crown, 0.1), 4.0); }
    let brim = smax(abs(line - 0.3 + droop - wave) - 0.46, r - 17.4 - 0.5 * sin(th * 3.0 + 0.6), 0.6); d = smin(d, brim, 1.4); return G(d, 7.0);
  }
  // 머릿수건: 이마 위에서 귀를 덮고 뒷목에서 묶는다
  var d = sdEll(c - vec3f(0.0, 3.6, -2.0), vec3f(8.9, 8.9, 10.8)); d = smin(d, sdEll(c - vec3f(0.0, -2.5, -5.6), vec3f(8.3, 8.0, 7.4)), 3.0); d = smin(d, sdEll(c - vec3f(0.0, 0.8, -11.4), vec3f(4.6, 4.4, 3.6)), 3.0); let fold = crest(length(c - vec3f(0.0, -7.0, -11.0)) * 0.95 + n * 5.0 + th) * 0.55 + crest(th * 7.0 + n * 6.0) * 0.18; d -= fold * smoothstep(9.5, 3.0, c.y); d = smax(d, c.z - 1.4 - 0.98 * max(c.y, 0.0) - 0.30 * min(c.y, 0.0) , 0.7); d = smax(d, -11.6 - c.y - 0.15 * c.z, 0.8); let knot = smin(sdEll(c - vec3f(0.6, -9.2, -11.4), vec3f(1.9, 1.5, 1.4)), sdEll(rotZ(c - vec3f(-0.4, -13.0, -11.6), 0.2), vec3f(1.5, 4.2, 0.55)), 0.8); return G(smin(d, knot, 0.9), 7.0);
}
