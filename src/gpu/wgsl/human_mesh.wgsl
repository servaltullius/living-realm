// 거리 함수로 정한 몸을 그물로 바꾸는 계산. 순서는 human/extract.js가 정한다.
//!include noise
//!include sdf
struct Job { part: u32, count: u32, cell: f32, n: u32, steps: u32 };
@group(0) @binding(0) var<uniform> job: Job;
@group(0) @binding(1) var<storage, read> prm: array<vec4f>;
@group(0) @binding(2) var<storage, read> J: array<vec4f>;
@group(0) @binding(3) var<storage, read> src: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> dst: array<f32>;
struct Out { p: vec4f, n: vec4f, a: vec4f, b: vec4f };
@group(0) @binding(5) var<storage, read_write> outv: array<Out>;
fn sq(x: f32) -> f32 { return x * x; }
//!include human_head
//!include human_body
const HEAD_AT = vec3f(0.0, 166.8, 1.4);
/** 얼굴과 목. 옷깃이 넓게 트인 사람은 빗장뼈 아래까지 살을 만든다. */
fn skinSDF(p: vec3f, s: vec3f) -> f32 {
  let h = headSDF(p - HEAD_AT); if (prm[3].x < 0.5) { return max(h, 143.0 - p.y); }
  var t = max(torsoSDF(p, s), s.x - 13.4) ; let c = sdSeg(s, vec3f(1.7, 143.4, 5.6), vec3f(12.5, 146.0, 0.6)); t -= 0.42 * exp(-sq(max(c.x - 0.5, 0.0) / 1.0)) * smoothstep(1.0, 0.8, c.y); t += 0.5 * mound(s, vec3f(6.0, 146.6, 2.6), vec3f(3.2, 1.3, 2.6)); return max(smin(h, t, 2.6), 134.6 - p.y);
}
/** 갑옷과 옷 밑에 늘 입는 민소매 윗옷. 목 둘레에서는 얼굴 그물의 살을 덮도록 그 두께 위에 얹는다. 0 겉옷 */
fn vestSDF(p: vec3f, s: vec3f) -> G {
  let n = vnoise(p * vec3f(0.16, 0.10, 0.16) + 40.0) - 0.5; let fold = 0.20 * crest(p.y * 0.55 + n * 5.0 + s.x * 0.2) * exp(-sq((p.y - 105.0) / 6.0)); let spread = sdEll(p - vec3f(0.0, 130.0, 6.0), vec3f(7.0, 7.0, 4.6 + prm[7].z)); // 가슴 사이는 천이 건너지른다
  let open = max(neckline(p), armhole(s)); var body = torsoSDF(p, s); if (p.y > 135.0) { body = min(body, skinSDF(p, s)); } let d = smax(smin(body, spread, 4.0) - 0.40 - fold - n * 0.15 - 0.12 * exp(-sq((open + 0.5) / 0.35)) - 0.12 * exp(-sq((p.y - 98.6) / 0.5)), open, 0.3); return G(smax(d, 98.0 - p.y, 0.3), 0.0);
}
/** 몸 좌표(cm)에서 부위 part까지의 거리와 재질. */
fn field(p: vec3f, part: u32) -> G {
  let s = vec3f(abs(p.x), p.y, p.z); let side = select(-1.0, 1.0, p.x > 0.0);
  switch (part) {
    case 0u: { return G(skinSDF(p, s), 0.0); }
    case 1u: { return G(handSDF(s).x, 0.0); }
    case 2u: { return tunicSDF(p, s, side); }
    case 3u: { return trouserSDF(p, s, side); }
    case 4u: { return gearSDF(p, s, side); }
    case 5u: { return bootSDF(p, s, side); }
    case 6u: { return cowlSDF(p, s, side); }
    case 8u: { return gloveSDF(s); }
    case 9u: { return G(bareSDF(p, s), 0.0); }
    case 10u: { return vestSDF(p, s); }
    case 11u: { return shortsSDF(p, s); }
    default: { return hatSDF(p - HEAD_AT); }
  }
}
@compute @workgroup_size(64) fn coarse(@builtin(global_invocation_id) id: vec3u) { if (id.x >= job.count) { return; } dst[id.x] = field(src[id.x].xyz, job.part).d; }
@compute @workgroup_size(5, 5, 5) fn dense(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u) {
  // 덩어리 하나가 n^3 표본이고 z방향 작업 묶음으로 덩어리를 이어 붙인다.
  let g = job.n / 5u; let chunk = w.z / g; let c = vec3u(w.xy, w.z % g) * 5u + l; let p = src[chunk].xyz + vec3f(c) * job.cell; dst[chunk * job.n * job.n * job.n + c.x + job.n * (c.y + job.n * c.z)] = field(p, job.part).d;
}
/** 정사면체의 네 꼭짓점 방향 */
fn corner(i: u32) -> vec3f { return vec3f(f32(((i + 3u) >> 1u) & 1u), f32((i >> 1u) & 1u), f32(i & 1u)) * 2.0 - 1.0; }
@compute @workgroup_size(64) fn refine(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.count) { return; } let part = job.part; var p = src[id.x].xyz; let p0 = p; let e = job.cell * 0.30; let fine = select(e, 0.028, part <= 1u);
  // 거리 함수는 길어서, 부르는 자리가 여럿이면 셰이더를 준비하는 데 몇 배가 걸린다. 그래서 모든 표본을 이 되풀이 한 곳에서만 잰다.
  // 0..14 겉면으로 다가가기(기울기 넷과 가운데 하나를 세 번), 15..18 겉면의 방향, 19 재질, 20..24 틈의 어둠, 25..30 살의 두께, 31..33 닳은 모서리
  var g = vec3f(0.0); var n = vec3f(0.0, 1.0, 0.0); var f = G(0.0, 0.0); var ao = 0.0; var th = 0.0; var inside = true; var edge = vec3f(0.0);
  for (var i = 0u; i < job.steps; i++) {
    let k = i % 5u; var q = p; var h = 0.0; if (i < 15u) { if (k < 4u) { q += corner(k) * e; } } else if (i < 19u) { q += corner(i - 15u) * fine; } else if (i == 19u) { q += n * 0.02; } else if (i < 25u) { h = 0.12 + 0.42 * f32((i - 20u) * (i - 20u)); q += n * h; } else if (i < 31u) { h = f32(i - 24u) * 0.4; q -= n * h; } else { q += n * vec3f(0.5, 0.6, -0.6)[i - 31u]; }
    let d = field(q, part);
    if (i < 15u) { if (k < 4u) { g += corner(k) * d.d / (4.0 * e); } else { p -= g * d.d / max(dot(g, g), 0.25); g = vec3f(0.0); if (i == 14u && length(p - p0) > job.cell * 1.2) { p = p0; } } }
    else if (i < 19u) { g += corner(i - 15u) * d.d; if (i == 18u) { n = normalize(g + vec3f(1e-6)); } }
    else if (i == 19u) { f = d; } else if (i < 25u) { ao += clamp((h - d.d) / h, 0.0, 1.0) * pow(0.72, f32(i - 20u)); } else if (i < 31u) { inside = inside && d.d < 0.0; if (inside) { th += 0.4; } } else { edge[i - 31u] = d.d; }
  }
  var o: Out; let occ = saturate(1.0 - 0.36 * ao); if (part > 1u && part != 9u) { th = 0.0; }
  o.p = vec4f(p, f.d); o.n = vec4f(n, occ); o.a = vec4f(0.0); o.b = vec4f(saturate(th / 2.4), 0.0, 0.0, 0.0);
  if (part == 0u) { let c = faceSpace(p - HEAD_AT); let s = vec3f(abs(c.x), c.yz); let faceF = smoothstep(2.0, 6.0, c.z); let g = prm[3].x; let lf = prm[1].z;
    // a: 붉은 기, 입술, 수염 밀도, 머리털 밀도  b: 두께, 눈가 그늘, 번들거림, 속눈썹 선(입 둘레에서는 입술이 만나는 선까지의 높이. 0.5가 그 선이고 1이 1.2cm다)
    let red = 0.50 * mound(s, vec3f(3.5, -3.0, 7.6), vec3f(1.9, 1.6, 2.5)) + 0.75 * mound(c, vec3f(0.0, -4.0, 10.8), vec3f(1.5, 1.2, 1.6)) + 0.9 * smoothstep(6.7, 7.5, s.x) * smoothstep(-5.0, -3.5, c.y) * smoothstep(3.5, 2.0, c.y) + 0.30 * mound(s, vec3f(0.0, -10.4, 9.0), vec3f(1.6, 1.0, 1.5));
    let seam = LIP_Y - 0.06 * cos(s.x * 1.7); let k = pow(saturate(1.0 - sq(s.x / (LIP_W + 0.05))), 0.75); let bow = 0.14 * exp(-sq(s.x / 0.26)) ; let wob = 0.05 * (vnoise(c * 3.0) - 0.5); let upE = seam + (0.70 + 0.10 * g) * lf * k * mix(1.0, 0.92, s.x / LIP_W) - bow; let loE = seam - 0.86 * lf * k; let lip = smoothstep(0.10, -0.10, max(c.y - upE, loE - c.y) + wob) * step(6.5, c.z) * step(s.x, LIP_W + 0.1);
    let cheekLine = -3.9 - 2.7 * mound(s, vec3f(3.1, c.y, c.z), vec3f(1.6, 1.0, 1.0)) * faceF; var beard = smoothstep(cheekLine + 0.6, cheekLine - 0.9, c.y) * smoothstep(-16.0, -12.0, c.y) * smoothstep(0.1, 1.8, c.z + 0.12 * (c.y + 9.0));
    let sb = smoothstep(5.2, 6.0, s.x) * smoothstep(3.0, 1.4, c.z - 0.4) * smoothstep(0.2, 1.2, c.z) * smoothstep(3.5, 1.0, c.y) * smoothstep(-6.0, -4.0, c.y); beard = max(beard, sb); beard *= 1.0 - lip; beard *= 1.0 - 0.75 * exp(-sq(length((c.xy - vec2f(0.0, -5.6)) / vec2f(0.32, 0.8)))); beard *= smoothstep(0.30, 0.70, length((s.xy - vec2f(0.85, LIP_Y - 1.55)) / vec2f(0.95, 0.75)));
    beard *= smoothstep(-5.05, -5.6, c.y + 0.10 * s.x * step(s.x, 2.4) - select(0.0, 1.2, s.x > 2.4)); beard *= 1.0 - g;
    let hl = mix(5.75 + 0.7 * cos(s.x * 0.62 + 0.3), 6.05 - 0.075 * s.x * s.x, g) - smoothstep(4.2, 6.4, s.x) * 3.8 * smoothstep(6.4, 3.0, c.z) + 0.35 * (vnoise(c * 0.9) - 0.5); let ang = c.y - mix(hl, -7.5, smoothstep(2.8, -4.0, c.z + saturate((s.x - 5.5) * 0.3))); let earCut = smoothstep(1.0, 1.5, length((s - vec3f(7.3, -1.0, -0.6)) / vec3f(2.0, 2.5, 1.6))); var scalp = smoothstep(-0.5, 0.7, ang) * earCut * smoothstep(-10.0, -8.0, c.y);
    let shade = mound(s, vec3f(EYE.x - 0.3, -0.75, 8.0), vec3f(1.7, 0.95, 1.6)) + 0.35 * mound(s, vec3f(1.7, 0.4, 8.0), vec3f(0.7, 0.9, 1.6));
    let oil = 0.7 * mound(c, vec3f(0.0, -2.6, 10.4), vec3f(1.3, 2.8, 1.8)) + 0.5 * smoothstep(2.0, 4.0, c.y) * smoothstep(6.0, 4.0, c.y) * faceF * smoothstep(4.5, 2.0, s.x) + 0.3 * mound(s, vec3f(4.7, -1.8, 6.8), vec3f(1.6, 1.0, 2.0));
    let cv = lidCurve(s.x); let eyeIn = smoothstep(EYE.x - 1.62, EYE.x - 1.0, s.x) * smoothstep(EYE.x + 1.66, EYE.x + 1.18, s.x) * step(EYE.z - 0.6, s.z); let lash = eyeIn * max(exp(-sq((c.y - cv.x - 0.085) / 0.125)), (0.18 + 0.12 * g) * exp(-sq((c.y - cv.y + 0.03) / 0.07))) * mix(0.35, 0.95, g); // 속눈썹이 심긴 자리의 짙은 선
    o.a = vec4f(saturate(red), lip, saturate(beard), saturate(scalp)); o.b = vec4f(saturate(th / 2.4), saturate(shade * (1.0 - 0.78 * g)), saturate(oil * (1.0 - 0.35 * g)), select(saturate(lash), saturate(0.5 + (c.y - seam) / 1.2), c.y < -3.0));
  } else if (part == 1u) { let s = vec3f(abs(p.x), p.yz); let h = handLocal(s); let hd = handSDF(s); var kn = 0.0; for (var i = 0; i < 5; i++) { for (var k = 0; k < 3; k++) { kn = max(kn, exp(-sq(length(h - J[9 + i * 4 + k].xyz) / 0.95))); } kn = max(kn, 0.8 * exp(-sq(length(h - J[12 + i * 4].xyz) / 0.9))); }
    o.a = vec4f(kn * 0.8, saturate(0.5 - hd.y * 2.0), 0.0, 0.0); o.b = vec4f(saturate(th / 2.4), 0.0, 0.1, 0.0);
  } else if (part == 9u) { let s = vec3f(abs(p.x), p.yz); let q = rotY(s - vec3f(ankleJ().x, 0.0, ankleJ().z), -0.10); o.a = vec4f(saturate(0.75 * mound(s, kneeJ() + vec3f(0.0, 0.8, 5.5), vec3f(3.2, 3.6, 3.0)) + 0.7 * mound(s, elbowJ() + vec3f(0.6, 0.0, -3.0), vec3f(2.6, 2.8, 2.6)) + 0.8 * smoothstep(12.5, 16.5, q.z) + 0.6 * mound(q, vec3f(0.0, 2.5, -6.0), vec3f(3.0, 3.0, 2.5))), 0.0, 0.0, 0.0); o.b = vec4f(saturate(th / 2.4), 0.0, 0.05, 0.0);
  } else { let wear = saturate(0.5 + 2.2 * (edge.x - 0.5)); let cav = saturate(0.5 - 0.45 * (edge.y + edge.z)); o.a = vec4f(f.m / 255.0, wear, cav, 0.0); }
  outv[id.x] = o;
}
