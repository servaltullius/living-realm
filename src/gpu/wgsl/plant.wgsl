// 나무와 풀이 함께 쓰는 바람과 잎의 모양과 빛.
//!include lit
//!include noise

/** 해 그림자를 그리는 중인지. 해 그림자는 직교 투영이라 w가 늘 1이다. */
fn sunPass() -> bool { return frame.viewProj[0].w == 0.0 && frame.viewProj[1].w == 0.0 && frame.viewProj[2].w == 0.0; }
/** 해 그림자 지도의 옆으로 2m 넘게 벗어난 자리인지. 가장 높은 가문비나무의 꼭대기가 센 바람에 밀리는 폭 1.6m에 잎의 길이 0.4m를 더한 값이라, 바람을 셈하기 전에 버려도 그림자가 같다. 더 큰 잎을 쓰는 가장 넓은 지도는 가장자리 3m를 읽지 않는다. */
fn offMap(p: vec3f) -> bool { let at = (frame.viewProj * vec4f(p, 1.0)).xy; let metre = length(vec3f(frame.viewProj[0].x, frame.viewProj[1].x, frame.viewProj[2].x)); return max(abs(at.x), abs(at.y)) > 1.0 + 2.0 * metre; }
/** 그리지 않을 꼭짓점의 자리. 세 점이 한곳에 모여 버려진다. */
const NOWHERE = vec4f(2.0, 2.0, 2.0, 1.0);

/** 그 자리의 바람 세기. 센 바람이 물결처럼 숲을 지나간다. */
fn gustAt(p: vec2f, t: f32) -> f32 {
  let d = frame.wind.xz; let along = dot(p, d); let across = d.x * p.y - d.y * p.x; let g = 0.5 + 0.32 * sin(along * 0.11 - t * 1.05 + 1.9 * sin(across * 0.053 + t * 0.17)) + 0.18 * sin(along * 0.29 - t * 1.7 + across * 0.13); return (0.22 + 1.5 * g * g) * frame.wind.w;
}
/** 가지와 잎이 바람에 밀린 만큼(m). flex는 줄기 0에서 잔가지 끝 1까지, high는 뿌리에서의 높이(m)다. 이웃한 자리끼리 이어지므로 잎이 가지에서 떨어지지 않는다. */
fn boughSway(p: vec3f, high: f32, flex: f32, phase: f32, gust: f32, t: f32) -> vec3f {
  let lean = 0.0011 * high * high * gust * (0.75 + 0.25 * sin(t * 1.1 + phase * 6.28)); let limb = flex * gust * 0.17 * (0.55 + 0.45 * sin(t * 1.9 + phase * 23.0 + high * 0.25));
  let shiver = vec3f(sin(t * 4.1 + dot(p, vec3f(1.7, 0.9, 0.4))), 0.8 * sin(t * 3.3 + dot(p, vec3f(0.5, 1.4, 1.3))), cos(t * 3.7 + dot(p, vec3f(0.6, 1.1, 1.6)))) * flex * flex * gust * 0.035;
  return frame.wind.xyz * (lean + limb) + shiver - vec3f(0.0, limb * 0.25, 0.0);
}

// 넓은 잎의 모양. x는 옆으로, y는 잎자루가 붙은 곳에서 끝으로 잰 값이고 잎의 길이가 1이다. 단풍과 참나무는 스캔한 잎 사진에서 읽었다.
/** 코앞에서 보는 잎의 한쪽 가장자리. 밑동에서 끝으로 열두 점이고, z는 가운데 줄에서 그 점과 이을 자리다. */
const LEAF_EDGES = array<array<vec3f, 12>, 4>(
  array<vec3f, 12>(vec3f(0.070, 0.11, 0.15), vec3f(0.075, 0.19, 0.22), vec3f(0.120, 0.29, 0.31), vec3f(0.085, 0.35, 0.36), vec3f(0.240, 0.53, 0.53), vec3f(0.170, 0.59, 0.58), vec3f(0.290, 0.70, 0.68), vec3f(0.270, 0.76, 0.73), vec3f(0.180, 0.79, 0.76), vec3f(0.205, 0.87, 0.83), vec3f(0.125, 0.905, 0.86), vec3f(0.080, 0.975, 0.93)), // 참나무
  array<vec3f, 12>(vec3f(0.240, -0.13, 0.01), vec3f(0.340, -0.08, 0.02), vec3f(0.540, -0.09, 0.03), vec3f(0.780, 0.04, 0.05), vec3f(0.475, 0.175, 0.08), vec3f(0.665, 0.41, 0.11), vec3f(0.580, 0.55, 0.13), vec3f(0.625, 0.78, 0.15), vec3f(0.390, 0.735, 0.19), vec3f(0.214, 0.52, 0.38), vec3f(0.240, 0.80, 0.66), vec3f(0.125, 0.87, 0.76)), // 단풍
  array<vec3f, 12>(vec3f(0.200, 0.02, 0.07), vec3f(0.340, 0.11, 0.15), vec3f(0.410, 0.25, 0.28), vec3f(0.350, 0.30, 0.32), vec3f(0.355, 0.39, 0.40), vec3f(0.285, 0.44, 0.45), vec3f(0.280, 0.54, 0.54), vec3f(0.210, 0.585, 0.58), vec3f(0.200, 0.69, 0.67), vec3f(0.130, 0.735, 0.71), vec3f(0.110, 0.83, 0.80), vec3f(0.050, 0.90, 0.86)), // 자작
  array<vec3f, 12>(vec3f(0.190, -0.02, 0.03), vec3f(0.320, 0.07, 0.11), vec3f(0.390, 0.20, 0.23), vec3f(0.420, 0.34, 0.36), vec3f(0.420, 0.46, 0.46), vec3f(0.385, 0.50, 0.50), vec3f(0.385, 0.61, 0.60), vec3f(0.335, 0.66, 0.64), vec3f(0.315, 0.75, 0.72), vec3f(0.235, 0.79, 0.76), vec3f(0.120, 0.86, 0.82), vec3f(0.045, 0.92, 0.88))); // 개암
/** 조금 떨어져서 보는 잎의 한쪽 가장자리 네 점. 갈래의 끝과 갈래 사이의 골만 남긴다. */
const LEAF_LOBES = array<array<vec2f, 4>, 4>(
  array<vec2f, 4>(vec2f(0.130, 0.30), vec2f(0.255, 0.56), vec2f(0.175, 0.62), vec2f(0.270, 0.78)), array<vec2f, 4>(vec2f(0.800, -0.07), vec2f(0.560, 0.21), vec2f(0.680, 0.76), vec2f(0.290, 0.66)),
  array<vec2f, 4>(vec2f(0.340, 0.10), vec2f(0.390, 0.27), vec2f(0.290, 0.50), vec2f(0.150, 0.73)), array<vec2f, 4>(vec2f(0.300, 0.04), vec2f(0.420, 0.30), vec2f(0.390, 0.58), vec2f(0.210, 0.81)));
/** 열한 점짜리의 부챗살이 모이는 가운데 점의 y. */
const LEAF_HEARTS = array<f32, 4>(0.50, 0.36, 0.35, 0.45);
/** 멀리서 쓰는 마름모: 옆 너비, 가장 넓은 곳의 y, 밑동, 끝. 넓이를 위의 잎과 같게 두어야 멀어져도 우듬지가 성겨지지 않는다. */
const LEAF_KITES = array<vec4f, 4>(vec4f(0.29, 0.66, 0.0, 1.0), vec4f(0.86, 0.42, -0.14, 1.06), vec4f(0.46, 0.30, 0.0, 1.0), vec4f(0.60, 0.42, 0.0, 1.0));
/** 떨어진 잎의 길이(m). 네모를 꽉 채우는 단풍은 짧게 잡아야 실제 잎의 너비(10cm쯤)가 되고 멀리서 큰 세모 판으로 보이지 않는다. */
const LITTER_SIZE = array<f32, 4>(0.095, 0.068, 0.062, 0.090);
/** 넓은 잎 하나의 i번째 점. points는 잎 하나의 꼭짓점 수(38 코앞, 11 가까이, 4 멀리)이고 삼각형은 leafmesh.js가 잇는다. z는 가운데 줄에서 접혀 올라가고 끝이 처진 정도다. */
fn leafPoint(kind: u32, points: u32, i: u32) -> vec3f {
  var p = vec2f(0.0);
  if (points == 4u) { let k = LEAF_KITES[kind]; p = array<vec2f, 4>(vec2f(0.0, k.z), k.xy, vec2f(0.0, k.w), vec2f(-k.x, k.y))[i]; }
  else if (i == points - 1u) { p = vec2f(0.0, 1.0); }
  else if (points == 11u) { if (i == 1u) { p = vec2f(0.0, LEAF_HEARTS[kind]); } else if (i > 1u) { p = LEAF_LOBES[kind][(i - 2u) / 2u] * vec2f(select(-1.0, 1.0, i % 2u == 0u), 1.0); } }
  else if (i > 0u) { let e = LEAF_EDGES[kind][(i - 1u) / 3u]; let side = f32((i - 1u) % 3u) - 1.0; p = vec2f(side * e.x, select(e.y, e.z, side == 0.0)); }
  return vec3f(p, 0.05 + 0.16 * abs(p.x) - 0.16 * (p.y * p.y + 0.6 * p.x * p.x));
}
/** 잎맥까지의 거리(x)와 곁맥의 무늬(y). 단풍잎은 굵은 맥 다섯이 잎자루에서 갈래 끝으로 퍼지고, 다른 잎은 가운데 줄 하나에서 곁맥이 나온다. */
fn leafVeins(kind: u32, uv: vec2f) -> vec2f {
  var q = vec2f(abs(uv.x), uv.y);
  if (kind == 1u) { let a = vec2f(0.625, 0.781); let b = vec2f(0.999, 0.051); let at = q; for (var i = 0u; i < 2u; i++) { let d = select(a, b, i == 1u); let across = abs(at.x * d.y - at.y * d.x); if (across < q.x && dot(at, d) > 0.0) { q = vec2f(across, dot(at, d)); } } }
  return vec2f(q.x, abs(fract((q.y - q.x * 0.75) * 7.0) - 0.5));
}

// 물드는 차례 네 단계(선형 색). 종류마다 푸를 때, 막 물들 때, 한창일 때, 질 때. 넷째까지가 넓은 잎이다.
const AUTUMN = array<array<vec3f, 4>, 6>(
  array<vec3f, 4>(vec3f(0.088, 0.105, 0.026), vec3f(0.250, 0.180, 0.040), vec3f(0.270, 0.118, 0.034), vec3f(0.135, 0.068, 0.032)), // 참나무
  array<vec3f, 4>(vec3f(0.105, 0.128, 0.026), vec3f(0.430, 0.270, 0.036), vec3f(0.430, 0.140, 0.024), vec3f(0.270, 0.042, 0.020)), // 단풍
  array<vec3f, 4>(vec3f(0.150, 0.170, 0.030), vec3f(0.360, 0.280, 0.040), vec3f(0.470, 0.310, 0.040), vec3f(0.300, 0.170, 0.045)), // 자작
  array<vec3f, 4>(vec3f(0.092, 0.118, 0.028), vec3f(0.230, 0.215, 0.042), vec3f(0.330, 0.190, 0.036), vec3f(0.180, 0.088, 0.034)), // 개암
  array<vec3f, 4>(vec3f(0.040, 0.066, 0.030), vec3f(0.058, 0.082, 0.032), vec3f(0.088, 0.096, 0.034), vec3f(0.160, 0.096, 0.036)), // 소나무
  array<vec3f, 4>(vec3f(0.028, 0.054, 0.028), vec3f(0.040, 0.068, 0.030), vec3f(0.060, 0.082, 0.032), vec3f(0.090, 0.066, 0.030))); // 가문비
fn autumn(kind: u32, t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0) * 3.0; let i = min(u32(x), 2u); return mix(AUTUMN[kind][i], AUTUMN[kind][i + 1u], x - f32(i));
}

/** 얇은 잎의 해 그림자. 잎은 잘고 겹쳐 있어 다섯 번만 짚어도 티가 나지 않는다. push는 제 그림자를 벗어나려고 해 쪽으로 옮기는 거리(m). */
fn plantSun(p: vec3f, px: vec2f, push: f32) -> f32 {
  let jit = ign(px); let q = p + frame.sunDir.xyz * push;
  for (var c = 1u; c < 4u; c++) {
    let info = frame.cascadeInfo[c]; let s = frame.cascade[c] * vec4f(q, 1.0); let m = max(abs(s.x), abs(s.y)); if (m > 0.97 - 0.05 * jit || s.z <= 0.0 || s.z >= 1.0) { continue; }
    let uv = s.xy * vec2f(0.5, -0.5) + 0.5; let r = max(0.022 / info.x, 1.1 / 2048.0); var lit = 0.0;
    for (var i = 0; i < 5; i++) { lit += textureSampleCompareLevel(shadowMap, sampShadow, uv + vogel(f32(i), 5.0, jit * 6.2831853) * r, c, s.z + info.y * 1.2 / info.z); }
    return lit * 0.2;
  }
  return 1.0;
}
/** 얇은 것의 빛. n은 보는 쪽 면의 노멀이고 through는 뒤에서 비쳐 나오는 색이다. near가 거짓이면 등불과 번들거림을 뺀다. */
struct Thin { pos: vec3f, n: vec3f, v: vec3f, albedo: vec3f, through: vec3f, rough: f32, ao: f32, sun: f32, px: vec2f, near: bool };
fn thinShade(s: Thin) -> vec3f {
  let screen = readAO(s.px); let ao = s.ao * mix(1.0, screen.x, 0.7); let l = frame.sunDir.xyz; let nl = dot(s.n, l); let glow = pow(saturate(dot(-s.v, l)), 4.0);
  var c = (s.albedo * saturate(nl) + s.through * (saturate(-nl) * 0.85 + 0.15) * (0.75 + 1.1 * glow)) / PI * frame.sunColor.rgb * s.sun * screen.y;
  c += s.albedo * shIrradiance(s.n) * ao + s.through * shIrradiance(-s.n) * ao * 0.55; if (!s.near) { return c; }
  let nv = max(dot(s.n, s.v), 0.02); let a = s.rough * s.rough; let h = normalize(l + s.v);
  if (nl > 0.0) { c += fresnel(vec3f(0.028), saturate(dot(s.v, h))) * distGGX(saturate(dot(s.n, h)), a) * visSmith(nv, nl, a) * nl * frame.sunColor.rgb * s.sun * screen.y; }
  c += envSpec(reflect(-s.v, s.n), s.rough) * envBrdf(vec3f(0.028), s.rough, nv) * ao * ao;
  let count = u32(frame.misc.w);
  for (var i = 0u; i < count; i++) {
    let L = lights[i]; let d = L.pos.xyz - s.pos; let dd = length(d); if (dd > L.pos.w) { continue; } let k = d / dd; var att = lampAtten(L, dd); if (L.dir.w > -0.99) { att *= smoothstep(L.dir.w, L.param.y, dot(-k, L.dir.xyz)); }
    c += (s.albedo * saturate(dot(s.n, k)) + s.through * saturate(-dot(s.n, k))) / PI * L.color.rgb * att * mix(1.0, ao, 0.6);
  }
  return c;
}
